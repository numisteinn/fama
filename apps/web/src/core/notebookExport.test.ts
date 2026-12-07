import {
  type Bookmark,
  type BookmarkId,
  type Chapter,
  type Episode,
  type EpisodeId,
  formatBookmarksMarkdown,
} from "@fama/contracts"
import { describe, expect, test } from "vitest"
import {
  bookmarkEpisodeTimeMs,
  filterNotebookBookmarks,
  formatNotebookMarkdown,
  groupBookmarksByEpisode,
} from "~/core/notebookExport"

const createdAt = "2026-11-20T12:00:00.000Z"
const later = "2026-11-21T12:00:00.000Z"
const latest = "2026-11-22T12:00:00.000Z"

const chapter = (index: number, title: string, durationMs: number): Chapter => ({
  index,
  title,
  durationMs,
  url: `/media/${index}.m4a`,
  timingUrl: null,
})

const makeEpisode = (id: string, fields: Partial<Episode> = {}): Episode => ({
  id: id as EpisodeId,
  createdAt,
  source: { _tag: "Text", title: null, text: "Text" },
  title: "Harbour Days",
  author: "Jón Sigurðsson",
  language: "en-US",
  voice: null,
  speed: 1,
  durationMs: 90_000,
  chapters: [chapter(0, "Morning", 60_000), chapter(1, "Evening", 30_000)],
  bookUrl: null,
  coverUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: createdAt },
  progress: null,
  ...fields,
})

const makeBookmark = (id: string, fields: Partial<Bookmark> = {}): Bookmark => ({
  id: id as BookmarkId,
  episodeId: "ep-1" as EpisodeId,
  chapterIndex: 0,
  offsetMs: 0,
  endOffsetMs: null,
  quote: "",
  note: null,
  createdAt,
  updatedAt: createdAt,
  ...fields,
})

describe("bookmarkEpisodeTimeMs", () => {
  test("adds the durations of the chapters before the bookmark's chapter", () => {
    const episode = makeEpisode("ep-1")
    expect(bookmarkEpisodeTimeMs(episode, { chapterIndex: 0, offsetMs: 500 })).toBe(500)
    expect(bookmarkEpisodeTimeMs(episode, { chapterIndex: 1, offsetMs: 500 })).toBe(60_500)
  })

  test("does not count the bookmark's own chapter or the ones after it", () => {
    const episode = makeEpisode("ep-1", {
      chapters: [chapter(0, "One", 1_000), chapter(1, "Two", 2_000), chapter(2, "Three", 4_000)],
    })
    expect(bookmarkEpisodeTimeMs(episode, { chapterIndex: 1, offsetMs: 250 })).toBe(1_250)
    expect(bookmarkEpisodeTimeMs(episode, { chapterIndex: 2, offsetMs: 0 })).toBe(3_000)
  })
})

describe("filterNotebookBookmarks", () => {
  const english = makeEpisode("ep-en", { title: "Harbour Days", author: "Jón" })
  const icelandic = makeEpisode("ep-is", { title: "Fjörður", author: null, language: "is_IS" })
  const silent = makeEpisode("ep-none", { title: "Unknown", author: null, language: null })
  const episodes = [english, icelandic, silent]

  const noted = makeBookmark("noted", { episodeId: english.id, quote: "The sea remembers.", note: "Return to this." })
  const blankNote = makeBookmark("blank", { episodeId: english.id, quote: "A blank note.", note: "   " })
  const icelandicQuote = makeBookmark("is", { episodeId: icelandic.id, quote: "Spegill vatns." })
  const silentQuote = makeBookmark("silent", { episodeId: silent.id, quote: "No language." })
  const orphan = makeBookmark("orphan", { episodeId: "ep-missing" as EpisodeId, quote: "Lost." })
  const bookmarks = [noted, blankNote, icelandicQuote, silentQuote, orphan]

  test("all keeps every bookmark", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "")).toEqual(bookmarks)
  })

  test("notes keeps only a note with visible text", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "notes", "")).toEqual([noted])
  })

  test("en and is keep the bookmarks of an episode in that language", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "en", "")).toEqual([noted, blankNote])
    expect(filterNotebookBookmarks(bookmarks, episodes, "is", "")).toEqual([icelandicQuote])
  })

  test("a bookmark of an unknown episode belongs to no language", () => {
    expect(filterNotebookBookmarks([orphan], episodes, "en", "")).toEqual([])
    expect(filterNotebookBookmarks([orphan], episodes, "all", "")).toEqual([orphan])
  })

  test("search matches quote, note, episode title and author, ignoring case and outer space", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "  THE SEA ")).toEqual([noted])
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "return to")).toEqual([noted])
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "fjörður")).toEqual([icelandicQuote])
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "jón")).toEqual([noted, blankNote])
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "nothing here")).toEqual([])
  })

  test("search combines with the filter", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "notes", "sea")).toEqual([noted])
    expect(filterNotebookBookmarks(bookmarks, episodes, "is", "sea")).toEqual([])
  })

  test("an empty search keeps every bookmark the filter keeps", () => {
    expect(filterNotebookBookmarks(bookmarks, episodes, "all", "   ")).toEqual(bookmarks)
  })
})

