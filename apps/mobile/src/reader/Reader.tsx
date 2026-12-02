import type { Episode, Segment } from "@fama/contracts"
import * as Haptics from "expo-haptics"
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, View, type FlatListProps } from "react-native"
import { Icon, Tap } from "../components/ui"
import { bookmarkKey, buildBookmarkIndex, segmentBookmark, useBookmarks } from "../lib/bookmarks"
import { FamaPlayer, type NativeStatus } from "../player/native"
import { player } from "../player/player"
import { fonts, radius, space } from "../theme"
import { type Follow, followNext } from "./follow"
import { ReaderControls } from "./ReaderControls"
import { type ReaderPrefs, useReaderPrefs } from "./prefs"
import { nextMatch, previousMatch, searchMatches, type SearchMatch } from "./search"
import { lineOf, markAt, openingRow, rowsOf, seekTargetMs, type Mark, type Row } from "./text"
import { useReaderText } from "./useReaderText"

export function Reader({ episode, status }: { episode: Episode; status: NativeStatus }) {
  const { text, dispatch } = useReaderText(episode, status.index)
  const { prefs, palette, size, font, changePrefs } = useReaderPrefs()
  const { bookmarkIndex, saveBookmark, bookmarkNotice } = useReaderBookmarks(episode.id)
  const rows = useMemo(() => rowsOf(episode.chapters, text), [episode.chapters, text])
  const mark = markAt(episode.chapters, text, { index: status.index, positionMs: status.position * 1000 })
  const chapter = mark?.chapter
  const segment = mark?.segment
  const current = useMemo(
    () => openingRow(rows, chapter === undefined || segment === undefined ? null : { chapter, segment }, status.index),
    [rows, chapter, segment, status.index],
  )
  const [follow, setFollow] = useState<Follow | "match">("following")
  const [query, setQuery] = useState("")
  const [selection, setSelection] = useState<Mark | undefined>(undefined)
  const [reflowRow, setReflowRow] = useState<number | undefined>(undefined)
  const matches = useMemo(() => searchMatches(rows, text, query), [rows, text, query])
  const matchesBySegment = useMemo(() => new Map(matches.map((match) => [markKey(match.mark), match])), [matches])
  const matchIndex = useMemo(() => activeMatchIndex(matches, selection), [matches, selection])
  const active = matches[matchIndex]
  const { list, jump, cancelJump, onScrollToIndexFailed } = useReaderScroll()
  // A tap on "Back to now" asks for one smooth jump; the follow effect reads and clears it.
  const smooth = useRef(false)
  const visibleRow = useRef<number | undefined>(undefined)
  const lines = useRef(new Map<string, readonly { text: string; y: number }[]>())
  const [layoutVersion, setLayoutVersion] = useState(0)
  const onViewableItemsChanged = useCallback<NonNullable<FlatListProps<Row>["onViewableItemsChanged"]>>(({ viewableItems }) => {
    const index = viewableItems[0]?.index
    if (typeof index === "number") visibleRow.current = index
  }, [])

  useEffect(() => {
    void FamaPlayer.setStatusInterval?.(0.075)
    return () => {
      void FamaPlayer.setStatusInterval?.(0.5)
    }
  }, [])

  const targetIndex = follow === "following" ? current : (follow === "match" ? active?.rowIndex : undefined) ?? reflowRow
  const targetRow = targetIndex === undefined ? undefined : rows[targetIndex]
  const targetSegment = follow === "following" ? segment : follow === "match" ? active?.segmentIndex : undefined
  const targetText = targetRow === undefined ? undefined : text.chapters[targetRow.chapter]

  useEffect(() => {
    const animated = smooth.current
    smooth.current = false
    if (targetRow === undefined || targetIndex === undefined) return
    const layout = lines.current.get(targetRow.key)
    const y =
      targetRow._tag === "Paragraph" && layout && targetText?._tag === "Loaded" && targetSegment !== undefined
        ? (layout[lineOf(targetText.segments, targetRow.first, targetSegment, layout)]?.y ?? 0)
        : 0
    jump(targetIndex, -y, animated)
    return cancelJump
  }, [follow, targetIndex, targetRow, targetSegment, targetText, layoutVersion, font, size, jump, cancelJump])

  const changeQuery = (value: string) => {
    setQuery(value)
    setSelection(undefined)
    setReflowRow(undefined)
    if (value.trim() !== "") setFollow("match")
    else if (follow === "match") setFollow("scrolled")
  }
  const selectMatch = (index: number) => {
    setSelection(matches[index]?.mark)
    setReflowRow(undefined)
    setFollow("match")
  }
  const changeTypography = (change: Partial<ReaderPrefs>) => {
    if ((change.size ?? prefs.size) !== prefs.size || (change.font ?? prefs.font) !== prefs.font) {
      // The old row offsets refer to text with different line breaks.
      lines.current.clear()
      setReflowRow(visibleRow.current)
    }
    changePrefs(change)
  }

  const render = useCallback(
    ({ item }: { item: Row }) => {
      const heading = { color: palette.text, fontFamily: font.heading, fontSize: size.headingSize }
      const markStyle = { backgroundColor: palette.accent, color: palette.onAccent }
      const savedStyle = { backgroundColor: `${palette.accent}38` }
      const chapterIndex = episode.chapters[item.chapter]?.index ?? item.chapter
      const bookmarked = (sentence: Segment | undefined) =>
        sentence !== undefined && bookmarkIndex.has(bookmarkKey(chapterIndex, sentence.startMs))
      const isCurrent = (index: number | null) => item.chapter === chapter && index === segment
      const state = text.chapters[item.chapter]
      const segments = state?._tag === "Loaded" ? state.segments : []
      const pick = (index: number) => {
        const target = seekTargetMs(episode.chapters, text, { chapter: item.chapter, segment: index })
        if (target !== null) {
          Keyboard.dismiss()
          player.seek(target / 1000, true)
          setFollow(followNext({ _tag: "SentenceTap" }))
        }
      }
      const highlighted = (value: string, index: number) => {
        const match = matchesBySegment.get(markKey({ chapter: item.chapter, segment: index }))
        return highlight(value, match, match === active, palette)
      }
      if (item._tag === "Heading") {
        const spoken = item.segment
        const sentence = spoken === null ? undefined : segments[spoken]
        return (
          <Text
            accessibilityRole="header"
            style={[
              styles.heading, heading, bookmarked(sentence) && savedStyle, isCurrent(spoken) && markStyle,
            ]}
            onPress={spoken === null ? undefined : () => pick(spoken)}
            onLongPress={sentence === undefined ? undefined : () => saveBookmark(chapterIndex, sentence)}
          >
            {spoken === null ? item.title : highlighted(item.title, spoken)}
          </Text>
        )
      }
      if (item._tag === "Failed")
        return (
          <Text
            accessibilityRole="button"
            style={[styles.heading, heading]}
            onPress={() => dispatch({ _tag: "Retry", index: item.chapter })}
          >
            Retry
          </Text>
        )
      if (item._tag === "Pending") return <ActivityIndicator color={palette.muted} />
      const sentences = segments.slice(item.first, item.last + 1)
      return (
        <Text
          style={[styles.paragraph, { color: palette.text, fontFamily: font.body, fontSize: size.fontSize, lineHeight: size.lineHeight }]}
          accessibilityActions={sentences.map((s, i) => ({ name: String(i), label: s.text }))}
          onAccessibilityAction={(event) => {
            const offset = Number(event.nativeEvent.actionName)
            if (Number.isInteger(offset) && sentences[offset]) pick(item.first + offset)
          }}
          onTextLayout={({ nativeEvent }) => {
            const old = lines.current.get(item.key)
            const next = nativeEvent.lines
            if (old?.length === next.length && next.every((l, i) => old[i]?.text === l.text && old[i].y === l.y))
              return
            lines.current.set(item.key, next)
            if (item.key === targetRow?.key) setLayoutVersion((v) => v + 1)
          }}
        >
          {sentences.map((s, offset) => {
            const index = item.first + offset
            const selected = isCurrent(index)
            return (
              <Text
                key={index}
                accessibilityRole="link"
                accessibilityState={{ selected }}
                onPress={() => pick(index)}
                onLongPress={() => saveBookmark(chapterIndex, s)}
                style={[bookmarked(s) && savedStyle, selected && markStyle]}
              >
                {offset ? " " : ""}
                {highlighted(s.text, index)}
              </Text>
            )
          })}
        </Text>
      )
    },
    [chapter, segment, targetRow, episode.chapters, text, dispatch, active, matchesBySegment, palette, font, size, bookmarkIndex, saveBookmark],
  )

  return (
    <View style={[styles.reader, { backgroundColor: palette.background }]}>
      <ReaderControls
        query={query}
        matchIndex={matchIndex}
        matchCount={matches.length}
        prefs={prefs}
        onQuery={changeQuery}
        onPrevious={() => selectMatch(previousMatch(matchIndex, matches.length))}
        onNext={() => selectMatch(nextMatch(matchIndex, matches.length))}
        onPrefs={changeTypography}
      />
      <FlatList
        key={`${prefs.size}.${prefs.font}`}
        ref={list}
        data={rows}
        renderItem={render}
        keyExtractor={rowKey}
        windowSize={5}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        onViewableItemsChanged={onViewableItemsChanged}
        onScrollBeginDrag={() => {
          cancelJump()
          setReflowRow(undefined)
          setFollow(followNext({ _tag: "DragStart" }))
        }}
        onScrollToIndexFailed={onScrollToIndexFailed}
      />
      {follow !== "following" && (
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Back to now"
          onPress={() => {
            Keyboard.dismiss()
            smooth.current = true
            setFollow(followNext({ _tag: "BackToNow" }))
          }}
          style={[styles.follow, { backgroundColor: palette.surface }]}
        >
          <Icon name="arrow.down" size={16} color={palette.accent} />
          <Text style={[styles.action, { color: palette.accent }]}>Back to now</Text>
        </Tap>
      )}
      {bookmarkNotice === null ? null : (
        <View pointerEvents="none" style={[styles.notice, { backgroundColor: palette.surface }]}>
          <Text accessibilityRole="alert" style={[styles.action, { color: palette.text }]}>{bookmarkNotice}</Text>
        </View>
      )}
    </View>
  )
}

