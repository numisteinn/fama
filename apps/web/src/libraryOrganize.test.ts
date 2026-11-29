import { Component } from "@effect/ui"
import { HtmlCommand } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { AppComponent } from "~/App"
import { StoreProgress } from "~/command"
import { LibraryAction, LibraryWrite } from "~/core/libraryOrganizeState"
import { StopAudio } from "~/core/audio"
import { totalMs } from "~/core/timeline"
import { baseModel, connection, defaultFlags, harbourDays, progressAt, queuedArticle, withEpisodes, withPlayback } from "~/fixture"
import { SetEpisodeProgress, UpdateEpisode } from "~/libraryOrganizeCommands"
import { AppMessage } from "~/message"
import { episodes } from "~/model"
import { Playback } from "~/playback/model"
import { updateApp } from "~/update"
import { EpisodeActions } from "~/view/libraryControls"
import { OpenFilePickerOnKey } from "~/view/addBar"
import { required } from "../../../test/required.ts"

const id = harbourDays.id
const button = (name: string) => HtmlLocator.role("button", { name })
const row = button("Play Harbour Days")
const edit = HtmlLocator.role("form", { name: "Edit episode" })
const title = HtmlLocator.role("textbox", { name: "Title" })
const author = HtmlLocator.role("textbox", { name: "Author" })
const search = Locator.attr("id", "library-search")
const completed = (result: LibraryWrite) => AppMessage.LibraryWriteCompleted({ generation: 0, result })
const loaded = (request: number, ...list: ReadonlyArray<typeof harbourDays>) =>
  AppMessage.SucceededFetchEpisodes({ generation: 0, request, episodes: list })

