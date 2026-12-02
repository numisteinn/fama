import { Bookmark, type CreateBookmark, type Segment, segmentIndexAt } from "@fama/contracts"
import { Schema } from "effect"

export const EpisodeBookmarks = Schema.Struct({
  items: Schema.Array(Bookmark),
  fetchRequest: Schema.NullOr(Schema.Number),
  hasLoaded: Schema.Boolean,
  loadError: Schema.NullOr(Schema.String),
  writeError: Schema.NullOr(Schema.String),
  capture: Schema.Literals(["idle", "saving", "saved"]),
  noteDrafts: Schema.Record(Schema.String, Schema.String),
  pendingEdits: Schema.Array(Bookmark.fields.id),
})
export type EpisodeBookmarks = typeof EpisodeBookmarks.Type

export const emptyBookmarks: EpisodeBookmarks = {
  items: [],
  fetchRequest: null,
  hasLoaded: false,
  loadError: null,
  writeError: null,
  capture: "idle",
  noteDrafts: {},
  pendingEdits: [],
}

export const inPlaybackOrder = (items: ReadonlyArray<Bookmark>): ReadonlyArray<Bookmark> =>
  items.toSorted((a, b) =>
    a.chapterIndex - b.chapterIndex || a.offsetMs - b.offsetMs || a.createdAt.localeCompare(b.createdAt))

const bookmarkKey = (chapterIndex: number, offsetMs: number) => `${chapterIndex}:${offsetMs}`

/** At each saved start, keep the furthest end. Read-along walks the ordered Segments once. */
export const bookmarkHighlightIndex = (
  bookmarks: ReadonlyArray<Pick<Bookmark, "chapterIndex" | "offsetMs" | "endOffsetMs">>,
) => {
  const byStart = new Map<string, number>()
  for (const { chapterIndex, offsetMs, endOffsetMs } of bookmarks) {
    const key = bookmarkKey(chapterIndex, offsetMs)
    byStart.set(key, Math.max(byStart.get(key) ?? offsetMs, endOffsetMs ?? offsetMs))
  }
  return (chapterIndex: number) => {
    if (byStart.size === 0) return (_offsetMs: number) => false
    let highlightEnd = -1
    return (offsetMs: number) => {
      const end = byStart.get(bookmarkKey(chapterIndex, offsetMs))
      if (end !== undefined) highlightEnd = Math.max(highlightEnd, end)
      return end !== undefined || offsetMs < highlightEnd
    }
  }
}

export const bookmarkQuote = (text: string): string =>
  text.trim().slice(0, 2000).replace(/[\uD800-\uDBFF]$/u, "").trimEnd()

export const bookmarkAt = (
  chapterIndex: number,
  offsetMs: number,
  segments: ReadonlyArray<Segment>,
): CreateBookmark => {
  const index = segmentIndexAt(segments, offsetMs)
  const segment = index === null ? undefined : segments[index]
  return segment === undefined
    ? { chapterIndex, offsetMs: Math.max(0, Math.round(offsetMs)), quote: "" }
    : { chapterIndex, offsetMs: segment.startMs, endOffsetMs: segment.endMs, quote: bookmarkQuote(segment.text) }
}
