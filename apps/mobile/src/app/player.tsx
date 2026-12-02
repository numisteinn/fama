import type { Episode } from "@fama/contracts"
import * as Haptics from "expo-haptics"
import { useRouter } from "expo-router"
import { useState } from "react"
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { type PlayerPanel, PlayerStage, PlayerTools, chapterStarts, useSleepTimer } from "../components/PlayerPanels"
import { Scrubber } from "../components/Scrubber"
import { Icon, Tap } from "../components/ui"
import { jobLabel } from "../lib/format"
import { useEpisode } from "../lib/library"
import { isWaiting, player, usePlayerStatus } from "../player/player"
import { Reader } from "../reader/Reader"
import { hasText } from "../reader/text"
import { colors, fonts, space } from "../theme"

export default function PlayerScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const status = usePlayerStatus()
  const episode = useEpisode(status.episodeId)
  const timer = useSleepTimer()
  const [panel, setPanel] = useState<PlayerPanel>("art")
  const reading = panel === "reader"
  const showChapters = panel === "chapters"
  const showBookmarks = panel === "bookmarks"
  const showQueue = panel === "queue"
  const [stageHeight, setStageHeight] = useState(0)

  if (!episode) {
    return (
      <View style={[styles.screen, { paddingTop: space.md }]}>
        <Tap style={styles.iconButton} accessibilityLabel="Close" onPress={() => router.back()}>
          <Icon name="chevron.down" size={24} />
        </Tap>
      </View>
    )
  }

  const canRead = hasText(episode)
  const marks = chapterStarts(episode).slice(1)
  // The artwork takes what the controls leave, up to the screen width.
  const art = Math.max(0, Math.min(width - space.xl * 2, stageHeight - space.lg * 2))

  return (
    <View style={[styles.screen, { paddingTop: space.md, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.topBar}>
        <Tap style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close player" onPress={() => router.back()}>
          <Icon name="chevron.down" size={24} />
        </Tap>
        {canRead && (
          <Tap style={styles.iconButton} accessibilityRole="button" accessibilityLabel={reading ? "Close reader" : "Read along"}
            accessibilityState={{ selected: reading }} onPress={() => setPanel(reading ? "art" : "reader")}>
            <Icon name="book" color={reading ? colors.accent : colors.text} />
          </Tap>
        )}
        <NarrateAgainButton episode={episode} onPress={() => {
          router.dismiss()
          router.navigate({ pathname: "/library/narrate-again", params: { id: episode.id } })
        }} />
        <Tap
          style={[styles.iconButton, showQueue && styles.iconButtonOn]}
          accessibilityRole="button"
          accessibilityLabel={showQueue ? "Hide Up Next" : "Up Next"}
          accessibilityState={{ selected: showQueue }}
          onPress={() => setPanel(showQueue ? "art" : "queue")}
        >
          <Icon name="text.line.first.and.arrowtriangle.forward" size={22} color={showQueue ? colors.onAccent : colors.text} />
        </Tap>
        <Tap
          style={[styles.iconButton, showChapters && styles.iconButtonOn]}
          accessibilityRole="button"
          accessibilityLabel={showChapters ? "Hide chapters" : "Chapters"}
          accessibilityState={{ selected: showChapters }}
          onPress={() => setPanel(showChapters ? "art" : "chapters")}
        >
          <Icon name="list.bullet" size={22} color={showChapters ? colors.onAccent : colors.text} />
        </Tap>
        <Tap
          style={[styles.iconButton, showBookmarks && styles.iconButtonOn]}
          accessibilityRole="button"
          accessibilityLabel={showBookmarks ? "Hide Bookmarks" : "Bookmarks"}
          accessibilityState={{ selected: showBookmarks }}
          onPress={() => setPanel(showBookmarks ? "art" : "bookmarks")}
        >
          <Icon name="text.badge.star" size={22} color={showBookmarks ? colors.onAccent : colors.text} />
        </Tap>
      </View>

      <View style={styles.stage} onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}>
        <PlayerStage
          episode={episode}
          status={status}
          panel={panel}
          art={art}
          renderReader={canRead ? () => <Reader key={episode.id} episode={episode} status={status} /> : null}
        />
      </View>

      <EpisodeInfo episode={episode} index={status.index} />

      <Scrubber position={status.position} duration={status.duration} marks={marks} onSeek={(position) => player.seek(position)} />

      <View style={styles.transport}>
        <Tap style={styles.skip} accessibilityRole="button" accessibilityLabel="Back 15 seconds" onPress={() => player.skip(-15)}>
          <Icon name="gobackward.15" size={40} weight="regular" />
        </Tap>
        <Tap
          style={styles.play}
          accessibilityRole="button"
          accessibilityLabel={status.playing ? "Pause" : "Play"}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
            player.toggle()
          }}
        >
          {isWaiting(status, episode) ? (
            <ActivityIndicator size="large" color={colors.onAccent} />
          ) : (
            <Icon name={status.playing ? "pause.fill" : "play.fill"} size={44} color={colors.onAccent} weight="bold" />
          )}
        </Tap>
        <Tap style={styles.skip} accessibilityRole="button" accessibilityLabel="Forward 30 seconds" onPress={() => player.skip(30)}>
          <Icon name="goforward.30" size={40} weight="regular" />
        </Tap>
      </View>

      <PlayerTools episode={episode} status={status} timer={timer} />
    </View>
  )
}

function NarrateAgainButton({ episode, onPress }: { episode: Episode; onPress: () => void }) {
  if (episode.job._tag !== "Ready" && episode.job._tag !== "Failed") return null
  return (
    <Tap style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Narrate again" onPress={onPress}>
      <Icon name="pencil" size={20} />
    </Tap>
  )
}

function EpisodeInfo({ episode, index }: { episode: Episode; index: number }) {
  const chapter = episode.chapters[index]
  return (
    <View style={styles.info}>
      <Text style={styles.title} numberOfLines={2}>
        {episode.title}
      </Text>
      {episode.chapters.length > 1 && chapter ? (
        <Text style={styles.chapter} numberOfLines={1}>
          {`${index + 1}/${episode.chapters.length} · ${chapter.title}`}
        </Text>
      ) : episode.author ? (
        <Text style={styles.chapter} numberOfLines={1}>
          {episode.author}
        </Text>
      ) : null}
      {episode.job._tag === "Running" || episode.job._tag === "Queued" ? (
        <View style={styles.job}>
          <Icon name="waveform" size={14} color={colors.accent} />
          <Text style={styles.jobText}>{jobLabel(episode.job)}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space.xl },
  topBar: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: -space.sm },
  iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  iconButtonOn: { backgroundColor: colors.accent },
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  info: { gap: 4, marginBottom: space.sm },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, color: colors.text },
  chapter: { fontFamily: fonts.medium, fontSize: 16, color: colors.textSecondary },
  job: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  jobText: { fontFamily: fonts.medium, fontSize: 14, color: colors.accent },
  transport: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.md, marginTop: space.lg, marginBottom: space.xl },
  skip: { width: 76, height: 76, alignItems: "center", justifyContent: "center" },
  play: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
})
