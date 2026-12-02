import type { Episode } from "@fama/contracts"
import { memo, type ReactNode } from "react"
import { ActionSheetIOS, Alert, ScrollView, StyleSheet, Text, View } from "react-native"
import { useDownloads } from "../lib/downloads"
import { clock, speed } from "../lib/format"
import { RouteButton, type NativeStatus } from "../player/native"
import { player } from "../player/player"
import type { SleepTimerMode, SleepTimerPreset } from "../player/sleepTimer"
import { sleepTimer, type useSleepTimer } from "../player/sleepTimerRuntime"
import { colors, fonts, radius, space, SPEEDS } from "../theme"
import { Artwork } from "./Artwork"
import { BookmarksPanel, SaveBookmarkButton } from "./BookmarksPanel"
import { Icon, Tap } from "./ui"
import { UpNextPanel } from "./UpNextPanel"

export { useSleepTimer } from "../player/sleepTimerRuntime"

export type PlayerPanel = "art" | "reader" | "chapters" | "bookmarks" | "queue"

export function PlayerStage({ episode, status, panel, art, renderReader }: {
  episode: Episode
  status: NativeStatus
  panel: PlayerPanel
  art: number
  renderReader: (() => ReactNode) | null
}) {
  if (panel === "reader" && renderReader !== null) return renderReader()
  if (panel === "queue") return <UpNextPanel />
  if (panel === "chapters") {
    return <Chapters episode={episode} current={status.index} onPick={(start) => player.seek(start)} />
  }
  if (panel === "bookmarks") return <BookmarksPanel episode={episode} onSeek={(seconds) => player.seek(seconds)} />
  return art > 0 ? <Artwork episode={episode} size={art} rounded={radius.lg} /> : null
}

export function chapterStarts(episode: Episode): number[] {
  let sum = 0
  return episode.chapters.map((chapter) => {
    const start = sum
    sum += chapter.durationMs / 1000
    return start
  })
}

function Chapters({ episode, current, onPick }: { episode: Episode; current: number; onPick: (start: number) => void }) {
  const starts = chapterStarts(episode)
  return (
    <ScrollView style={styles.chapters} contentContainerStyle={{ paddingVertical: space.sm }}>
      {episode.chapters.map((chapter, index) => {
        const on = index === current
        return (
          <Tap key={chapter.index} style={styles.chapterRow} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onPick(starts[index] ?? 0)}>
            <Text style={[styles.chapterIndex, on && styles.on]}>{index + 1}</Text>
            <Text style={[styles.chapterTitle, on && styles.on]} numberOfLines={2}>
              {chapter.title}
            </Text>
            <Text style={styles.chapterTime}>{clock(chapter.durationMs / 1000)}</Text>
          </Tap>
        )
      })}
    </ScrollView>
  )
}

export function PlayerTools({ episode, status, timer }: {
  episode: Episode
  status: NativeStatus
  timer: ReturnType<typeof useSleepTimer>
}) {
  return (
    <View style={styles.tools}>
      <SpeedButton rate={status.rate} />
      <SleepTimerButton mode={timer.mode} remaining={timer.remaining} a11yLabel={timer.a11yLabel} status={status} />
      <View style={styles.tool}>
        <RouteButton style={styles.route} tint={colors.text} activeTint={colors.accent} />
      </View>
      <DownloadButton episode={episode} />
      <SaveBookmarkButton episode={episode} status={status} style={styles.tool} />
    </View>
  )
}

function SpeedButton({ rate }: { rate: number }) {
  const pick = () => {
    const labels = SPEEDS.map(speed)
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [...labels, "Cancel"], cancelButtonIndex: labels.length, userInterfaceStyle: "dark" },
      (index) => {
        const value = SPEEDS[index]
        if (value !== undefined) void player.setRate(value)
      },
    )
  }
  return (
    <Tap style={styles.tool} accessibilityRole="button" accessibilityLabel={`Playback speed ${speed(rate)}`} onPress={pick}>
      <View style={styles.speedPill}>
        <Text style={styles.speedText}>{speed(rate)}</Text>
      </View>
    </Tap>
  )
}