function useReaderBookmarks(episodeId: Episode["id"]) {
  const { bookmarks, create } = useBookmarks(episodeId)
  const bookmarkIndex = useMemo(() => buildBookmarkIndex(bookmarks), [bookmarks])
  const [bookmarkNotice, setNotice] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const saveBookmark = useCallback((chapterIndex: number, sentence: Segment) => {
    const show = (message: string) => {
      clearTimeout(timer.current)
      setNotice(message)
      timer.current = setTimeout(() => setNotice(null), 2500)
    }
    void create(episodeId, segmentBookmark(chapterIndex, sentence)).then(
      () => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        show("Bookmark saved")
      },
      () => show("Could not save Bookmark"),
    )
  }, [create, episodeId])
  return { bookmarkIndex, saveBookmark, bookmarkNotice }
}

function useReaderScroll() {
  const list = useRef<FlatList<Row>>(null)
  const pending = useRef<{ index: number; viewOffset: number; measured: number; stalls: number } | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const cancelJump = useCallback(() => {
    clearTimeout(timer.current)
    pending.current = undefined
  }, [])

  const scroll = useCallback((index: number, viewOffset: number, animated: boolean) => {
    const view = list.current
    if (view === null || index < 0 || index >= (view.props.data?.length ?? 0)) return
    view.scrollToIndex({ index, viewOffset, animated })
  }, [])

  const jump = useCallback((index: number, viewOffset: number, animated: boolean) => {
    cancelJump()
    pending.current = { index, viewOffset, measured: -1, stalls: 0 }
    scroll(index, viewOffset, animated)
  }, [cancelJump, scroll])

  const onScrollToIndexFailed: NonNullable<FlatListProps<Row>["onScrollToIndexFailed"]> = ({ index, highestMeasuredFrameIndex }) => {
    const target = pending.current
    if (target?.index !== index) return
    target.stalls = highestMeasuredFrameIndex > target.measured ? 0 : target.stalls + 1
    target.measured = highestMeasuredFrameIndex
    if (target.stalls >= 4) return
    // FlatList clamps to its measured tail. Advance that tail until it reaches the target.
    list.current?.scrollToEnd({ animated: false })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => scroll(index, target.viewOffset, false), 80)
  }

  return { list, jump, cancelJump, onScrollToIndexFailed }
}

