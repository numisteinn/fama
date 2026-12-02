import { useState } from "react"
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native"
import { Icon, Tap } from "../components/ui"
import { fonts, radius, space } from "../theme"
import { readerPalettes, type ReaderPrefs } from "./prefs"

type Props = {
  readonly query: string
  readonly matchIndex: number
  readonly matchCount: number
  readonly prefs: ReaderPrefs
  readonly onQuery: (query: string) => void
  readonly onPrevious: () => void
  readonly onNext: () => void
  readonly onPrefs: (change: Partial<ReaderPrefs>) => void
}

export function ReaderControls({ query, matchIndex, matchCount, prefs, onQuery, onPrevious, onNext, onPrefs }: Props) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const palette = readerPalettes[prefs.palette]
  const hasQuery = query.trim() !== ""
  const hasMatches = matchCount > 0

  return (
    <View>
      <View style={styles.toolbar}>
        {searchOpen ? (
          <>
            <TextInput
              accessibilityLabel="Search transcript"
              placeholder="Search"
              placeholderTextColor={palette.muted}
              style={[styles.input, { backgroundColor: palette.surface, color: palette.text }]}
              value={query}
              onChangeText={onQuery}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              keyboardAppearance={prefs.palette === "dark" ? "dark" : "light"}
            />
            {hasQuery && (
              <Text
                accessibilityLabel={hasMatches ? `Match ${matchIndex + 1} of ${matchCount}` : "No matches"}
                style={[styles.count, { color: palette.muted }]}
              >
                {hasMatches ? `${matchIndex + 1}/${matchCount}` : "0"}
              </Text>
            )}
            <Tap accessibilityRole="button" accessibilityLabel="Previous match" disabled={!hasMatches} onPress={onPrevious} style={styles.button}>
              <Icon name="chevron.up" size={17} color={palette.text} />
            </Tap>
            <Tap accessibilityRole="button" accessibilityLabel="Next match" disabled={!hasMatches} onPress={onNext} style={styles.button}>
              <Icon name="chevron.down" size={17} color={palette.text} />
            </Tap>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={query === "" ? "Close search" : "Clear search"}
              onPress={() => {
                if (query === "") setSearchOpen(false)
                else onQuery("")
              }}
              style={styles.button}
            >
              <Icon name="xmark" size={17} color={palette.text} />
            </Tap>
          </>
        ) : (
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Search transcript"
            onPress={() => {
              setSettingsOpen(false)
              setSearchOpen(true)
            }}
            style={styles.button}
          >
            <Icon name="magnifyingglass" size={20} color={palette.text} />
          </Tap>
        )}
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Typography"
          accessibilityState={{ expanded: settingsOpen }}
          onPress={() => {
            Keyboard.dismiss()
            setSettingsOpen(!settingsOpen)
          }}
          style={[styles.button, settingsOpen && { backgroundColor: palette.surface }]}
        >
          <Text style={[styles.lettering, { color: palette.text }]}>Aa</Text>
        </Tap>
      </View>
      {settingsOpen && <Typography prefs={prefs} onPrefs={onPrefs} />}
    </View>
  )
}

const sizes = { sm: "S", md: "M", lg: "L", xl: "XL" } as const
const families = { sans: "Sans", serif: "Serif" } as const
const themes = { dark: "Dark", sepia: "Sepia", light: "Light" } as const

function Typography({ prefs, onPrefs }: Pick<Props, "prefs" | "onPrefs">) {
  const palette = readerPalettes[prefs.palette]
  return (
    <View style={[styles.sheet, { backgroundColor: palette.surface }]}>
      <Options label="Size" choices={sizes} value={prefs.size} palette={palette} onChange={(size) => onPrefs({ size })} />
      <Options label="Font" choices={families} value={prefs.font} palette={palette} onChange={(font) => onPrefs({ font })} />
      <Options label="Theme" choices={themes} value={prefs.palette} palette={palette} onChange={(theme) => onPrefs({ palette: theme })} />
    </View>
  )
}

function Options<Key extends string>({ label, choices, value, palette, onChange }: {
  readonly label: string
  readonly choices: Readonly<Record<Key, string>>
  readonly value: Key
  readonly palette: (typeof readerPalettes)[ReaderPrefs["palette"]]
  readonly onChange: (value: Key) => void
}) {
  return (
    <View style={styles.options}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      {(Object.keys(choices) as Key[]).map((choice) => {
        const selected = choice === value
        return (
          <Tap
            key={choice}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${choices[choice]}`}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(choice)}
            style={[styles.option, selected && { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.choice, { color: selected ? palette.onAccent : palette.text }]}>{choices[choice]}</Text>
          </Tap>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center" },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  input: { flex: 1, minHeight: 44, borderRadius: radius.sm, paddingHorizontal: space.sm, fontFamily: fonts.regular, fontSize: 16 },
  count: { marginStart: space.xs, fontFamily: fonts.medium, fontSize: 13, fontVariant: ["tabular-nums"] },
  lettering: { fontFamily: fonts.bold, fontSize: 18 },
  sheet: { padding: space.xs, borderRadius: radius.md, marginBottom: space.xs },
  options: { flexDirection: "row", alignItems: "center", gap: space.xs },
  label: { minWidth: 52, marginStart: space.xs, fontFamily: fonts.medium, fontSize: 14 },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  choice: { textAlign: "center", fontFamily: fonts.medium, fontSize: 14 },
})
