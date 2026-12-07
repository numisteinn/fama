import { Command, Component } from "@effect/ui"
import { Duration, Effect, Layer, Redacted, Schema } from "effect"
import { HttpClient } from "effect/http"
import { Connection } from "~/core/api"
import { fetchFeed, rotateFeed } from "~/core/featureApi"
import { FeedQuery } from "~/core/queries"
import { AppMessage } from "~/message"
import { FILE_INPUT_ID } from "~/ui/refs"

const RESET_COPIED_MS = 1500

export class FetchFeed extends Command.Service<FetchFeed>()("app/FetchFeed", {
  args: { connection: Connection, generation: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation }) =>
      fetchFeed(connection).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: ({ url }) => AppMessage.SucceededFetchFeed({ generation, url: Redacted.make(url) }),
          onFailure: (failure) => AppMessage.FailedFetchFeed({ generation, failure }),
        }),
      )
  }))
}

export class RotateFeed extends Command.Service<RotateFeed>()("app/RotateFeed", {
  args: { connection: Connection, generation: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ connection, generation }) =>
      rotateFeed(connection).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.match({
          onSuccess: ({ url }) => AppMessage.SucceededRotateFeed({ generation, url: Redacted.make(url) }),
          onFailure: (failure) => AppMessage.FailedRotateFeed({ generation, failure }),
        }),
      )
  }))
}

/** Copies the Feed URL or the connect link, so its token rests only in the clipboard. */
export const CopyFeedText = Command.make(
  "feed/CopyText",
  { args: { target: Schema.Literals(["feed", "connect"]), text: Schema.Redacted(Schema.String) } },
  ({ target, text }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(Redacted.value(text))).pipe(
      Effect.as(AppMessage.SucceededCopyFeedText({ target })),
      Effect.catch(() => Effect.succeed(AppMessage.FailedCopyFeedText())),
    ),
)

export const WaitBeforeResetFeedCopied = Command.make(
  "feed/WaitBeforeResetCopied",
  { args: { target: Schema.Literals(["feed", "connect"]) }, mode: "switch" },
  ({ target }) =>
    Effect.sleep(Duration.millis(RESET_COPIED_MS)).pipe(
      Effect.as(AppMessage.CompletedResetFeedCopied({ target })),
    ),
)

/** A rotated Feed token closes every old feed and media URL. */
export const InvalidateFeedQuery = Command.make("feed/InvalidateQuery", { args: {} }, () =>
  FeedQuery.invalidate().pipe(Effect.as(Component.noop)),
)

/** Opens the browser's file picker from the Home hero, inside the click that asked for it. */
export const OpenFilePicker = Command.make("app/OpenFilePicker", { args: {} }, () =>
  Effect.sync(() => {
    document.getElementById(FILE_INPUT_ID)?.click()
    return Component.noop
  }),
)

export type FeedCommandServices = FetchFeed | RotateFeed

export const feedCommandsLayer = Layer.mergeAll(FetchFeed.layer, RotateFeed.layer)
