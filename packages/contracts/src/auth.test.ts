import { Schema } from "effect"
import { expect, it } from "vitest"
import { AppleAuthRequest, AuthConfig, AuthSession, EmailAuthStart, EmailAuthVerify } from "./index.ts"

it("accepts both omitted and null email redirect bases", () => {
  const decode = Schema.decodeUnknownSync(EmailAuthStart)
  const body = { email: "user@example.com" }
  expect(decode(body)).toEqual(body)
  expect(decode({ ...body, redirectBase: null })).toEqual({ ...body, redirectBase: null })
  expect(decode({ ...body, redirectBase: "fama://auth" })).toEqual({ ...body, redirectBase: "fama://auth" })
  expect(() => decode({ ...body, redirectBase: true })).toThrow(/redirectBase/)
})

it("decodes the sign-in requests and responses", () => {
  expect(Schema.decodeUnknownSync(AuthConfig)({ email: true, apple: false })).toEqual({ email: true, apple: false })
  expect(Schema.decodeUnknownSync(EmailAuthVerify)({ token: "link" })).toEqual({ token: "link" })
  expect(Schema.decodeUnknownSync(AppleAuthRequest)({ identityToken: "jwt" })).toEqual({ identityToken: "jwt" })
  expect(Schema.decodeUnknownSync(AuthSession)({ userId: "user", token: "client" })).toEqual({
    userId: "user",
    token: "client",
  })
  expect(() => Schema.decodeUnknownSync(AuthSession)({ userId: "user" })).toThrow(/token/)
})
