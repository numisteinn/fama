import type { Bookmark, CreateBookmark, Episode, Segment } from "@fama/contracts"

export const bookmarkKey = (chapterIndex: number, offsetMs: number): string => `${chapterIndex}:${offsetMs}`

export const buildBookmarkIndex = (bookmarks: ReadonlyArray<Bookmark>): ReadonlySet<string> =>
  new Set(bookmarks.map(({ chapterIndex, offsetMs }) => bookmarkKey(chapterIndex, offsetMs)))

export const bookmarkEpisodeOffsetMs = (
  episode: Pick<Episode, "chapters">,
  bookmark: Pick<Bookmark, "chapterIndex" | "offsetMs">,
): number => episode.chapters.reduce(
  (sum, chapter) => chapter.index < bookmark.chapterIndex ? sum + chapter.durationMs : sum,
  bookmark.offsetMs,
)

export const segmentBookmark = (chapterIndex: number, segment: Segment): CreateBookmark => ({
  chapterIndex,
  offsetMs: segment.startMs,
  endOffsetMs: segment.endMs,
  quote: segment.text,
})

export const replaceBookmark = (
  list: ReadonlyArray<Bookmark>,
  id: Bookmark["id"],
  next: Bookmark | undefined,
): ReadonlyArray<Bookmark> => {
  if (next === undefined) return list.filter((bookmark) => bookmark.id !== id)
  if (list.some((bookmark) => bookmark.id === id)) return list.map((bookmark) => bookmark.id === id ? next : bookmark)
  return [next, ...list]
}

/** Restore just this Bookmark so a write to another Bookmark survives a failure. */
export const optimisticBookmark = (list: ReadonlyArray<Bookmark>, id: Bookmark["id"], next: Bookmark | undefined) => {
  const before = list.find((bookmark) => bookmark.id === id)
  return {
    bookmarks: replaceBookmark(list, id, next),
    rollback: (current: ReadonlyArray<Bookmark>) => replaceBookmark(current, id, before),
  }
}
