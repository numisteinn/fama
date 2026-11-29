import { EpisodeId, WorkerId, type Episode, type EpisodeProgress } from "@fama/contracts"
import { describe, expect, test } from "vitest"
import { LIBRARY_FILTERS, filterLibrary, listeningProgress, type LibraryFilter, type LibrarySort } from "./libraryFilter"

const date = (day: number) => new Date(Date.UTC(2026, 10, day)).toISOString()
const at = (positionMs: number, day = 2): EpisodeProgress => ({ positionMs, updatedAt: date(day) })
const chapter = { index: 0, title: "The Lighthouse", durationMs: 900_000, url: "/chapter.m4a", timingUrl: null }
const episode = (id: string, values: Partial<Episode> = {}): Episode => ({
  id: EpisodeId.make(id),
  title: id,
  author: null,
  source: { _tag: "Text", title: null, text: "A story" },
  createdAt: date(1),
  language: null,
  voice: null,
  speed: 1,
  durationMs: 900_000,
  chapters: [chapter],
  coverUrl: null,
  bookUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: date(1) },
  progress: null,
  ...values,
})

const ids = (items: ReturnType<typeof filterLibrary>) => items.map((item) => item.episode.id)

describe("Library filters", () => {
  const episodes = [
    episode("queued", { chapters: [], durationMs: null, job: { _tag: "Queued" } }),
    episode("running", { progress: at(chapter.durationMs), durationMs: null, job: {
      _tag: "Running", workerId: WorkerId.make("worker"), stage: "synthesizing", done: 1, total: 2, heartbeatAt: date(1), remainingMs: null,
    } }),
    episode("review", { chapters: [], durationMs: null, job: { _tag: "Review" } }),
    episode("failed", { progress: at(900_000), job: { _tag: "Failed", reason: "Failed", failedAt: date(1) } }),
    episode("unstarted"),
    episode("listening", { progress: at(60_000) }),
    episode("finished", { progress: at(897_000) }),
    episode("archived", { archivedAt: date(2) }),
    episode("archived-finished", { archivedAt: date(2), progress: at(900_000) }),
  ]
  const expected: Record<LibraryFilter, Array<string>> = {
    Inbox: ["queued", "running", "review", "failed", "unstarted", "listening"],
    Listening: ["running", "listening"],
    Finished: ["finished"],
    Archived: ["archived", "archived-finished"],
  }
  test.each(LIBRARY_FILTERS)("%s", (filter) => {
    expect(ids(filterLibrary(episodes, {}, { filter, sort: "Newest", search: "" }))).toEqual(expected[filter])
  })

  test("searches a title, an author and chapter titles within the selected filter", () => {
    const named = episode("named", { title: "Quiet Harbour", author: "Ada Grey" })
    const missing = episode("missing", { chapters: [], durationMs: null })
    const archived = { ...named, id: EpisodeId.make("archived"), archivedAt: date(2) }
    for (const search of ["  hArBoUr ", "ADA grey", "lightHOUSE"]) {
      expect(ids(filterLibrary([named, missing, archived], {}, { search, filter: "Inbox", sort: "Newest" }))).toEqual(["named"])
    }
    expect(filterLibrary([named, missing], {}, { search: "absent", filter: "Inbox", sort: "Newest" })).toEqual([])
  })
})

describe("Library sorts", () => {
  const episodes = [
    episode("unknown", { createdAt: date(6), durationMs: null, chapters: [] }),
    episode("longest", { createdAt: date(2), progress: at(60_000, 4) }),
    episode("shortest", { createdAt: date(1), durationMs: null, chapters: [{ ...chapter, durationMs: 240_000 }] }),
    episode("middle", { createdAt: date(3), durationMs: 400_000, progress: at(1, 2) }),
  ]
  const order = (sort: LibrarySort) =>
    ids(filterLibrary(episodes, { shortest: at(10_000, 5) }, { sort, filter: "Inbox", search: "" }))

  test("Recently played uses effective progress time and falls back to creation time", () => {
    expect(order("Recently played")).toEqual(["unknown", "shortest", "longest", "middle"])
  })

  test("Newest uses creation time", () => {
    expect(order("Newest")).toEqual(["unknown", "middle", "longest", "shortest"])
  })

  test("Shortest uses the total or the sum of chapters and puts unknown duration last", () => {
    expect(order("Shortest")).toEqual(["shortest", "middle", "longest", "unknown"])
  })
})

describe("listening progress", () => {
  test("uses the newer of local and server progress, with ties going to the server", () => {
    const server = episode("synced", { progress: at(900_000, 2) })
    expect(listeningProgress(server, at(0, 3)).finished).toBe(false)
    expect(listeningProgress(server, at(0, 1)).finished).toBe(true)
    expect(listeningProgress(server, at(0, 2)).progress).toEqual(server.progress)
  })

  test("formats remaining time and clamps the fraction", () => {
    const playable = episode("playable")
    expect(listeningProgress(playable, at(60_000))).toMatchObject({ fraction: 1 / 15, remainingText: "14 min left" })
    expect(listeningProgress(playable, at(899_000 - 5_000))).toMatchObject({ remainingText: "< 1 min left" })
    expect(listeningProgress(playable, at(901_000))).toMatchObject({ fraction: 1, remainingText: "Played" })
    expect(listeningProgress(playable, null)).toMatchObject({ fraction: 0, remainingText: null })
  })

  test("zero is unplayed for short audio and an episode without chapters cannot finish", () => {
    expect(listeningProgress(episode("short", { durationMs: 3_000 }), at(0)).finished).toBe(false)
    expect(listeningProgress(episode("empty", { chapters: [], durationMs: null }), at(60_000))).toMatchObject({
      finished: false, started: false, fraction: 0, remainingText: null,
    })
  })
})
