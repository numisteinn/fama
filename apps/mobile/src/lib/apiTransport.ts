import { Schema } from "effect"

export type Connection = { readonly serverUrl: string; readonly token: string }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message)
  }
}

const TIMEOUT_MS = 20_000

function describe(status: number): string {
  if (status === 401 || status === 403) return "The API token was rejected."
  if (status === 404) return "Not found on the server."
  if (status >= 500) return `The server failed (${status}).`
  return `Request failed (${status}).`
}

export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "")
  if (trimmed === "") return ""
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  // A dev server on the LAN speaks plain HTTP; anything else is assumed to be behind TLS.
  const local = /^(localhost|\d{1,3}(\.\d{1,3}){3}|[^/:]+\.local)(:\d+)?$/i.test(trimmed)
  return `${local ? "http" : "https"}://${trimmed}`
}

export function apiTransport(serverUrl: string, token?: string) {
  const base = normalizeServerUrl(serverUrl)

  async function send(path: string, init: RequestInit = {}): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const response = await fetch(`${base}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
          ...init.headers,
        },
      })
      if (!response.ok) throw new ApiError(describe(response.status), response.status)
      return response
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(controller.signal.aborted ? "The server did not answer." : "Could not reach the server.", null)
    } finally {
      clearTimeout(timer)
    }
  }

  async function json<S extends Schema.ConstraintDecoder<unknown>>(schema: S, path: string, init?: RequestInit): Promise<S["Type"]> {
    const response = await send(path, init)
    const body: unknown = await response.json()
    try {
      return Schema.decodeUnknownSync(schema)(body)
    } catch {
      throw new ApiError("The server sent a response this app does not understand.", response.status)
    }
  }

  const jsonBody = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

  return { base, send, json, jsonBody }
}
