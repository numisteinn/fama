import type { Episode, EpisodeId } from "@fama/contracts"
import type { Theme } from "~/core/theme"

export type PaletteCategory = "Navigation" | "Actions" | "Episodes"

export type NavDestination = "Home" | "ReadAlong" | "Notebook" | "Review" | "Voices" | "Settings"

/** What a palette row does when the user picks it. */
export type PaletteTarget =
  | { readonly _tag: "Navigate"; readonly destination: NavDestination }
  | { readonly _tag: "TogglePlayPause" }
  | { readonly _tag: "OpenUpNext" }
  | { readonly _tag: "CaptureBookmark" }
  | { readonly _tag: "ToggleTheme" }
  | { readonly _tag: "PlayEpisode"; readonly episodeId: EpisodeId }
  | { readonly _tag: "ReviewEpisode"; readonly episodeId: EpisodeId }

export interface PaletteItem {
  readonly id: string
  readonly category: PaletteCategory
  readonly label: string
  readonly subtitle?: string
  readonly hint?: string
  readonly keywords?: ReadonlyArray<string>
  readonly target: PaletteTarget
}

/** The screen state the palette lists against. Rows appear only when the screen can honour them. */
export interface PaletteContext {
  readonly episodes: ReadonlyArray<Episode>
  readonly hasLoadedPlayback: boolean
  readonly isPlaying: boolean
  readonly canReadAlong: boolean
  readonly reviewCount: number
  readonly queueCount: number
  readonly theme: Theme
}

const navigate = (destination: NavDestination): PaletteTarget => ({ _tag: "Navigate", destination })

const navigationItems = (context: PaletteContext): ReadonlyArray<PaletteItem> => {
  const items: PaletteItem[] = [
    {
      id: "nav.home",
      category: "Navigation",
      label: "Go to Home & Library",
      hint: "1",
      keywords: ["inbox", "library"],
      target: navigate("Home"),
    },
  ]
  if (context.canReadAlong) {
    items.push({
      id: "nav.readAlong",
      category: "Navigation",
      label: "Go to Read-Along",
      hint: "R",
      keywords: ["reader", "transcript"],
      target: navigate("ReadAlong"),
    })
  }
  items.push({
    id: "nav.notebook",
    category: "Navigation",
    label: "Go to Notebook",
    subtitle: "Bookmarks & quotes",
    hint: "3",
    keywords: ["bookmarks", "highlights"],
    target: navigate("Notebook"),
  })
  if (context.reviewCount > 0) {
    items.push({
      id: "nav.review",
      category: "Navigation",
      label: "Go to Review Studio",
      subtitle: `${context.reviewCount} waiting`,
      hint: "4",
      target: navigate("Review"),
    })
  }
  items.push({
    id: "nav.voices",
    category: "Navigation",
    label: "Go to Voice Lab & Pronunciations",
    hint: "5",
    keywords: ["voices", "pronunciation", "dictionary"],
    target: navigate("Voices"),
  })
  items.push({
    id: "nav.settings",
    category: "Navigation",
    label: "Go to Feed, Devices & Settings",
    hint: "6",
    keywords: ["rss", "feed", "settings"],
    target: navigate("Settings"),
  })
  return items
}

const actionItems = (context: PaletteContext): ReadonlyArray<PaletteItem> => {
  const items: PaletteItem[] = []
  if (context.hasLoadedPlayback) {
    items.push({
      id: "action.togglePlayPause",
      category: "Actions",
      label: context.isPlaying ? "Pause playback" : "Resume playback",
      hint: "Space",
      target: { _tag: "TogglePlayPause" },
    })
    items.push({
      id: "action.captureBookmark",
      category: "Actions",
      label: "Save Bookmark at current moment",
      hint: "B",
      target: { _tag: "CaptureBookmark" },
    })
  }
  items.push({
    id: "action.openUpNext",
    category: "Actions",
    label: "Open Up Next queue",
    subtitle: `${context.queueCount} queued`,
    hint: "U",
    target: { _tag: "OpenUpNext" },
  })
  items.push({
    id: "action.toggleTheme",
    category: "Actions",
    label: context.theme === "dark" ? "Switch to Cream Light theme" : "Switch to Dark Obsidian theme",
    keywords: ["theme", "dark", "light", "appearance"],
    target: { _tag: "ToggleTheme" },
  })
  return items
}

