import type { ClaimPronunciation, PronunciationRule } from "@fama/contracts"
import { useMemo, useRef, useState } from "react"
import {
  ActionSheetIOS, ActivityIndicator, Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, ScrollView,
  StyleSheet, Switch, Text, TextInput, View,
} from "react-native"
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable"
import { Button, Icon, Tap } from "../../../components/ui"
import type { Api } from "../../../lib/api"
import { filterRules, sortRules, usePronunciations, validatePronunciation } from "../../../lib/pronunciations"
import { useSettings } from "../../../lib/settings"
import { colors, fonts, radius, space } from "../../../theme"

type Editor = { readonly original: PronunciationRule | null }
const emptyForm: ClaimPronunciation = { term: "", spoken: "", language: null, caseSensitive: false }
const languages = [
  { label: "All", value: null },
  { label: "English", value: "en" },
  { label: "Icelandic", value: "is" },
] as const

function languageLabel(language: string | null): string {
  return languages.find(({ value }) => value === language)?.label ?? language ?? "All"
}

export default function PronunciationsRoute() {
  const { api } = useSettings()
  const [scope, setScope] = useState({ api, key: 0 })
  if (scope.api !== api) setScope({ api, key: scope.key + 1 })
  if (api === null) {
    return <View style={styles.center}><Text style={styles.message}>Connect to a server in Settings.</Text></View>
  }
  return <PronunciationsScreen key={scope.key} api={api} />
}

function PronunciationsScreen({ api }: { api: Api }) {
  const { rules, error, busy, reload, save, remove } = usePronunciations(api)
  const [query, setQuery] = useState("")
  const [editor, setEditor] = useState<Editor | null>(null)
  const sorted = useMemo(() => sortRules(rules ?? []), [rules])
  const visible = useMemo(() => filterRules(sorted, query), [sorted, query])

  const open = (original: PronunciationRule | null) => {
    Keyboard.dismiss()
    setEditor({ original })
  }
  const confirmDelete = (rule: PronunciationRule) => {
    Alert.alert(`Delete “${rule.term}”?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove(rule.id) },
    ])
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={(rule) => rule.id}
        renderItem={({ item }) => (
          <RuleRow rule={item} disabled={busy} onEdit={() => open(item)} onDelete={() => confirmDelete(item)} />
        )}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.controls}>
            <View style={styles.search}>
              <Icon name="magnifyingglass" size={18} color={colors.textSecondary} />
              <TextInput
                style={styles.searchInput}
                accessibilityLabel="Search Pronunciations"
                placeholder="Search Pronunciations"
                placeholderTextColor={colors.textSecondary}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
                selectionColor={colors.accent}
              />
            </View>
            <Button title="Add rule" icon="plus" disabled={rules === null || busy} onPress={() => open(null)} />
            {error === null ? null : <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </View>
        }
        ListEmptyComponent={<EmptyRules loading={rules === null} failed={error !== null} searching={query.trim() !== ""} reload={reload} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
      {editor === null ? null : (
        <RuleEditor original={editor.original} busy={busy} onCancel={() => setEditor(null)} onSave={async (form) => {
          if (await save(form, editor.original)) {
            setEditor(null)
            setQuery("")
          }
        }} />
      )}
    </>
  )
}

function EmptyRules({ loading, failed, searching, reload }: {
  loading: boolean; failed: boolean; searching: boolean; reload: () => void
}) {
  if (loading && failed) return <Button title="Retry" variant="secondary" onPress={reload} />
  if (loading) return <ActivityIndicator accessibilityLabel="Loading Pronunciations" color={colors.accent} />
  return <Text style={styles.message}>{searching ? "No matching rules." : "No Pronunciation rules."}</Text>
}

function RuleRow({ rule, disabled, onEdit, onDelete }: {
  rule: PronunciationRule; disabled: boolean; onEdit: () => void; onDelete: () => void
}) {
  const swipe = useRef<SwipeableMethods>(null)
  const deleteRule = () => {
    swipe.current?.close()
    onDelete()
  }
  return (
    <ReanimatedSwipeable
      ref={swipe}
      enabled={!disabled}
      overshootRight={false}
      renderRightActions={() => (
        <Tap style={styles.delete} accessibilityRole="button" accessibilityLabel={`Delete ${rule.term}`}
          disabled={disabled} onPress={deleteRule}>
          <Text style={styles.title}>Delete</Text>
        </Tap>
      )}
    >
      <Tap
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${rule.term}`}
        accessibilityValue={{ text: `${rule.spoken}, ${languageLabel(rule.language)}` }}
        accessibilityActions={disabled ? [] : [{ name: "delete", label: "Delete rule" }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "delete" && !disabled) deleteRule()
        }}
        disabled={disabled}
        onPress={onEdit}
      >
        <View style={styles.rowText}>
          <Text style={styles.title} numberOfLines={1}>{rule.term}</Text>
          <Text style={styles.message} numberOfLines={1}>{rule.spoken}</Text>
        </View>
        <Text style={[styles.message, styles.language]} numberOfLines={1}>{languageLabel(rule.language)}</Text>
        <Icon name="chevron.right" size={14} color={colors.textTertiary} />
      </Tap>
    </ReanimatedSwipeable>
  )
}