describe("groupBookmarksByEpisode", () => {
  const harbour = makeEpisode("ep-1", { title: "Harbour Days" })
  const fjord = makeEpisode("ep-2", { title: "Fjörður" })
  const laterChapter = makeBookmark("later-chapter", { episodeId: harbour.id, chapterIndex: 1, offsetMs: 0 })
  const earlierChapter = makeBookmark("earlier-chapter", { episodeId: harbour.id, chapterIndex: 0, offsetMs: 900 })
  const newestFjord = makeBookmark("fjord-new", { episodeId: fjord.id, updatedAt: latest })
  const orphan = makeBookmark("orphan", { episodeId: "ep-missing" as EpisodeId, updatedAt: latest })

  test("groups known episodes newest bookmark first and orders each group in playback order", () => {
    const groups = groupBookmarksByEpisode([laterChapter, earlierChapter, newestFjord, orphan], [harbour, fjord])
    expect(groups.map(({ episode }) => episode.id)).toEqual([fjord.id, harbour.id])
    expect(groups[0]?.bookmarks).toEqual([newestFjord])
    expect(groups[1]?.bookmarks).toEqual([earlierChapter, laterChapter])
  })

  test("breaks a tie on the newest bookmark by episode title", () => {
    const alpha = makeEpisode("ep-a", { title: "Alpha" })
    const beta = makeEpisode("ep-b", { title: "Beta" })
    const tie = [makeBookmark("a", { episodeId: alpha.id }), makeBookmark("b", { episodeId: beta.id })]
    expect(groupBookmarksByEpisode(tie, [beta, alpha]).map(({ episode }) => episode.title)).toEqual(["Alpha", "Beta"])
  })

  test("keeps the most recently updated bookmark of a group as its recency", () => {
    const stale = makeBookmark("stale", { episodeId: harbour.id, updatedAt: createdAt })
    const fresh = makeBookmark("fresh", { episodeId: fjord.id, updatedAt: later })
    const groups = groupBookmarksByEpisode([stale, fresh], [harbour, fjord])
    expect(groups.map(({ episode }) => episode.id)).toEqual([fjord.id, harbour.id])
  })

  test("drops bookmarks of an episode that is not listed", () => {
    expect(groupBookmarksByEpisode([orphan], [harbour, fjord])).toEqual([])
    expect(groupBookmarksByEpisode([], [harbour, fjord])).toEqual([])
  })
})

describe("formatNotebookMarkdown", () => {
  const harbour = makeEpisode("ep-1", { title: "Harbour Days", author: "Jón" })
  const fjord = makeEpisode("ep-2", { title: "Fjörður", author: null })
  const harbourBookmark = makeBookmark("harbour", { episodeId: harbour.id, chapterIndex: 1, offsetMs: 5_000, quote: "The sea." })
  const fjordBookmark = makeBookmark("fjord", { episodeId: fjord.id, quote: "Still water.", note: "Note." })

  test("an empty notebook has no markdown", () => {
    expect(formatNotebookMarkdown([])).toBe("")
  })

  test("one episode keeps the bookmarks markdown as it is", () => {
    expect(formatNotebookMarkdown([{ episode: harbour, bookmarks: [harbourBookmark] }]))
      .toBe(formatBookmarksMarkdown(harbour, [harbourBookmark]))
  })

  test("several episodes are separated by a horizontal rule with one trailing newline", () => {
    const markdown = formatNotebookMarkdown([
      { episode: harbour, bookmarks: [harbourBookmark] },
      { episode: fjord, bookmarks: [fjordBookmark] },
    ])
    expect(markdown).toBe(
      `${formatBookmarksMarkdown(harbour, [harbourBookmark]).trimEnd()}\n\n---\n\n${
        formatBookmarksMarkdown(fjord, [fjordBookmark]).trimEnd()
      }\n`,
    )
    expect(markdown.match(/---/g)).toHaveLength(1)
    expect(markdown.endsWith("Note.\n")).toBe(true)
  })
})
