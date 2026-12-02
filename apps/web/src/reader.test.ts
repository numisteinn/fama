import { Component } from "@effect/ui"
import { HtmlCommand } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator, Story } from "@effect/ui/testing"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Redacted } from "effect"
import { AppComponent } from "~/App"
import { LoadChapter } from "~/core/audio"
import { PushProgress, SaveProgress } from "~/command"
import { baseModel, defaultFlags, harbourDays, progressAt, withEpisodes, withPlayback } from "~/fixture"
import { AppMessage } from "~/message"
import { Playback } from "~/playback/model"
import { publicMediaPath } from "~/core/queries"
import { READER_PREFS_KEY } from "~/core/flags"
import {
  ReadSelection,
  ReaderScreenEvents,
  ReaderScreenMessage,
  ReaderScreenNoDeps,
  SaveReaderPrefs,
  ScrollToMark,
} from "~/reader/ReaderScreen"
import { required } from "../../../test/required.ts"

const url = "/media/secret-feed-token/episodes/harbour-days/chapters/001.timing.json"
const timingArgs = { origin: "", path: publicMediaPath(url), url: Redacted.make(url) }
const episode = {
  ...harbourDays,
  chapters: harbourDays.chapters.map(({ index, title, durationMs, url: audioUrl }) => ({
    index, title, durationMs, url: audioUrl,
    timingUrl: index === 1 ? url : null,
  })),
}
const segments = [
  { text: "First sentence.", startMs: 100, endMs: 600, endsParagraph: false },
  { text: "Next sentence.", startMs: 800, endMs: 1600, endsParagraph: true },
]

