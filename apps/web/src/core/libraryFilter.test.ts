import type { Episode, EpisodeId } from "@fama/contracts"
import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import {
  defaultLibraryQuery,
  effectiveProgress,
  filterLibrary,
  LibraryQuery,
  libraryProgress,
  matchesShelf,
  shelfCounts,
} from "~/core/libraryFilter"

const createdAt = "2026-11-20T12:00:00.000Z"
const yesterday = "2026-11-19T12:00:00.000Z"
const tomorrow = "2026-11-21T12:00:00.000Z"
const afterTomorrow = "2026-11-22T12:00:00.000Z"
const durationMs = 900_000

const makeEpisode = (id: string, fields: Partial<Episode> = {}): Episode => ({
  id: id as EpisodeId,
  createdAt,
  source: { _tag: "Text", title: null, text: "Text" },
  title: "Harbour Days",
  author: "Fama Fixtures",
  language: null,
  voice: null,
  speed: 1,
  durationMs,
  chapters: [{ index: 0, title: "Evening", durationMs, url: "/media/chapter.m4a", timingUrl: null }],
  bookUrl: null,
  coverUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: createdAt },
  progress: null,
  ...fields,
})
const progressAt = (positionMs: number, updatedAt = tomorrow) => ({ positionMs, updatedAt })

describe("library filters", () => {
  test("Inbox includes Listening and every unfinished job, and Archive takes precedence", () => {
    const queued = makeEpisode("queued", { chapters: [], durationMs: null, job: { _tag: "Queued" } })
    const review = makeEpisode("review", { chapters: [], durationMs: null, job: { _tag: "Review" } })
    const failed = makeEpisode("failed", { chapters: [], durationMs: null, job: { _tag: "Failed", reason: "Failed", failedAt: createdAt } })
    const running = makeEpisode("running", {
      job: { _tag: "Running", workerId: "test" as never, stage: "synthesizing", done: 1, total: 2, heartbeatAt: createdAt, remainingMs: null },
      progress: progressAt(durationMs),
    })
    const list = [
      makeEpisode("unstarted"), queued, review, failed, running,
      makeEpisode("listening", { progress: progressAt(180_000) }),
      makeEpisode("finished", { progress: progressAt(durationMs - 3000) }),
      makeEpisode("archived", { archivedAt: tomorrow, progress: progressAt(durationMs) }),
    ]
    const byFilter = (filter: typeof defaultLibraryQuery.filter) =>
      filterLibrary(list, {}, { ...defaultLibraryQuery, filter }).rows.map(({ episode }) => episode.id)
    expect(byFilter("Inbox")).toEqual(["running", "listening", "unstarted", "queued", "review", "failed"])
    expect(byFilter("Listening")).toEqual(["running", "listening"])
    expect(byFilter("Finished")).toEqual(["finished"])
    expect(byFilter("Archived")).toEqual(["archived"])
    expect(filterLibrary(list, {}, defaultLibraryQuery).counts).toEqual({ Inbox: 6, Listening: 2, Finished: 1, Archived: 1 })
  })

  test.each(["hARBOuR", " fixtures ", "VENIN"])("matches %s in title, author or Chapter titles", (search) => {
    const match = makeEpisode("match")
    const other = makeEpisode("other", { title: "Other", author: null, chapters: [] })
    const query = { ...defaultLibraryQuery, search }
    const result = filterLibrary([match, other], {}, query)
    expect(result.rows.map(({ episode }) => episode.id)).toEqual([match.id])
    expect(result.counts.Inbox).toBe(1)
    expect(filterLibrary([match, other], {}, { ...query, search: "missing" }).rows).toEqual([])
  })

  test("uses newer progress and keeps server progress on a tie", () => {
    const server = progressAt(durationMs)
    const item = makeEpisode("played", { progress: server })
    const local = progressAt(0, afterTomorrow)
    expect(effectiveProgress(item, local)).toEqual(local)
    expect(effectiveProgress(item, progressAt(0, yesterday))).toEqual(server)
    expect(effectiveProgress(item, progressAt(0))).toEqual(server)
    expect(filterLibrary([item], { [item.id]: local }, defaultLibraryQuery).rows[0]?.episode).toEqual(item)
  })

  test("sorts by progress timestamp or creation, creation, and length with unknown last", () => {
    const noDuration = makeEpisode("no-duration", { createdAt: tomorrow, durationMs: null, chapters: [] })
    const partial = makeEpisode("partial", {
      createdAt: yesterday,
      durationMs: null,
      chapters: [{ index: 0, title: "Part one", durationMs: 300_000, url: "/media/short.m4a", timingUrl: null }],
    })
    const long = makeEpisode("long", { progress: progressAt(180_000, yesterday) })
    const sorted = (sort: typeof defaultLibraryQuery.sort) =>
      filterLibrary([long, noDuration, partial], { [partial.id]: progressAt(1, afterTomorrow) }, {
        ...defaultLibraryQuery, sort,
      }).rows.map(({ episode }) => episode.id)
    expect(sorted("Recently played")).toEqual(["partial", "no-duration", "long"])
    expect(sorted("Newest")).toEqual(["no-duration", "long", "partial"])
    expect(sorted("Shortest")).toEqual(["partial", "long", "no-duration"])
  })
})

