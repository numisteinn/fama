import type { Episode } from "@fama/contracts"
import { useState } from "react"
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { colors, fonts, radius, space } from "../theme"
import { Button } from "./ui"

type Props = {
  episode: Episode
  onSave: (id: string, metadata: { title?: string; author?: string | null }) => Promise<void>
  onClose: () => void
}

export function EditEpisodeSheet({ episode, onSave, onClose }: Props) {
  const [title, setTitle] = useState(episode.title)
  const [author, setAuthor] = useState(episode.author ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextTitle = title.trim()
  const nextAuthor = author.trim()
  const resolvedAuthor = nextAuthor === "" ? null : nextAuthor
  const storedTitle = episode.title.trim()
  const storedAuthor = (episode.author ?? "").trim() || null
  const canSave = nextTitle !== "" && nextTitle.length <= 300 && nextAuthor.length <= 300
  const close = () => {
    if (!saving) onClose()
  }

  async function save() {
    if (!canSave || saving) return
    const patch: { title?: string; author?: string | null } = {
      ...(nextTitle !== storedTitle ? { title: nextTitle } : {}),
      ...(resolvedAuthor !== storedAuthor ? { author: resolvedAuthor } : {}),
    }
    if (patch.title === undefined && patch.author === undefined) {
      onClose()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(episode.id, patch)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save changes.")
      setSaving(false)
    }
  }

  return (
    <Modal animationType="slide" presentationStyle="formSheet" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === "ios" ? "padding" : undefined} accessibilityViewIsModal>
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.form}>
          <Text accessibilityRole="header" style={styles.heading}>Edit Title &amp; Author</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Title</Text>
            <TextInput accessibilityLabel="Title" style={styles.input} value={title} onChangeText={setTitle} editable={!saving} selectionColor={colors.accent} />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Author</Text>
            <TextInput accessibilityLabel="Author" style={styles.input} value={author} onChangeText={setAuthor} editable={!saving} selectionColor={colors.accent} />
          </View>
          {(nextTitle.length > 300 || nextAuthor.length > 300) ? (
            <Text accessibilityRole="alert" style={styles.error}>Use 300 characters or fewer in each field.</Text>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button title="Cancel" variant="secondary" disabled={saving} style={styles.button} onPress={close} />
            <Button title="Save" busy={saving} disabled={!canSave} style={styles.button} onPress={() => void save()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  form: { padding: space.xl, gap: space.lg },
  heading: { fontFamily: fonts.bold, fontSize: 24, color: colors.text },
  field: { gap: space.sm },
  label: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary },
  input: { minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 15, color: colors.danger },
  actions: { flexDirection: "row", gap: space.sm },
  button: { flex: 1 },
})
