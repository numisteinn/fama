import type { Episode } from "@fama/contracts"
import { test, expect } from "vitest"
import { apiToken } from "~/core/api"
import { AUTO_ARCHIVE_KEY } from "~/core/flags"
import { StoreSetting } from "~/command"
import { QueueOperation, applyQueueOperation, moveIndex, popNextReady, queuedIds, remove, shouldAutoAdvance, upsert } from "~/core/queueState"
import { baseModel, connection, harbourDays, queuedArticle, withEpisodes, withPlayback } from "~/fixture"
import { UpdateEpisode } from "~/libraryOrganizeCommands"
import { AppMessage } from "~/message"
import { Playback } from "~/playback/model"
import { SleepTimer } from "~/playback/sleepTimer"
import { AddQueueItem, FetchQueue, RemoveQueueItem, ReplaceQueue } from "~/queueCommands"
import { updateApp } from "~/update"

const first = harbourDays.id
const second = queuedArticle.id
const readyArticle: Episode = { ...harbourDays, id: second }
const library = [harbourDays, readyArticle]

test("add moves an existing ID and reorder clamps at the ends", () => {
  expect(upsert([first, second], second, "next")).toEqual([second, first])
  expect(upsert([first, second], first, "last")).toEqual([second, first])
  expect(applyQueueOperation([first, second], QueueOperation.Move({ episodeId: first, direction: 1 }))).toEqual([second, first])
  expect(applyQueueOperation([first, second], QueueOperation.Move({ episodeId: second, direction: -1 }))).toEqual([second, first])
  expect(moveIndex([first, second], 1, 2)).toEqual([first, second])
  expect(moveIndex([first, second], -1, 0)).toEqual([first, second])
  expect(remove([first, second], first)).toEqual([second])
})

test("pop chooses the first playable Episode and leaves unavailable entries", () => {
  expect(popNextReady([second, first], [harbourDays, queuedArticle])).toEqual({
    episode: harbourDays,
    remainingIds: [second],
  })
  expect(popNextReady([second], [])).toEqual({ episode: undefined, remainingIds: [second] })
})

const playing = (episode: Episode = harbourDays) => {
  const model = baseModel()
  return withPlayback(withEpisodes({
    ...model,
    queue: { ...model.queue, episodeIds: [second], pending: [] },
    autoArchiveOnFinish: true,
  }, [episode, readyArticle]), Playback.Loaded({
    episodeId: first,
    chapter: 1,
    offsetMs: 19_000,
    url: "/media/t/episodes/harbour-days/chapters/001.m4a",
    isPlaying: true,
    isWaiting: false,
  }))
}

const updatesQueue = (commands: ReturnType<typeof updateApp>["commands"]) =>
  commands.some((command) => command.name === RemoveQueueItem.key || command.name === UpdateEpisode.key)

test("natural completion consumes the next Episode and archives the finished Episode once", () => {
  const before = playing()
  const endTime = updateApp(before, AppMessage.UpdatedAudioTime({ offsetMs: 19_700, atMs: 1 })).model
  const ended = updateApp(endTime, AppMessage.EndedChapter())
  expect(shouldAutoAdvance(endTime, ended.model)).toBe(true)
  expect(queuedIds(ended.model.queue)).toEqual([])
  expect(ended.commands).toContainEqual(expect.objectContaining({
    name: UpdateEpisode.key, args: { connection, episodeId: first, generation: 0, input: { archived: true } },
  }))
  expect(ended.commands).toContainEqual(expect.objectContaining({
    name: RemoveQueueItem.key, args: { connection, episodeId: second, generation: 0 },
  }))
  const switched = updateApp(ended.model, AppMessage.GotStoredProgress({
    episodeId: second, intent: ended.model.playIntents, stored: { _tag: "NotSaved" },
  }))
  expect(switched.model.playback).toMatchObject({ episodeId: second, isPlaying: true })
  expect(updatesQueue(switched.commands)).toBe(false)
  expect(updatesQueue(updateApp(ended.model, AppMessage.EndedChapter()).commands)).toBe(false)
})

