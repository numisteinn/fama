import { Bookmark, type BookmarkId, type CreateBookmark, type EpisodeId, type UpdateBookmark, type UserId } from "@fama/contracts"
import { Context, Effect, Layer, Schema } from "effect"
import { Bindings } from "./bindings.ts"
import { type DatabaseError, query } from "./db.ts"

export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", { message: Schema.String }) {}

type ReadError = DatabaseError | Schema.SchemaError
type WriteError = ReadError | NotFound

interface Interface {
  readonly list: (userId: UserId, episodeId?: EpisodeId) => Effect.Effect<ReadonlyArray<Bookmark>, ReadError>
  readonly create: (userId: UserId, episodeId: EpisodeId, input: CreateBookmark) => Effect.Effect<Bookmark, WriteError>
  readonly update: (userId: UserId, id: BookmarkId, input: UpdateBookmark) => Effect.Effect<Bookmark, WriteError>
  readonly remove: (userId: UserId, id: BookmarkId) => Effect.Effect<void, DatabaseError | NotFound>
}

export class BookmarkRepo extends Context.Service<BookmarkRepo, Interface>()("@fama/api/BookmarkRepo") {}

const BookmarkRow = Bookmark.pipe(Schema.encodeKeys({
  episodeId: "episode_id",
  chapterIndex: "chapter_index",
  offsetMs: "offset_ms",
  endOffsetMs: "end_offset_ms",
  createdAt: "created_at",
  updatedAt: "updated_at",
}))
const decodeRow = Schema.decodeUnknownEffect(BookmarkRow)
const decodeRows = Schema.decodeUnknownEffect(Schema.Array(BookmarkRow))
const columns = "id, episode_id, chapter_index, offset_ms, end_offset_ms, quote, note, created_at, updated_at"

export const listEpisodeBookmarksSql =
  `SELECT ${columns} FROM bookmarks WHERE user_id = ? AND episode_id = ?
   ORDER BY chapter_index ASC, offset_ms ASC, created_at ASC`

export const layer = Layer.effect(
  BookmarkRepo,
  Effect.gen(function* () {
    const { DB: db } = yield* Bindings
    const now = Effect.clockWith((clock) => clock.currentTimeMillis)

    const list = Effect.fn("BookmarkRepo.list")(function* (userId: UserId, episodeId?: EpisodeId) {
      const { results } = yield* query("bookmarks.list", () =>
        episodeId === undefined
          ? db.prepare(`SELECT ${columns} FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC`).bind(userId).all()
          : db.prepare(listEpisodeBookmarksSql).bind(userId, episodeId).all(),
      )
      return yield* decodeRows(results)
    })

    const create = Effect.fn("BookmarkRepo.create")(function* (userId: UserId, episodeId: EpisodeId, input: CreateBookmark) {
      const id = crypto.randomUUID()
      const at = new Date(yield* now).toISOString()
      const row = yield* query("bookmarks.create", () => db.prepare(
        `INSERT INTO bookmarks (id, user_id, episode_id, chapter_index, offset_ms, end_offset_ms, quote, note, created_at, updated_at)
         SELECT ?, user_id, id, ?, ?, ?, ?, ?, ?, ? FROM episodes WHERE id = ? AND user_id = ?
         RETURNING ${columns}`,
      ).bind(id, input.chapterIndex, input.offsetMs, input.endOffsetMs ?? null, input.quote, input.note ?? null,
        at, at, episodeId, userId).first())
      if (row === null) return yield* new NotFound({ message: "Episode not found" })
      return yield* decodeRow(row)
    })

    const update = Effect.fn("BookmarkRepo.update")(function* (userId: UserId, id: BookmarkId, input: UpdateBookmark) {
      const at = new Date(yield* now).toISOString()
      const row = yield* query("bookmarks.update", () => db.prepare(
        `UPDATE bookmarks SET note = ?, updated_at = ? WHERE id = ? AND user_id = ? RETURNING ${columns}`,
      ).bind(input.note, at, id, userId).first())
      if (row === null) return yield* new NotFound({ message: "Bookmark not found" })
      return yield* decodeRow(row)
    })

    const remove = Effect.fn("BookmarkRepo.remove")(function* (userId: UserId, id: BookmarkId) {
      const { meta } = yield* query("bookmarks.remove", () =>
        db.prepare("DELETE FROM bookmarks WHERE id = ? AND user_id = ?").bind(id, userId).run(),
      )
      if (meta.changes === 0) return yield* new NotFound({ message: "Bookmark not found" })
    })

    return BookmarkRepo.of({ list, create, update, remove })
  }),
)
