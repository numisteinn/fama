import {
  ClaimPronunciation,
  type EpisodeId,
  MAX_PRONUNCIATION_RULES,
  PronunciationRule,
  type UpsertPronunciation,
  type UserId,
} from "@fama/contracts"
import { Context, Effect, Layer, Schema } from "effect"
import { Bindings } from "./bindings.ts"
import { type DatabaseError, query } from "./db.ts"

export class PronunciationLimit extends Schema.TaggedError<PronunciationLimit>()("PronunciationLimit", {}) {}
export class PronunciationNotFound extends Schema.TaggedError<PronunciationNotFound>()("PronunciationNotFound", {}) {}

const claimColumns = "term, spoken, language, case_sensitive AS caseSensitive"
const ruleColumns = `id, ${claimColumns}, created_at AS createdAt, updated_at AS updatedAt`
const ruleOrder = "ORDER BY term COLLATE NOCASE ASC, id ASC"

// SQLite stores booleans as integers. Decode the rest of each row with the HTTP contract.
const fromRow = (row: Record<string, unknown>) => ({ ...row, caseSensitive: row.caseSensitive === 1 })

type Failure = DatabaseError | Schema.SchemaError

export interface Interface {
  readonly list: (userId: UserId) => Effect.Effect<ReadonlyArray<PronunciationRule>, Failure>
  readonly forEpisode: (episodeId: EpisodeId) => Effect.Effect<ReadonlyArray<ClaimPronunciation>, Failure>
  readonly upsert: (userId: UserId, input: UpsertPronunciation) => Effect.Effect<PronunciationRule, Failure | PronunciationLimit>
  readonly remove: (userId: UserId, id: string) => Effect.Effect<void, DatabaseError | PronunciationNotFound>
}

export class PronunciationRepo extends Context.Service<PronunciationRepo, Interface>()("@fama/api/PronunciationRepo") {}

export const layer = Layer.effect(
  PronunciationRepo,
  Effect.gen(function* () {
    const { DB: db } = yield* Bindings
    const now = Effect.clockWith((clock) => clock.currentTimeMillis)

    const list = Effect.fn("PronunciationRepo.list")(function* (userId: UserId) {
      const { results } = yield* query("pronunciations.list", () =>
        db.prepare(`SELECT ${ruleColumns} FROM pronunciations WHERE user_id = ? ${ruleOrder}`).bind(userId).all(),
      )
      return yield* Schema.decodeUnknownEffect(Schema.Array(PronunciationRule))(results.map(fromRow))
    })

    const forEpisode = Effect.fn("PronunciationRepo.forEpisode")(function* (episodeId: EpisodeId) {
      const { results } = yield* query("pronunciations.forEpisode", () =>
        db.prepare(
          `SELECT p.term, p.spoken, p.language, p.case_sensitive AS caseSensitive
           FROM pronunciations p JOIN episodes e ON e.user_id = p.user_id
           WHERE e.id = ? ORDER BY p.term COLLATE NOCASE ASC, p.id ASC`,
        ).bind(episodeId).all(),
      )
      return yield* Schema.decodeUnknownEffect(Schema.Array(ClaimPronunciation))(results.map(fromRow))
    })

    const upsert = Effect.fn("PronunciationRepo.upsert")(function* (userId: UserId, input: UpsertPronunciation) {
      const timestamp = new Date(yield* now).toISOString()
      const id = crypto.randomUUID()
      // The cap and write share one statement, so concurrent inserts cannot both take the last slot.
      const { results } = yield* query("pronunciations.upsert", () =>
        db.prepare(
          `INSERT INTO pronunciations (id, user_id, term, spoken, language, case_sensitive, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
           WHERE EXISTS (SELECT 1 FROM pronunciations WHERE user_id = ?2 AND term = ?3
                         AND COALESCE(language, '') = COALESCE(?5, ''))
             OR (SELECT COUNT(*) FROM pronunciations WHERE user_id = ?2) < ?8
           ON CONFLICT (user_id, term, COALESCE(language, '')) DO UPDATE SET
             spoken = excluded.spoken,
             case_sensitive = excluded.case_sensitive,
             updated_at = CASE WHEN spoken = excluded.spoken AND case_sensitive = excluded.case_sensitive
                               THEN updated_at ELSE excluded.updated_at END
           RETURNING ${ruleColumns}`,
        ).bind(
          id, userId, input.term, input.spoken, input.language ?? null, input.caseSensitive === true ? 1 : 0,
          timestamp, MAX_PRONUNCIATION_RULES,
        ).all(),
      )
      const row = results[0]
      if (row === undefined) return yield* new PronunciationLimit()
      return yield* Schema.decodeUnknownEffect(PronunciationRule)(fromRow(row))
    })

    const remove = Effect.fn("PronunciationRepo.remove")(function* (userId: UserId, id: string) {
      const { meta } = yield* query("pronunciations.remove", () =>
        db.prepare("DELETE FROM pronunciations WHERE user_id = ? AND id = ?").bind(userId, id).run(),
      )
      if (meta.changes === 0) return yield* new PronunciationNotFound()
    })

    return PronunciationRepo.of({ list, forEpisode, upsert, remove })
  }),
)
