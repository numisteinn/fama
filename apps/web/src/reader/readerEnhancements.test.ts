import type { Bookmark, BookmarkId, Episode, PronunciationRule } from "@fama/contracts"
import { Component } from "@effect/ui"
import { HtmlCommand } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { Effect, Redacted } from "effect"
import { describe, expect, it } from "vitest"
import { READER_PREFS_KEY } from "~/core/flags"
import { publicMediaPath } from "~/core/queries"
import { harbourDays } from "~/fixture"
import {
  CopySegmentQuote,
  ReaderScreenEvents,
  ReaderScreenMessage,
  ReaderScreenNoDeps,
  SaveReaderPrefs,
} from "~/reader/ReaderScreen"
import { transcriptUrlOf } from "~/reader/readerRails"

const timingUrl = "/media/secret-feed-token/episodes/harbour-days/chapters/000.timing.json"
const secondTimingUrl = "/media/secret-feed-token/episodes/harbour-days/chapters/001.timing.json"
const timingArgs = { origin: "", path: publicMediaPath(timingUrl), url: Redacted.make(timingUrl) }

const chapter = (index: number) => {
  const source = harbourDays.chapters[index]
  if (source === undefined) throw new Error(`harbourDays has no chapter ${index}`)
  return source
}

/** Both chapters have a timing file, so `transcriptUrlOf` finds one under the book path. */
const readyEpisode: Episode = {
  ...harbourDays,
  chapters: [
    { ...chapter(0), timingUrl },
    { ...chapter(1), timingUrl: secondTimingUrl },
  ],
}

/** The second chapter has no timing file yet: the book can download but no whole transcript exists. */
const partialEpisode: Episode = {
  ...readyEpisode,
  chapters: [{ ...chapter(0), timingUrl }, { ...chapter(1), timingUrl: null }],
}

const bookUrl = "/media/t/episodes/harbour-days/book.m4b"
const transcriptUrl = "/media/t/episodes/harbour-days/transcript.vtt"

const segments = [
  { text: "Effect is quiet.", startMs: 100, endMs: 600, endsParagraph: true },
  { text: "Second paragraph.", startMs: 800, endMs: 1600, endsParagraph: true },
]

const props = { episode: partialEpisode, origin: "", chapter: 0, offsetMs: 100, isPlaying: false }

const rule: PronunciationRule = {
  id: "rule-effect",
  term: "Effect",
  spoken: "ih-fekt",
  language: null,
  caseSensitive: false,
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
}

const bookmarkAt = (id: string, offsetMs: number, quote: string): Bookmark => ({
  id: id as BookmarkId,
  episodeId: readyEpisode.id,
  chapterIndex: 0,
  offsetMs,
  endOffsetMs: null,
  quote,
  note: null,
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
})

const reader = Locator.attr("id", "reader")
const focusDimButton = HtmlLocator.role("button", { name: "Focus dim" })

