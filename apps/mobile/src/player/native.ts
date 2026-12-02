import { type NativeModule, requireNativeModule, requireNativeView } from "expo"
import type { ColorValue, ViewProps } from "react-native"

export type Track = { url: string; title: string; durationMs: number }

export type LoadOptions = {
  episodeId: string
  title: string
  artist: string | null
  artworkUrl: string | null
  tracks: Track[]
  /** The job still makes chapters: the end of the tracks is a wait, not the end of the episode. */
  expectsMore: boolean
  /** Episode seconds. */
  position: number
  rate: number
  autoplay: boolean
}

type NextOptions = Pick<LoadOptions, "episodeId" | "title" | "artist" | "artworkUrl" | "position"> & {
  afterEpisodeId: string
  deadlineMs: number | null
}

export type NativeStatus = {
  episodeId: string | null
  /** Chapter index. */
  index: number
  /** Episode seconds. */
  position: number
  /** Episode seconds, the sum of the known chapters. */
  duration: number
  /** The listener wants playback and the queue has audio. Stays true while buffering. */
  playing: boolean
  /** Native playback intent, including while the queue is empty. Older dev clients omit it. */
  wantsPlay?: boolean
  buffering: boolean
  rate: number
  /** Played past the last known chapter. */
  ended: boolean
  /** The last chapter of a completed job reached its end with playback on. */
  finished?: boolean
  /** The previous Episode when Swift loaded this one from Up Next. */
  handoffFrom?: { episodeId: string; duration: number } | null
  error: string | null
}

/** One sample clip of Review. `error` is set when the clip could not be played. */
export type SampleStatus = { url: string; playing: boolean; error?: string | null }

declare class FamaPlayerModule extends NativeModule<{ onStatus: (status: NativeStatus) => void; onSampleStatus: (status: SampleStatus) => void }> {
  load(options: LoadOptions): Promise<void>
  /** Older dev clients can still advance in the foreground. */
  setNext?(info: NextOptions | null, tracks: Track[]): Promise<void>
  /** The episode as the library lists it now: its chapters, and whether the job still makes more. */
  updateTracks(tracks: Track[], expectsMore: boolean): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  seek(position: number): Promise<void>
  skip(delta: number): Promise<void>
  setRate(rate: number): Promise<void>
  /** Seconds between statuses while time moves (0.5 by default). Older dev clients lack it. */
  setStatusInterval?(seconds: number): Promise<void>
  unload(): Promise<void>
  getStatus(): Promise<NativeStatus>
  /** Plays one sample clip. The same clip resumes; another clip replaces it. Pauses narration. */
  playSample(url: string): Promise<void>
  pauseSample(): Promise<void>
  stopSample(): Promise<void>
}

export const FamaPlayer = requireNativeModule<FamaPlayerModule>("FamaPlayer")

/** AVRoutePickerView: AirPlay and Bluetooth outputs. */
export const RouteButton = requireNativeView<ViewProps & { tint?: ColorValue; activeTint?: ColorValue }>("FamaPlayer")