describe("Library organization", () => {
  it.effect("search and filters render rows, the selected status, and empty states", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given(withEpisodes(baseModel(), [{ ...harbourDays, progress: progressAt(10_000) }, queuedArticle]))
        .expectMount(OpenFilePickerOnKey())
        .expect(search).toHaveAttribute("type", "search")
        .expect(button("Inbox")).toHaveAttribute("aria-pressed", "true")
        .expect(row).toExist()
        .type(search, "EVENING")
        .expect(row).toExist()
        .expect(button(`Play ${queuedArticle.title}`)).toBeAbsent()
        .type(search, "missing")
        .expect(HtmlLocator.role("status")).toHaveText("No matching episodes")
        .click(button("Clear search"))
        .expect(row).toExist()
        .click(button("Listening"))
        .expect(button("Listening")).toHaveAttribute("aria-pressed", "true")
        .expect(row).toExist()
        .expect(button(`Play ${queuedArticle.title}`)).toBeAbsent()
        .click(button("Archived"))
        .expect(HtmlLocator.role("status")).toHaveText("Nothing archived")
    }),
  )

  it.effect("archive and unarchive send PATCH, update the list, and keep the row on failure", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      const archived = { ...harbourDays, archivedAt: "2026-11-25T10:30:00.000Z" }
      const archive = { archived: true }
      const unarchive = { archived: false }
      const write = (input: { archived: boolean }) => UpdateEpisode.make({ connection, generation: 0, episodeId: id, input })
      scene.given(withEpisodes(baseModel(), [harbourDays]))
        .expectMount(OpenFilePickerOnKey())
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "archive" })
        .expectExact(write(archive))
        .resolve(UpdateEpisode, completed(LibraryWrite.Failed({ episodeId: id, failure: { status: 0, message: "Connection lost" } })))
        .expect(HtmlLocator.role("alert")).toHaveText("Connection lost")
        .expect(row).toExist()
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "archive" })
        .expectExact(write(archive))
        .resolve(UpdateEpisode, completed(LibraryWrite.Updated({ episode: archived, input: archive })))
        .expect(row).toBeAbsent()
        .click(button("Archived"))
        .expect(row).toExist()
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "archive" })
        .expectExact(write(unarchive))
        .resolve(UpdateEpisode, completed(LibraryWrite.Updated({ episode: harbourDays, input: unarchive })))
        .expect(row).toBeAbsent()
        .click(button("Inbox"))
        .expect(row).toExist()
    }),
  )

  it.effect("edit prefills the metadata, rejects whitespace, retains failed input, and supports Escape", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      const input = { title: "New Title", author: null }
      const updated = { ...harbourDays, ...input }
      scene.given(withEpisodes(baseModel(), [harbourDays]))
        .expectMount(OpenFilePickerOnKey())
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "edit" })
        .resolve(HtmlCommand.Focus, { found: true })
        .expect(title).toHaveValue(harbourDays.title)
        .expect(author).toHaveValue(harbourDays.author ?? "")
        .keydown(title, "Escape")
        .expect(title).toBeAbsent()
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "edit" })
        .resolve(HtmlCommand.Focus, { found: true })
        .type(title, "  ")
        .submit(edit)
        .expect(HtmlLocator.role("alert")).toHaveText("Enter a title")
        .expectNone()
        .type(title, "  New Title  ")
        .type(author, "  ")
        .submit(edit)
        .expectExact(UpdateEpisode.make({ connection, generation: 0, episodeId: id, input }))
        .resolve(UpdateEpisode, completed(LibraryWrite.Failed({ episodeId: id, failure: { status: 500, message: "Save failed" } })))
        .expect(HtmlLocator.role("alert")).toHaveText("Save failed")
        .expect(title).toHaveValue("  New Title  ")
        .submit(edit)
        .resolve(UpdateEpisode, completed(LibraryWrite.Updated({ episode: updated, input })))
        .expect(edit).toBeAbsent()
        .expect(button("Play New Title")).toExist()
    }),
  )

  it.effect("mark played and unplayed move the row and store the actual server progress locally", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      const positionMs = totalMs(harbourDays.chapters)
      const played = progressAt(positionMs)
      const unplayed = progressAt(0, "2026-11-23T11:00:00.000Z")
      const command = { connection, generation: 0, episodeId: id }
      const mark = (progress: typeof played) =>
        completed(LibraryWrite.Marked({ episodeId: id, progress, positionMs: progress.positionMs }))
      scene.given(withEpisodes(baseModel(), [harbourDays]))
        .expectMount(OpenFilePickerOnKey())
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "mark" })
        .expectExact(SetEpisodeProgress.make({ ...command, positionMs, afterMs: 0 }))
        .resolve(SetEpisodeProgress, mark(played))
        .expectExact(StoreProgress.make({ episodeId: id, progress: played }))
        .resolve(StoreProgress, Component.noop)
        .expect(row).toBeAbsent()
        .click(button("Finished"))
        .expect(row).toExist()
        .childEmit(EpisodeActions, id, { _tag: "Picked", value: "mark" })
        .expectExact(SetEpisodeProgress.make({ ...command, positionMs: 0, afterMs: Date.parse(played.updatedAt) }))
        .resolve(SetEpisodeProgress, mark(unplayed))
        .expectExact(StoreProgress.make({ episodeId: id, progress: unplayed }))
        .resolve(StoreProgress, Component.noop)
        .expect(row).toBeAbsent()
        .click(button("Inbox"))
        .expect(row).toExist()
    }),
  )

  it("keeps active playback through Archive and discards a poll sent before the write", () => {
    const initial = withPlayback(withEpisodes(baseModel(), [harbourDays]), Playback.Loaded({
      episodeId: id, chapter: 0, url: required(harbourDays.chapters[0]).url, offsetMs: 2500, isPlaying: true, isWaiting: false,
    }))
    const requested = updateApp(initial, AppMessage.LibraryAction({ action: LibraryAction.Archive({ episodeId: id }) }))
    const archivedAt = "2026-11-25T10:30:00.000Z"
    const archived = { ...harbourDays, archivedAt }
    const finished = updateApp(requested.model, completed(LibraryWrite.Updated({ episode: archived, input: { archived: true } })))
    expect(finished.model.playback).toEqual(initial.playback)
    expect(finished.commands).toEqual([])
    expect(episodes(updateApp(finished.model, loaded(1, harbourDays)).model)).toEqual([archived])
  })

  it("marking the loaded Episode stops playback without saving over the explicit position", () => {
    const progress = progressAt(2000)
    const initial = withPlayback(withEpisodes(baseModel({ [id]: progress }), [harbourDays]), Playback.Loaded({
      episodeId: id, chapter: 0, url: required(harbourDays.chapters[0]).url, offsetMs: 2500, isPlaying: true, isWaiting: false,
    }))
    const requested = updateApp(initial, AppMessage.LibraryAction({ action: LibraryAction.Mark({ episodeId: id }) }))
    expect(requested.model.playback).toEqual(Playback.Stopped())
    expect(requested.commands.map((command) => command.name)).toEqual([SetEpisodeProgress.key, StopAudio.key])
    const positionMs = totalMs(harbourDays.chapters)
    const played = progressAt(positionMs, "2026-11-23T11:00:00.000Z")
    const marked = updateApp(requested.model, completed(LibraryWrite.Marked({ episodeId: id, progress: played, positionMs })))
    const oldReply = updateApp(marked.model, AppMessage.SucceededPushProgress({ episodeId: id, sent: progress, stored: progress }))
    expect(oldReply.model.localProgress[id]).toEqual(played)
    expect(episodes(oldReply.model)[0]?.progress).toEqual(played)
  })

  it("a stale poll cannot push old progress back after a mark, and a fresh poll agrees", () => {
    const initial = withEpisodes(baseModel(), [harbourDays])
    const requested = updateApp(initial, AppMessage.LibraryAction({ action: LibraryAction.Mark({ episodeId: id }) }))
    const positionMs = totalMs(harbourDays.chapters)
    const progress = progressAt(positionMs)
    const marked = updateApp(requested.model, completed(LibraryWrite.Marked({ episodeId: id, progress, positionMs })))
    const stale = updateApp(marked.model, loaded(1, harbourDays))
    expect(stale.model.localProgress[id]).toEqual(progress)
    expect(episodes(stale.model)[0]?.progress).toEqual(progress)
    expect(stale.commands).toEqual([])
    const fresh = updateApp(stale.model, loaded(2, { ...harbourDays, progress }))
    expect(fresh.commands).toEqual([])
    expect(Option.isSome(fresh.model.maybeEpisodes)).toBe(true)
  })
})
