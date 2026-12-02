import { parseServerUrl, type UserId } from "@fama/contracts"
import * as Haptics from "expo-haptics"
import { useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { Alert } from "react-native"
import { ApiError, createApi, type Connection } from "./api"
import { verifyEmailAuth, verifySession } from "./auth"
import { onPairing, pairingStep, takePairing, type PairingOffer } from "./pairing"
import { pendingEmailServer, useSettings } from "./settings"

/**
 * Takes a pairing link from the slot, checks its token with `GET /api/me`, and connects only on success. A switch to
 * another server or user asks first. On failure the current connection stays. Never logs the link or the token.
 */
export function PairingHandler() {
  const settings = useSettings()
  const router = useRouter()
  const [offers, setOffers] = useState(0)
  const latest = useRef({ settings, router })
  latest.current = { settings, router }

  useEffect(() => onPairing(() => setOffers((count) => count + 1)), [])

  useEffect(() => {
    // Wait for secure storage, so the current connection is known before the decision.
    if (!settings.ready) return
    const offered = takePairing()
    if (offered !== null) void pair(offered, () => latest.current)
  }, [settings.ready, offers])

  return null
}

type Context = { settings: ReturnType<typeof useSettings>; router: ReturnType<typeof useRouter> }

async function checkLink(offered: Exclude<PairingOffer, { _tag: "Invalid" }>, configuredServer: string) {
  if (offered._tag === "Ok") {
    const { userId } = await createApi(offered.link).me()
    return { ...offered.link, userId }
  }
  const serverUrl = offered.serverUrl ?? await pendingEmailServer() ?? configuredServer
  if (serverUrl === "") throw new ApiError("Request a sign-in link from your server in Settings.", null)
  const parsed = parseServerUrl(serverUrl)
  if (parsed._tag === "Invalid") throw new ApiError(parsed.reason, null)
  return verifySession(parsed.serverUrl, await verifyEmailAuth(parsed.serverUrl, offered.loginToken))
}

async function pair(offered: PairingOffer, context: () => Context) {
  if (offered._tag === "Invalid") return failed(offered.reason)
  try {
    const link = await checkLink(offered, context().settings.serverUrl)
    const { connection, account } = context().settings
    const current = connection ? { serverUrl: connection.serverUrl, userId: account?.userId ?? null } : null
    if (pairingStep(current, link) === "Connect") {
      await connect(link, context)
      return
    }
    Alert.alert("Switch account?", `${link.serverUrl}\n${link.userId}`, [
      { text: "Cancel", style: "cancel" },
      { text: "Switch", onPress: () => void connect(link, context).catch(connectionFailed) },
    ])
  } catch (error) {
    connectionFailed(error)
  }
}

async function connect({ serverUrl, token, userId }: Connection & { userId: UserId }, context: () => Context) {
  await context().settings.save({ serverUrl, token }, userId)
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  context().router.navigate("/library")
}

function connectionFailed(error: unknown) {
  failed(error instanceof ApiError ? error.message : "Could not connect.")
}

function failed(reason: string) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  Alert.alert("Could not connect", reason)
}