test("an ended Chapter can wait for the final Job status before advancing", () => {
  const before = playing({ ...harbourDays, job: { _tag: "Queued" } })
  const waiting = updateApp(before, AppMessage.EndedChapter())
  expect(waiting.model.playback).toMatchObject({ isWaiting: true })
  expect(updatesQueue(waiting.commands)).toBe(false)
  const ready = updateApp(waiting.model, AppMessage.SucceededFetchEpisodes({ generation: 0, request: 2, episodes: library }))
  expect(shouldAutoAdvance(waiting.model, ready.model)).toBe(true)
  expect(queuedIds(ready.model.queue)).toEqual([])
})

test.each([
  ["End of chapter", AppMessage.EndedChapter(), SleepTimer.EndOfChapter()],
  ["manual pause", AppMessage.ClickedPlayPause(), SleepTimer.Off()],
  ["seek to the end", AppMessage.CommittedScrub({ value: "47000" }), SleepTimer.Off()],
])("%s preserves Up Next", (_, message, sleep) => {
  const before = { ...playing(), sleep }
  const after = updateApp(before, message)
  expect(shouldAutoAdvance(before, after.model)).toBe(false)
  expect(queuedIds(after.model.queue)).toEqual([second])
  expect(updatesQueue(after.commands)).toBe(false)
  expect(updatesQueue(updateApp(after.model, AppMessage.EndedChapter()).commands)).toBe(false)
})

test("auto-archive is off by default and the setting persists through a storage command", () => {
  const model = baseModel()
  expect(model.autoArchiveOnFinish).toBe(false)
  const toggle = updateApp(model, AppMessage.ToggledAutoArchiveOnFinish({ checked: true }))
  expect(toggle.model.autoArchiveOnFinish).toBe(true)
  expect(toggle.commands).toMatchObject([
    { name: StoreSetting.make({ key: AUTO_ARCHIVE_KEY, value: true }).name, args: { key: AUTO_ARCHIVE_KEY, value: true } },
  ])
  const ended = updateApp({ ...playing(), autoArchiveOnFinish: model.autoArchiveOnFinish }, AppMessage.EndedChapter())
  expect(ended.commands.some((command) => command.name === UpdateEpisode.key)).toBe(false)
})

test("queue responses rebase later actions and writes go out one at a time", () => {
  const initial = baseModel()
  const added = updateApp(initial, AppMessage.ChangedQueue({
    operation: QueueOperation.Add({ episodeId: second, placement: "next" }),
  }))
  expect(queuedIds(added.model.queue)).toEqual([second])
  expect(added.commands).toEqual([])

  const loaded = updateApp(added.model, AppMessage.SucceededQueue({ generation: 0, episodeIds: [first] }))
  expect(queuedIds(loaded.model.queue)).toEqual([second, first])
  expect(loaded.commands).toMatchObject([
    { name: AddQueueItem.key, args: { connection, generation: 0, input: { episodeId: second, placement: "next" } } },
  ])

  const moved = updateApp(loaded.model, AppMessage.ChangedQueue({
    operation: QueueOperation.Move({ episodeId: first, direction: -1 }),
  }))
  expect(queuedIds(moved.model.queue)).toEqual([first, second])
  expect(moved.commands).toEqual([])
  const persisted = updateApp(moved.model, AppMessage.SucceededQueue({ generation: 0, episodeIds: [second, first] }))
  expect(persisted.commands).toMatchObject([
    { name: ReplaceQueue.key, args: { connection, generation: 0, input: { episodeIds: [first, second] } } },
  ])

  const failed = updateApp(persisted.model, AppMessage.FailedQueue({ generation: 0, failure: { status: 500, message: "Try again" } }))
  expect(queuedIds(failed.model.queue)).toEqual([second, first])
  expect(failed.model.queue.failure).toBe("Try again")
})

test("a connection change clears Up Next and ignores stale responses", () => {
  const model = playing()
  const nextConnection = { ...connection, token: apiToken("other") }
  const changed = updateApp(model, AppMessage.SavedSettings({ connection: nextConnection }))
  expect(queuedIds(changed.model.queue)).toEqual([])
  expect(changed.commands.find((command) => command.name === FetchQueue.key)).toMatchObject({
    args: { connection: nextConnection, generation: 1 },
  })
  const stale = updateApp(changed.model, AppMessage.SucceededQueue({ generation: 0, episodeIds: [second] }))
  expect(stale.model.queue).toEqual(changed.model.queue)
})