describe("ReaderScreen", () => {
  it("strips the private feed token from publicMediaPath", () => {
    expect(publicMediaPath(url)).toBe("/episodes/harbour-days/chapters/001.timing.json")
    expect(publicMediaPath("/chapter.json")).toBe("/chapter.json")
    expect(JSON.stringify(timingArgs)).not.toContain("secret-feed-token")
  })

  it.effect("follows the voice across a pause, stops on manual scroll, and returns to the current Segment", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ReaderScreenNoDeps, {
        episode,
        origin: "",
        chapter: 1,
        offsetMs: 0,
        isPlaying: true,
      })
      s.loaded("timings", timingArgs, { segments })

      // Move to offset 100 ms: first mark appears and scrolls instantly.
      s.props((prev) => ({ ...prev, offsetMs: 100 }))
      const scrollKey1 = s.subscriptions.find((key) => key.startsWith("scroll-to-mark:"))
      expect(scrollKey1).toBeDefined()
      s.subscription(
        required(scrollKey1),
        ReaderScreenMessage.RequestedScrollToMark({ mark: { chapter: 1, segment: 0 }, isInstant: true }),
      )
        .expectExact(ScrollToMark.make({ id: "segment-1-0", isInstant: true }))
        .resolve(ScrollToMark, Component.noop)

      // Still inside first segment (799 ms): no new scroll subscription.
      s.props((prev) => ({ ...prev, offsetMs: 799 }))
      expect(s.subscriptions.some((key) => key.startsWith("scroll-to-mark:"))).toBe(false)

      // Cross into segment 1 (800 ms): smooth scroll to segment-1-1.
      s.props((prev) => ({ ...prev, offsetMs: 800 }))
      const scrollKey2 = s.subscriptions.find((key) => key.startsWith("scroll-to-mark:"))
      expect(scrollKey2).toBeDefined()
      s.subscription(
        required(scrollKey2),
        ReaderScreenMessage.RequestedScrollToMark({ mark: { chapter: 1, segment: 1 }, isInstant: false }),
      )
        .expectExact(ScrollToMark.make({ id: "segment-1-1", isInstant: false }))
        .resolve(ScrollToMark, Component.noop)

      // User scrolls away: following pauses, so moving back to 500 ms does not scroll.
      s.send(ReaderScreenMessage.SettledScrollByHand({ isMarkInView: false }))
      s.props((prev) => ({ ...prev, offsetMs: 500 }))
      expect(s.subscriptions.some((key) => key.startsWith("scroll-to-mark:"))).toBe(false)

      // Clicking Follow jumps straight back to segment-1-0.
      s.send(ReaderScreenMessage.ClickedFollow())
        .expectExact(ScrollToMark.make({ id: "segment-1-0", isInstant: true }))
        .resolve(ScrollToMark, Component.noop)
    }),
  )

  it.effect("clicks a later chapter's Segment to emit PlayFrom and App loads and saves its position", () =>
    Effect.gen(function* () {
      const mark = { chapter: 1, segment: 1 }
      const positionMs = required(episode.chapters[0]).durationMs + required(segments[1]).startMs

      const reader = yield* Story.make(ReaderScreenNoDeps, {
        episode,
        origin: "",
        chapter: 0,
        offsetMs: 0,
        isPlaying: true,
      })
      reader
        .loaded("timings", timingArgs, { segments })
        .send(ReaderScreenMessage.ClickedSegment(mark))
        .expectExact(ReadSelection.make(mark))
        .resolve(ReadSelection, ReaderScreenMessage.GotSelectionOnClick({ ...mark, isSelecting: false }))
        .emitted(ReaderScreenEvents.PlayFrom({ positionMs }))

      const progress = progressAt(positionMs)
      const startModel = withPlayback(
        withEpisodes(baseModel(), [episode]),
        Playback.Loaded({
          episodeId: episode.id,
          chapter: 0,
          url: required(episode.chapters[0]).url,
          offsetMs: 0,
          isPlaying: true,
          isWaiting: false,
        }),
      )
      const app = yield* Story.make(AppComponent, defaultFlags())
      app
        .given({ ...startModel, maybeReaderEpisodeId: Option.some(episode.id) })
        .send(AppMessage.RequestedPlayFromReader({ positionMs }))
        .expectExact(
          SaveProgress.make({ episodeId: episode.id, positionMs }),
          LoadChapter.make({ src: required(episode.chapters[1]).url, offsetMs: 800, rate: 1, isAutoplay: true }),
        )
      expect(app.model.playback).toMatchObject({ chapter: 1, offsetMs: 800 })
      app
        .resolve(LoadChapter, Component.noop)
        .resolve(SaveProgress, AppMessage.SavedProgress({ episodeId: episode.id, progress }))
        .resolve(PushProgress, AppMessage.SucceededPushProgress({ episodeId: episode.id, sent: progress, stored: progress }))
    }),
  )

  it.effect("a chapter without timing contributes no text to the open reader", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ReaderScreenNoDeps, {
        episode,
        origin: "",
        chapter: 0,
        offsetMs: 0,
        isPlaying: false,
      })
      s.loaded("timings", timingArgs, { segments })
        .expect(HtmlLocator.role("heading", { name: "Morning" })).toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Next sentence." })).toExist()
    }),
  )

  it.effect("highlights loaded Segments, steps through occurrences, and seeks when a highlight is clicked", () =>
    Effect.gen(function* () {
      const props = { episode, origin: "", chapter: 1, offsetMs: 100, isPlaying: false }
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
      const button = (name: string) => HtmlLocator.role("button", { name })
      const input = HtmlLocator.role("searchbox", { name: "Search transcript" })
      const counter = HtmlLocator.role("status")
      const firstId = "reader-match-1-0-6"
      const secondId = "reader-match-1-1-5"
      const first = Locator.attr("id", firstId)
      const second = Locator.attr("id", secondId)
      scene.keepPending("timings").click(button("Search transcript"))
        .expectExact(HtmlCommand.Focus)
        .resolve(HtmlCommand.Focus, { found: true })
        .type(input, "SENTENCE")
        .expect(counter).toHaveText("0 matches")
        .loaded("timings", timingArgs, { segments })
        .expect(counter).toHaveText("1 / 2")
        .expect(Locator.inside(Locator.attr("id", "segment-1-0"), Locator.tag("mark"))).toHaveText("sentence")
        .expect(first).toHaveAttribute("data-active", "true")
        .expect(second).toHaveAttribute("data-active", "false")
      scene.subscription(
        required(scene.subscriptions.find((key) => key.startsWith("first-search-match:"))),
        ReaderScreenMessage.PickedSearchMatch({ id: firstId, query: "SENTENCE" }),
      )
        .expectExact(ScrollToMark.make({ id: firstId, isInstant: true }))
        .resolve(ScrollToMark, Component.noop)
        .expect(button("Current sentence")).toExist()
        .click(button("Next match"))
        .expectExact(ScrollToMark.make({ id: secondId, isInstant: true }))
        .resolve(ScrollToMark, Component.noop)
        .expect(second).toHaveAttribute("data-active", "true")
        .expect(counter).toHaveText("2 / 2")
        .keydown(input, "Enter")
        .expectExact(ScrollToMark.make({ id: firstId, isInstant: true }))
        .resolve(ScrollToMark, Component.noop)
        .click(button("Previous match"))
        .expectExact(ScrollToMark.make({ id: secondId, isInstant: true }))
        .resolve(ScrollToMark, Component.noop)
        .click(second)
        .expectExact(ReadSelection.make({ chapter: 1, segment: 1 }))
        .resolve(ReadSelection, ReaderScreenMessage.GotSelectionOnClick({ chapter: 1, segment: 1, isSelecting: false }))
        .emitted(ReaderScreenEvents.PlayFrom({ positionMs: required(episode.chapters[0]).durationMs + 800 }))
        .expect(button("Current sentence")).toBeAbsent()
        .click(button("Clear search"))
        .expectExact(HtmlCommand.Focus)
        .resolve(HtmlCommand.Focus, { found: true })
        .expect(input).toHaveValue("")
        .expect(Locator.tag("mark")).toBeAbsent()
        .expect(button("Next match")).toBeDisabled()
        .expect(Locator.attr("id", "segment-1-0")).toHaveAttribute("aria-current", "true")
    }),
  )

  it.effect("applies the typography controls and restores all settings for a new ReaderScreen", () =>
    Effect.gen(function* () {
      const props = { episode, origin: "", chapter: 1, offsetMs: 0, isPlaying: false }
      const reader = Locator.attr("id", "reader")
      const button = (name: string) => HtmlLocator.role("button", { name })
      const prefs = { size: "xl", font: "serif", theme: "sepia" } as const
      const save = SaveReaderPrefs.make({ prefs })
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
      scene.loaded("timings", timingArgs, { segments })
        .expect(reader).toHaveAttribute("data-reader-size", "md")
        .click(button("Reading settings"))
        .click(button("XL"))
        .expectExact(SaveReaderPrefs.make({ prefs: { size: "xl", font: "sans", theme: "system" } }))
        .resolve(SaveReaderPrefs, Component.noop)
        .expect(reader).toHaveAttribute("data-reader-size", "xl")
        .click(button("Serif"))
        .expectExact(SaveReaderPrefs.make({ prefs: { size: "xl", font: "serif", theme: "system" } }))
        .resolve(SaveReaderPrefs, Component.noop)
        .expect(reader).toHaveAttribute("data-reader-font", "serif")
        .click(button("Sepia"))
        .expectExact(save)
        .expect(reader).toHaveAttribute("data-reader-theme", "sepia")
      try {
        scene.resolve(SaveReaderPrefs, yield* save.effect)
        const reopened = yield* HtmlScene.make(ReaderScreenNoDeps, props)
        reopened.loaded("timings", timingArgs, { segments })
          .expect(reader).toHaveAttribute("data-reader-size", "xl")
          .expect(reader).toHaveAttribute("data-reader-font", "serif")
          .expect(reader).toHaveAttribute("data-reader-theme", "sepia")
      } finally {
        localStorage.removeItem(READER_PREFS_KEY)
      }
    }),
  )
})
