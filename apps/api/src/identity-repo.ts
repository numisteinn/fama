import type { AuthSession } from "@fama/contracts"
import { Context, Effect, Layer } from "effect"
import { Bindings } from "./bindings.ts"
import { type DatabaseError, query } from "./db.ts"
import { randomToken, sha256Hex } from "./secrets.ts"

type Provider = "email" | "apple"

interface Interface {
  readonly createLoginLink: (email: string, tokenHash: string, expiresAt: string) => Effect.Effect<void, DatabaseError>
  readonly consumeLoginLink: (tokenHash: string, nowIso: string) => Effect.Effect<string | null, DatabaseError>
  readonly findOrCreateUserForIdentity: (
    provider: Provider, subject: string, email: string | null,
  ) => Effect.Effect<AuthSession, DatabaseError>
  readonly revokeClientToken: (tokenHash: string) => Effect.Effect<void, DatabaseError>
}

export class IdentityRepo extends Context.Service<IdentityRepo, Interface>()("@fama/api/IdentityRepo") {}

export const layer = Layer.effect(
  IdentityRepo,
  Effect.gen(function* () {
    const { DB: db } = yield* Bindings

    const createLoginLink = Effect.fn("IdentityRepo.createLoginLink")(function* (
      email: string, tokenHash: string, expiresAt: string,
    ) {
      yield* query("loginLinks.create", () =>
        db.prepare("INSERT INTO login_links (hash, email, expires_at, created_at) VALUES (?, ?, ?, ?)")
          .bind(tokenHash, email, expiresAt, new Date().toISOString()).run(),
      )
    })

    const consumeLoginLink = Effect.fn("IdentityRepo.consumeLoginLink")(function* (tokenHash: string, nowIso: string) {
      const result = yield* query("loginLinks.consume", () =>
        db.prepare(
          "UPDATE login_links SET used_at = ? WHERE hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
        ).bind(nowIso, tokenHash, nowIso).all<{ email: string }>(),
      )
      return result.meta.changes === 1 ? result.results[0]?.email.trim().toLowerCase() ?? null : null
    })

    const findOrCreateUserForIdentity = Effect.fn("IdentityRepo.findOrCreateUserForIdentity")(function* (
      provider: Provider, subject: string, email: string | null,
    ) {
      const id = crypto.randomUUID()
      const feedToken = randomToken()
      const token = randomToken()
      const hash = yield* Effect.promise(() => sha256Hex(token))
      const now = new Date().toISOString()
      // D1 runs this batch in one transaction. A concurrent sign-in sees the winning Identity and uses its User.
      const results = yield* query("identities.signIn", () =>
        db.batch<{ user_id: string }>([
          db.prepare(`
            INSERT INTO users (id, feed_token, created_at)
            SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM identities WHERE provider = ? AND subject = ?)
          `).bind(id, feedToken, now, provider, subject),
          db.prepare(`
            INSERT INTO identities (provider, subject, user_id, email, created_at)
            SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM identities WHERE provider = ? AND subject = ?)
          `).bind(provider, subject, id, email, now, provider, subject),
          db.prepare(`
            INSERT INTO tokens (hash, user_id, created_at)
            SELECT ?, user_id, ? FROM identities WHERE provider = ? AND subject = ? RETURNING user_id
          `).bind(hash, now, provider, subject),
        ]),
      )
      const userId = results[2]?.results[0]?.user_id
      if (userId === undefined) return yield* Effect.die(new Error("Sign-in transaction returned no User"))
      return { userId, token }
    })

    const revokeClientToken = Effect.fn("IdentityRepo.revokeClientToken")(function* (tokenHash: string) {
      yield* query("tokens.revoke", () => db.prepare("DELETE FROM tokens WHERE hash = ?").bind(tokenHash).run())
    })

    return IdentityRepo.of({ createLoginLink, consumeLoginLink, findOrCreateUserForIdentity, revokeClientToken })
  }),
)
