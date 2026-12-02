import { BookmarkId, type Bookmark, type Segment } from "@fama/contracts"
import { expect, it } from "@effect/vitest"
import { Effect, Option, Redacted } from "effect"
import { vi } from "vitest"
import { CreateBookmark, DeleteBookmark, DownloadBookmarksMarkdown, FetchBookmarks, Moment, UpdateBookmarkNote } from "~/bookmarkCommands"
import { bookmarkAt, bookmarkHighlightIndex } from "~/core/bookmarks"
import { baseModel, connection, harbourDays, withEpisodes, withPlayback } from "~/fixture"
import { playerKeyMessage } from "~/keyboardShortcuts"
import { AppMessage } from "~/message"
import { Playback } from "~/playback/model"
import type { AppCommand } from "~/transition"
import { updateApp } from "~/update"
import { required } from "../../../test/required.ts"

const episodeId = harbourDays.id
const generation = 0
const target = { connection, generation, episodeId }
const commandData = (command: AppCommand) =>
  ({ name: command.name, args: "args" in command ? command.args : undefined })
const timestamp = "2026-11-20T00:00:00.000Z"
const id = BookmarkId.make("bookmark-1")
const bookmark: Bookmark = {
  id, episodeId, chapterIndex: 1, offsetMs: 3800, endOffsetMs: 4500, quote: "The lamp came on.", note: null,
  createdAt: timestamp, updatedAt: timestamp,
}
const loaded = () => withPlayback(withEpisodes(baseModel(), [harbourDays]), Playback.Loaded({
  episodeId, chapter: 1, offsetMs: 4160,
  url: required(harbourDays.chapters[1]).url, isPlaying: false, isWaiting: false,
}))
const listed = () => {
  const fetching = updateApp(loaded(), AppMessage.RequestedBookmarks({ episodeId })).model
  return updateApp(fetching, AppMessage.SucceededFetchBookmarks({ episodeId, generation, request: 1, items: [bookmark] })).model
}

it("captures the active Segment's quote and Chapter offsets", () => {
  const segments: ReadonlyArray<Segment> = [
    { text: "The sun went down.", startMs: 2800, endMs: 3700, endsParagraph: false },
    { text: bookmark.quote, startMs: bookmark.offsetMs, endMs: 4500, endsParagraph: true },
  ]
  const input = { chapterIndex: 1, offsetMs: 3800, endOffsetMs: 4500, quote: bookmark.quote }
  expect(bookmarkAt(1, 4160, segments)).toEqual(input)
  expect(bookmarkAt(1, 4750, segments)).toEqual(input)
})

it("saves the current Chapter position with an empty quote when Timing is absent", () => {
  expect(bookmarkAt(1, 4160.25, [])).toEqual({ chapterIndex: 1, offsetMs: 4160, quote: "" })
  const result = updateApp(loaded(), AppMessage.ClickedBookmark())
  expect(result.commands.map(commandData)).toEqual([commandData(CreateBookmark.make({
    ...target,
    capture: Moment({
      chapterIndex: 1, offsetMs: 4160, audioUrl: Redacted.make(required(harbourDays.chapters[1]).url), timingUrl: null,
    }),
  }))])
  expect(result.model.bookmarkEpisodes[episodeId]?.capture).toBe("saving")
})

it("uses B to capture playback and leaves B alone in text editors", () => {
  const onBody = new KeyboardEvent("keydown", { key: "B", cancelable: true })
  expect(playerKeyMessage(onBody)).toEqual(Option.some(AppMessage.ClickedBookmark()))
  expect(onBody.defaultPrevented).toBe(true)
  expect(playerKeyMessage(new KeyboardEvent("keydown", { key: "b", repeat: true }))).toEqual(Option.none())

  const editable = document.createElement("div")
  editable.contentEditable = "true"
  for (const editor of [document.createElement("input"), document.createElement("textarea"), editable]) {
    const event = new KeyboardEvent("keydown", { key: "b", bubbles: true, cancelable: true })
    let result: Option.Option<AppMessage> = Option.none()
    editor.addEventListener("keydown", (key) => { result = playerKeyMessage(key) })
    editor.dispatchEvent(event)
    expect(result).toEqual(Option.none())
    expect(event.defaultPrevented).toBe(false)
  }
})

