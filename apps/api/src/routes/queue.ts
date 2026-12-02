import { AddQueueItem, EpisodeId, MAX_QUEUE_ITEMS, ReplaceQueue } from "@fama/contracts"
import { Effect, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { QueueRepo } from "../queue-repo.ts"
import { api, BadRequest, json } from "./kit.ts"

const QueueItemParams = Schema.Struct({ episodeId: EpisodeId })
const queueLimit = () => Effect.fail(new BadRequest({ message: `Up Next holds at most ${MAX_QUEUE_ITEMS} Episodes.` }))

export const queueRoutes = HttpRouter.addAll([
  HttpRouter.route("GET", "/api/queue", api(({ userId }) =>
    Effect.gen(function* () {
      return json(yield* (yield* QueueRepo).get(userId))
    }),
  )),
  HttpRouter.route("PUT", "/api/queue", api(({ userId }) =>
    Effect.gen(function* () {
      const { episodeIds } = yield* HttpServerRequest.schemaBodyJson(ReplaceQueue)
      const queue = yield* (yield* QueueRepo).replace(userId, episodeIds).pipe(Effect.catchTag("QueueFull", queueLimit))
      return json(queue)
    }),
  )),
  HttpRouter.route("POST", "/api/queue/items", api(({ userId }) =>
    Effect.gen(function* () {
      const { episodeId, placement } = yield* HttpServerRequest.schemaBodyJson(AddQueueItem)
      const queue = yield* (yield* QueueRepo).add(userId, episodeId, placement).pipe(Effect.catchTag("QueueFull", queueLimit))
      return json(queue)
    }),
  )),
  HttpRouter.route("DELETE", "/api/queue/items/:episodeId", api(({ userId }) =>
    Effect.gen(function* () {
      const { episodeId } = yield* HttpRouter.schemaPathParams(QueueItemParams)
      return json(yield* (yield* QueueRepo).remove(userId, episodeId))
    }),
  )),
])
