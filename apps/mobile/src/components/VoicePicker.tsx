import type { Voice, VoiceRef } from "@fama/contracts"
import { useFocusEffect } from "expo-router"
import { useCallback, useState } from "react"
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { useSettings } from "../lib/settings"
import { useVoicePreview } from "../player/voicePreviewRuntime"
import { colors, fonts, radius, space } from "../theme"
import { Icon, Tap } from "./ui"

type Choice = {
  voices: ReadonlyArray<Voice>
  selected: VoiceRef | null
  onSelect: (voice: VoiceRef) => void
  onAuto?: () => void
}

const voiceName = (voice: Voice) => `${voice.name} · ${voice.language}`

export function VoicePicker({ disabled, ...choice }: Choice & { disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const { connection } = useSettings()
  const close = useCallback(() => setOpen(false), [])
  useFocusEffect(useCallback(() => close, [close]))
  const current = choice.voices.find((voice) => voice.id === choice.selected)
  const display = current === undefined
    ? (choice.onAuto === undefined ? choice.selected ?? "Choose voice" : "Auto")
    : voiceName(current)

  return (
    <>
      <Tap
        style={styles.trigger}
        accessibilityRole="button"
        accessibilityLabel={`Voice, ${display}`}
        disabled={disabled === true || (choice.onAuto === undefined && choice.voices.length === 0)}
        onPress={() => setOpen(true)}
      >
        <Text style={styles.triggerLabel}>Voice</Text>
        <Text style={styles.triggerValue} numberOfLines={1}>{display}</Text>
        <Icon name="chevron.up.chevron.down" size={14} color={colors.textTertiary} />
      </Tap>
      {open && (
        <VoiceSheet key={connection?.serverUrl} {...choice} origin={connection?.serverUrl ?? null} onClose={close} />
      )}
    </>
  )
}

function VoiceSheet({ voices, selected, onSelect, onAuto, origin, onClose }: Choice & {
  origin: string | null
  onClose: () => void
}) {
  const preview = useVoicePreview()
  const close = () => {
    preview.stop()
    onClose()
  }
  const choose = (select: () => void) => {
    close()
    select()
  }
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={close}>
      <SafeAreaView style={styles.sheet}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Voice</Text>
          <Tap accessibilityRole="button" style={[styles.control, styles.close]} onPress={close}>
            <Text style={styles.done}>Done</Text>
          </Tap>
        </View>
        <ScrollView contentContainerStyle={styles.list}>
          {onAuto !== undefined && (
            <View style={styles.row}>
              <VoiceChoice name="Auto" selected={selected === null} onPress={() => choose(onAuto)} />
            </View>
          )}
          {voices.map((voice) => {
            const active = preview.active === voice.id
            return (
              <View key={voice.id} style={styles.row}>
                <VoiceChoice name={voiceName(voice)} selected={selected === voice.id} onPress={() => choose(() => onSelect(voice.id))} />
                {voice.previewUrl !== null && origin !== null && (
                  <Tap
                    style={styles.control}
                    accessibilityRole="button"
                    accessibilityLabel={active ? `Stop preview of ${voice.name}` : `Preview ${voice.name}`}
                    onPress={() => preview.toggle(origin, voice)}
                  >
                    <Icon name={active ? "stop.fill" : "play.fill"} size={18} color={colors.accent} />
                  </Tap>
                )}
              </View>
            )
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

function VoiceChoice({ name, selected, onPress }: { name: string; selected: boolean; onPress: () => void }) {
  return (
    <Tap style={styles.choice} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress}>
      <Text style={styles.name}>{name}</Text>
      {selected && <Icon name="checkmark" size={16} color={colors.accent} />}
    </Tap>
  )
}

const styles = StyleSheet.create({
  trigger: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg },
  triggerLabel: { fontFamily: fonts.medium, fontSize: 17, color: colors.text },
  triggerValue: { flex: 1, textAlign: "right", fontFamily: fonts.regular, fontSize: 17, color: colors.textSecondary },
  sheet: { flex: 1, backgroundColor: colors.background },
  header: { minHeight: 64, alignItems: "center", justifyContent: "center", padding: space.lg },
  title: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  close: { position: "absolute", left: space.lg },
  done: { fontFamily: fonts.medium, fontSize: 17, color: colors.accent },
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.xs },
  row: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.md },
  choice: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", padding: space.md, gap: space.sm },
  name: { flex: 1, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  control: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
})
