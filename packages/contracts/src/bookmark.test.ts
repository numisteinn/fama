import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { type Bookmark, BookmarkId, CreateBookmark, formatBookmarksMarkdown, UpdateBookmark } from "./bookmark.ts"
import { EpisodeId } from "./ids.ts"

const decodeCreate = Schema.decodeUnknownSync(CreateBookmark)
const decodeUpdate = Schema.decodeUnknownSync(UpdateBookmark)
const position = { chapterIndex: 0, offsetMs: 1500, quote: "The tide is in." }

describe("Bookmark inputs", () => {
  it("trims quote and note before checking their lengths", () => {
    const quote = "q".repeat(2000)
    const note = "n".repeat(4000)
    expect(decodeCreate({ ...position, quote: ` ${quote}  `, note: `  ${note}\n` })).toEqual({ ...position, quote, note })
    expect(decodeUpdate({ note: ` ${note} ` })).toEqual({ note })
  })

  it("allows timestamp-only bookmarks, omitted or null fields, and a range of zero length", () => {
    expect(decodeCreate({ ...position, quote: "  " })).toEqual({ ...position, quote: "" })
    expect(decodeCreate({ ...position, endOffsetMs: null, note: null })).toEqual({ ...position, endOffsetMs: null, note: null })
    expect(decodeCreate({ ...position, endOffsetMs: 1500 }).endOffsetMs).toBe(1500)
    expect(decodeUpdate({ note: null })).toEqual({ note: null })
  })

  it.each([
    { chapterIndex: -1 },
    { chapterIndex: 0.5 },
    { offsetMs: -1 },
    { offsetMs: 0.5 },
    { endOffsetMs: 1499 },
    { endOffsetMs: 1500.5 },
    { quote: "q".repeat(2001) },
    { note: " \n\t " },
    { note: "n".repeat(4001) },
  ])("rejects invalid CreateBookmark fields %#", (fields) => {
    expect(() => decodeCreate({ ...position, ...fields })).toThrow(Schema.SchemaError)
  })

  it.each([{}, { note: " \n " }, { note: "n".repeat(4001) }, { note: 123 }])("rejects an invalid note update %#", (body) => {
    expect(() => decodeUpdate(body)).toThrow(Schema.SchemaError)
  })
})

const bookmark = (fields: Partial<Bookmark>): Bookmark => ({
  id: BookmarkId.make("bookmark"),
  episodeId: EpisodeId.make("episode"),
  chapterIndex: 0,
  offsetMs: 0,
  endOffsetMs: null,
  quote: "",
  note: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...fields,
})

describe("formatBookmarksMarkdown", () => {
  it("groups bookmarks by Chapter and orders by position and creation time without changing its inputs", () => {
    const chapters = [
      { index: 2, title: "Evening", durationMs: 3000 },
      { index: 1, title: "Noon", durationMs: 3540000 },
      { index: 0, title: "Morning", durationMs: 60000 },
    ]
    const last = bookmark({ chapterIndex: 2, offsetMs: 11999, quote: "Evening tide" })
    const later = bookmark({ offsetMs: 2000, quote: "Later", createdAt: "2026-01-02T00:00:00.000Z" })
    const first = bookmark({ offsetMs: 1200, quote: "First line\r\n\r\nSecond line", note: "My note" })
    const earlier = bookmark({ offsetMs: 2000, quote: "Earlier" })
    const bookmarks = [last, later, first, earlier]

    expect(formatBookmarksMarkdown({ title: "Harbour", author: "Fama Fixtures", chapters }, bookmarks)).toBe(
      [
        "# Harbour", "By Fama Fixtures", "## Morning", "**00:01**", "> First line\n>\n> Second line", "My note",
        "**00:02**", "> Earlier", "**00:02**", "> Later", "## Evening", "**1:00:11**", "> Evening tide",
      ].join("\n\n") + "\n",
    )
    expect(bookmarks).toEqual([last, later, first, earlier])
    expect(chapters.map(({ index }) => index)).toEqual([2, 1, 0])
  })

  it("exports a timestamp with no quote or Chapter metadata and omits an unknown author", () => {
    const episode = { title: "Harbour", author: null, chapters: [{ index: 0, title: "Morning", durationMs: 59000 }] }
    expect(formatBookmarksMarkdown(episode, [bookmark({ chapterIndex: 1, offsetMs: 1000 })])).toBe(
      "# Harbour\n\n## Chapter 2\n\n**01:00**\n",
    )
    expect(formatBookmarksMarkdown(episode, [])).toBe("# Harbour\n")
  })
})