function SleepTimerButton({
  mode,
  remaining,
  a11yLabel,
  status,
}: {
  mode: SleepTimerMode
  remaining: string | null
  a11yLabel: string
  status: { episodeId: string | null; index: number }
}) {
  const active = mode._tag !== "Off"
  const pick = () => {
    if (status.episodeId === null) return
    const options =
      mode._tag === "Off"
        ? ["15 minutes", "30 minutes", "45 minutes", "60 minutes", "End of chapter", "Cancel"]
        : mode._tag === "Countdown"
          ? ["+5 minutes", "15 minutes", "30 minutes", "45 minutes", "60 minutes", "End of chapter", "Turn off", "Cancel"]
          : ["15 minutes", "30 minutes", "45 minutes", "60 minutes", "Turn off", "Cancel"]
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex: options.length - 1,
        ...(mode._tag === "Off" ? {} : { destructiveButtonIndex: options.length - 2 }),
        userInterfaceStyle: "dark",
      },
      (index) => {
        const episodeId = status.episodeId
        if (episodeId === null) return
        const nowMs = Date.now()
        if (mode._tag === "Off") {
          if (index < 4) sleepTimer.setPreset(((index + 1) * 15) as SleepTimerPreset, nowMs, status.index, episodeId)
          else if (index === 4) sleepTimer.setPreset("EndOfChapter", nowMs, status.index, episodeId)
        } else if (mode._tag === "Countdown") {
          if (index === 0) sleepTimer.addFiveMinutes(nowMs)
          else if (index < 5) sleepTimer.setPreset((index * 15) as SleepTimerPreset, nowMs, status.index, episodeId)
          else if (index === 5) sleepTimer.setPreset("EndOfChapter", nowMs, status.index, episodeId)
          else if (index === 6) sleepTimer.off()
        } else {
          if (index < 4) sleepTimer.setPreset(((index + 1) * 15) as SleepTimerPreset, nowMs, status.index, episodeId)
          else if (index === 4) sleepTimer.off()
        }
      },
    )
  }
  return (
    <Tap style={styles.tool} accessibilityRole="button" accessibilityLabel={a11yLabel} onPress={pick}>
      <Icon name={active ? "moon.fill" : "moon"} size={25} color={active ? colors.accent : colors.text} />
      {mode._tag !== "Off" && remaining !== null ? <Text style={styles.timerText}>{remaining}</Text> : null}
    </Tap>
  )
}

const DownloadButton = memo(function DownloadButton({ episode }: { episode: Episode }) {
  const downloads = useDownloads()
  const state = downloads.state(episode)
  const ready = episode.job._tag === "Ready"
  const onPress = () => {
    if (state._tag === "Done") {
      Alert.alert("Remove download?", undefined, [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => downloads.remove(episode.id) },
      ])
    } else if (state._tag === "None") {
      downloads.download(episode).catch(() => Alert.alert("Download failed", "Check the connection and try again."))
    }
  }
  return (
    <Tap
      style={styles.tool}
      disabled={!ready || state._tag === "Downloading"}
      accessibilityRole="button"
      accessibilityLabel={state._tag === "Done" ? "Downloaded" : state._tag === "Downloading" ? "Downloading" : "Download"}
      onPress={onPress}
    >
      {state._tag === "Downloading" ? (
        <Text style={styles.downloadProgress}>{`${state.done}/${state.total}`}</Text>
      ) : (
        <Icon
          name={state._tag === "Done" ? "arrow.down.circle.fill" : "arrow.down.circle"}
          size={28}
          color={state._tag === "Done" ? colors.accent : colors.text}
          weight="regular"
        />
      )}
    </Tap>
  )
})

const styles = StyleSheet.create({
  tools: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tool: { flex: 1, maxWidth: 64, height: 52, alignItems: "center", justifyContent: "center" },
  route: { width: 36, height: 36 },
  speedPill: { minWidth: 56, height: 34, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" },
  speedText: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, fontVariant: ["tabular-nums"] },
  timerText: { marginTop: 2, fontFamily: fonts.bold, fontSize: 12, color: colors.accent, fontVariant: ["tabular-nums"] },
  downloadProgress: { fontFamily: fonts.bold, fontSize: 15, color: colors.accent, fontVariant: ["tabular-nums"] },
  chapters: { alignSelf: "stretch" },
  chapterRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingVertical: space.sm },
  chapterIndex: { width: 28, fontFamily: fonts.medium, fontSize: 15, color: colors.textTertiary, fontVariant: ["tabular-nums"] },
  chapterTitle: { flex: 1, fontFamily: fonts.medium, fontSize: 17, color: colors.text },
  chapterTime: { fontFamily: fonts.regular, fontSize: 15, color: colors.textSecondary, fontVariant: ["tabular-nums"] },
  on: { color: colors.accent },
})
