import type { Episode, EpisodeId } from "@fama/contracts"
import { describe, expect, test } from "vitest"
import {
  type PaletteContext,
  type PaletteItem,
  buildPaletteItems,
  filterPaletteItems,
  fuzzyScore,
  nextPaletteIndex,
} from "~/core/commandPalette"

const createdAt = "2026-11-20T12:00:00.000Z"
const tomorrow = "2026-11-21T12:00:00.000Z"

const makeEpisode = (id: string, fields: Partial<Episode> = {}): Episode => ({
  id: id as EpisodeId,
  createdAt,
  source: { _tag: "Text", title: null, text: "Text" },
  title: "Harbour Days",
  author: "Fama Fixtures",
  language: null,
  voice: null,
  speed: 1,
  durationMs: 900_000,
  chapters: [{ index: 0, title: "Evening", durationMs: 900_000, url: "/media/chapter.m4a", timingUrl: null }],
  bookUrl: null,
  coverUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: createdAt },
  progress: null,
  ...fields,
})

const baseContext = (fields: Partial<PaletteContext> = {}): PaletteContext => ({
  episodes: [],
  hasLoadedPlayback: false,
  isPlaying: false,
  canReadAlong: false,
  reviewCount: 0,
  queueCount: 0,
  theme: "dark",
  ...fields,
})

const items = (fields: Partial<PaletteContext> = {}) => buildPaletteItems(baseContext(fields))
const labels = (fields: Partial<PaletteContext> = {}) => items(fields).map((item) => item.label)
const destinations = (fields: Partial<PaletteContext> = {}) =>
  items(fields).flatMap((item) => (item.target._tag === "Navigate" ? [item.target.destination] : []))
const targetTags = (fields: Partial<PaletteContext> = {}) => items(fields).map((item) => item.target._tag)

describe("buildPaletteItems navigation", () => {
  test("lists the four screens that are always reachable", () => {
    expect(destinations()).toEqual(["Home", "Notebook", "Voices", "Settings"])
    expect(labels().slice(0, 4)).toEqual([
      "Go to Home & Library",
      "Go to Notebook",
      "Go to Voice Lab & Pronunciations",
      "Go to Feed, Devices & Settings",
    ])
  })

  test("adds Read-Along and Review only when the screen offers them", () => {
    expect(destinations({ canReadAlong: true })).toEqual(["Home", "ReadAlong", "Notebook", "Voices", "Settings"])
    expect(destinations({ reviewCount: 2 })).toEqual(["Home", "Notebook", "Review", "Voices", "Settings"])
    expect(destinations({ canReadAlong: true, reviewCount: 2 })).toEqual([
      "Home",
      "ReadAlong",
      "Notebook",
      "Review",
      "Voices",
      "Settings",
    ])
    const review = items({ reviewCount: 2 }).find((item) => item.id === "nav.review")
    expect(review).toMatchObject({ label: "Go to Review Studio", subtitle: "2 waiting", hint: "4" })
    const notebook = items().find((item) => item.id === "nav.notebook")
    expect(notebook).toMatchObject({ subtitle: "Bookmarks & quotes", hint: "3" })
  })
})

describe("buildPaletteItems actions", () => {
  test("lists playback actions only after playback loads", () => {
    expect(targetTags()).toEqual(["Navigate", "Navigate", "Navigate", "Navigate", "OpenUpNext", "ToggleTheme"])
    expect(targetTags({ hasLoadedPlayback: true })).toEqual([
      "Navigate",
      "Navigate",
      "Navigate",
      "Navigate",
      "TogglePlayPause",
      "CaptureBookmark",
      "OpenUpNext",
      "ToggleTheme",
    ])
  })

  test("names the toggle for what a pick does to playback", () => {
    expect(labels({ hasLoadedPlayback: true, isPlaying: true })).toContain("Pause playback")
    expect(labels({ hasLoadedPlayback: true, isPlaying: false })).toContain("Resume playback")
    const bookmark = items({ hasLoadedPlayback: true }).find((item) => item.id === "action.captureBookmark")
    expect(bookmark).toMatchObject({ label: "Save Bookmark at current moment", hint: "B" })
  })

  test("counts the queue and names the theme the pick switches to", () => {
    const queued = items({ queueCount: 3 }).find((item) => item.id === "action.openUpNext")
    expect(queued).toMatchObject({ label: "Open Up Next queue", subtitle: "3 queued", hint: "U" })
    expect(labels({ theme: "dark" })).toContain("Switch to Cream Light theme")
    expect(labels({ theme: "light" })).toContain("Switch to Dark Obsidian theme")
  })
})

