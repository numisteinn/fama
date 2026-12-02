import { EpisodeId, type Episode } from "@fama/contracts"
import { describe, expect, test, vi } from "vitest"
import { IDLE_STATUS } from "./core"
import type { NativeStatus } from "./native"
import type { SleepTimerMode } from "./sleepTimer"
import { createUpNextRuntime } from "./upNextRuntime"

function ready(id: string): Episode {
  return {
    id: EpisodeId.make(id),
    createdAt: "2026-12-01T10:00:00Z",
    source: { _tag: "Text", title: id, text: id },
    title: id,
    author: null,
    language: null,
    voice: null,
    speed: 1,
    durationMs: 20_000,
    chapters: [{ index: 0, title: id, durationMs: 20_000, url: "/chapter.m4a", timingUrl: null }],
    bookUrl: null,
    coverUrl: null,
    archivedAt: null,
    job: { _tag: "Ready", finishedAt: "2026-12-01T10:01:00Z" },
    progress: null,
  }
}

const a = ready("A")
const b = ready("B")
const c = ready("C")
const playing = { ...IDLE_STATUS, episodeId: a.id, duration: 20, position: 19, playing: true }
const ended = { ...playing, position: 20, playing: false, ended: true }
type Sleep = { mode: SleepTimerMode; stopped: boolean; nowMs: number }
const idleSleep: Sleep = { mode: { _tag: "Off" }, stopped: false, nowMs: 1_000 }

function setup(autoArchiveOnFinish = false, episodeIds = [b.id, c.id], episodes = [a, b, c]) {
  type Actions = Parameters<typeof createUpNextRuntime>[0]
  const actions = {
    stage: vi.fn<Actions["stage"]>(),
    consume: vi.fn<Actions["consume"]>(),
    play: vi.fn<Actions["play"]>(),
    archiveEpisode: vi.fn<Actions["archiveEpisode"]>(),
  }
  const queue = { episodeIds, episodes, autoArchiveOnFinish }
  const runtime = createUpNextRuntime(actions)
  runtime.observe(playing, queue, idleSleep)
  const observe = (status: NativeStatus, sleep: Sleep = idleSleep) => runtime.observe(status, queue, sleep)
  return { actions, queue, runtime, observe }
}

describe("Up Next on iPhone", () => {
  test("stages the first Ready Episode and clears it for End of Chapter", () => {
    const notReady: Episode = { ...b, job: { _tag: "Queued" } }
    const { actions, queue, runtime } = setup(false, [a.id, b.id, c.id], [a, notReady, c])
    runtime.sync(playing, queue, idleSleep)
    expect(actions.stage).toHaveBeenLastCalledWith(c, a.id, null)

    const mode = { _tag: "EndOfChapter", chapterIndex: 0 } satisfies SleepTimerMode
    runtime.sync(playing, queue, { ...idleSleep, mode })
    expect(actions.stage).toHaveBeenLastCalledWith(null, a.id, null)

    runtime.sync(playing, queue, { ...idleSleep, mode: { _tag: "Countdown", endsAtMs: 2_000 } })
    expect(actions.stage).toHaveBeenLastCalledWith(c, a.id, 2_000)
  })

  test("advances once on older native builds and leaves Archive off by default", () => {
    const { actions, observe } = setup()
    observe(ended)
    observe({ ...ended })
    expect(actions.consume.mock.calls).toEqual([[b.id]])
    expect(actions.play.mock.calls).toEqual([[b]])
    expect(actions.archiveEpisode).not.toHaveBeenCalled()
  })

  test("ignores a pause, playback failure, or a wait for another Chapter", () => {
    const { actions, observe } = setup(true)
    observe({ ...playing, playing: false })
    observe({ ...ended, finished: false, error: "Playback failed" })
    observe({ ...ended, finished: false, wantsPlay: true })
    expect(actions.consume).not.toHaveBeenCalled()
    expect(actions.archiveEpisode).not.toHaveBeenCalled()
  })

  test("recognizes native completion after a wait for another Chapter", () => {
    const { actions, observe } = setup(true)
    observe({ ...ended, finished: false, wantsPlay: true })
    observe({ ...ended, finished: true })
    expect(actions.play.mock.calls).toEqual([[b]])
    expect(actions.archiveEpisode.mock.calls).toEqual([[a.id, true]])
  })

  test("pops a native handoff once and archives only the Episode that finished", () => {
    const { actions, observe } = setup(true)
    const handoff = { ...playing, episodeId: b.id, position: 0, handoffFrom: { episodeId: a.id, duration: 20 } }
    observe(handoff)
    observe({ ...handoff, position: 3 })
    expect(actions.consume.mock.calls).toEqual([[b.id]])
    expect(actions.archiveEpisode.mock.calls).toEqual([[a.id, true]])
    expect(actions.play).not.toHaveBeenCalled()
  })

  test("a manual switch to the queued Episode is not a finish", () => {
    const { actions, observe } = setup(true)
    observe({ ...playing, episodeId: b.id, position: 0 })
    expect(actions.consume).not.toHaveBeenCalled()
    expect(actions.archiveEpisode).not.toHaveBeenCalled()
  })

  test("reconciles both finishes if the app wakes after the native successor ended", () => {
    const { actions, observe } = setup(true)
    observe({ ...ended, episodeId: b.id, handoffFrom: { episodeId: a.id, duration: 20 }, finished: true })
    expect(actions.consume.mock.calls).toEqual([[b.id], [c.id]])
    expect(actions.archiveEpisode.mock.calls).toEqual([[a.id, true], [b.id, true]])
    expect(actions.play.mock.calls).toEqual([[c]])
  })

  test.each([
    { mode: { _tag: "EndOfChapter", chapterIndex: 0 }, stopped: false },
    { mode: { _tag: "Off" }, stopped: true },
    { mode: { _tag: "Countdown", endsAtMs: 1_000 }, stopped: false },
  ] satisfies Pick<Sleep, "mode" | "stopped">[])(
    "keeps the queue when the sleep timer stops playback ($mode._tag)",
    (sleep) => {
      const { actions, observe } = setup()
      observe(ended, { ...sleep, nowMs: 1_000 })
      observe({ ...ended })
      expect(actions.play).not.toHaveBeenCalled()
      expect(actions.consume).not.toHaveBeenCalled()
    },
  )

  test("archives a natural finish even when Up Next has no Episode to play", () => {
    const { actions, observe } = setup(true, [])
    observe({ ...ended, finished: true })
    observe({ ...ended, finished: true })
    expect(actions.archiveEpisode.mock.calls).toEqual([[a.id, true]])
    expect(actions.play).not.toHaveBeenCalled()
  })
})
