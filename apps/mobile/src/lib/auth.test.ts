import { afterEach, describe, expect, test, vi } from "vitest"
import { fetchAuthConfig, logoutSession, signInWithAppleToken, startEmailAuth, verifyEmailAuth, verifySession } from "./auth"

const server = "https://fama.example"
const session = { userId: "listener", token: "client-token" }

afterEach(() => vi.unstubAllGlobals())

describe("managed sign-in requests", () => {
  test("discovers enabled providers and accepts older DIY servers", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ email: true, apple: false }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    vi.stubGlobal("fetch", fetch)

    await expect(fetchAuthConfig(server)).resolves.toEqual({ email: true, apple: false })
    await expect(fetchAuthConfig(server)).resolves.toEqual({ email: false, apple: false })
    expect(fetch).toHaveBeenCalledWith(server + "/api/auth/config", expect.objectContaining({ headers: {} }))
  })

  test("requests the phone Login link, then checks the minted Client token against /api/me", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(Response.json(session))
      .mockResolvedValueOnce(Response.json({ userId: session.userId, apiVersion: 1 }))
    vi.stubGlobal("fetch", fetch)

    await startEmailAuth(server, "listener@example.com")
    const issued = await verifyEmailAuth(server, "login-token")
    await expect(verifySession(server, issued)).resolves.toEqual({ serverUrl: server, ...session })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      server + "/api/auth/email/start", server + "/api/auth/email/verify", server + "/api/me",
    ])
    expect(fetch).toHaveBeenNthCalledWith(1, server + "/api/auth/email/start", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ email: "listener@example.com", redirectBase: "fama://auth" }),
    }))
    expect(fetch).toHaveBeenNthCalledWith(2, server + "/api/auth/email/verify", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ token: "login-token" }),
    }))
    expect(fetch).toHaveBeenNthCalledWith(3, server + "/api/me", expect.objectContaining({
      headers: { Authorization: "Bearer client-token" },
    }))
  })

  test("reports an expired link and rejects a mismatched User", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ userId: "other-user", apiVersion: 1 })))
    await expect(verifyEmailAuth(server, "used-token")).rejects.toThrow("This sign-in link is invalid or has expired.")
    await expect(verifySession(server, session)).rejects.toThrow("The server returned a different account.")
  })

  test("exchanges an Apple identity token and signs out with the Client token", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json(session))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal("fetch", fetch)

    await expect(signInWithAppleToken(server, "apple-identity")).resolves.toEqual(session)
    await expect(logoutSession({ serverUrl: server, token: session.token })).resolves.toBeUndefined()
    expect(fetch).toHaveBeenNthCalledWith(1, server + "/api/auth/apple", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ identityToken: "apple-identity" }),
    }))
    expect(fetch).toHaveBeenNthCalledWith(2, server + "/api/auth/logout", expect.objectContaining({
      method: "POST",
      headers: { Authorization: "Bearer client-token" },
    }))
  })
})
