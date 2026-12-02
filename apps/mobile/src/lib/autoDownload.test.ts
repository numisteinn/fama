import type { Episode } from "@fama/contracts"
import { describe, expect, test, vi } from "vitest"
import {
  pickEpisodesToAutoDownload, pickEvictionsForCap, readAutoDownloadPrefs, writeAutoDownloadPrefs,
} from "./autoDownload"

vi.mock("./jsonFile", () => ({
  jsonFile: (_name: string, fallback: unknown) => {
    let stored = fallback
    return { read: () => stored, write: (value: unknown) => { stored = value } }
  },
}))

const date = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString()
type Candidate = Pick<Episode, "createdAt" | "job" | "archivedAt"> & { id: string }
const candidate = (id: string, day: number, patch: Partial<Candidate> = {}): Candidate => ({
  id,
  createdAt: date(day),
  job: { _tag: "Ready", finishedAt: date(day) },
  archivedAt: null,
  ...patch,
})
const prefs = { enabled: true, wifiOnly: true, capBytes: 1024 * 1024 * 1024 }

describe("foreground auto-download", () => {
  test("defaults to off, Wi-Fi only and 1 GB, and saves Unlimited", () => {
    expect(readAutoDownloadPrefs()).toEqual({ ...prefs, enabled: false })
    const unlimited = { ...prefs, wifiOnly: false, capBytes: null }
    writeAutoDownloadPrefs(unlimited)
    expect(readAutoDownloadPrefs()).toEqual(unlimited)
  })

  test("skips cellular when Wi-Fi only is on and skips all transfers when disabled", () => {
    const episodes = [candidate("ready", 1)]
    const empty = new Set<string>()
    expect(pickEpisodesToAutoDownload(episodes, empty, empty, false, prefs)).toEqual([])
    expect(pickEpisodesToAutoDownload(episodes, empty, empty, false, { ...prefs, wifiOnly: false })).toEqual(["ready"])
    expect(pickEpisodesToAutoDownload(episodes, empty, empty, true, { ...prefs, enabled: false })).toEqual([])
  })

  test("selects Ready Inbox episodes newest first and skips downloaded or queued IDs on the next pass", () => {
    const episodes = [
      candidate("old", 1), candidate("new", 3), candidate("middle", 2),
      candidate("archive", 5, { archivedAt: date(6) }),
      candidate("working", 6, { job: { _tag: "Queued" } }),
    ]
    const downloaded = new Set(["middle"])
    const selected = pickEpisodesToAutoDownload(episodes, downloaded, new Set(), true, prefs)
    expect(selected).toEqual(["new", "old"])
    expect(pickEpisodesToAutoDownload(episodes, downloaded, new Set(selected), true, prefs)).toEqual([])
  })
})

describe("storage cap", () => {
  const entries = [
    { episodeId: "new-finished", bytes: 10, finished: true, lastUsedMs: 4 },
    { episodeId: "new-unfinished", bytes: 10, finished: false, lastUsedMs: 2 },
    { episodeId: "old-finished", bytes: 10, finished: true, lastUsedMs: 3 },
    { episodeId: "old-unfinished", bytes: 10, finished: false, lastUsedMs: 1 },
  ]

  test("takes finished episodes first and stops as soon as the cache fits", () => {
    expect(pickEvictionsForCap(entries, 10, null)).toEqual(["old-finished", "new-finished", "old-unfinished"])
    expect(pickEvictionsForCap(entries, 40, null)).toEqual([])
    expect(pickEvictionsForCap(entries, null, null)).toEqual([])
  })

  test("protects the active episode even when it alone exceeds the cap", () => {
    expect(pickEvictionsForCap(entries, 5, "old-finished"))
      .toEqual(["new-finished", "old-unfinished", "new-unfinished"])
  })

  test("selects evictions for 100 entries in under 10 ms", () => {
    const sample = Array.from({ length: 100 }, (_, index) => ({
      episodeId: `episode-${index}`, bytes: 1000, finished: index % 2 === 0, lastUsedMs: 100 - index,
    }))
    const start = performance.now()
    const evictions = pickEvictionsForCap(sample, 50_000, null)
    const elapsedMs = performance.now() - start
    expect(evictions).toHaveLength(50)
    expect(elapsedMs).toBeLessThan(10)
  })
})