it("saves and clears a note using the server's confirmed Bookmark", () => {
  const edited = updateApp(listed(), AppMessage.ChangedBookmarkNote({ episodeId, id, draft: "  Read again  " })).model
  const saved = updateApp(edited, AppMessage.SubmittedBookmarkNote({ episodeId, id }))
  expect(saved.commands.map(commandData)).toEqual([{
    name: UpdateBookmarkNote.key, args: { ...target, id, input: { note: "Read again" } },
  }])
  expect(saved.model.bookmarkEpisodes[episodeId]?.items).toEqual([bookmark])
  const confirmed = { ...bookmark, note: "Read again" }
  const applied = updateApp(saved.model, AppMessage.SucceededSaveBookmark({
    generation, episodeId, bookmark: confirmed, isCapture: false,
  })).model
  expect(applied.bookmarkEpisodes[episodeId]?.items).toEqual([confirmed])
  expect(applied.bookmarkEpisodes[episodeId]?.noteDrafts).toEqual({})

  const cleared = updateApp(applied, AppMessage.ChangedBookmarkNote({ episodeId, id, draft: " " })).model
  expect(updateApp(cleared, AppMessage.SubmittedBookmarkNote({ episodeId, id })).commands.map(commandData))
    .toEqual([{ name: UpdateBookmarkNote.key, args: { ...target, id, input: { note: null } } }])
})

it("deletes a Bookmark and discards a list response started before the delete committed", () => {
  const fetching = updateApp(listed(), AppMessage.RequestedBookmarks({ episodeId })).model
  const deleting = updateApp(fetching, AppMessage.ClickedDeleteBookmark({ episodeId, id }))
  expect(deleting.commands.map(commandData)).toEqual([{ name: DeleteBookmark.key, args: { ...target, id } }])
  const deleted = updateApp(deleting.model, AppMessage.SucceededDeleteBookmark({ generation, episodeId, id }))
  expect(deleted.commands.map(commandData)).toEqual([{ name: FetchBookmarks.key, args: { ...target, request: 3 } }])
  const stale = updateApp(deleted.model, AppMessage.SucceededFetchBookmarks({
    generation, episodeId, request: 2, items: [bookmark],
  }))
  expect(stale.model.bookmarkEpisodes[episodeId]?.items).toEqual([])
})

it("downloads the Episode's Markdown with the note, quote and full Episode timestamp", async () => {
  const item = { ...bookmark, note: "Look up the lamp." }
  const saved = updateApp(listed(), AppMessage.SucceededSaveBookmark({ generation, episodeId, bookmark: item, isCapture: false }))
  const download = DownloadBookmarksMarkdown.make({ episode: harbourDays, bookmarks: [item] })
  expect(updateApp(saved.model, AppMessage.ClickedExportBookmarks({ episodeId })).commands.map(commandData))
    .toEqual([commandData(download)])

  let blob: Blob | undefined
  let filename: string | undefined
  const createUrl = vi.spyOn(URL, "createObjectURL").mockImplementation((file) => {
    if (file instanceof Blob) blob = file
    return "blob:bookmarks"
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) {
    filename = this.download
  })
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined)
  vi.useFakeTimers()
  try {
    await Effect.runPromise(download.effect)
    expect(filename).toBe("Harbour Days-bookmarks.md")
    const file = required(blob)
    expect(file.type).toBe("text/markdown;charset=utf-8")
    expect(await file.text()).toBe("# Harbour Days\n\nBy Fama Fixtures\n\n## Evening\n\n**00:30**\n\n> The lamp came on.\n\nLook up the lamp.\n")
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith("blob:bookmarks")
  } finally {
    vi.useRealTimers()
    createUrl.mockRestore()
    click.mockRestore()
    revoke.mockRestore()
  }
})

it("marks the Segments within a saved highlight and keeps Chapter offsets separate", () => {
  const highlights = bookmarkHighlightIndex([
    { chapterIndex: 1, offsetMs: 100, endOffsetMs: 400 },
    { chapterIndex: 1, offsetMs: 100, endOffsetMs: 200 },
    { chapterIndex: 1, offsetMs: 500, endOffsetMs: null },
  ])
  expect([0, 100, 200, 300, 400, 500, 600].map(highlights(1)))
    .toEqual([false, true, true, true, false, true, false])
  expect(highlights(0)(100)).toBe(false)
})

it("indexes 100 Bookmarks and matches 2,500 Segments in less than 5 ms", () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ chapterIndex: 0, offsetMs: i * 25, endOffsetMs: null }))
  const offsets = Array.from({ length: 2500 }, (_, i) => i)
  const run = () => offsets.filter(bookmarkHighlightIndex(items)(0)).length
  expect(run()).toBe(100)
  const samples = Array.from({ length: 9 }, () => {
    const start = performance.now()
    run()
    return performance.now() - start
  }).toSorted((a, b) => a - b)
  expect(required(samples[4])).toBeLessThan(5)
})
