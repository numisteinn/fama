import { EpisodeId, MAX_QUEUE_ITEMS, QueuePlacement, type Episode } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import { Schema } from "effect"

type QueueIds = ReadonlyArray<EpisodeId>

export const QueueOperation = UiSchema.TaggedEnum({
  Fetch: {},
  Add: { episodeId: EpisodeId, placement: QueuePlacement },
  Move: { episodeId: EpisodeId, direction: Schema.Literals([-1, 1]) },
  Remove: { episodeId: EpisodeId },
  Clear: {},
})
export type QueueOperation = typeof QueueOperation.Type

export const QueueState = Schema.Struct({
  episodeIds: Schema.Array(EpisodeId),
  pending: Schema.Array(QueueOperation),
  failure: Schema.NullOr(Schema.String),
  isOpen: Schema.Boolean,
})
export type QueueState = typeof QueueState.Type

export const remove = (ids: QueueIds, id: EpisodeId): QueueIds => ids.filter((queued) => queued !== id)

export const upsert = (ids: QueueIds, id: EpisodeId, placement: QueuePlacement): QueueIds => {
  if (ids.length >= MAX_QUEUE_ITEMS && !ids.includes(id)) return ids
  const rest = remove(ids, id)
  return placement === "next" ? [id, ...rest] : [...rest, id]
}

export const moveIndex = (ids: QueueIds, from: number, to: number): QueueIds => {
  const id = ids[from]
  if (id === undefined || ids[to] === undefined || from === to) return ids
  const moved = [...ids]
  moved.splice(from, 1)
  moved.splice(to, 0, id)
  return moved
}

export const applyQueueOperation = (ids: QueueIds, operation: QueueOperation): QueueIds =>
  QueueOperation.match(operation, {
    Fetch: () => ids,
    Add: ({ episodeId, placement }) => upsert(ids, episodeId, placement),
    Move: ({ episodeId, direction }) => {
      const index = ids.indexOf(episodeId)
      return moveIndex(ids, index, index + direction)
    },
    Remove: ({ episodeId }) => remove(ids, episodeId),
    Clear: () => [],
  })

/** The last server order with the user's outstanding actions applied in order. */
export const queuedIds = ({ episodeIds, pending }: QueueState): QueueIds =>
  pending.reduce(applyQueueOperation, episodeIds)

/** Leave entries without playable audio in Up Next so they can be played when audio arrives. */
export const popNextReady = (ids: QueueIds, episodes: ReadonlyArray<Episode>) => {
  const playable = new Map(episodes.filter((episode) => episode.chapters.length > 0).map((episode) => [episode.id, episode]))
  const episode = ids.map((id) => playable.get(id)).find((item) => item !== undefined)
  return { episode, remainingIds: episode === undefined ? ids : remove(ids, episode.id) }
}

type FinishState = { readonly naturalFinishes: number; readonly sleep: { readonly _tag: string } }

export const shouldAutoAdvance = (before: FinishState, after: FinishState): boolean =>
  after.naturalFinishes > before.naturalFinishes && before.sleep._tag !== "EndOfChapter"
