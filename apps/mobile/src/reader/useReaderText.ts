import type { Episode } from "@fama/contracts"
import { useEffect, useMemo, useReducer } from "react"
import { useDownloads } from "../lib/downloads"
import { useSettings } from "../lib/settings"
import { readTiming } from "../lib/timing"
import { type ReaderText, type TextEvent, listed, nextLoads, update } from "./text"

/** Timing files in flight at once. */
const PARALLEL = 2

/**
 * The text of `episode` as the library lists it now. It loads the timing files it lacks, the playing chapter first.
 * New chapters of a running job load when the list has them.
 */
export function useReaderText(episode: Episode, playing: number) {
  const { api } = useSettings()
  const { localTimingUri } = useDownloads()
  const [stored, dispatch] = useReducer(
    (state: ReaderText, event: TextEvent | { _tag: "Listed"; episode: Episode }) =>
      event._tag === "Listed" ? listed(state, event.episode) : update(state, event),
    episode,
    (first) => listed(null, first),
  )
  const current = useMemo(() => listed(stored, episode), [stored, episode])
  useEffect(() => {
    dispatch({ _tag: "Listed", episode })
  }, [episode])

  useEffect(() => {
    if (!api) return
    for (const index of nextLoads(current, playing, PARALLEL)) {
      const chapter = episode.chapters[index]
      const state = current.chapters[index]
      if (!chapter?.timingUrl || state?._tag !== "Idle") continue
      const { key } = state
      dispatch({ _tag: "Started", index, key })
      readTiming(api.mediaUrl(chapter.timingUrl), localTimingUri(episode.id, chapter.index, chapter.timingUrl)).then(
        (segments) => dispatch({ _tag: "Loaded", index, key, segments }),
        () => dispatch({ _tag: "Failed", index, key }),
      )
    }
  }, [api, current, episode, localTimingUri, playing])

  return { text: current, dispatch }
}
