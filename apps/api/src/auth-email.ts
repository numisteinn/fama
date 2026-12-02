import { isLocalHost } from "@fama/contracts"
import { Effect, Schema } from "effect"

const DEFAULT_EMAIL_API = "https://api.resend.com/emails"

type EmailConfig = Partial<Pick<Env, "AUTH_EMAIL_MODE" | "AUTH_EMAIL_FROM" | "AUTH_EMAIL_API_KEY" | "AUTH_EMAIL_API_URL">>

export const emailEnabled = (env: EmailConfig) =>
  env.AUTH_EMAIL_MODE === "dev" || (env.AUTH_EMAIL_API_KEY ?? "").trim() !== ""

export const validEmail = (email: string) =>
  email.length <= 254 && /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)

export const loginUrl = (requestUrl: string, redirectBase: string | null | undefined, token: string) => {
  const server = new URL(requestUrl)
  if (server.protocol === "http:" && !isLocalHost(server.hostname)) server.protocol = "https:"
  const url = URL.parse(redirectBase ?? `${server.origin}/auth`)
  if (url === null) return null
  // A caller must never be able to put the recipient's secret in a link to another server.
  if (url.href !== "fama://auth" && (url.protocol !== server.protocol || url.origin !== server.origin)) return null
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null
  url.searchParams.set("token", token)
  return url.href
}

export class EmailDeliveryFailed extends Schema.TaggedError<EmailDeliveryFailed>()("EmailDeliveryFailed", {}) {}

export const sendLoginEmail = Effect.fn("EmailAuth.sendLoginEmail")(function* (env: EmailConfig, email: string, link: string) {
  const from = (env.AUTH_EMAIL_FROM ?? "").trim()
  const key = (env.AUTH_EMAIL_API_KEY ?? "").trim()
  if (from === "" || key === "") return yield* new EmailDeliveryFailed()
  yield* Effect.tryPromise({
    try: async () => {
      const response = await fetch((env.AUTH_EMAIL_API_URL ?? "").trim() || DEFAULT_EMAIL_API, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [email], subject: "Sign in to Fama", text: link }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      })
      await response.body?.cancel()
      if (!response.ok) throw new Error("Email provider refused the request")
    },
    catch: () => new EmailDeliveryFailed(),
  })
})
