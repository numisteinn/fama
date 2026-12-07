import { type Bookmark, type Episode, type EpisodeId, formatBookmarksMarkdown } from "@fama/contracts"
import { Schema } from "effect"
import { inPlaybackOrder } from "~/core/bookmarks"
import { languageOf } from "~/core/voices"

/** The Notebook's filter: everything, Bookmarks with a note, or one Episode language. */
export const NotebookFilter = Schema.Literals(["all", "notes", "en", "is"])
export type NotebookFilter = typeof NotebookFilter.Type

/** One Episode and the Bookmarks of the Notebook that belong to it. */
export interface NotebookEpisodeGroup {
  readonly episode: Episode
  readonly bookmarks: ReadonlyArray<Bookmark>
}

/**
 * A Bookmark's position on the Episode's full timeline: the durations of the Chapters before it, plus its offset
 * into its own Chapter. This is the same clock `formatBookmarksMarkdown` prints.
 */
export const bookmarkEpisodeTimeMs = (
  episode: Pick<Episode, "chapters">,
  bookmark: Pick<Bookmark, "chapterIndex" | "offsetMs">,
): number =>
  episode.chapters.reduce(
    (sum, chapter) => (chapter.index < bookmark.chapterIndex ? sum + chapter.durationMs : sum),
    0,
  ) + bookmark.offsetMs

const matchesFilter = (bookmark: Bookmark, episode: Episode | undefined, filter: NotebookFilter): boolean => {
  if (filter === "all") return true
  if (filter === "notes") return bookmark.note !== null && bookmark.note.trim() !== ""
  const language = episode?.language ?? null
  return language !== null && languageOf(language) === filter
}

const matchesSearch = (bookmark: Bookmark, episode: Episode | undefined, query: string): boolean =>
  query === "" ||
  bookmark.quote.toLowerCase().includes(query) ||
  (bookmark.note ?? "").toLowerCase().includes(query) ||
  (episode?.title ?? "").toLowerCase().includes(query) ||
  (episode?.author ?? "").toLowerCase().includes(query)

/** The Bookmarks the filter and the search keep, in their original order. A Bookmark whose Episode is not listed
 * has no language, title or author to match, so only `all` with a search that matches its own quote or note keeps it. */
export const filterNotebookBookmarks = (
  bookmarks: ReadonlyArray<Bookmark>,
  episodes: ReadonlyArray<Episode>,
  filter: NotebookFilter,
  search: string,
): ReadonlyArray<Bookmark> => {
  const byId = new Map<EpisodeId, Episode>(episodes.map((episode) => [episode.id, episode]))
  const query = search.trim().toLowerCase()
  return bookmarks.filter((bookmark) => {
    const episode = byId.get(bookmark.episodeId)
    return matchesFilter(bookmark, episode, filter) && matchesSearch(bookmark, episode, query)
  })
}

const newestUpdatedAt = (bookmarks: ReadonlyArray<Bookmark>): string =>
  bookmarks.reduce((latest, { updatedAt }) => (updatedAt > latest ? updatedAt : latest), "")

/**
 * Groups Bookmarks under their Episode. Bookmarks of an Episode that is not in `episodes` are dropped.
 *
 * The order is deterministic: groups come newest first by their newest Bookmark `updatedAt`, then by Episode title,
 * then by Episode id; the Bookmarks inside a group follow playback order (`inPlaybackOrder`).
 */
export const groupBookmarksByEpisode = (
  bookmarks: ReadonlyArray<Bookmark>,
  episodes: ReadonlyArray<Episode>,
): ReadonlyArray<NotebookEpisodeGroup> => {
  const byId = new Map<EpisodeId, Episode>(episodes.map((episode) => [episode.id, episode]))
  const groups = new Map<EpisodeId, { episode: Episode; bookmarks: Array<Bookmark> }>()
  for (const bookmark of bookmarks) {
    const episode = byId.get(bookmark.episodeId)
    if (episode === undefined) continue
    const group = groups.get(episode.id)
    if (group === undefined) groups.set(episode.id, { episode, bookmarks: [bookmark] })
    else group.bookmarks.push(bookmark)
  }
  return [...groups.values()]
    .map(({ episode, bookmarks: items }) => ({ episode, bookmarks: inPlaybackOrder(items), newest: newestUpdatedAt(items) }))
    .toSorted(
      (a, b) =>
        b.newest.localeCompare(a.newest) ||
        a.episode.title.localeCompare(b.episode.title) ||
        a.episode.id.localeCompare(b.episode.id),
    )
    .map(({ episode, bookmarks: items }) => ({ episode, bookmarks: items }))
}

/**
 * The Notebook as Markdown, with `formatBookmarksMarkdown` for each Episode. One Episode keeps that function's own
 * output; several are separated by a horizontal rule; no Bookmark gives an empty string.
 */
export const formatNotebookMarkdown = (groups: ReadonlyArray<NotebookEpisodeGroup>): string => {
  if (groups.length === 0) return ""
  const first = groups[0]
  if (first === undefined) return ""
  if (groups.length === 1) return formatBookmarksMarkdown(first.episode, first.bookmarks)
  return `${groups
    .map((group) => formatBookmarksMarkdown(group.episode, group.bookmarks).trimEnd())
    .join("\n\n---\n\n")}\n`
}
