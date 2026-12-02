import { parseServerUrl } from "@fama/contracts"
import * as Clipboard from "expo-clipboard"
import * as Haptics from "expo-haptics"
import { Link } from "expo-router"
import { useEffect, useState } from "react"
import { ActionSheetIOS, Alert, Keyboard, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native"
import { SignInSheet } from "../../../components/SignInSheet"
import { Button, Icon, Tap } from "../../../components/ui"
import { ApiError, normalizeServerUrl } from "../../../lib/api"
import { STORAGE_CAPS } from "../../../lib/autoDownload"
import { useDownloads } from "../../../lib/downloads"
import { useQueue } from "../../../lib/queue"
import { useSettings } from "../../../lib/settings"
import { colors, fonts, radius, space } from "../../../theme"

type Check = { _tag: "Idle" } | { _tag: "Checking" } | { _tag: "Ok" } | { _tag: "Failed"; message: string }

export default function SettingsScreen() {
  const { serverUrl: savedServer, connection, api, save } = useSettings()
  const [serverUrl, setServerUrl] = useState(savedServer)
  const [editedServer, setEditedServer] = useState(savedServer)
  const [token, setToken] = useState(connection?.token ?? "")
  const [check, setCheck] = useState<Check>({ _tag: "Idle" })

  // A pairing link can change the connection while this screen is open.
  useEffect(() => {
    setServerUrl(savedServer)
    setEditedServer(savedServer)
    setToken(connection?.token ?? "")
  }, [savedServer, connection])

  useEffect(() => {
    if (!api) return setCheck({ _tag: "Idle" })
    let live = true
    setCheck({ _tag: "Checking" })
    // Connected means the server knows the token's user (GET /api/me).
    api.me().then(
      () => live && setCheck({ _tag: "Ok" }),
      (error: unknown) => live && setCheck({ _tag: "Failed", message: error instanceof ApiError ? error.message : "Could not connect." }),
    )
    return () => {
      live = false
    }
  }, [api])

  const authTarget = parseServerUrl(normalizeServerUrl(editedServer))
  const authServer = authTarget._tag === "Ok" ? authTarget.serverUrl : ""
  const activeServer = parseServerUrl(savedServer)
  const signedIn = connection !== null && check._tag !== "Failed" &&
    activeServer._tag === "Ok" && activeServer.serverUrl === authServer
  const dirty = serverUrl.trim() !== savedServer || token.trim() !== (connection?.token ?? "")

  const feed = async (action: "podcasts" | "copy") => {
    if (!api) return
    try {
      const url = await api.feedUrl()
      if (action === "podcasts") {
        const podcastUrl = url.replace(/^https?:\/\//, "podcast://")
        const opened = await Linking.openURL(podcastUrl).then(() => true, () => false)
        if (opened) return
      }
      await Clipboard.setStringAsync(url)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      Alert.alert(action === "podcasts" ? "Podcasts did not open" : "Feed URL copied", action === "podcasts" ? "The feed URL is on the clipboard. Add it in your podcast app." : undefined)
    } catch (error) {
      Alert.alert("Could not get the feed", error instanceof Error ? error.message : undefined)
    }
  }

  return (
    <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.content}>
      <View style={styles.group}>
        <TextInput
          style={styles.input}
          value={serverUrl}
          onChangeText={setServerUrl}
          onEndEditing={({ nativeEvent }) => setEditedServer(nativeEvent.text)}
          placeholder="Server URL"
          placeholderTextColor={colors.textTertiary}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="URL"
          selectionColor={colors.accent}
          accessibilityLabel="Server URL"
        />
        <View style={styles.separator} />
        <TextInput
          style={styles.input}
          value={token}
          onChangeText={setToken}
          placeholder="API token"
          placeholderTextColor={colors.textTertiary}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="none"
          autoComplete="off"
          selectionColor={colors.accent}
          accessibilityLabel="API token"
        />
      </View>

      {dirty ? (
        <Button title="Save" onPress={() => {
            Keyboard.dismiss()
            void save({ serverUrl, token })
          }} disabled={serverUrl.trim() === "" || token.trim() === ""} />
      ) : (
        <Status check={check} />
      )}

      <SignInSheet serverUrl={authServer} signedIn={signedIn} />

      <View style={styles.group}>
        <Link href="/settings/pronunciations" asChild>
          <Tap style={styles.row} accessibilityRole="button" accessibilityLabel="Pronunciations">
            <Icon name="textformat" size={20} />
            <Text style={styles.settingLabel}>Pronunciations</Text>
            <Icon name="chevron.right" size={14} color={colors.textTertiary} />
          </Tap>
        </Link>
      </View>

      <View style={[styles.group, !api && styles.disabled]} pointerEvents={api ? "auto" : "none"}>
        <Tap style={styles.row} accessibilityRole="button" accessibilityLabel="Add to Podcasts" onPress={() => void feed("podcasts")}>
          <Icon name="apple.podcasts.pages" size={22} color={colors.accent} />
          <Text style={styles.rowText}>Add to Podcasts</Text>
        </Tap>
        <View style={styles.separator} />
        <Tap style={styles.row} accessibilityRole="button" accessibilityLabel="Copy feed URL" onPress={() => void feed("copy")}>
          <Icon name="doc.on.doc" size={20} color={colors.text} />
          <Text style={styles.rowText}>Copy feed URL</Text>
        </Tap>
      </View>

      <PlaybackSettings />
      <OfflineDownloads />
    </ScrollView>
  )
}

function PlaybackSettings() {
  const { autoArchiveOnFinish, setAutoArchiveOnFinish } = useQueue()
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <Text style={styles.settingLabel}>Auto-archive finished episodes</Text>
        <Switch style={styles.switch} accessibilityLabel="Auto-archive finished episodes"
          value={autoArchiveOnFinish} onValueChange={setAutoArchiveOnFinish} trackColor={{ true: colors.accent }} />
      </View>
    </View>
  )
}

