import { BookmarkId, EpisodeId, type Bookmark, type Chapter } from "@fama/contracts"
import { describe, expect, test } from "vitest"
import { bookmarkEpisodeOffsetMs, buildBookmarkIndex, optimisticBookmark, replaceBookmark, segmentBookmark } from "./bookmarkState"

const chapter = (index: number, durationMs: number): Chapter => ({
  index, durationMs, title: `Chapter ${index + 1}`, url: "", timingUrl: null,
})

const bookmark = (id: string, chapterIndex: number, offsetMs: number): Bookmark => ({
  id: BookmarkId.make(id),
  episodeId: EpisodeId.make("harbour"),
  chapterIndex,
  offsetMs,
  endOffsetMs: null,
  quote: "The light turns gold.",
  note: null,
  createdAt: "2026-12-02T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
})

describe("iPhone Bookmarks", () => {
  test("uses the pressed Segment's text and both Chapter-local offsets", () => {
    expect(segmentBookmark(1, { text: "Boats slide out.", startMs: 1550, endMs: 2060, endsParagraph: true }))
      .toEqual({ chapterIndex: 1, offsetMs: 1550, endOffsetMs: 2060, quote: "Boats slide out." })
  })

  test("seeks on the Episode timeline using the durations of the earlier Chapters", () => {
    const episode = { chapters: [chapter(0, 20_000), chapter(1, 15_100), chapter(2, 10_000)] }
    expect(bookmarkEpisodeOffsetMs(episode, bookmark("first", 0, 1550))).toBe(1550)
    expect(bookmarkEpisodeOffsetMs(episode, bookmark("later", 2, 1550))).toBe(36_650)
  })

  test("rolls back a failed note edit and keeps a change to a different Bookmark", () => {
    const first = bookmark("first", 0, 1550)
    const second = bookmark("second", 1, 1550)
    const edit = optimisticBookmark([first, second], first.id, { ...first, note: "Pending note" })
    expect(edit.bookmarks).toContainEqual({ ...first, note: "Pending note" })
    const otherEdit = { ...second, note: "Saved note" }
    const current = replaceBookmark(edit.bookmarks, second.id, otherEdit)
    expect(edit.rollback(current)).toEqual([first, otherEdit])
  })

  test("rolls back a failed create or delete", () => {
    const saved = bookmark("saved", 0, 1550)
    const local = bookmark("local", 1, 1550)
    const create = optimisticBookmark([saved], local.id, local)
    expect(create.bookmarks).toEqual([local, saved])
    expect(create.rollback(create.bookmarks)).toEqual([saved])
    const remove = optimisticBookmark([saved], saved.id, undefined)
    expect(remove.bookmarks).toEqual([])
    expect(remove.rollback(remove.bookmarks)).toEqual([saved])
  })

  test("builds an index for 100 Bookmarks in under 3 ms", () => {
    const bookmarks = Array.from({ length: 100 }, (_, index) => bookmark(String(index), index % 2, index * 500))
    const samples = Array.from({ length: 21 }, () => {
      const start = performance.now()
      const index = buildBookmarkIndex(bookmarks)
      const elapsed = performance.now() - start
      expect(index.size).toBe(100)
      expect(index.has("1:49500")).toBe(true)
      expect(index.has("0:49500")).toBe(false)
      return elapsed
    })
    expect(samples.toSorted((a, b) => a - b)[10]).toBeLessThan(3)
  })
})
