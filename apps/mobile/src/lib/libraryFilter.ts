import { type Episode, type EpisodeProgress, isFinished, mergeProgress } from "@fama/contracts"
import { isPlayable, totalDurationMs } from "./format"

export const LIBRARY_FILTERS = ["Inbox", "Listening", "Finished", "Archived"] as const
export const LIBRARY_SORTS = ["Recently played", "Newest", "Shortest"] as const
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number]
export type LibrarySort = (typeof LIBRARY_SORTS)[number]

export function listeningProgress(episode: Episode, local: EpisodeProgress | null) {
  const { progress } = mergeProgress(local, episode.progress)
  const totalMs = totalDurationMs(episode)
  const positionMs = progress?.positionMs ?? 0
  const playable = isPlayable(episode)
  const started = playable && positionMs > 0
  const canMarkPlayed = playable && episode.job._tag === "Ready" && totalMs > 0
  const finished = started && canMarkPlayed && isFinished(positionMs, totalMs)
  const fraction = started && totalMs > 0 ? Math.min(positionMs / totalMs, 1) : 0
  const remainingMs = totalMs - positionMs
  const remainingText = finished ? "Played" : started && totalMs > 0 ? timeLeft(remainingMs) : null
  return { progress, totalMs, started, canMarkPlayed, finished, fraction, remainingText }
}

function timeLeft(remainingMs: number): string {
  return remainingMs < 60_000 ? "< 1 min left" : `${Math.ceil(remainingMs / 60_000)} min left`
}

export type LibraryItem = {
  readonly episode: Episode
  readonly listening: ReturnType<typeof listeningProgress>
}

function matchesFilter(filter: LibraryFilter, { episode, listening }: LibraryItem): boolean {
  if (episode.archivedAt !== null) return filter === "Archived"
  switch (filter) {
    case "Inbox": return !listening.finished
    case "Listening": return listening.started && !listening.finished
    case "Finished": return listening.finished
    case "Archived": return false
  }
}

function matchesSearch(episode: Episode, query: string): boolean {
  return query === "" || episode.title.toLowerCase().includes(query) ||
    episode.author?.toLowerCase().includes(query) === true ||
    episode.chapters.some((chapter) => chapter.title.toLowerCase().includes(query))
}

function sortItems(sort: LibrarySort, { episode: a, listening: left }: LibraryItem, { episode: b, listening: right }: LibraryItem) {
  const newest = Date.parse(b.createdAt) - Date.parse(a.createdAt)
  switch (sort) {
    case "Recently played":
      return Date.parse(right.progress?.updatedAt ?? b.createdAt) - Date.parse(left.progress?.updatedAt ?? a.createdAt) || newest
    case "Newest": return newest
    case "Shortest": return (left.totalMs || Infinity) - (right.totalMs || Infinity) || newest
  }
}

export function filterLibrary(
  episodes: ReadonlyArray<Episode>,
  local: Readonly<Record<string, EpisodeProgress>>,
  { filter, search, sort }: { filter: LibraryFilter; search: string; sort: LibrarySort },
): Array<LibraryItem> {
  const query = search.trim().toLowerCase()
  return episodes
    .filter((episode) => matchesSearch(episode, query))
    .map((episode) => ({ episode, listening: listeningProgress(episode, local[episode.id] ?? null) }))
    .filter((item) => matchesFilter(filter, item))
    // oxlint-disable-next-line unicorn/no-array-sort -- Hermes lacks toSorted. This array is new.
    .sort((a, b) => sortItems(sort, a, b))
}
