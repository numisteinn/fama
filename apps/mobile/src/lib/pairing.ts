// Pairing and sign-in links go to a private slot, so secrets stay out of navigation state and history.
import { isConnectLink, parseConnectLink, parseServerUrl, type ConnectLinkResult } from "@fama/contracts"

export type PairingOffer = ConnectLinkResult |
  { readonly _tag: "EmailLogin"; readonly loginToken: string; readonly serverUrl: string | null }

const AUTH = /^(?:fama:\/\/\/?auth|\/?auth)\/?(?:\?([^#]*))?(?:#.*)?$/i

function parseEmailLink(query: string): PairingOffer {
  try {
    const loginToken = decodeURIComponent(/(?:^|&)token=([^&]*)/.exec(query)?.[1] ?? "")
    if (!/^[A-Za-z0-9_-]{43}$/.test(loginToken)) {
      return { _tag: "Invalid", reason: "This sign-in link is invalid." }
    }
    const server = /(?:^|&)server=([^&]*)/.exec(query)?.[1]
    if (server === undefined) return { _tag: "EmailLogin", loginToken, serverUrl: null }
    const parsed = parseServerUrl(decodeURIComponent(server))
    return parsed._tag === "Invalid" ? parsed : { _tag: "EmailLogin", loginToken, serverUrl: parsed.serverUrl }
  } catch {
    return { _tag: "Invalid", reason: "This sign-in link is invalid." }
  }
}

let pending: PairingOffer | null = null
const listeners = new Set<() => void>()

/** Puts a parsed link in the slot. A newer link replaces one not yet taken. */
export function offerPairing(result: PairingOffer): void {
  pending = result
  for (const listener of listeners) listener()
}

/** Takes the link from the slot, at most once. */
export function takePairing(): PairingOffer | null {
  const result = pending
  pending = null
  return result
}

export function onPairing(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The `redirectSystemPath` of `+native-intent`. A connect or sign-in link goes to the slot: at launch the app opens at `/`,
 * while running it stays where it is. Every other link passes through unchanged.
 */
export function routeSystemPath(path: string, initial: boolean): string | null {
  const auth = AUTH.exec(path.trim())
  if (auth !== null) offerPairing(parseEmailLink(auth[1] ?? ""))
  else if (isConnectLink(path)) offerPairing(parseConnectLink(path))
  else return path
  return initial ? "/" : null
}

/** The connection the app has now. `userId` is null until the server named the token's user. */
export type CurrentAccount = { readonly serverUrl: string; readonly userId: string | null } | null

/** What to do with a link whose token the server accepted: connect at once, or ask before switching. */
export type PairingStep = "Connect" | "Ask"

const sameServer = (a: string, b: string) => {
  const key = (url: string) => {
    const parsed = parseServerUrl(url)
    return parsed._tag === "Ok" ? parsed.serverUrl : url.trim().replace(/\/+$/, "")
  }
  return key(a) === key(b)
}

/** Connect when nothing is connected or the link names the same server and user. Otherwise ask once. */
export function pairingStep(current: CurrentAccount, incoming: { readonly serverUrl: string; readonly userId: string }): PairingStep {
  if (current === null) return "Connect"
  return sameServer(current.serverUrl, incoming.serverUrl) && current.userId === incoming.userId ? "Connect" : "Ask"
}
