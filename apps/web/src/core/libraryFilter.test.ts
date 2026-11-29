import type { Episode, EpisodeId } from "@fama/contracts"
import { describe, expect, test } from "vitest"
import { defaultLibraryQuery, effectiveProgress, filterLibrary, libraryProgress } from "~/core/libraryFilter"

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
