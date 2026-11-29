import type { Voice } from "@fama/contracts"

type PreviewVoice = Pick<Voice, "id" | "previewUrl">

export function resolveVoicePreviewUrl(origin: string, path: string | null): string | null {
  return path === null ? null : `${origin.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`
}

type Playback = {
  pauseEpisode: () => void
  play: (url: string, onEnd: () => void) => Promise<void>
  stop: () => void
  onActiveChange: (voice: Voice["id"] | null) => void
}

export function createVoicePreview(playback: Playback) {
  let active: { voice: Voice["id"] } | null = null

  const stop = () => {
    if (active === null) return
    active = null
    playback.stop()
    playback.onActiveChange(null)
  }

  const start = async (attempt: NonNullable<typeof active>, url: string) => {
    const end = () => {
      if (active === attempt) stop()
    }
    try {
      playback.pauseEpisode()
      await playback.play(url, end)
    } catch {
      end()
    }
  }

  return {
    toggle(origin: string, voice: PreviewVoice) {
      const url = resolveVoicePreviewUrl(origin, voice.previewUrl)
      if (url === null) return
      const alreadyActive = active?.voice === voice.id
      stop()
      if (alreadyActive) return

      const attempt = { voice: voice.id }
      active = attempt
      playback.onActiveChange(voice.id)
      void start(attempt, url)
    },
    stop,
  }
}
