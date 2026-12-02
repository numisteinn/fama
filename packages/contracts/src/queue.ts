import { Schema } from "effect"
import { EpisodeId } from "./ids.ts"

export const MAX_QUEUE_ITEMS = 200

export const QueuePlacement = Schema.Literals(["next", "last"])
export type QueuePlacement = typeof QueuePlacement.Type

export const Queue = Schema.Struct({
  episodeIds: Schema.Array(EpisodeId),
  updatedAt: Schema.NullOr(Schema.String),
})
export interface Queue extends Schema.Schema.Type<typeof Queue> {}

export const ReplaceQueue = Schema.Struct({ episodeIds: Schema.Array(EpisodeId) })
export interface ReplaceQueue extends Schema.Schema.Type<typeof ReplaceQueue> {}

export const AddQueueItem = Schema.Struct({ episodeId: EpisodeId, placement: QueuePlacement })
export interface AddQueueItem extends Schema.Schema.Type<typeof AddQueueItem> {}
