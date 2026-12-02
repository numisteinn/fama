import { AddQueueItem as AddQueueItemInput, EpisodeId, ReplaceQueue as ReplaceQueueInput, type Queue } from "@fama/contracts"
import { Command } from "@effect/ui"
import { Effect, Schema } from "effect"
import { HttpClient } from "effect/http"
import { type ApiFailure, Connection } from "~/core/api"
import { addQueueItem, fetchQueue, removeQueueItem, replaceQueue } from "~/core/featureApi"
import { AppMessage } from "~/message"

const target = { connection: Connection, generation: Schema.Number }

const answer = (
  request: Effect.Effect<Queue, ApiFailure, HttpClient.HttpClient>,
  client: HttpClient.HttpClient,
  generation: number,
) =>
  request.pipe(
    Effect.provideService(HttpClient.HttpClient, client),
    Effect.match({
      onSuccess: (queue) => AppMessage.SucceededQueue({ generation, episodeIds: queue.episodeIds }),
      onFailure: (failure) => AppMessage.FailedQueue({ generation, failure }),
    }),
  )

export class FetchQueue extends Command.Service<FetchQueue>()("app/FetchQueue", {
  args: target,
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation }) => answer(fetchQueue(connection), client, generation)
  }))
}

export class ReplaceQueue extends Command.Service<ReplaceQueue>()("app/ReplaceQueue", {
  args: { ...target, input: ReplaceQueueInput },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, input }) => answer(replaceQueue(connection, input), client, generation)
  }))
}

export class AddQueueItem extends Command.Service<AddQueueItem>()("app/AddQueueItem", {
  args: { ...target, input: AddQueueItemInput },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, input }) => answer(addQueueItem(connection, input), client, generation)
  }))
}

export class RemoveQueueItem extends Command.Service<RemoveQueueItem>()("app/RemoveQueueItem", {
  args: { ...target, episodeId: EpisodeId },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId }) => answer(removeQueueItem(connection, episodeId), client, generation)
  }))
}

export type QueueCommandServices = FetchQueue | ReplaceQueue | AddQueueItem | RemoveQueueItem
export const queueCommandLayers = [FetchQueue.layer, ReplaceQueue.layer, AddQueueItem.layer, RemoveQueueItem.layer] as const
