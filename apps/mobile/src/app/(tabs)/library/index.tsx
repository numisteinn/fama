import type { Episode } from "@fama/contracts"
import { useRouter } from "expo-router"
import { useMemo, useState } from "react"
import { Alert, FlatList, Image, Keyboard, RefreshControl, StyleSheet, Text, View } from "react-native"
import { EditEpisodeSheet } from "../../../components/EditEpisodeSheet"
import { EpisodeRow, episodeQueueActions } from "../../../components/EpisodeRow"
import { LibraryControls, useLibraryMenu } from "../../../components/LibraryControls"
import { Button, Icon } from "../../../components/ui"
import { useDownloads } from "../../../lib/downloads"
import { useLibrary } from "../../../lib/library"
import { filterLibrary, type LibraryFilter, type LibraryItem, type LibrarySort } from "../../../lib/libraryFilter"
import { useQueue } from "../../../lib/queue"
import { useSettings } from "../../../lib/settings"
import { player } from "../../../player/player"
import { useProgressEntries } from "../../../player/progress"
import { useTrackSource } from "../../../player/usePlayback"
import { colors, fonts, space } from "../../../theme"

export default function LibraryScreen() {
  const router = useRouter()
  const { api, account, accountError } = useSettings()
  if (!api || (!account && accountError)) {
    return (
      <Empty title={!api ? "Connect your Fama server" : accountError ?? ""}>
        <Button title="Open Settings" onPress={() => router.navigate("/settings")} />
      </Empty>
    )
  }
  return <ConnectedLibrary key={account?.key} />
}

function ConnectedLibrary() {
  const router = useRouter()
  const library = useLibrary()
  const queue = useQueue()
  const downloads = useDownloads()
  const source = useTrackSource()
  const local = useProgressEntries()
  const [filter, setFilter] = useState<LibraryFilter>("Inbox")
  const [sort, setSort] = useState<LibrarySort>("Recently played")
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<Episode | null>(null)
  const menu = useLibraryMenu()
  const items = useMemo(
    () => filterLibrary(library.episodes, local, { filter, search, sort }),
    [library.episodes, local, filter, search, sort],
  )

  const play = (episode: Episode) => {
    if (!source) return
    player.load(episode, source, true)
    router.push("/player")
  }

  const remove = (episode: Episode) => {
    player.forget(episode.id)
    downloads.remove(episode.id)
    void library.remove(episode.id).then(queue.refresh).catch((error: Error) => Alert.alert("Could not delete", error.message))
  }

  const retry = (episode: Episode) =>
    library.retry(episode.id).catch((error: Error) => Alert.alert("Could not retry", error.message))

  function showOptions({ episode, listening }: LibraryItem) {
    Keyboard.dismiss()
    const archived = episode.archivedAt !== null
    const actions = [
      ...episodeQueueActions(episode, queue.add),
      { label: archived ? "Unarchive" : "Archive", select: () => {
        void library.archiveEpisode(episode.id, !archived).catch((cause: unknown) =>
          Alert.alert(archived ? "Could not unarchive" : "Could not archive", cause instanceof Error ? cause.message : undefined),
        )
      } },
      { label: "Edit Title & Author", select: () => setEditing(episode) },
    ]
    if (listening.canMarkPlayed && !listening.finished) {
      actions.push({ label: "Mark Played", select: () => player.markProgress(episode.id, listening.totalMs) })
    }
    if (listening.started) actions.push({ label: "Mark Unplayed", select: () => player.markProgress(episode.id, 0) })
    if (episode.job._tag === "Ready" || episode.job._tag === "Failed") {
      actions.push({ label: "Narrate again", select: () => router.push({ pathname: "/library/narrate-again", params: { id: episode.id } }) })
    }
    menu.show(episode.title, actions)
  }

  const loadFailed = library.error !== null && library.episodes.length === 0
  const firstEpisode = filter === "Inbox" && library.episodes.length === 0 && search.trim() === ""
  return (
    <View style={styles.list}>
      <LibraryControls filter={filter} search={search} sort={sort} onFilter={setFilter} onSearch={setSearch} onSort={setSort} showMenu={menu.show} />
      <FlatList
        data={items}
        keyExtractor={({ episode }) => episode.id}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        style={styles.list}
        refreshControl={<RefreshControl refreshing={library.refreshing} onRefresh={() => {
          void library.refresh()
          void queue.refresh()
        }} tintColor={colors.textSecondary} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={library.error && !loadFailed ? <ErrorBanner message={library.error} /> : undefined}
        ListEmptyComponent={
          loadFailed ? (
            <Empty title={library.error}>
              <Button title="Try again" onPress={() => void library.refresh()} />
            </Empty>
          ) : library.loaded || library.episodes.length > 0 ? firstEpisode ? (
            <Empty title="Nothing to listen to yet">
              <Button title="Add" icon="plus" onPress={() => router.navigate("/add")} />
            </Empty>
          ) : (
            <Text style={styles.emptyResults}>{search.trim() !== "" ? `No matches in ${filter}` : EMPTY_FILTERS[filter]}</Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <EpisodeRow item={item} onOptions={showOptions} onReview={(episode) => router.push({ pathname: "/library/review", params: { id: episode.id } })} onPlay={play} onRetry={retry} onDelete={remove} />
        )}
      />
      {menu.fallback}
      {editing !== null ? <EditEpisodeSheet episode={editing} onSave={library.renameEpisode} onClose={() => setEditing(null)} /> : null}
    </View>
  )
}

const EMPTY_FILTERS: Record<LibraryFilter, string> = {
  Inbox: "Inbox is empty",
  Listening: "No episodes in progress",
  Finished: "No finished episodes",
  Archived: "No archived episodes",
}

function Separator() {
  return <View style={styles.separator} />
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <View style={styles.banner}>
      <Icon name="wifi.exclamationmark" size={18} color={colors.danger} />
      <Text style={styles.bannerText}>{message}</Text>
    </View>
  )
}

const pan: unknown = require("../../../../assets/pan-sleeping.png")

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <Image source={typeof pan === "number" ? pan : undefined} style={styles.emptyArt} accessibilityIgnoresInvertColors />
      <Text style={styles.emptyTitle}>{title}</Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.background },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: space.lg + 56 + space.md },
  banner: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.lg, marginBottom: space.sm, padding: space.md, borderRadius: 12, backgroundColor: colors.surface },
  bannerText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.lg, paddingHorizontal: space.xxl, paddingTop: 96 },
  emptyArt: { width: 160, height: 160 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.text, textAlign: "center" },
  emptyResults: { fontFamily: fonts.medium, fontSize: 17, color: colors.textSecondary, textAlign: "center", padding: space.xxl },
})