describe("smart shelves", () => {
  const ids = (episodes: ReadonlyArray<Episode>) => episodes.map((episode) => episode.id)

  test("Icelandic takes is, is-IS, is_IS and IS, and nothing else", () => {
    const icelandic = makeEpisode("is", { language: "is" })
    const region = makeEpisode("is-IS", { language: "is-IS" })
    const underscore = makeEpisode("is_IS", { language: "is_IS" })
    const upper = makeEpisode("IS", { language: "IS" })
    const english = makeEpisode("en", { language: "en" })
    const none = makeEpisode("none", { language: null })
    const list = [icelandic, region, underscore, upper, english, none]
    const expected = ["is", "is-IS", "is_IS", "IS"]
    expect(ids(list.filter((episode) => matchesShelf(episode, "Icelandic")))).toEqual(expected)
    const result = filterLibrary(list, {}, { ...defaultLibraryQuery, shelf: "Icelandic" })
    expect(ids(result.rows.map(({ episode }) => episode))).toEqual(expected)
    expect(matchesShelf(english, "All")).toBe(true)
    expect(matchesShelf(none, "All")).toBe(true)
  })

  test("Short is under 20 minutes, from durationMs or the Chapters", () => {
    const short = makeEpisode("short", { durationMs: 19 * 60_000 })
    const exactly = makeEpisode("exactly", { durationMs: 20 * 60_000 })
    const chaptersOnly = makeEpisode("chapters", {
      durationMs: null,
      chapters: [{ index: 0, title: "Part one", durationMs: 300_000, url: "/media/short.m4a", timingUrl: null }],
    })
    const unknown = makeEpisode("unknown", { durationMs: null, chapters: [] })
    const list = [short, exactly, chaptersOnly, unknown]
    const expected = ["short", "chapters"]
    expect(ids(list.filter((episode) => matchesShelf(episode, "Short")))).toEqual(expected)
    const result = filterLibrary(list, {}, { ...defaultLibraryQuery, shelf: "Short" })
    expect(ids(result.rows.map(({ episode }) => episode))).toEqual(expected)
    expect(matchesShelf(unknown, "Short")).toBe(false)
  })

  test("Books are File sources only", () => {
    const file = makeEpisode("file", {
      source: { _tag: "File", fileName: "book.epub", contentType: "application/epub+zip" },
    })
    const url = makeEpisode("url", { source: { _tag: "Url", url: "https://example.com/story" } })
    const text = makeEpisode("text")
    const list = [file, url, text]
    expect(ids(list.filter((episode) => matchesShelf(episode, "Books")))).toEqual(["file"])
    const result = filterLibrary(list, {}, { ...defaultLibraryQuery, shelf: "Books" })
    expect(ids(result.rows.map(({ episode }) => episode))).toEqual(["file"])
    expect(matchesShelf(text, "All")).toBe(true)
  })

  test("All takes every episode, and an omitted shelf or viewMode acts as All", () => {
    const plain = makeEpisode("plain")
    const archived = makeEpisode("archived", { archivedAt: tomorrow })
    expect([plain, archived].every((episode) => matchesShelf(episode, "All"))).toBe(true)
    expect(defaultLibraryQuery.shelf).toBe("All")
    expect(defaultLibraryQuery.viewMode).toBe("shelf")

    const bare = Schema.decodeUnknownSync(LibraryQuery)({ search: "", filter: "Inbox", sort: "Newest" })
    expect(bare.shelf).toBeUndefined()
    expect(bare.viewMode).toBeUndefined()
    expect(filterLibrary([plain, archived], {}, bare).counts).toEqual({
      Inbox: 1,
      Listening: 0,
      Finished: 0,
      Archived: 1,
    })
    expect(ids(filterLibrary([plain, archived], {}, bare).rows.map(({ episode }) => episode))).toEqual(["plain"])
  })

  test("shelfCounts leaves archived episodes out of the shelves except Archived", () => {
    const archivedIcelandic = makeEpisode("archived-is", { language: "is", durationMs: 60_000, archivedAt: tomorrow })
    const icelandicBook = makeEpisode("is-book", {
      language: "is",
      durationMs: 25 * 60_000,
      source: { _tag: "File", fileName: "book.epub", contentType: "application/epub+zip" },
    })
    const shortEnglish = makeEpisode("short-en", { language: "en", durationMs: 60_000 })
    expect(shelfCounts([archivedIcelandic, icelandicBook, shortEnglish])).toEqual({
      All: 2,
      Icelandic: 1,
      Short: 1,
      Books: 1,
      Archived: 1,
    })
    expect(shelfCounts([])).toEqual({ All: 0, Icelandic: 0, Short: 0, Books: 0, Archived: 0 })
  })
})

describe("library progress", () => {
  test.each([
    [0, 0, null],
    [180_000, 0.2, "12 min left"],
    [840_000, 840_000 / durationMs, "1 min left"],
    [870_000, 870_000 / durationMs, "< 1 min left"],
    [897_000, 897_000 / durationMs, "Played"],
    [950_000, 1, "Played"],
  ] as const)("position %s has fraction %s and label %s", (position, fraction, label) => {
    expect(libraryProgress(makeEpisode("episode"), progressAt(position))).toMatchObject({ fraction, label })
  })

  test("no Chapters has no progress display, and position zero stays unplayed for short Chapters", () => {
    const item = makeEpisode("episode")
    const noChapters = { ...item, chapters: [] }
    const short = { ...item, chapters: [{ index: 0, title: "Short", durationMs: 2000, url: "/media/short.m4a", timingUrl: null }] }
    expect(libraryProgress(noChapters, progressAt(1000))).toEqual({ played: false, canMark: false, fraction: 0, label: null })
    expect(libraryProgress(short, progressAt(0)).played).toBe(false)
  })
})
