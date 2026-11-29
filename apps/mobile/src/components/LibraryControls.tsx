import { ActionSheetIOS, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { useState } from "react"
import { LIBRARY_FILTERS, LIBRARY_SORTS, type LibraryFilter, type LibrarySort } from "../lib/libraryFilter"
import { colors, fonts, radius, space } from "../theme"
import { Button, Icon, Tap } from "./ui"

type MenuOption = { label: string; select: () => void }
type Menu = { title: string; options: ReadonlyArray<MenuOption> }

export function useLibraryMenu() {
  const [menu, setMenu] = useState<Menu | null>(null)
  const close = () => setMenu(null)

  function show(title: string, options: ReadonlyArray<MenuOption>) {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { title, options: [...options.map((option) => option.label), "Cancel"], cancelButtonIndex: options.length, userInterfaceStyle: "dark" },
        (index) => options[index]?.select(),
      )
    } else {
      setMenu({ title, options })
    }
  }

  const fallback = menu === null ? null : (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.menu} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.menuTitle}>{menu.title}</Text>
          {menu.options.map(({ label, select }) => (
            <Button key={label} title={label} variant="secondary" onPress={() => { close(); select() }} />
          ))}
          <Button title="Cancel" variant="secondary" onPress={close} />
        </View>
      </View>
    </Modal>
  )

  return { show, fallback }
}

type Props = {
  filter: LibraryFilter
  search: string
  sort: LibrarySort
  onFilter: (filter: LibraryFilter) => void
  onSearch: (search: string) => void
  onSort: (sort: LibrarySort) => void
  showMenu: ReturnType<typeof useLibraryMenu>["show"]
}

export function LibraryControls({ filter, search, sort, onFilter, onSearch, onSort, showMenu }: Props) {
  return (
    <View style={styles.controls}>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Icon name="magnifyingglass" size={18} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Search Library"
            placeholder="Search"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            value={search}
            onChangeText={onSearch}
            style={styles.searchInput}
          />
          {search !== "" ? (
            <Tap accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clear} onPress={() => onSearch("")}>
              <Icon name="xmark.circle.fill" size={17} color={colors.textSecondary} />
            </Tap>
          ) : null}
        </View>
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Sort"
          accessibilityValue={{ text: sort }}
          style={styles.sort}
          onPress={() => {
            Keyboard.dismiss()
            showMenu(`Sort Library · ${sort}`, LIBRARY_SORTS.map((label) => ({ label, select: () => onSort(label) })))
          }}
        >
          <Icon name="arrow.up.arrow.down" size={19} color={colors.text} />
        </Tap>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filters}>
        {LIBRARY_FILTERS.map((label) => (
          <Tap
            key={label}
            accessibilityRole="button"
            accessibilityState={{ selected: label === filter }}
            style={[styles.chip, label === filter && styles.selected]}
            onPress={() => onFilter(label)}
          >
            <Text style={[styles.chipText, label === filter && styles.selectedText]}>{label}</Text>
          </Tap>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  controls: { gap: space.sm, paddingTop: space.xs, paddingBottom: space.sm },
  searchRow: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg },
  searchBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, minHeight: 44, paddingRight: space.sm, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sort: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  filters: { flexGrow: 1, gap: space.sm, paddingHorizontal: space.lg },
  chip: { flexGrow: 1, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: "center", alignItems: "center", backgroundColor: colors.surface },
  selected: { backgroundColor: colors.accent },
  chipText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  selectedText: { color: colors.onAccent },
  backdrop: { flex: 1, justifyContent: "center", padding: space.xl, backgroundColor: "#0009" },
  menu: { padding: space.lg, gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.surface },
  menuTitle: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
})
