import type { Voice } from "@fama/contracts"
import { useEffect, useState } from "react"
import { FamaPlayer } from "./native"
import { player } from "./player"
import { createVoicePreview } from "./voicePreview"

let nextClip = 0

export function useVoicePreview() {
  const [active, setActive] = useState<Voice["id"] | null>(null)
  const [preview] = useState(() => {
    let subscription: { remove(): void } | undefined
    return createVoicePreview({
      onActiveChange: setActive,
      pauseEpisode: () => player.pause(),
      play(url, onEnd) {
        // Native status carries the raw URL. Give each play a fragment so a late
        // status for the same Voice cannot end a new play. The HTTP URL is the same.
        const clip = `${url}#voice-preview-${++nextClip}`
        subscription = FamaPlayer.addListener("onSampleStatus", (status) => {
          if (status.url === clip && !status.playing) onEnd()
        })
        return FamaPlayer.playSample(clip)
      },
      stop() {
        subscription?.remove()
        subscription = undefined
        void FamaPlayer.stopSample().catch(() => {})
      },
    })
  })
  useEffect(() => preview.stop, [preview])
  return { active, ...preview }
}