describe("Read-along enhancements", () => {
  it("dims the other paragraphs while Focus dim is on and stores the choice", async () => {
    localStorage.removeItem(READER_PREFS_KEY)
    try {
      const saveOn = SaveReaderPrefs.make({ prefs: { size: "md", font: "sans", theme: "system", focusDim: true } })
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
        scene.loaded("timings", timingArgs, { segments })
          .expect(reader).toHaveAttribute("data-reader-focus", "false")
          .click(focusDimButton)
          .expectExact(saveOn)
          .resolve(SaveReaderPrefs, Component.noop)
          .expect(reader).toHaveAttribute("data-reader-focus", "true")
          .expect(Locator.attr("data-focus-active", "true")).toHaveText("Effect is quiet.")
          .expect(Locator.attr("data-focus-dimmed", "true")).toHaveText("Second paragraph.")
      })))
      await Effect.runPromise(saveOn.effect)
      expect(JSON.parse(localStorage.getItem(READER_PREFS_KEY) ?? "null"))
        .toEqual({ size: "md", font: "sans", theme: "system", focusDim: true })

      const saveOff = SaveReaderPrefs.make({ prefs: { size: "md", font: "sans", theme: "system" } })
      await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
        const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
        scene.loaded("timings", timingArgs, { segments })
          .expect(reader).toHaveAttribute("data-reader-focus", "true")
          .click(focusDimButton)
          .expectExact(saveOff)
          .resolve(SaveReaderPrefs, Component.noop)
          .expect(reader).toHaveAttribute("data-reader-focus", "false")
          .expect(Locator.attr("data-focus-active", "true")).toBeAbsent()
          .expect(Locator.attr("data-focus-dimmed", "true")).toBeAbsent()
      })))
      await Effect.runPromise(saveOff.effect)
      expect(JSON.parse(localStorage.getItem(READER_PREFS_KEY) ?? "null"))
        .toEqual({ size: "md", font: "sans", theme: "system" })
    } finally {
      localStorage.removeItem(READER_PREFS_KEY)
    }
  })

  it("draws dotted pronunciation spans and keeps search marks inside them", async () => {
    const term = Locator.attr("data-pronunciation-term", "Effect")
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, pronunciationRules: [rule] })
      scene.loaded("timings", timingArgs, { segments })
        .expect(term).toHaveCount(1)
        .expect(term).toHaveText("Effect")
        .expect(term).toHaveAttribute("title", "Pronunciation: Effect → ih-fekt")
        .expect(Locator.tag("mark")).toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Search transcript" }))
        .expectExact(HtmlCommand.Focus)
        .resolve(HtmlCommand.Focus, { found: true })
        .type(HtmlLocator.role("searchbox", { name: "Search transcript" }), "Effect")
        .expect(term).toHaveCount(1)
        .expect(Locator.inside(term, Locator.tag("mark"))).toHaveText("Effect")
      expect(scene.query(Locator.tag("mark"))).toBeDefined()
    })))

    const plain = Locator.text("Effect is quiet.", { exact: true })
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
      scene.loaded("timings", timingArgs, { segments })
        .expect(Locator.attr("data-pronunciation-term")).toBeAbsent()
        .expect(plain).toHaveText("Effect is quiet.")
    })))
  })

  it("lists chapters and downloads in the left rail and plays from a chapter", async () => {
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, episode: readyEpisode })
      scene.keepPending("timings")
        .expect(HtmlLocator.role("button", { name: "Chapter 01: Morning" })).toHaveAttribute("data-active", "true")
        .expect(HtmlLocator.role("button", { name: "Chapter 02: Evening" })).toExist()
        .expect(HtmlLocator.role("link", { name: "Download Book (.m4b)" })).toHaveAttribute("href", bookUrl)
        .expect(HtmlLocator.role("link", { name: "WebVTT Transcript" })).toHaveAttribute("href", transcriptUrl)
        .click(HtmlLocator.role("button", { name: "Chapter 02: Evening" }))
        .emitted(ReaderScreenEvents.PlayFrom({ positionMs: chapter(0).durationMs }))
      expect(scene.query(HtmlLocator.role("button", { name: "Chapter 02: Evening" }))).toBeDefined()
    })))
  })

  it("omits the WebVTT transcript link until every chapter has a timing file", async () => {
    expect(transcriptUrlOf(readyEpisode)).toBe(transcriptUrl)
    expect(transcriptUrlOf({ ...readyEpisode, bookUrl: null })).toBe(
      "/media/secret-feed-token/episodes/harbour-days/transcript.vtt",
    )
    expect(transcriptUrlOf(partialEpisode)).toBeNull()
    expect(transcriptUrlOf({ ...readyEpisode, job: { _tag: "Queued" } })).toBeNull()
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const partial = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, episode: partialEpisode })
      partial.keepPending("timings")
        .expect(HtmlLocator.role("link", { name: "Download Book (.m4b)" })).toExist()
        .expect(HtmlLocator.role("link", { name: "WebVTT Transcript" })).toBeAbsent()
    })))
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const queued = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, episode: { ...readyEpisode, job: { _tag: "Queued" } } })
      queued.keepPending("timings")
        .expect(HtmlLocator.role("link", { name: "WebVTT Transcript" })).toBeAbsent()
    })))
  })

  it("lists Episode Bookmarks in the right rail, jumps from one, and names the active rules", async () => {
    const bookmarks = [bookmarkAt("bookmark-1", 90000, "Second paragraph."), bookmarkAt("bookmark-2", 60000, "Effect is quiet.")]
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, bookmarks, pronunciationRules: [rule] })
      scene.loaded("timings", timingArgs, { segments })
        .expect(Locator.text("2 saved")).toHaveText("2 saved")
        .expect(Locator.text("Effect → ih-fekt")).toHaveText("Effect → ih-fekt")
        .click(HtmlLocator.role("button", { name: "Jump to 1:00" }))
        .emitted(ReaderScreenEvents.PlayFrom({ positionMs: 60000 }))
        .click(HtmlLocator.role("button", { name: "Jump to 1:30" }))
        .emitted(ReaderScreenEvents.PlayFrom({ positionMs: 90000 }))
      expect(scene.query(Locator.text("1:30", { exact: true }))).toBeDefined()
    })))
  })

  it("offers Bookmark and Copy quote beside the active segment", async () => {
    const quote = "Effect is quiet."
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, props)
      scene.loaded("timings", timingArgs, { segments })
        .expect(Locator.attr("data-segment-actions")).toHaveCount(1)
        .click(HtmlLocator.role("button", { name: "Bookmark" }))
        .emitted(ReaderScreenEvents.SaveHighlight({
          input: { chapterIndex: 0, offsetMs: 100, endOffsetMs: 600, quote },
        }))
        .click(HtmlLocator.role("button", { name: "Copy quote" }))
        .expectExact(CopySegmentQuote.make({ id: "segment-0-0", text: quote }))
        .resolve(CopySegmentQuote, ReaderScreenMessage.CopiedSegment({ id: "segment-0-0" }))
        .expect(HtmlLocator.role("button", { name: "Copied" })).toExist()
      expect(scene.query(HtmlLocator.role("button", { name: "Copied" }))).toBeDefined()
    })))
  })

  it("targets only the active segment in a multi-segment paragraph, even on a Title block", async () => {
    const multiSegments = [
      { text: partialEpisode.title, startMs: 0, endMs: 50, endsParagraph: true },
      { text: "First sentence.", startMs: 100, endMs: 400, endsParagraph: false },
      { text: "Second sentence.", startMs: 500, endMs: 900, endsParagraph: true },
    ]
    const morningHeading = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ReaderScreenNoDeps, { ...props, offsetMs: 600 })
      scene.loaded("timings", timingArgs, { segments: multiSegments })
        .expect(Locator.attr("data-segment-actions")).toHaveAttribute("data-segment", "0-2")
        .click(HtmlLocator.role("button", { name: "Bookmark" }))
        .emitted(ReaderScreenEvents.SaveHighlight({
          input: { chapterIndex: 0, offsetMs: 500, endOffsetMs: 900, quote: "Second sentence." },
        }))
        .props((prev) => ({ ...prev, offsetMs: 10 }))
        .expect(Locator.attr("data-segment-actions")).toHaveAttribute("data-segment", "0-0")
        .expect(HtmlLocator.role("heading", { name: "Morning" })).toExist()
      return scene.query(HtmlLocator.role("heading", { name: "Morning" }))
    })))
    expect(morningHeading).toBeDefined()
  })
})
