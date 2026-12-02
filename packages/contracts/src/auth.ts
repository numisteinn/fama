import { Schema } from "effect"

export const AuthConfig = Schema.Struct({ email: Schema.Boolean, apple: Schema.Boolean })
export interface AuthConfig extends Schema.Schema.Type<typeof AuthConfig> {}

export const EmailAuthStart = Schema.Struct({
  email: Schema.String,
  redirectBase: Schema.optionalKey(Schema.NullOr(Schema.String)),
})
export interface EmailAuthStart extends Schema.Schema.Type<typeof EmailAuthStart> {}

export const EmailAuthVerify = Schema.Struct({ token: Schema.String })
export interface EmailAuthVerify extends Schema.Schema.Type<typeof EmailAuthVerify> {}

export const AppleAuthRequest = Schema.Struct({ identityToken: Schema.String })
export interface AppleAuthRequest extends Schema.Schema.Type<typeof AppleAuthRequest> {}

export const AuthSession = Schema.Struct({ userId: Schema.String, token: Schema.String })
export interface AuthSession extends Schema.Schema.Type<typeof AuthSession> {}
