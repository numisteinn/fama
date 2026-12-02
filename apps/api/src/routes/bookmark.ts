import { BookmarkId, CreateBookmark, EpisodeId, UpdateBookmark } from "@fama/contracts"
import { Effect, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { BookmarkRepo } from "../bookmark-repo.ts"
import { api, IdParams, json, noContent } from "./kit.ts"

const ListQuery = Schema.Struct({ episodeId: Schema.optionalKey(EpisodeId) })
const BookmarkParams = Schema.Struct({ id: BookmarkId })

export const bookmarkRoutes = HttpRouter.addAll([
  HttpRouter.route(
    "GET",
    "/api/bookmarks",
    api(({ userId }) =>
      Effect.gen(function* () {
        const { episodeId } = yield* HttpServerRequest.schemaSearchParams(ListQuery)
        return json({ bookmarks: yield* (yield* BookmarkRepo).list(userId, episodeId) })
      }),
    ),
  ),
  HttpRouter.route(
    "POST",
    "/api/episodes/:id/bookmarks",
    api(({ userId }) =>
      Effect.gen(function* () {
        const { id } = yield* HttpRouter.schemaPathParams(IdParams)
        const input = yield* HttpServerRequest.schemaBodyJson(CreateBookmark)
        return json(yield* (yield* BookmarkRepo).create(userId, id, input), 201)
      }),
    ),
  ),
  HttpRouter.route(
    "PATCH",
    "/api/bookmarks/:id",
    api(({ userId }) =>
      Effect.gen(function* () {
        const { id } = yield* HttpRouter.schemaPathParams(BookmarkParams)
        const input = yield* HttpServerRequest.schemaBodyJson(UpdateBookmark)
        return json(yield* (yield* BookmarkRepo).update(userId, id, input))
      }),
    ),
  ),
  HttpRouter.route(
    "DELETE",
    "/api/bookmarks/:id",
    api(({ userId }) =>
      Effect.gen(function* () {
        const { id } = yield* HttpRouter.schemaPathParams(BookmarkParams)
        yield* (yield* BookmarkRepo).remove(userId, id)
        return noContent
      }),
    ),
  ),
])
