import { formatBookmarksMarkdown, segmentIndexAt, type Bookmark, type CreateBookmark, type Episode } from "@fama/contracts"
import { Array as Arr, Order } from "effect"
import { File, Paths } from "expo-file-system"
import * as Haptics from "expo-haptics"
import { isAvailableAsync, shareAsync } from "expo-sharing"
import { useEffect, useMemo, useState, type ComponentProps } from "react"
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from "react-native"
import { bookmarkEpisodeOffsetMs, segmentBookmark, useBookmarks } from "../lib/bookmarks"
import { useDownloads } from "../lib/downloads"
import { clock } from "../lib/format"
import { useSettings } from "../lib/settings"
import { readTiming } from "../lib/timing"
import type { NativeStatus } from "../player/native"
import { colors, fonts, space } from "../theme"
import { Button, Icon, Tap } from "./ui"

const report = (title: string, error: unknown) => Alert.alert(title, error instanceof Error ? error.message : undefined)

export function SaveBookmarkButton({ episode, status, style }: {
  episode: Episode
  status: NativeStatus
  style: ComponentProps<typeof Tap>["style"]
}) {
  const { api } = useSettings()
  const { localTimingUri } = useDownloads()
  const { create } = useBookmarks(episode.id)
  const [saving, setSaving] = useState(false)
  const chapter = episode.chapters[status.index]

  const save = async () => {
    if (chapter === undefined || saving || api === null) return
    setSaving(true)
    try {
      const startMs = bookmarkEpisodeOffsetMs(episode, { chapterIndex: chapter.index, offsetMs: 0 })
      const offsetMs = Math.max(0, Math.min(chapter.durationMs, Math.round(status.position * 1000) - startMs))
      let input: CreateBookmark = { chapterIndex: chapter.index, offsetMs, quote: "" }
      if (chapter.timingUrl !== null) {
        const local = localTimingUri(episode.id, chapter.index, chapter.timingUrl)
        const segments = await readTiming(api.mediaUrl(chapter.timingUrl), local)
        const index = segmentIndexAt(segments, offsetMs)
        const segment = index === null ? undefined : segments[index]
        if (segment !== undefined) input = segmentBookmark(chapter.index, segment)
      }
      await create(episode.id, input)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    } catch (error) {
      report("Could not save Bookmark", error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Tap style={style} accessibilityRole="button" accessibilityLabel="Bookmark" disabled={chapter === undefined || saving || api === null}
      onPress={() => void save()}>
      {saving ? <ActivityIndicator color={colors.accent} /> : <Icon name="bookmark" size={23} />}
    </Tap>
  )
}

const inPlaybackOrder = Arr.sortBy<ReadonlyArray<Bookmark>>(
  Order.mapInput(Order.Number, ({ chapterIndex }) => chapterIndex),
  Order.mapInput(Order.Number, ({ offsetMs }) => offsetMs),
  Order.mapInput(Order.String, ({ createdAt }) => createdAt),
)

async function shareMarkdown(episode: Episode, bookmarks: ReadonlyArray<Bookmark>) {
  if (!(await isAvailableAsync())) throw new Error("Sharing is unavailable on this device.")
  const file = new File(Paths.cache, `fama-bookmarks-${Date.now()}.md`)
  try {
    file.create()
    await file.write(formatBookmarksMarkdown(episode, bookmarks))
    await shareAsync(file.uri, { mimeType: "text/markdown", UTI: "net.daringfireball.markdown" })
  } finally {
    if (file.exists) file.delete()
  }
}

export function BookmarksPanel({ episode, onSeek }: { episode: Episode; onSeek: (seconds: number) => void }) {
  const { bookmarks, pending, loading, error: loadError, refresh, update, remove } = useBookmarks(episode.id)
  const ordered = useMemo(() => inPlaybackOrder(bookmarks), [bookmarks])
  const [sharing, setSharing] = useState(false)
  useEffect(() => { void refresh() }, [refresh])

  const edit = (bookmark: Bookmark) => {
    Alert.prompt("Bookmark note", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Save", onPress: (value?: string) => {
        const note = value?.trim() ?? ""
        if (note.length > 4000) {
          Alert.alert("Use 4000 characters or fewer.")
          return
        }
        void update(bookmark, { note: note === "" ? null : note }).catch((error: unknown) => report("Could not save note", error))
      } },
    ], "plain-text", bookmark.note ?? "", "default", { userInterfaceStyle: "dark" })
  }

  const share = async () => {
    setSharing(true)
    try {
      await shareMarkdown(episode, ordered)
    } catch (error) {
      report("Could not share Markdown", error)
    } finally {
      setSharing(false)
    }
  }

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.heading}>Bookmarks</Text>
      {loadError === null ? null : <Text accessibilityRole="alert" style={styles.empty}>{loadError}</Text>}
      <FlatList
        data={ordered}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => void refresh()}
        ListEmptyComponent={loading || loadError !== null ? undefined : <Text style={styles.empty}>No Bookmarks</Text>}
        renderItem={({ item }) => {
          const seconds = bookmarkEpisodeOffsetMs(episode, item) / 1000
          return <BookmarkRow bookmark={item} time={clock(seconds)} saving={pending.has(item.id)}
            onSeek={() => onSeek(seconds)} onEdit={() => edit(item)}
            onDelete={() => void remove(item).catch((error: unknown) => report("Could not delete Bookmark", error))} />
        }}
      />
      {ordered.length > 0 ? (
        <Button title="Share Markdown" icon="square.and.arrow.up" variant="secondary" busy={sharing} disabled={pending.size > 0}
          onPress={() => void share()} />
      ) : null}
    </View>
  )
}

function BookmarkRow({ bookmark, time, saving, onSeek, onEdit, onDelete }: {
  bookmark: Bookmark
  time: string
  saving: boolean
  onSeek: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <View style={styles.row}>
      <Tap style={styles.place} accessibilityRole="button" onPress={onSeek}>
        <Text style={styles.time}>{time}</Text>
        {bookmark.quote === "" ? null : <Text style={styles.quote}>{bookmark.quote}</Text>}
        {bookmark.note === null ? null : <Text style={styles.note}>{bookmark.note}</Text>}
      </Tap>
      <Tap style={styles.action} accessibilityRole="button" accessibilityLabel={`Edit note at ${time}`}
        disabled={saving} onPress={onEdit}>
        <Icon name="pencil" size={19} />
      </Tap>
      <Tap style={styles.action} accessibilityRole="button" accessibilityLabel={`Delete Bookmark at ${time}`}
        disabled={saving} onPress={onDelete}>
        <Icon name="trash" size={19} color={colors.danger} />
      </Tap>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { flex: 1, alignSelf: "stretch", gap: space.sm, paddingVertical: space.sm },
  heading: { fontFamily: fonts.bold, fontSize: 19, color: colors.text },
  empty: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSecondary, paddingVertical: space.lg },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.separator },
  place: { flex: 1, gap: space.xs, minHeight: 44, justifyContent: "center", paddingVertical: space.md, paddingRight: space.sm },
  time: { color: colors.accent, fontFamily: fonts.bold, fontSize: 14, fontVariant: ["tabular-nums"] },
  quote: { color: colors.text, fontFamily: fonts.medium, fontSize: 16 },
  note: { color: colors.textSecondary, fontFamily: fonts.regular, fontSize: 15 },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
})