/** An episode is offerable when it waits for review, or when it has audio to play. */
const episodeTarget = (episode: Episode): PaletteTarget | null => {
  if (episode.job._tag === "Review") return { _tag: "ReviewEpisode", episodeId: episode.id }
  return episode.chapters.length > 0 ? { _tag: "PlayEpisode", episodeId: episode.id } : null
}

const episodeHint = (episode: Episode): string =>
  episode.language?.toUpperCase() ?? (episode.source._tag === "File" ? "BOOK" : "URL")

const episodeSubtitle = (episode: Episode): string | undefined => {
  const parts = [episode.author ?? undefined, episode.archivedAt !== null ? "Archived" : undefined]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
  return parts.length > 0 ? parts.join(" · ") : undefined
}

const episodeItem = (episode: Episode, target: PaletteTarget): PaletteItem => {
  const subtitle = episodeSubtitle(episode)
  const isReview = target._tag === "ReviewEpisode"
  return {
    id: `episode.${episode.id}`,
    category: "Episodes",
    label: `${isReview ? "Review" : "Play"}: ${episode.title}`,
    hint: isReview ? "Review" : episodeHint(episode),
    target,
    ...(subtitle === undefined ? {} : { subtitle }),
  }
}

const episodeItems = (context: PaletteContext): ReadonlyArray<PaletteItem> => {
  const ordered = context.episodes.toSorted(
    (a, b) => Number(a.archivedAt !== null) - Number(b.archivedAt !== null),
  )
  return ordered.flatMap((episode) => {
    const target = episodeTarget(episode)
    return target === null ? [] : [episodeItem(episode, target)]
  })
}

/** The whole palette for the screen's state: navigation first, then actions, then offerable episodes. */
export const buildPaletteItems = (context: PaletteContext): ReadonlyArray<PaletteItem> => [
  ...navigationItems(context),
  ...actionItems(context),
  ...episodeItems(context),
]

const WORD_BREAKS = " \t/_-.·&"

const isWordStart = (text: string, index: number): boolean =>
  index === 0 || WORD_BREAKS.includes(text.charAt(index - 1))

/**
 * How well `text` answers `query`: an exact match beats a prefix, a prefix beats a substring, and a substring beats
 * the characters merely appearing in order. `null` when the characters are not an ordered subsequence.
 */
export const fuzzyScore = (query: string, text: string): number | null => {
  const q = query.trim().toLowerCase()
  if (q === "") return 0
  const t = text.toLowerCase()
  if (t === q) return 1000
  if (t.startsWith(q)) return 800 - t.length
  const index = t.indexOf(q)
  if (index >= 0) return 500 + (isWordStart(t, index) ? 40 : 0) - index
  return subsequenceScore(q, t)
}

function subsequenceScore(query: string, text: string): number | null {
  let score = 0
  let run = 0
  let previous = -2
  let cursor = 0
  for (const character of query) {
    const found = text.indexOf(character, cursor)
    if (found < 0) return null
    if (found === previous + 1) {
      run += 1
    } else {
      run = 0
    }
    score += 1 + run
    if (isWordStart(text, found)) score += 6
    previous = found
    cursor = found + 1
  }
  // A fuzzy match never outranks a substring match.
  return Math.min(499, score)
}

const weightedScore = (query: string, text: string | undefined, weight: number): number | null => {
  if (text === undefined) return null
  const score = fuzzyScore(query, text)
  return score === null ? null : score + weight
}

const itemScore = (item: PaletteItem, query: string): number | null => {
  const scores = [
    weightedScore(query, item.label, 100),
    weightedScore(query, item.subtitle, 20),
    ...(item.keywords ?? []).map((keyword) => weightedScore(query, keyword, 10)),
    weightedScore(query, item.category, 0),
  ].filter((score): score is number => score !== null)
  return scores.length > 0 ? Math.max(...scores) : null
}

/** The rows that answer `query`, best first, with the original order kept on a tie. */
export const filterPaletteItems = (
  items: ReadonlyArray<PaletteItem>,
  query: string,
): ReadonlyArray<PaletteItem> => {
  if (query.trim() === "") return items
  const scored = items.flatMap((item, index) => {
    const score = itemScore(item, query)
    return score === null ? [] : [{ item, index, score }]
  })
  return scored.toSorted((a, b) => b.score - a.score || a.index - b.index).map((entry) => entry.item)
}

/** The row index `delta` steps from `current`, wrapping at both ends of a list of `length` rows. */
export const nextPaletteIndex = (current: number, delta: -1 | 1, length: number): number => {
  if (length <= 0) return 0
  return ((current + delta) % length + length) % length
}