function storageSize(bytes: number): string {
  const kb = bytes / 1024
  if (bytes === 0) return "0 MB"
  if (kb < 1) return `${bytes} B`
  if (kb < 1024) return `${Math.round(kb)} KB`
  const mb = kb / 1024
  return mb < 1024 ? `${Number(mb.toFixed(1))} MB` : `${Number((mb / 1024).toFixed(2))} GB`
}

function OfflineDownloads() {
  const { autoDownloadPrefs, setAutoDownloadPrefs, storageBytes } = useDownloads()
  const { enabled, wifiOnly, capBytes } = autoDownloadPrefs
  const capLabel = STORAGE_CAPS.find((cap) => cap.bytes === capBytes)?.label ?? storageSize(capBytes ?? 0)
  const pickCap = () => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...STORAGE_CAPS.map((cap) => cap.label), "Cancel"],
        cancelButtonIndex: STORAGE_CAPS.length,
        userInterfaceStyle: "dark",
      },
      (index) => {
        const selected = STORAGE_CAPS[index]
        if (selected !== undefined) setAutoDownloadPrefs({ capBytes: selected.bytes })
      },
    )
  }
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>Offline downloads</Text>
      <View style={styles.group}>
        <View style={styles.row}>
          <Text style={styles.settingLabel}>Auto-download new episodes</Text>
          <Switch style={styles.switch} accessibilityLabel="Auto-download new episodes" value={enabled}
            onValueChange={(value) => setAutoDownloadPrefs({ enabled: value })} trackColor={{ true: colors.accent }} />
        </View>
        <View style={styles.separator} />
        <View style={styles.row}>
          <Text style={styles.settingLabel}>Wi-Fi only</Text>
          <Switch style={styles.switch} accessibilityLabel="Wi-Fi only" value={wifiOnly}
            onValueChange={(value) => setAutoDownloadPrefs({ wifiOnly: value })} trackColor={{ true: colors.accent }} />
        </View>
        <View style={styles.separator} />
        <Tap style={styles.row} accessibilityRole="button" accessibilityLabel="Storage cap"
          accessibilityValue={{ text: capLabel }} onPress={pickCap}>
          <Text style={styles.settingLabel}>Storage cap</Text>
          <Text style={styles.settingValue}>{capLabel}</Text>
          <Icon name="chevron.up.chevron.down" size={14} color={colors.textTertiary} />
        </Tap>
        <View style={styles.separator} />
        <View style={styles.row}>
          <Text style={styles.settingLabel}>Storage used</Text>
          <Text style={styles.settingValue}>{storageSize(storageBytes)}</Text>
        </View>
      </View>
    </View>
  )
}

function Status({ check }: { check: Check }) {
  switch (check._tag) {
    case "Idle":
      return null
    case "Checking":
      return <Text style={styles.status}>Connecting…</Text>
    case "Ok":
      return (
        <View style={styles.statusRow}>
          <Icon name="checkmark.circle.fill" size={18} color={colors.accent} />
          <Text style={styles.status}>Connected</Text>
        </View>
      )
    case "Failed":
      return (
        <View style={styles.statusRow}>
          <Icon name="exclamationmark.circle.fill" size={18} color={colors.danger} />
          <Text style={[styles.status, { color: colors.danger }]}>{check.message}</Text>
        </View>
      )
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.lg },
  group: { backgroundColor: colors.surface, borderRadius: radius.md },
  disabled: { opacity: 0.4 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: space.lg },
  input: { minHeight: 56, paddingHorizontal: space.lg, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg },
  rowText: { fontFamily: fonts.medium, fontSize: 17, color: colors.text },
  section: { gap: space.sm },
  sectionTitle: { paddingHorizontal: space.xs, fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  settingLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 17, color: colors.text },
  settingValue: { fontFamily: fonts.regular, fontSize: 17, color: colors.textSecondary },
  switch: { alignSelf: "center" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.xs },
  status: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary },
})
