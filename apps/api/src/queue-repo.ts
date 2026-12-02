import { EpisodeId, MAX_QUEUE_ITEMS, type Queue, type QueuePlacement, type UserId } from "@fama/contracts"
import { Context, Effect, Layer, Schema } from "effect"
import { Bindings } from "./bindings.ts"
import { type DatabaseError, query } from "./db.ts"
import { EpisodeNotFound } from "./episode-repo.ts"

export class QueueFull extends Schema.TaggedError<QueueFull>()("QueueFull", {}) {}

type QueueWriteError = DatabaseError | EpisodeNotFound | QueueFull

interface Interface {
  readonly get: (userId: UserId) => Effect.Effect<Queue, DatabaseError>
  readonly replace: (userId: UserId, episodeIds: readonly EpisodeId[]) => Effect.Effect<Queue, QueueWriteError>
  readonly add: (userId: UserId, episodeId: EpisodeId, placement: QueuePlacement) => Effect.Effect<Queue, QueueWriteError>
  readonly remove: (userId: UserId, episodeId: EpisodeId) => Effect.Effect<Queue, DatabaseError>
}

export class QueueRepo extends Context.Service<QueueRepo, Interface>()("@fama/api/QueueRepo") {}

type QueueRow = {
  readonly episode_id: string
  readonly added_at: string
}

const toQueue = (rows: readonly QueueRow[]): Queue => ({
  episodeIds: rows.map((row) => EpisodeId.make(row.episode_id)),
  updatedAt: rows.reduce<string | null>(
    (latest, row) => latest === null || row.added_at > latest ? row.added_at : latest,
    null,
  ),
})

const selectQueue = "SELECT episode_id, added_at FROM queue_items WHERE user_id = ?1"
const orderQueue = "ORDER BY position"
const ownsEpisode = "SELECT 1 FROM episodes WHERE user_id = ?1 AND id = ?2"

// Pass the ordered IDs in one bind parameter. json_each gives each ID its array index.
const missingEpisode = `
  SELECT requested.value AS episode_id
  FROM json_each(?1) AS requested
  WHERE NOT EXISTS (SELECT 1 FROM episodes WHERE id = requested.value AND user_id = ?2)
`

export const layer = Layer.effect(
  QueueRepo,
  Effect.gen(function* () {
    const { DB: db } = yield* Bindings
    const now = Effect.clockWith((clock) => clock.currentTimeMillis)
    const read = (userId: UserId) => db.prepare(`${selectQueue} ${orderQueue}`).bind(userId)

    const get = Effect.fn("QueueRepo.get")(function* (userId: UserId) {
      const rows = yield* query("queue.get", () => read(userId).all<QueueRow>())
      return toQueue(rows.results)
    })

    const replace = Effect.fn("QueueRepo.replace")(function* (userId: UserId, requested: readonly EpisodeId[]) {
      const episodeIds = [...new Set(requested)]
      if (episodeIds.length > MAX_QUEUE_ITEMS) return yield* new QueueFull()
      const stamp = new Date(yield* now).toISOString()
      const ids = JSON.stringify(episodeIds)
      // Guard both writes in the transaction so a missing Episode leaves the queue intact.
      const [missing] = yield* query("queue.replace", () =>
        db.batch<Pick<QueueRow, "episode_id">>([
          db.prepare(`${missingEpisode} LIMIT 1`).bind(ids, userId),
          db.prepare(`DELETE FROM queue_items WHERE user_id = ?2 AND NOT EXISTS (${missingEpisode})`).bind(ids, userId),
          db.prepare(`
            INSERT INTO queue_items (user_id, episode_id, position, added_at)
            SELECT ?2, requested.value, requested.key, ?3 FROM json_each(?1) AS requested
            WHERE NOT EXISTS (${missingEpisode})
          `).bind(ids, userId, stamp),
        ]),
      )
      const missingId = missing?.results[0]?.episode_id
      if (missingId !== undefined) return yield* new EpisodeNotFound({ id: missingId })
      return { episodeIds, updatedAt: episodeIds.length === 0 ? null : stamp }
    })

    const add = Effect.fn("QueueRepo.add")(function* (userId: UserId, episodeId: EpisodeId, placement: QueuePlacement) {
      const stamp = new Date(yield* now).toISOString()
      const edge = placement === "next" ? "MIN" : "MAX"
      const step = placement === "next" ? -1 : 1
      // Use a position beyond the current edge. If the Episode is already at that edge, keep its position and stamp.
      const [, listed] = yield* query("queue.add", () =>
        db.batch<QueueRow>([
          db.prepare(`
            INSERT INTO queue_items (user_id, episode_id, position, added_at)
            SELECT ?1, ?2, COALESCE(${edge}(position) + ?3, 0), ?4
            FROM queue_items WHERE user_id = ?1
            HAVING EXISTS (${ownsEpisode})
              AND (COUNT(*) < ?5 OR COUNT(CASE WHEN episode_id = ?2 THEN 1 END) > 0)
            ON CONFLICT (user_id, episode_id) DO UPDATE
              SET position = excluded.position, added_at = excluded.added_at
              WHERE queue_items.position <> excluded.position - ?3
          `).bind(userId, episodeId, step, stamp, MAX_QUEUE_ITEMS),
          db.prepare(`${selectQueue} AND EXISTS (${ownsEpisode}) ${orderQueue}`).bind(userId, episodeId),
        ]),
      )
      const queue = toQueue(listed?.results ?? [])
      // An empty result means the owner check failed. An owned Episode can always be added to an empty queue.
      if (queue.episodeIds.length === 0) return yield* new EpisodeNotFound({ id: episodeId })
      if (queue.episodeIds.includes(episodeId)) return queue
      return yield* new QueueFull()
    })

    const remove = Effect.fn("QueueRepo.remove")(function* (userId: UserId, episodeId: EpisodeId) {
      const [, listed] = yield* query("queue.remove", () =>
        db.batch<QueueRow>([
          db.prepare("DELETE FROM queue_items WHERE user_id = ? AND episode_id = ?").bind(userId, episodeId),
          read(userId),
        ]),
      )
      return toQueue(listed?.results ?? [])
    })

    return QueueRepo.of({ get, replace, add, remove })
  }),
)
