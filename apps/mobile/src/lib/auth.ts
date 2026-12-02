import { AppleAuthRequest, AuthConfig, AuthSession, EmailAuthStart, EmailAuthVerify, Me } from "@fama/contracts"
import { Schema } from "effect"
import { ApiError, apiTransport, type Connection } from "./apiTransport"

const encodeStart = Schema.encodeSync(EmailAuthStart)
const encodeVerify = Schema.encodeSync(EmailAuthVerify)
const encodeApple = Schema.encodeSync(AppleAuthRequest)

export async function fetchAuthConfig(serverUrl: string): Promise<AuthConfig> {
  try {
    return await apiTransport(serverUrl).json(AuthConfig, "/api/auth/config")
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { email: false, apple: false }
    throw error
  }
}

export async function startEmailAuth(serverUrl: string, email: string): Promise<void> {
  const { send, jsonBody } = apiTransport(serverUrl)
  await send("/api/auth/email/start", {
    ...jsonBody(encodeStart({ email, redirectBase: "fama://auth" })),
    redirect: "error",
  })
}

export async function verifyEmailAuth(serverUrl: string, token: string): Promise<AuthSession> {
  const { json, jsonBody } = apiTransport(serverUrl)
  try {
    return await json(AuthSession, "/api/auth/email/verify", {
      ...jsonBody(encodeVerify({ token })),
      redirect: "error",
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw new ApiError("This sign-in link is invalid or has expired.", 401)
    }
    throw error
  }
}

export function signInWithAppleToken(serverUrl: string, identityToken: string): Promise<AuthSession> {
  const { json, jsonBody } = apiTransport(serverUrl)
  return json(AuthSession, "/api/auth/apple", {
    ...jsonBody(encodeApple({ identityToken })),
    redirect: "error",
  })
}

export async function verifySession(serverUrl: string, session: AuthSession): Promise<Connection & Pick<Me, "userId">> {
  const { userId } = await apiTransport(serverUrl, session.token).json(Me, "/api/me", { redirect: "error" })
  if (userId !== session.userId) throw new ApiError("The server returned a different account.", null)
  return { serverUrl, token: session.token, userId }
}

export async function logoutSession({ serverUrl, token }: Connection): Promise<void> {
  try {
    await apiTransport(serverUrl, token).send("/api/auth/logout", { method: "POST", redirect: "error" })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return
    throw error
  }
}

export async function loadAppleSignIn() {
  try {
    const apple = await import("expo-apple-authentication")
    if (!await apple.isAvailableAsync()) return null
    return {
      Button: apple.AppleAuthenticationButton,
      buttonType: apple.AppleAuthenticationButtonType.SIGN_IN,
      buttonStyle: apple.AppleAuthenticationButtonStyle.WHITE,
      async signIn() {
        try {
          const { identityToken } = await apple.signInAsync({
            requestedScopes: [apple.AppleAuthenticationScope.EMAIL],
          })
          if (identityToken === null) throw new Error("Apple did not return an identity token.")
          return identityToken
        } catch (error) {
          if (typeof error === "object" && error !== null && "code" in error && error.code === "ERR_REQUEST_CANCELED") {
            return null
          }
          throw error
        }
      },
    }
  } catch {
    // Older development builds and unsupported devices may lack the native module.
    return null
  }
}
