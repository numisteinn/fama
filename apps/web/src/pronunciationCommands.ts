import { UpsertPronunciation } from "@fama/contracts"
import { Command, UiSchema } from "@effect/ui"
import { Effect, Schema } from "effect"
import { HttpClient } from "effect/http"
import { Connection } from "~/core/api"
import { deletePronunciation, fetchPronunciations, upsertPronunciation } from "~/core/featureApi"
import { AppMessage } from "~/message"

const PronunciationRequest = UiSchema.TaggedEnum({
  Fetch: {},
  Upsert: { input: UpsertPronunciation },
  Delete: { id: Schema.String },
})

export class RequestPronunciations extends Command.Service<RequestPronunciations>()("app/RequestPronunciations", {
  args: { connection: Connection, generation: Schema.Number, request: PronunciationRequest },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(HttpClient.HttpClient, (client) => ({ connection, generation, request }) =>
      PronunciationRequest.match(request, {
        Fetch: () => Effect.map(fetchPronunciations(connection), ({ rules }) =>
          AppMessage.SucceededFetchPronunciations({ generation, rules })),
        Upsert: ({ input }) => Effect.map(upsertPronunciation(connection, input), (rule) =>
          AppMessage.SucceededUpsertPronunciation({ generation, rule })),
        Delete: ({ id }) => Effect.as(deletePronunciation(connection, id), AppMessage.SucceededDeletePronunciation({ generation, id })),
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.catch((failure) => Effect.succeed(AppMessage.FailedPronunciationRequest({ generation, failure }))),
      )),
  )
}
