import { AuthConfig, AuthSession } from "@fama/contracts"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { makeAppleVerifier } from "../apple-jwt.ts"
import { randomToken, sha256Hex } from "../secrets.ts"
import { readJson, startApp } from "../test-app.ts"

const issuer = "https://appleid.apple.com"
const clientId = "dev.fama.app"
const startPath = "/api/auth/email/start"
const verifyPath = "/api/auth/email/verify"
const applePath = "/api/auth/apple"
const logout = "/api/auth/logout"
const debugHeader = "x-fama-dev-login-token"
const email = "listener@example.com"
const fetchNetwork = globalThis.fetch
const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
let app: Awaited<ReturnType<typeof startApp>>
let appleKey: CryptoKey
let jwks: { keys: ReadonlyArray<JsonWebKey & { kid: string }> }

beforeAll(async () => {
  const keys = await crypto.subtle.generateKey({
    ...rsa, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]),
  }, true, ["sign", "verify"])
  if (!("privateKey" in keys)) throw new Error("Expected an RSA key pair")
  appleKey = keys.privateKey
  const publicJwk = await crypto.subtle.exportKey("jwk", keys.publicKey)
  if (!("kty" in publicJwk)) throw new Error("Expected a JWK")
  jwks = { keys: [{ ...publicJwk, kid: "test-rsa" }] }
  app = await startApp()
  return () => app.dispose()
})

beforeEach(async () => {
  Object.assign(app.env, { AUTH_EMAIL_MODE: "", AUTH_EMAIL_FROM: "", AUTH_EMAIL_API_URL: "", APPLE_CLIENT_IDS: "" })
  Reflect.deleteProperty(app.env, "AUTH_EMAIL_API_KEY")
  await app.reset()
})
afterEach(() => vi.unstubAllGlobals())

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")

const jwt = async (claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}) => {
  const encode = (object: Record<string, unknown>) => base64Url(new TextEncoder().encode(JSON.stringify(object)))
  const head = encode({ alg: "RS256", kid: "test-rsa", ...header })
  const body = encode({ iss: issuer, aud: clientId, exp: Math.floor(Date.now() / 1000) + 60, sub: "apple-user", ...claims })
  const signed = `${head}.${body}`
  const signature = await crypto.subtle.sign(rsa, appleKey, new TextEncoder().encode(signed))
  return `${signed}.${base64Url(new Uint8Array(signature))}`
}

const post = (path: string, json: unknown) => app.request(null, "POST", path, { json })
const readConfig = () => app.request(null, "GET", "/api/auth/config").then((response) => readJson(AuthConfig, response))
const verify = (token: string) => post(verifyPath, { token })

const issueLink = async (address = email) => {
  const response = await post(startPath, { email: address })
  const token = response.headers.get(debugHeader)
  if (response.status !== 202 || token === null) throw new Error("Expected a dev sign-in link")
  return token
}

it("keeps DIY sign-in routes disabled before reading bodies", async () => {
  expect(await readConfig()).toEqual({ email: false, apple: false })
  for (const path of [startPath, verifyPath, applePath]) {
    expect((await app.request(null, "POST", path, { body: "invalid JSON" })).status).toBe(404)
  }
  expect((await app.request(null, "POST", logout)).status).toBe(401)
  expect((await app.alice("GET", "/api/me")).status).toBe(200)
})

it("rejects bad email addresses and untrusted sign-in link destinations", async () => {
  app.env.AUTH_EMAIL_MODE = "dev"
  expect(await readConfig()).toEqual({ email: true, apple: false })
  expect((await post(startPath, { email: "x@example.com, y@example.com" })).status).toBe(400)
  for (const redirectBase of ["https://other.example/auth", "fama://other", "blob:https://fama.test/id"]) {
    expect((await post(startPath, { email, redirectBase })).status).toBe(400)
  }
  expect(await app.env.DB.prepare("SELECT hash FROM login_links").first()).toBeNull()
})

it("stores a hash, expires links after 15 minutes, and permits only one concurrent use", async () => {
  app.env.AUTH_EMAIL_MODE = "dev"
  const token = await issueLink("  Listener@Example.COM ")
  const row = await app.env.DB.prepare("SELECT * FROM login_links").first<{
    hash: string; email: string; expires_at: string; created_at: string; used_at: string | null
  }>()
  expect(row).toMatchObject({ hash: await sha256Hex(token), email, used_at: null })
  if (row === null) throw new Error("Expected a stored sign-in link")
  expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBeCloseTo(15 * 60 * 1000, -3)

  const responses = await Promise.all([verify(token), verify(token)])
  expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([200, 401])
  expect((await verify(token)).status).toBe(401)
  expect((await verify(randomToken())).status).toBe(401)

  const expired = await issueLink()
  await app.env.DB.prepare("UPDATE login_links SET expires_at = ? WHERE hash = ?")
    .bind(new Date(0).toISOString(), await sha256Hex(expired)).run()
  expect((await verify(expired)).status).toBe(401)
  expect(await app.env.DB.prepare("SELECT used_at FROM login_links WHERE email = ? AND expires_at = ?")
    .bind(email, new Date(0).toISOString()).first()).toEqual({ used_at: null })
})

