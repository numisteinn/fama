import { Cache, Clock, Effect, Exit, Schema } from "effect"
import type { Duration } from "effect"

const APPLE_ISSUER = "https://appleid.apple.com"
const RSA = "RSASSA-PKCS1-v1_5"
const BASE64URL = /^[A-Za-z0-9_-]+$/

const Header = Schema.Struct({ alg: Schema.Literal("RS256"), kid: Schema.String })
const Claims = Schema.Struct({
  iss: Schema.Literal(APPLE_ISSUER),
  aud: Schema.String,
  exp: Schema.Finite,
  sub: Schema.String,
  email: Schema.optionalKey(Schema.String),
  email_verified: Schema.optionalKey(Schema.Union([Schema.Boolean, Schema.String])),
})
const KeySet = Schema.Struct({ keys: Schema.Array(Schema.Unknown) })
const SigningKey = Schema.Struct({
  kid: Schema.String,
  kty: Schema.Literal("RSA"),
  alg: Schema.optionalKey(Schema.Literal("RS256")),
  use: Schema.optionalKey(Schema.Literal("sig")),
  n: Schema.String,
  e: Schema.String,
})

export class AppleKeysUnavailable extends Schema.TaggedError<AppleKeysUnavailable>()("AppleKeysUnavailable", {}) {}

const decodeSegment = (value: string) =>
  Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0))

const parseSegment = (value: string): unknown =>
  JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(decodeSegment(value)))

const parseJwt = (token: string) => {
  if (token.length > 16_384) return null
  const [head, body, sig, ...rest] = token.split(".")
  if (head === undefined || body === undefined || sig === undefined || rest.length > 0) return null
  if (!BASE64URL.test(head) || !BASE64URL.test(body) || !BASE64URL.test(sig)) return null
  try {
    return {
      header: Schema.decodeUnknownSync(Header)(parseSegment(head)),
      claims: Schema.decodeUnknownSync(Claims)(parseSegment(body)),
      signature: decodeSegment(sig),
      signed: new TextEncoder().encode(`${head}.${body}`),
    }
  } catch {
    return null
  }
}

const fetchAppleKeys = async (): Promise<unknown> => {
  const response = await fetch(`${APPLE_ISSUER}/auth/keys`, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error("Apple JWKS request failed")
  }
  return response.json()
}

const loadKeys = async (fetchJwks: () => Promise<unknown>) => {
  const { keys } = Schema.decodeUnknownSync(KeySet)(await fetchJwks())
  const candidates = keys.flatMap((key) => {
    const result = Schema.decodeUnknownOption(SigningKey)(key)
    return result._tag === "Some" ? [result.value] : []
  })
  const pairs = await Promise.all(candidates.map(async ({ kid, kty, n, e }) => {
    const key = await crypto.subtle.importKey("jwk", { kty, n, e }, { name: RSA, hash: "SHA-256" }, false, ["verify"])
    return [kid, key] as const
  }))
  return new Map(pairs)
}

export interface AppleVerifierOptions {
  readonly fetchJwks?: () => Promise<unknown>
  readonly ttl?: Duration.Input
}

/** One cache per API instance. Cache imported public keys and share a pending fetch across sign-ins. */
export const makeAppleVerifier = Effect.fn("AppleJwt.makeVerifier")(function* (options: AppleVerifierOptions = {}) {
  const fetchJwks = options.fetchJwks ?? fetchAppleKeys
  const cache = yield* Cache.makeWith<"apple", Map<string, CryptoKey>, AppleKeysUnavailable>(
    () => Effect.tryPromise({ try: () => loadKeys(fetchJwks), catch: () => new AppleKeysUnavailable() }),
    { capacity: 1, timeToLive: (exit) => Exit.isSuccess(exit) ? options.ttl ?? "1 hour" : 0 },
  )

  return Effect.fn("AppleJwt.verify")(function* (token: string, clientIds: ReadonlyArray<string>) {
    const jwt = parseJwt(token)
    if (jwt === null) return null
    const { claims, header, signature, signed } = jwt
    if (claims.sub.trim() === "" || !clientIds.includes(claims.aud)) return null
    const now = yield* Clock.currentTimeMillis
    if (claims.exp <= now / 1000) return null
    const key = (yield* Cache.get(cache, "apple")).get(header.kid)
    if (key === undefined) return null
    const valid = yield* Effect.tryPromise(() => crypto.subtle.verify(RSA, key, signature, signed)).pipe(
      Effect.orElseSucceed(() => false),
    )
    const verifiedAt = yield* Clock.currentTimeMillis
    if (!valid || claims.exp <= verifiedAt / 1000) return null
    const emailVerified = claims.email_verified === true || claims.email_verified === "true"
    return { subject: claims.sub, email: emailVerified ? claims.email ?? null : null }
  })
})

export type AppleVerifier = Effect.Success<ReturnType<typeof makeAppleVerifier>>
