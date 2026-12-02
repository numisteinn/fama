import { MAX_PRONUNCIATION_RULES, UpsertPronunciation } from "@fama/contracts"
import { Effect, Schema } from "effect"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { PronunciationRepo } from "../pronunciation-repo.ts"
import { api, BadRequest, json, noContent, NotFound } from "./kit.ts"

const RuleParams = Schema.Struct({ id: Schema.String })

export const pronunciationRoutes = HttpRouter.addAll([
  HttpRouter.route("GET", "/api/pronunciations", api(({ userId }) =>
    Effect.gen(function* () {
      const rules = yield* (yield* PronunciationRepo).list(userId)
      return json({ rules })
    }),
  )),
  HttpRouter.route("PUT", "/api/pronunciations", api(({ userId }) =>
    Effect.gen(function* () {
      const body = yield* HttpServerRequest.schemaBodyJson(UpsertPronunciation)
      const rule = yield* (yield* PronunciationRepo).upsert(userId, body).pipe(
        Effect.catchTag("PronunciationLimit", () =>
          Effect.fail(new BadRequest({ message: `A User can have at most ${MAX_PRONUNCIATION_RULES} pronunciation rules` })),
        ),
      )
      return json(rule)
    }),
  )),
  HttpRouter.route("DELETE", "/api/pronunciations/:id", api(({ userId }) =>
    Effect.gen(function* () {
      const { id } = yield* HttpRouter.schemaPathParams(RuleParams)
      yield* (yield* PronunciationRepo).remove(userId, id).pipe(
        Effect.catchTag("PronunciationNotFound", () => Effect.fail(new NotFound({ message: "Pronunciation rule not found" }))),
      )
      return noContent
    }),
  )),
])