it("uses one User for concurrent sign-ins and revokes only the calling Client token", async () => {
  app.env.AUTH_EMAIL_MODE = "dev"
  const links = await Promise.all([issueLink(), issueLink("Listener@Example.COM")])
  const sessions = await Promise.all(links.map(async (token) => {
    const response = await verify(token)
    if (response.status !== 200) throw new Error(`Expected sign-in, got ${response.status}`)
    return readJson(AuthSession, response)
  }))
  const [first, second] = sessions
  if (first === undefined || second === undefined) throw new Error("Expected two sessions")
  expect(first.userId).toBe(second.userId)
  expect(first.token).not.toBe(second.token)
  expect(await app.env.DB.prepare("SELECT count(*) AS count FROM users").first()).toEqual({ count: 3 })
  expect((await app.request(first.token, "GET", "/api/me")).status).toBe(200)
  expect((await app.request(first.token, "POST", logout)).status).toBe(204)
  expect((await app.request(first.token, "GET", "/api/me")).status).toBe(401)
  expect((await app.request(second.token, "GET", "/api/me")).status).toBe(200)
  expect((await app.alice("GET", "/api/me")).status).toBe(200)
})

it("sends a provider email without exposing the link token in the response", async () => {
  const provider = "https://mail.example/send"
  Object.assign(app.env, {
    AUTH_EMAIL_FROM: "fama@example.com",
    AUTH_EMAIL_API_KEY: "test-secret",
    AUTH_EMAIL_API_URL: provider,
  })
  const sent: Request[] = []
  const delivery = vi.fn<typeof fetch>(async (input, init) => {
    if (input !== provider) return fetchNetwork(input, init)
    sent.push(new Request(provider, init))
    return Response.json({ id: "email-id" })
  })
  vi.stubGlobal("fetch", delivery)
  expect(await readConfig()).toEqual({ email: true, apple: false })

  const response = await post(startPath, { email, redirectBase: "fama://auth" })
  expect(response.status).toBe(202)
  expect(response.headers.has(debugHeader)).toBe(false)
  expect(await response.text()).toBe("")
  expect(sent).toHaveLength(1)
  const [request] = sent
  if (request === undefined) throw new Error("Expected a provider request")
  expect(request.headers.get("authorization")).toBe("Bearer test-secret")
  const body: unknown = await request.json()
  expect(body).toMatchObject({ to: [email], from: "fama@example.com" })
  if (typeof body !== "object" || body === null || !("text" in body) || typeof body.text !== "string") {
    throw new Error("Expected a sign-in link in the email")
  }
  const url = new URL(body.text)
  expect(url.protocol).toBe("fama:")
  expect(url.hostname).toBe("auth")
  expect((await verify(url.searchParams.get("token") ?? "")).status).toBe(200)
})

it("checks Apple claims and signatures and reuses cached keys across sign-ins", async () => {
  app.env.APPLE_CLIENT_IDS = ` another.app, ${clientId} `
  const fetchJwks = vi.fn<() => Promise<Response>>(async () => Response.json(jwks))
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    input === `${issuer}/auth/keys` ? fetchJwks() : fetchNetwork(input, init))
  expect(await readConfig()).toEqual({ email: false, apple: true })
  const signIn = (identityToken: string) => post(applePath, { identityToken })

  expect((await signIn(await jwt({ iss: "https://other.example" }))).status).toBe(401)
  expect((await signIn(await jwt({ aud: "other.app" }))).status).toBe(401)
  expect((await signIn(await jwt({ exp: 0 }))).status).toBe(401)
  expect((await signIn(await jwt({ sub: "" }))).status).toBe(401)
  expect((await signIn(await jwt({}, { alg: "none" }))).status).toBe(401)
  expect(fetchJwks).not.toHaveBeenCalled()

  const token = await jwt({ email, email_verified: "true" })
  const tampered = token.replace(/\.([A-Za-z0-9_-]+)$/, (_, signature: string) =>
    `.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`)
  expect((await signIn(tampered)).status).toBe(401)
  expect((await signIn(await jwt({}, { kid: "unknown" }))).status).toBe(401)
  const first = await signIn(token)
  expect(first.status).toBe(200)
  const session = await readJson(AuthSession, first)
  const next = await readJson(AuthSession, await signIn(await jwt({ email: "different@example.com" })))
  expect(session.userId).toBe(next.userId)
  expect(session.token).not.toBe(next.token)
  expect((await app.request(session.token, "GET", "/api/me")).status).toBe(200)
  expect(fetchJwks).toHaveBeenCalledTimes(1)

  app.env.AUTH_EMAIL_MODE = "dev"
  const emailSession = await readJson(AuthSession, await verify(await issueLink(email)))
  expect(emailSession.userId).not.toBe(session.userId)
})

it("shares one JWKS fetch and refreshes in the next TTL", async () => {
  const fetchJwks = vi.fn<() => Promise<unknown>>(async () => jwks)
  const token = await jwt({ exp: 10_000 })
  await Effect.runPromise(Effect.gen(function* () {
    const verifyApple = yield* makeAppleVerifier({ fetchJwks })
    const verifyToken = verifyApple(token, [clientId])
    const first = yield* Effect.all([verifyToken, verifyToken], { concurrency: "unbounded" })
    expect(first).toEqual([{ subject: "apple-user", email: null }, { subject: "apple-user", email: null }])
    yield* TestClock.adjust("59 minutes")
    yield* verifyToken
    expect(fetchJwks).toHaveBeenCalledTimes(1)
    yield* TestClock.adjust("1 minute")
    expect(yield* verifyToken).toEqual({ subject: "apple-user", email: null })
    expect(fetchJwks).toHaveBeenCalledTimes(2)
  }).pipe(Effect.provide(TestClock.layer())))
})
