import { type Episode, type EpisodeProgress, isFinished, mergeProgress } from "@fama/contracts"
import { Schema } from "effect"
import { totalMs } from "~/core/timeline"

export const libraryFilters = ["Inbox", "Listening", "Finished", "Archived"] as const
export const LibraryFilter = Schema.Literals(libraryFilters)
export const librarySorts = ["Recently played", "Newest", "Shortest"] as const
export const LibrarySort = Schema.Literals(librarySorts)

export const LibraryQuery = Schema.Struct({
  search: Schema.String,
  filter: LibraryFilter,
  sort: LibrarySort,
})
export type LibraryQuery = typeof LibraryQuery.Type

export const defaultLibraryQuery: LibraryQuery = { search: "", filter: "Inbox", sort: "Recently played" }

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

export const filterLibrary = (
  episodes: ReadonlyArray<Episode>,
  localProgress: Readonly<Record<string, EpisodeProgress>>,
  query: LibraryQuery,
) => {
  const search = query.search.trim().toLowerCase()
  const counts = { Inbox: 0, Listening: 0, Finished: 0, Archived: 0 }
  const rows = episodes.flatMap((episode) => {
    if (!matchesSearch(episode, search)) return []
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