const markKey = (mark: Mark) => `${mark.chapter}.${mark.segment}`

function activeMatchIndex(matches: ReadonlyArray<SearchMatch>, selected: Mark | undefined) {
  if (matches.length === 0) return -1
  return Math.max(0, matches.findIndex(({ mark }) => mark.chapter === selected?.chapter && mark.segment === selected.segment))
}

function highlight(value: string, match: SearchMatch | undefined, active: boolean, palette: ReturnType<typeof useReaderPrefs>["palette"]) {
  if (match === undefined) return value
  const children: ReactNode[] = []
  const style = active
    ? { backgroundColor: palette.activeMatch, color: palette.onActiveMatch }
    : { backgroundColor: palette.match, color: palette.onMatch }
  let offset = 0
  for (const { start, end } of match.ranges) {
    children.push(value.slice(offset, start), <Text key={start} style={style}>{value.slice(start, end)}</Text>)
    offset = end
  }
  children.push(value.slice(offset))
  return children
}

const rowKey = (item: Row) => item.key

const styles = StyleSheet.create({
  reader: { flex: 1, alignSelf: "stretch" },
  listContent: { paddingBottom: 64 },
  paragraph: { marginBottom: space.md },
  heading: { marginVertical: space.md },
  follow: {
    position: "absolute",
    bottom: space.md,
    alignSelf: "center",
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  notice: {
    position: "absolute",
    bottom: 56,
    alignSelf: "center",
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  action: { fontFamily: fonts.bold, fontSize: 15 },
})
