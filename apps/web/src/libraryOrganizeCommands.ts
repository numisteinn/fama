import { Episode, EpisodeId, UpdateEpisode as UpdateEpisodeInput } from "@fama/contracts"
import { Command, Component } from "@effect/ui"
import { HtmlCommand } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { Connection, episodePath, putProgress, sendJson } from "~/core/api"
import { LibraryWrite } from "~/core/libraryOrganizeState"
import { AppMessage } from "~/message"
import { LibraryTitleRef } from "~/ui/refs"

export const focusLibraryTitle = () => HtmlCommand.focus(LibraryTitleRef, () => Component.noop)

const encodeUpdate = Schema.encodeSync(UpdateEpisodeInput)
const target = { connection: Connection, generation: Schema.Number, episodeId: EpisodeId }

export class UpdateEpisode extends Command.Service<UpdateEpisode>()("app/UpdateEpisode", {
  args: { ...target, input: UpdateEpisodeInput },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId, input }) =>
      sendJson(Episode, connection, "PATCH", episodePath(episodeId), {
        withBody: (request) => HttpClientRequest.bodyJsonUnsafe(request, encodeUpdate(input)),
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: (episode) => LibraryWrite.Updated({ episode, input }),
          onFailure: (failure) => LibraryWrite.Failed({ episodeId, failure }),
        }),
        Effect.map((result) => AppMessage.LibraryWriteCompleted({ generation, result })),
      )
  }))
}

export class SetEpisodeProgress extends Command.Service<SetEpisodeProgress>()("app/SetEpisodeProgress", {
  args: { ...target, positionMs: Schema.Number, afterMs: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation, episodeId, positionMs, afterMs }) =>
      Effect.gen(function* () {
        const now = yield* Effect.clockWith((clock) => clock.currentTimeMillis)
        const updatedAt = new Date(Math.max(now, afterMs + 1)).toISOString()
        return yield* putProgress(connection, episodeId, { positionMs, updatedAt })
      }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: (progress) => LibraryWrite.Marked({ episodeId, progress, positionMs }),
          onFailure: (failure) => LibraryWrite.Failed({ episodeId, failure }),
        }),
        Effect.map((result) => AppMessage.LibraryWriteCompleted({ generation, result })),
      )
  }))
}