describe("buildPaletteItems episodes", () => {
  test("offers Review jobs and playable episodes, and skips the rest", () => {
    const listed = items({
      episodes: [
        makeEpisode("ready"),
        makeEpisode("queued", { chapters: [], durationMs: null, job: { _tag: "Queued" } }),
        makeEpisode("review", { chapters: [], durationMs: null, job: { _tag: "Review" } }),
      ],
    }).filter((item) => item.category === "Episodes")
    expect(listed.map((item) => item.label)).toEqual(["Play: Harbour Days", "Review: Harbour Days"])
    expect(listed.map((item) => item.target._tag)).toEqual(["PlayEpisode", "ReviewEpisode"])
    expect(listed.map((item) => item.hint)).toEqual(["URL", "Review"])
  })

  test("hints the language, or the source kind when the episode has none", () => {
    const hinted = (fields: Partial<Episode>) =>
      items({ episodes: [makeEpisode("episode", fields)] })
        .find((item) => item.category === "Episodes")?.hint
    expect(hinted({ language: "is" })).toBe("IS")
    expect(hinted({ language: null, source: { _tag: "File", fileName: "book.epub", contentType: "application/epub+zip" } }))
      .toBe("BOOK")
    expect(hinted({ language: null, source: { _tag: "Url", url: "https://example.com/a" } })).toBe("URL")
  })

  test("sorts archived episodes last and keeps the given order within each group", () => {
    const listed = items({
      episodes: [
        makeEpisode("archived-first", { archivedAt: tomorrow }),
        makeEpisode("live-first"),
        makeEpisode("archived-second", { archivedAt: tomorrow }),
        makeEpisode("live-second"),
      ],
    }).filter((item) => item.category === "Episodes")
    expect(listed.map((item) => item.id)).toEqual([
      "episode.live-first",
      "episode.live-second",
      "episode.archived-first",
      "episode.archived-second",
    ])
  })

  test("subtitles the author and the archive mark", () => {
    const listed = items({
      episodes: [
        makeEpisode("live"),
        makeEpisode("archived", { author: "Fama Fixtures", archivedAt: tomorrow }),
        makeEpisode("anonymous", { author: null }),
      ],
    }).filter((item) => item.category === "Episodes")
    const byId = (id: string) => listed.find((item) => item.id === `episode.${id}`)
    expect(byId("live")?.subtitle).toBe("Fama Fixtures")
    expect(byId("archived")?.subtitle).toBe("Fama Fixtures · Archived")
    expect(byId("anonymous")?.subtitle).toBeUndefined()
  })
})

describe("fuzzyScore", () => {
  test("ranks an exact match over a prefix over a substring over a subsequence", () => {
    const exact = fuzzyScore("harbour days", "Harbour Days")
    const prefix = fuzzyScore("harbour", "Harbour Days")
    const substring = fuzzyScore("days", "Harbour Days")
    const subsequence = fuzzyScore("hbd", "Harbour Days")
    expect(exact).toBe(1000)
    expect(prefix).toBe(788)
    expect(substring).not.toBeNull()
    expect(subsequence).not.toBeNull()
    expect(exact).toBeGreaterThan(prefix ?? 0)
    expect(prefix).toBeGreaterThan(substring ?? 0)
    expect(substring).toBeGreaterThan(subsequence ?? 0)
  })

  test("compares without case and ignores surrounding space", () => {
    expect(fuzzyScore("  HARBOUR  ", "harbour days")).toBe(fuzzyScore("harbour", "Harbour Days"))
    expect(fuzzyScore("DAYS", "Harbour Days")).toBe(fuzzyScore("days", "Harbour Days"))
  })

  test("scores an empty query as zero", () => {
    expect(fuzzyScore("", "Harbour Days")).toBe(0)
    expect(fuzzyScore("   ", "Harbour Days")).toBe(0)
  })

  test("returns null when the characters are missing or out of order", () => {
    expect(fuzzyScore("zebra", "Harbour Days")).toBeNull()
    expect(fuzzyScore("dh", "Harbour Days")).toBeNull()
    expect(fuzzyScore("harbour", "")).toBeNull()
  })
})

const paletteItems: ReadonlyArray<PaletteItem> = items({
  episodes: [
    makeEpisode("harbour", { title: "Harbour Days", author: "Fama Fixtures" }),
    makeEpisode("quiet", { title: "Quiet Streets", author: "Other Author" }),
  ],
})

describe("filterPaletteItems", () => {
  test("returns every row for an empty query", () => {
    expect(filterPaletteItems(paletteItems, "")).toBe(paletteItems)
    expect(filterPaletteItems(paletteItems, "   ")).toBe(paletteItems)
  })

  test("matches the label", () => {
    const matched = filterPaletteItems(paletteItems, "quiet")
    expect(matched.map((item) => item.id)).toEqual(["episode.quiet"])
  })

  test("matches the subtitle, so an author finds their episodes", () => {
    expect(filterPaletteItems(paletteItems, "other author").map((item) => item.id)).toEqual(["episode.quiet"])
  })

  test("matches keywords that the label does not show", () => {
    expect(filterPaletteItems(paletteItems, "rss")[0]?.id).toBe("nav.settings")
    expect(filterPaletteItems(paletteItems, "pronunciation").map((item) => item.id)).toEqual(["nav.voices"])
  })

  test("matches the category", () => {
    const matched = filterPaletteItems(paletteItems, "episodes")
    expect(matched.map((item) => item.id)).toEqual(["episode.harbour", "episode.quiet"])
  })

  test("keeps the original order on a tie and drops rows that do not match", () => {
    const tied = filterPaletteItems(paletteItems, "episodes").map((item) => item.id)
    expect(tied).toEqual(["episode.harbour", "episode.quiet"])
    expect(filterPaletteItems(paletteItems, "zzz")).toEqual([])
  })

  test("puts the best match first", () => {
    const matched = filterPaletteItems(paletteItems, "notebook")
    expect(matched[0]?.id).toBe("nav.notebook")
  })
})

describe("nextPaletteIndex", () => {
  test("steps forward and wraps at the end", () => {
    expect(nextPaletteIndex(0, 1, 3)).toBe(1)
    expect(nextPaletteIndex(2, 1, 3)).toBe(0)
  })

  test("steps backward and wraps at the start", () => {
    expect(nextPaletteIndex(1, -1, 3)).toBe(0)
    expect(nextPaletteIndex(0, -1, 3)).toBe(2)
  })

  test("stays at zero for an empty list", () => {
    expect(nextPaletteIndex(4, 1, 0)).toBe(0)
    expect(nextPaletteIndex(0, -1, 0)).toBe(0)
  })
})
