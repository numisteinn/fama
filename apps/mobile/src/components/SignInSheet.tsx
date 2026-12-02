import type { AuthConfig } from "@fama/contracts"
import Constants from "expo-constants"
import { useFocusEffect, useRouter } from "expo-router"
import { useCallback, useRef, useState } from "react"
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native"
import { fetchAuthConfig, loadAppleSignIn, logoutSession, signInWithAppleToken, startEmailAuth, verifySession } from "../lib/auth"
import { rememberEmailServer, useSettings } from "../lib/settings"
import { colors, fonts, radius, space } from "../theme"
import { Button } from "./ui"

type AppleSignIn = Awaited<ReturnType<typeof loadAppleSignIn>>
type Providers = { serverUrl: string; config: AuthConfig; apple: AppleSignIn }

function useSignInProviders(serverUrl: string) {
  const [providers, setProviders] = useState<Providers | null>(null)
  useFocusEffect(useCallback(() => {
    if (serverUrl === "") return
    let live = true
    const check = async () => {
      try {
        const config = await fetchAuthConfig(serverUrl)
        if (live) setProviders({ serverUrl, config, apple: null })
        if (config.apple && Constants.expoConfig?.ios?.usesAppleSignIn === true) {
          const apple = await loadAppleSignIn()
          if (live) setProviders({ serverUrl, config, apple })
        }
      } catch {
        if (live) setProviders(null)
      }
    }
    void check()
    return () => { live = false }
  }, [serverUrl]))

  return providers?.serverUrl === serverUrl ? providers : null
}

function availableActions({ config, apple }: Providers, signedIn: boolean) {
  return signedIn
    ? { email: false, apple: null, signOut: config.email || config.apple }
    : { email: config.email, apple, signOut: false }
}

export function SignInSheet({ serverUrl, signedIn }: { serverUrl: string; signedIn: boolean }) {
  const { connection, save } = useSettings()
  const router = useRouter()
  const providers = useSignInProviders(serverUrl)
  const [email, setEmail] = useState("")
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState<"email" | "apple" | "logout" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const current = useRef({ serverUrl, connection })
  current.current = { serverUrl, connection }

  const run = async (action: NonNullable<typeof busy>, perform: () => Promise<void>) => {
    if (busy !== null) return
    setError(null)
    setBusy(action)
    try {
      await perform()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not connect.")
    } finally {
      setBusy(null)
    }
  }

  if (providers === null) return null
  const { email: canEmail, apple, signOut } = availableActions(providers, signedIn)
  if (!canEmail && apple === null && !signOut) return null

  const emailLink = async () => {
    Keyboard.dismiss()
    await rememberEmailServer(serverUrl)
    await startEmailAuth(serverUrl, email.trim())
    setSentTo(serverUrl)
  }

  return (
    <View style={styles.section}>
      {canEmail && (
        <>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={(value) => {
              setEmail(value)
              setSentTo(null)
            }}
            placeholder="Email"
            placeholderTextColor={colors.textTertiary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            accessibilityLabel="Email"
          />
          <Button
            title="Send sign-in link"
            busy={busy === "email"}
            disabled={busy !== null || email.trim() === ""}
            onPress={() => void run("email", emailLink)}
          />
          {sentTo === serverUrl && <Text accessibilityLiveRegion="polite" style={styles.status}>Check your email for the sign-in link.</Text>}
        </>
      )}
      {apple !== null && (
        <View pointerEvents={busy === null ? "auto" : "none"} accessibilityElementsHidden={busy !== null}>
          <apple.Button
            buttonType={apple.buttonType}
            buttonStyle={apple.buttonStyle}
            cornerRadius={radius.md}
            style={styles.apple}
            onPress={() => void run("apple", async () => {
              const identityToken = await apple.signIn()
              if (identityToken === null) return
              const session = await signInWithAppleToken(serverUrl, identityToken)
              const checked = await verifySession(serverUrl, session)
              if (current.current.serverUrl !== serverUrl || current.current.connection !== connection) return
              await save(checked, checked.userId)
              router.navigate("/library")
            })}
          />
        </View>
      )}
      {signOut && connection !== null && (
        <Button title="Sign out" variant="secondary" busy={busy === "logout"} disabled={busy !== null}
          onPress={() => void run("logout", async () => {
            await logoutSession(connection)
            if (current.current.connection === connection) await save({ serverUrl, token: "" })
          })}
        />
      )}
      {error !== null && <Text accessibilityRole="alert" style={[styles.status, styles.error]}>{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  input: {
    minHeight: 56,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: 17,
    color: colors.text,
  },
  apple: { width: "100%", height: 56 },
  status: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  error: { color: colors.danger },
})
