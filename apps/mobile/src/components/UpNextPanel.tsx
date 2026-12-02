import type { Episode } from "@fama/contracts"
import { useEffect, useMemo } from "react"
import { FlatList, StyleSheet, Text, View } from "react-native"
import { useLibrary } from "../lib/library"
import { useQueue } from "../lib/queue"
import { colors, fonts, space } from "../theme"
import { Icon, Tap } from "./ui"

export function UpNextPanel() {
  const queue = useQueue()
  const { episodes } = useLibrary()
  const byId = useMemo(() => new Map(episodes.map((episode) => [episode.id, episode])), [episodes])
  const { refresh } = queue
  useEffect(() => { void refresh() }, [refresh])

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Up Next</Text>
        <Tap style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear Up Next"
          disabled={queue.episodeIds.length === 0} onPress={() => void queue.clear()}>
          <Text style={styles.clearText}>Clear</Text>
        </Tap>
      </View>
      {queue.error === null ? null : <Text accessibilityRole="alert" style={styles.error}>{queue.error}</Text>}
      <FlatList
        data={queue.episodeIds}
        keyExtractor={(id) => id}
        ListEmptyComponent={<Text style={styles.empty}>Up Next is empty</Text>}
        renderItem={({ item: id, index }) => {
          const episode = byId.get(id)
          const title = episode?.title ?? "Unavailable Episode"
          return (
            <View style={styles.row}>
              <PlayItem episode={episode} title={title} play={queue.play} />
              <Tap accessibilityRole="button" accessibilityLabel={`Move up ${title}`}
                style={styles.action} disabled={index === 0} onPress={() => void queue.move(id, -1)}>
                <Icon name="chevron.up" size={17} />
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel={`Move down ${title}`}
                style={styles.action} disabled={index === queue.episodeIds.length - 1} onPress={() => void queue.move(id, 1)}>
                <Icon name="chevron.down" size={17} />
              </Tap>
              <Tap accessibilityRole="button" accessibilityLabel={`Remove ${title} from Up Next`}
                style={styles.action} onPress={() => void queue.remove(id)}>
                <Icon name="xmark" size={17} />
              </Tap>
            </View>
          )
        }}
      />
    </View>
  )
}

function PlayItem({ episode, title, play }: {
  episode: Episode | undefined
  title: string
  play: (episode: Episode) => void
}) {
  const ready = episode?.job._tag === "Ready" && episode.chapters.length > 0
  return (
    <Tap style={styles.play} accessibilityRole="button" accessibilityLabel={`Play ${title}`}
      disabled={!ready} onPress={() => { if (ready) play(episode) }}>
      <Icon name="play.fill" size={16} color={colors.accent} />
      <Text style={styles.title} numberOfLines={2}>{title}</Text>
    </Tap>
  )
}

const styles = StyleSheet.create({
  panel: { flex: 1, alignSelf: "stretch" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { fontFamily: fonts.bold, color: colors.text, fontSize: 22 },
  clear: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.sm },
  clearText: { fontFamily: fonts.medium, color: colors.accent, fontSize: 16 },
  empty: { fontFamily: fonts.medium, color: colors.textSecondary, textAlign: "center", padding: space.xl },
  error: { fontFamily: fonts.medium, color: colors.danger },
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  play: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm },
  title: { flex: 1, fontFamily: fonts.medium, fontSize: 16, color: colors.text },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
})