function RuleEditor({ original, busy, onCancel, onSave }: {
  original: PronunciationRule | null; busy: boolean; onCancel: () => void; onSave: (form: ClaimPronunciation) => Promise<void>
}) {
  const [draft, setDraft] = useState<ClaimPronunciation>(original ?? emptyForm)
  const [error, setError] = useState<string | null>(null)
  const change = (patch: Partial<ClaimPronunciation>) => {
    setError(null)
    setDraft((current) => ({ ...current, ...patch }))
  }
  const cancel = () => {
    if (!busy) onCancel()
  }
  const save = async () => {
    const form = validatePronunciation(draft)
    if (form === null) {
      setError("Enter 1–120 characters for Term and 1–200 for Spoken as.")
      return
    }
    Keyboard.dismiss()
    setError(null)
    try {
      await onSave(form)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the Pronunciation rule.")
    }
  }

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={cancel}>
      <KeyboardAvoidingView behavior="padding" style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.heading}>{original === null ? "Add rule" : "Edit rule"}</Text>
          <RuleInput label="Term" value={draft.term} onChangeText={(term) => change({ term })} editable={!busy} />
          <RuleInput label="Spoken as" value={draft.spoken} onChangeText={(spoken) => change({ spoken })} editable={!busy} />
          <LanguageChoice value={draft.language} onChange={(language) => change({ language })} disabled={busy} />
          <View style={styles.formRow}>
            <Text style={styles.title}>Case-sensitive</Text>
            <Switch
              accessibilityLabel="Case-sensitive"
              value={draft.caseSensitive}
              onValueChange={(caseSensitive) => change({ caseSensitive })}
              trackColor={{ true: colors.accent }}
              disabled={busy}
            />
          </View>
          {error === null ? null : <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Button style={styles.action} title="Cancel" variant="secondary" onPress={cancel} disabled={busy} />
            <Button style={styles.action} title="Save" onPress={() => void save()} busy={busy} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function RuleInput({ label, value, onChangeText, editable }: {
  label: string; value: string; onChangeText: (text: string) => void; editable: boolean
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.title}>{label}</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        autoCapitalize="none"
        autoCorrect={false}
        selectionColor={colors.accent}
      />
    </View>
  )
}

function LanguageChoice({ value, onChange, disabled }: {
  value: string | null; onChange: (language: string | null) => void; disabled: boolean
}) {
  const label = languageLabel(value)
  const pick = () => {
    Keyboard.dismiss()
    ActionSheetIOS.showActionSheetWithOptions({
      options: [...languages.map((language) => language.label), "Cancel"],
      cancelButtonIndex: languages.length,
      userInterfaceStyle: "dark",
    }, (index) => {
      const choice = languages[index]
      if (choice !== undefined) onChange(choice.value)
    })
  }
  return (
    <Tap style={styles.formRow} accessibilityRole="button" accessibilityLabel="Language"
      accessibilityValue={{ text: label }} disabled={disabled} onPress={pick}>
      <Text style={[styles.title, styles.formLabel]}>Language</Text>
      <Text style={[styles.message, styles.language]} numberOfLines={1}>{label}</Text>
      <Icon name="chevron.up.chevron.down" size={14} color={colors.textTertiary} />
    </Tap>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.lg },
  content: { padding: space.lg, paddingBottom: space.xxl },
  controls: { gap: space.md, marginBottom: space.lg },
  search: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.lg, backgroundColor: colors.surface, borderRadius: radius.md },
  searchInput: { flex: 1, minHeight: 48, paddingRight: space.md, color: colors.text, fontFamily: fonts.regular, fontSize: 17 },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, backgroundColor: colors.surface },
  rowText: { flex: 1, gap: space.xs },
  title: { color: colors.text, fontFamily: fonts.medium, fontSize: 17 },
  message: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 15 },
  error: { color: colors.danger, fontFamily: fonts.regular, fontSize: 15 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator },
  delete: { width: 88, alignItems: "center", justifyContent: "center", backgroundColor: "#C2352A" },
  sheet: { flex: 1, backgroundColor: colors.background, paddingTop: space.md },
  heading: { marginBottom: space.lg, fontFamily: fonts.bold, fontSize: 26, color: colors.text },
  field: { gap: space.sm, marginBottom: space.lg },
  input: { minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  formRow: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  formLabel: { flex: 1 },
  language: { maxWidth: "35%" },
  actions: { flexDirection: "row", gap: space.md, marginTop: space.lg },
  action: { flex: 1 },
})
