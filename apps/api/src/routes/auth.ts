import { AppleAuthRequest, type AuthConfig, type AuthSession, EmailAuthStart, EmailAuthVerify } from "@fama/contracts"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { type AppleVerifier, makeAppleVerifier } from "../apple-jwt.ts"
import { Unauthorized } from "../auth.ts"
import { emailEnabled, loginUrl, sendLoginEmail, validEmail } from "../auth-email.ts"
import { Bindings } from "../bindings.ts"
import { IdentityRepo } from "../identity-repo.ts"
import { randomToken, sha256Hex } from "../secrets.ts"
import { api, BadRequest, handle, json, noContent, webRequest } from "./kit.ts"

const LOGIN_LINK_MS = 15 * 60 * 1000
const NO_STORE = { "cache-control": "no-store" }
const disabled = json({ error: "NotFound", message: "Not found" }, 404)
const sessionJson = (session: AuthSession) => HttpServerResponse.jsonUnsafe(session, { headers: NO_STORE })
const appleClientIds = (env: Partial<Pick<Env, "APPLE_CLIENT_IDS">>) =>
  (env.APPLE_CLIENT_IDS ?? "").split(",").map((id) => id.trim()).filter((id) => id !== "")

const config = Effect.gen(function* () {
  const env = yield* Bindings
  return json({ email: emailEnabled(env), apple: appleClientIds(env).length > 0 } satisfies AuthConfig)
})

const startEmail = Effect.gen(function* () {
  const env = yield* Bindings
  if (!emailEnabled(env)) return disabled
  const body = yield* HttpServerRequest.schemaBodyJson(EmailAuthStart)
  const email = body.email.trim().toLowerCase()
  if (!validEmail(email)) return yield* new BadRequest({ message: "Invalid email address" })
  const token = randomToken()
  const link = loginUrl((yield* webRequest).url, body.redirectBase, token)
  if (link === null) return yield* new BadRequest({ message: "Invalid sign-in link address" })
  const hash = yield* Effect.promise(() => sha256Hex(token))
  yield* (yield* IdentityRepo).createLoginLink(email, hash, new Date(Date.now() + LOGIN_LINK_MS).toISOString())
  if (env.AUTH_EMAIL_MODE === "dev") {
    yield* Effect.logInfo("Dev sign-in link created")
    return HttpServerResponse.empty({ status: 202, headers: { ...NO_STORE, "x-fama-dev-login-token": token } })
  }
  yield* sendLoginEmail(env, email, link)
  return HttpServerResponse.empty({ status: 202, headers: NO_STORE })
})

const verifyEmail = Effect.gen(function* () {
  if (!emailEnabled(yield* Bindings)) return disabled
  const { token } = yield* HttpServerRequest.schemaBodyJson(EmailAuthVerify)
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return yield* new Unauthorized()
  const hash = yield* Effect.promise(() => sha256Hex(token))
  const repo = yield* IdentityRepo
  const email = yield* repo.consumeLoginLink(hash, new Date().toISOString())
  if (email === null) return yield* new Unauthorized()
  return sessionJson(yield* repo.findOrCreateUserForIdentity("email", email, email))
})

const signInWithApple = (verifyApple: AppleVerifier) => Effect.gen(function* () {
  const clientIds = appleClientIds(yield* Bindings)
  if (clientIds.length === 0) return disabled
  const { identityToken } = yield* HttpServerRequest.schemaBodyJson(AppleAuthRequest)
  const identity = yield* verifyApple(identityToken, clientIds)
  if (identity === null) return yield* new Unauthorized()
  return sessionJson(yield* (yield* IdentityRepo).findOrCreateUserForIdentity("apple", identity.subject, identity.email))
})

export const authRoutes = Layer.unwrap(Effect.gen(function* () {
  const verifyApple = yield* makeAppleVerifier()
  return HttpRouter.addAll([
    HttpRouter.route("GET", "/api/auth/config", config),
    HttpRouter.route("POST", "/api/auth/email/start", handle(startEmail)),
    HttpRouter.route("POST", "/api/auth/email/verify", handle(verifyEmail)),
    HttpRouter.route("POST", "/api/auth/apple", handle(signInWithApple(verifyApple))),
    HttpRouter.route("POST", "/api/auth/logout", api(({ tokenHash }) => Effect.gen(function* () {
      yield* (yield* IdentityRepo).revokeClientToken(tokenHash)
      return noContent
    }))),
  ])
}))
