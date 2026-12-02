import type { Episode, EpisodeId, QueuePlacement } from "@fama/contracts"
import { useRef, useState } from "react"
import { Alert, StyleSheet, Text, View } from "react-native"
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable"
import { useDownloads } from "../lib/downloads"
import { duration, isPlayable, jobLabel } from "../lib/format"
import type { LibraryItem } from "../lib/libraryFilter"
import { usePlayerStatus } from "../player/player"
import { colors, fonts, radius, space } from "../theme"
import { Artwork } from "./Artwork"
import { Icon, Tap } from "./ui"

type Props = {
  item: LibraryItem
  onOptions: (item: LibraryItem) => void
  onReview: (episode: Episode) => void
  onPlay: (episode: Episode) => void
  onRetry: (episode: Episode) => Promise<void>
  onDelete: (episode: Episode) => void
}

export function episodeQueueActions(episode: Episode, add: (id: EpisodeId, placement: QueuePlacement) => Promise<boolean>) {
  if (episode.job._tag !== "Ready" || episode.chapters.length === 0) return []
  const enqueue = (placement: QueuePlacement) => {
    void add(episode.id, placement).then((saved) => {
      if (!saved) Alert.alert("Could not update Up Next")
    })
  }
  return [
    { label: "Play next", select: () => enqueue("next") },
    { label: "Add to queue", select: () => enqueue("last") },
  ]
}

export function EpisodeRow({ item, onOptions, onReview, onPlay, onRetry, onDelete }: Props) {
  const { episode, listening } = item
  const swipeable = useRef<SwipeableMethods>(null)
  const playable = isPlayable(episode)
  const reviewing = episode.job._tag === "Review"
  const playbackText = listening.remainingText
  const details = [
    episode.author,
    episode.job._tag === "Ready" && playbackText !== null ? null : episodeDetails(episode, listening.totalMs),
    playbackText,
  ].filter(Boolean).join(", ")
  return (
    <ReanimatedSwipeable
      ref={swipeable}
      friction={1.5}
      rightThreshold={60}
      overshootRight={false}
      renderRightActions={() => (
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`Delete ${episode.title}`}
          style={styles.delete}
          onPress={() => {
            swipeable.current?.close()
            onDelete(episode)
          }}
        >
          <Icon name="trash.fill" color={colors.text} />
          <Text style={styles.deleteText}>Delete</Text>
        </Tap>
      )}
    >
      <View style={styles.row}>
        <Tap
          style={styles.main}
          accessibilityRole="button"
          accessibilityLabel={reviewing ? `Review ${episode.title}` : episode.title}
          accessibilityValue={{ text: details }}
          accessibilityState={{ disabled: !reviewing && !playable }}
          onPress={reviewing || playable ? () => reviewing ? onReview(episode) : onPlay(episode) : undefined}
        >
          <Artwork episode={episode} size={56} rounded={radius.sm} />
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={2}>
              {episode.title}
            </Text>
            {episode.author !== null ? <Text style={styles.metaText} numberOfLines={1}>{episode.author}</Text> : null}
            <Meta item={item} />
            {listening.remainingText !== null ? (
              <View style={styles.listeningTrack}>
                <View style={[styles.progressFill, { width: `${listening.fraction * 100}%` }]} />
              </View>
            ) : null}
          </View>
        </Tap>
        {episode.job._tag === "Failed" ? <RetryButton onRetry={() => onRetry(episode)} /> : null}
        <Tap accessibilityRole="button" accessibilityLabel={`Actions for ${episode.title}`} style={styles.options} onPress={() => onOptions(item)}>
          <Icon name="ellipsis" size={20} color={colors.textSecondary} />
        </Tap>
      </View>
      {episode.job._tag === "Running" && episode.job.total > 0 ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(episode.job.done / episode.job.total) * 100}%` }]} />
        </View>
      ) : null}
    </ReanimatedSwipeable>
  )
}

function episodeDetails(episode: Episode, totalMs: number): string {
  if (episode.job._tag === "Ready") return duration(totalMs / 1000)
  return episode.job._tag === "Failed" ? episode.job.reason : jobLabel(episode.job)
}

function Meta({ item: { episode, listening } }: { item: LibraryItem }) {
  const downloads = useDownloads()
  const status = usePlayerStatus()
  const nowPlaying = status.episodeId === episode.id && status.playing
  const download = downloads.state(episode)
  const { job } = episode

  if (job._tag === "Failed") {
    return (
      <View style={styles.meta}>
        <Icon name="exclamationmark.circle.fill" size={15} color={colors.danger} />
        <Text style={[styles.metaText, styles.reason]} numberOfLines={3}>
          {job.reason}
        </Text>
      </View>
    )
  }
  const working = job._tag !== "Ready"
  const text = listening.remainingText ?? episodeDetails(episode, listening.totalMs)
  return (
    <View>
      {working ? (
        <View style={styles.meta}>
          <Icon name={job._tag === "Queued" ? "clock" : "waveform"} size={15} color={colors.accent} />
          <Text style={[styles.metaText, styles.job]} numberOfLines={1}>{jobLabel(job)}</Text>
        </View>
      ) : null}
      {!working || listening.remainingText !== null ? (
        <View style={styles.meta}>
          {nowPlaying ? <Icon name="speaker.wave.2.fill" size={15} color={colors.accent} /> : null}
          <Text style={styles.metaText} numberOfLines={1}>{text}</Text>
          {download._tag === "Done" ? <Icon name="arrow.down.circle.fill" size={15} color={colors.textSecondary} /> : null}
          {download._tag === "Downloading" ? <Text style={styles.metaText}>{`${download.done}/${download.total}`}</Text> : null}
        </View>
      ) : null}
    </View>
  )
}

function RetryButton({ onRetry }: { onRetry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel="Retry"
      disabled={busy}
      style={styles.retry}
      onPress={() => {
        setBusy(true)
        void onRetry().finally(() => setBusy(false))
      }}
    >
      <Icon name="arrow.clockwise" size={18} color={colors.text} weight="semibold" />
      <Text style={styles.retryText}>Retry</Text>
    </Tap>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 80,
    backgroundColor: colors.background,
  },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.md },
  options: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 22, color: colors.text },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontFamily: fonts.regular, fontSize: 15, color: colors.textSecondary, fontVariant: ["tabular-nums"] },
  reason: { flexShrink: 1, color: colors.danger },
  job: { flexShrink: 1, color: colors.accent },
  listeningTrack: { height: 3, borderRadius: 2, marginTop: 2, backgroundColor: colors.surfaceRaised },
  progressTrack: { position: "absolute", left: space.lg + 56 + space.md, right: space.lg, bottom: 6, height: 3, borderRadius: 2, backgroundColor: colors.surfaceRaised },
  progressFill: { height: 3, borderRadius: 2, backgroundColor: colors.accent },
  retry: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  retryText: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  delete: { width: 96, backgroundColor: "#C2352A", alignItems: "center", justifyContent: "center", gap: 4 },
  deleteText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
})
