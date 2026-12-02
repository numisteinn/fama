import type { EpisodeId } from "@fama/contracts"
import { StoreSetting } from "~/command"
import { AUTO_ARCHIVE_KEY } from "~/core/flags"
import { QueueOperation, type QueueState, applyQueueOperation, popNextReady, queuedIds, shouldAutoAdvance } from "~/core/queueState"
import { archiveFinishedEpisode } from "~/libraryOrganize"
import type { AppMessage } from "~/message"
import { type AppModel, episodes } from "~/model"
import { playerOf, runPlayer } from "~/playerGlue"
import { Player } from "~/playback/player"
import { AddQueueItem, FetchQueue, RemoveQueueItem, ReplaceQueue } from "~/queueCommands"
import { reconcileWithSleep } from "~/sleepUpdate"
import { type AppCommand, type Step, type StepReturn, combine } from "~/transition"

export const queueDefaults: Pick<AppModel, "queue"> = {
  queue: { episodeIds: [], pending: [], failure: null, isOpen: false },
}

const sendOperation = (model: AppModel, operation: QueueOperation): AppCommand => {
  const target = { connection: model.connection, generation: model.connectionGeneration }
  switch (operation._tag) {
    case "Fetch":
      return FetchQueue.make(target)
    case "Add": {
      const { episodeId, placement } = operation
      return AddQueueItem.make({ ...target, input: { episodeId, placement } })
    }
    case "Remove":
      return RemoveQueueItem.make({ ...target, episodeId: operation.episodeId })
    case "Move":
    case "Clear":
      return ReplaceQueue.make({
        ...target,
        input: { episodeIds: applyQueueOperation(model.queue.episodeIds, operation) },
      })
  }
}

const enqueue = (model: AppModel, operation: QueueOperation): StepReturn => ({
  model: { ...model, queue: { ...model.queue, pending: [...model.queue.pending, operation], failure: null } },
  commands: model.queue.pending.length === 0 ? [sendOperation(model, operation)] : [],
})

export const requestQueue: Step = (model) =>
  model.authAction === "verify" || model.queue.pending.some((operation) => operation._tag === "Fetch")
    ? { model }
    : enqueue(model, QueueOperation.Fetch())

const complete = (model: AppModel, generation: number, result: Pick<QueueState, "episodeIds" | "failure">): StepReturn => {
  if (generation !== model.connectionGeneration || model.queue.pending.length === 0) return { model }
  const pending = model.queue.pending.slice(1)
  const next = { ...model, queue: { ...model.queue, ...result, pending } }
  const following = pending[0]
  return { model: next, commands: following === undefined ? [] : [sendOperation(next, following)] }
}

const playQueued =
  (episodeId: EpisodeId): Step =>
  (model) => {
    const episode = episodes(model).find((item) => item.id === episodeId)
    if (episode === undefined || episode.chapters.length === 0 || model.libraryWrites[episodeId] === "progress") {
      return { model }
    }
    return combine(model, [
      (state) => enqueue(state, QueueOperation.Remove({ episodeId })),
      (state) => state.playback._tag === "Loaded" && state.playback.episodeId === episodeId && Player.wantsPlay(playerOf(state))
        ? { model: state }
        : runPlayer(state, Player.start(episode)),
    ])
  }

export const reconcileQueueAutoAdvance = (before: AppModel, after: AppModel): StepReturn => {
  if (!shouldAutoAdvance(before, after) || after.playback._tag !== "Loaded") return { model: after }
  const finished = after.playback.episodeId
  const next = popNextReady(
    queuedIds(after.queue),
    episodes(after).filter((episode) => after.libraryWrites[episode.id] !== "progress"),
  ).episode
  return combine(after, [
    (model) => model.autoArchiveOnFinish ? archiveFinishedEpisode(model, finished) : { model },
    next === undefined ? (model) => ({ model }) : playQueued(next.id),
    reconcileWithSleep(after),
  ])
}

type QueueTag =
  | "OpenedQueue"
  | "ClosedQueue"
  | "RetriedQueue"
  | "ChangedQueue"
  | "PlayedFromQueue"
  | "SucceededQueue"
  | "FailedQueue"
  | "ToggledAutoArchiveOnFinish"

export const queueHandlers = (model: AppModel) => ({
  OpenedQueue: () => requestQueue({ ...model, queue: { ...model.queue, isOpen: true } }),
  ClosedQueue: () => ({ model: { ...model, queue: { ...model.queue, isOpen: false } } }),
  RetriedQueue: () => requestQueue(model),
  ChangedQueue: ({ operation }) => enqueue(model, operation),
  PlayedFromQueue: ({ episodeId }) => playQueued(episodeId)(model),
  SucceededQueue: ({ generation, episodeIds }) => complete(model, generation, { episodeIds, failure: null }),
  FailedQueue: ({ generation, failure }) =>
    complete(model, generation, { episodeIds: model.queue.episodeIds, failure: failure.message }),
  ToggledAutoArchiveOnFinish: ({ checked }) => ({
    model: { ...model, autoArchiveOnFinish: checked },
    commands: [StoreSetting.make({ key: AUTO_ARCHIVE_KEY, value: checked })],
  }),
}) satisfies { [K in QueueTag]: (message: Extract<AppMessage, { _tag: K }>) => StepReturn }
