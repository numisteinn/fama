import { Command } from "@effect/ui"
import { Effect, Layer, Schema } from "effect"
import { HttpClient } from "effect/http"
import { ApiToken, Connection } from "~/core/api"
import { fetchAuthConfig, logoutClientToken, startEmailAuth, verifyEmailAuth } from "~/core/featureApi"
import { AppMessage } from "~/message"

export class FetchAuthConfig extends Command.Service<FetchAuthConfig>()("auth/FetchConfig", {
  args: { origin: Schema.String, openId: Schema.Number },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ origin, openId }) =>
      fetchAuthConfig(origin).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.orElseSucceed(() => null),
        Effect.map((config) => AppMessage.GotAuthConfig({ origin, openId, config })),
      )
  }))
}

export class SendEmailLink extends Command.Service<SendEmailLink>()("auth/SendEmailLink", {
  args: { origin: Schema.String, generation: Schema.Number, email: Schema.String },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ origin, generation, email }) =>
      startEmailAuth(origin, email).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.as(AppMessage.FinishedEmailLink({ generation, error: null })),
        Effect.catch(({ message }) => Effect.succeed(AppMessage.FinishedEmailLink({ generation, error: message }))),
      )
  }))
}

export class VerifyEmailLink extends Command.Service<VerifyEmailLink>()("auth/VerifyEmailLink", {
  args: { generation: Schema.Number, token: ApiToken },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ generation, token }) =>
      verifyEmailAuth(token).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.map((verified) => AppMessage.FinishedEmailVerify({ generation, token: verified, error: null })),
        Effect.catch(({ status }) => Effect.succeed(AppMessage.FinishedEmailVerify({
          generation,
          token: null,
          error: status === 401 ? "This sign-in link is invalid or has expired." : "Could not open the sign-in link.",
        }))),
      )
  }))
}

export class LogoutClient extends Command.Service<LogoutClient>()("auth/LogoutClient", {
  args: { generation: Schema.Number, connection: Connection },
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    return ({ generation, connection }) =>
      logoutClientToken(connection).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.as(AppMessage.FinishedSignOut({ generation, error: null })),
        Effect.catch(({ status }) => Effect.succeed(AppMessage.FinishedSignOut({
          generation,
          error: status === 401 ? null : "Could not sign out. Try again.",
        }))),
      )
  }))
}

export type AuthCommandServices = FetchAuthConfig | SendEmailLink | VerifyEmailLink | LogoutClient

export const authCommandsLayer = Layer.mergeAll(FetchAuthConfig.layer, SendEmailLink.layer, VerifyEmailLink.layer, LogoutClient.layer)
