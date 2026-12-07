import { type Episode, type EpisodeProgress, isFinished, mergeProgress } from "@fama/contracts"
import { Schema } from "effect"
import { totalMs } from "~/core/timeline"

export const libraryFilters = ["Inbox", "Listening", "Finished", "Archived"] as const
export const LibraryFilter = Schema.Literals(libraryFilters)
export const librarySorts = ["Recently played", "Newest", "Shortest"] as const
export const LibrarySort = Schema.Literals(librarySorts)
export const libraryShelves = ["All", "Icelandic", "Short", "Books"] as const
export const LibraryShelf = Schema.Literals(libraryShelves)
export type LibraryShelf = typeof LibraryShelf.Type
export const libraryViewModes = ["shelf", "list"] as const
export const LibraryViewMode = Schema.Literals(libraryViewModes)
export type LibraryViewMode = typeof LibraryViewMode.Type

export const LibraryQuery = Schema.Struct({
  search: Schema.String,
  filter: LibraryFilter,
  sort: LibrarySort,
  shelf: Schema.optionalKey(LibraryShelf),
  viewMode: Schema.optionalKey(LibraryViewMode),
})
export type LibraryQuery = typeof LibraryQuery.Type

export const defaultLibraryQuery: LibraryQuery = {
  search: "",
  filter: "Inbox",
  sort: "Recently played",
  shelf: "All",
  viewMode: "shelf",
}

export const effectiveProgress = (episode: Episode, local: EpisodeProgress | undefined) =>
  mergeProgress(local ?? null, episode.progress).progress

export const libraryProgress = (episode: Episode, progress: EpisodeProgress | null) => {
  const duration = totalMs(episode.chapters)
  const position = progress?.positionMs ?? 0
  const canMark = duration > 0 && (episode.job._tag === "Ready" || episode.job._tag === "Failed")
  const played = canMark && position > 0 && isFinished(position, duration)
  const fraction = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0
  const remaining = duration - position
  const label = played ? "Played" : fraction === 0 ? null
    : remaining < 60_000 ? "< 1 min left" : `${Math.ceil(remaining / 60_000)} min left`
  return { played, canMark, fraction, label }
}

const matchesSearch = (episode: Episode, search: string) =>
  episode.title.toLowerCase().includes(search) ||
  episode.author?.toLowerCase().includes(search) === true ||
  episode.chapters.some((chapter) => chapter.title.toLowerCase().includes(search))

/** A Short shelf episode runs for less than 20 minutes. */
const shortShelfMs = 20 * 60_000

/** The primary subtag of a language tag, lowercased: `is`, `is-IS` and `is_IS` all give `is`. */
const primarySubtag = (language: string) => language.toLowerCase().split(/[-_]/)[0] ?? ""

/** Whether an episode belongs on a shelf. `All` takes every episode. */
export const matchesShelf = (episode: Episode, shelf: LibraryShelf): boolean => {
  if (shelf === "Icelandic") return episode.language !== null && primarySubtag(episode.language) === "is"
  if (shelf === "Short") {
    const duration = episode.durationMs ?? totalMs(episode.chapters)
    return duration > 0 && duration < shortShelfMs
  }
  if (shelf === "Books") return episode.source._tag === "File"
  return true
}

export type ShelfCounts = {
  readonly All: number
  readonly Icelandic: number
  readonly Short: number
  readonly Books: number
  readonly Archived: number
}

/** How many episodes each shelf holds. Archived episodes count only on the Archived shelf. */
export const shelfCounts = (episodes: ReadonlyArray<Episode>): ShelfCounts => {
  const counts = { All: 0, Icelandic: 0, Short: 0, Books: 0, Archived: 0 }
  for (const episode of episodes) {
    if (episode.archivedAt !== null) {
      counts.Archived++
    } else {
      counts.All++
      if (matchesShelf(episode, "Icelandic")) counts.Icelandic++
      if (matchesShelf(episode, "Short")) counts.Short++
      if (matchesShelf(episode, "Books")) counts.Books++
    }
  }
  return counts
}

export const filterLibrary = (
  episodes: ReadonlyArray<Episode>,
  localProgress: Readonly<Record<string, EpisodeProgress>>,
  query: LibraryQuery,
) => {
  const search = query.search.trim().toLowerCase()
  const shelf = query.shelf ?? "All"
  const counts = { Inbox: 0, Listening: 0, Finished: 0, Archived: 0 }
  const rows = episodes.flatMap((episode) => {
    if (!matchesSearch(episode, search) || !matchesShelf(episode, shelf)) return []
    const entry = effectiveProgress(episode, localProgress[episode.id])
    const progress = libraryProgress(episode, entry)
    const filters = episode.archivedAt !== null ? ["Archived"] as const
      : progress.played ? ["Finished"] as const
      : progress.fraction > 0 ? ["Inbox", "Listening"] as const : ["Inbox"] as const
    for (const filter of filters) counts[filter]++
    return filters.some((filter) => filter === query.filter) ? [{ episode, entry, progress }] : []
  })

  const newest = (a: Episode, b: Episode) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  rows.sort((a, b) => {
    if (query.sort === "Recently played") {
      const played = Date.parse(b.entry?.updatedAt ?? b.episode.createdAt) -
        Date.parse(a.entry?.updatedAt ?? a.episode.createdAt)
      return played || newest(a.episode, b.episode)
    }
    if (query.sort === "Shortest") {
      const duration = (episode: Episode) => (episode.durationMs ?? totalMs(episode.chapters)) || Infinity
      return (duration(a.episode) - duration(b.episode)) || newest(a.episode, b.episode)
    }
    return newest(a.episode, b.episode)
  })
  return { rows, counts }
}
