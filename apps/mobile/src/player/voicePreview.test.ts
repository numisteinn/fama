import { VoiceRef } from "@fama/contracts"
import { describe, expect, it, vi } from "vitest"
import { createVoicePreview, resolveVoicePreviewUrl } from "./voicePreview"

const origin = "http://localhost:8788"
const salka = { id: VoiceRef.make("piper:is_IS-salka-medium"), previewUrl: "/voice-previews/piper%3Ais_IS-salka-medium?v=abc" }
const heart = { id: VoiceRef.make("kokoro:af_heart"), previewUrl: "/voice-previews/kokoro%3Aaf_heart?v=def" }
const missing = { ...heart, previewUrl: null }

function setup() {
  const calls: string[] = []
  const ends: Array<() => void> = []
  const play = vi.fn<(url: string, onEnd: () => void) => Promise<void>>((url, onEnd) => {
    calls.push(url)
    ends.push(onEnd)
    return Promise.resolve()
  })
  const onActiveChange = vi.fn<(voice: VoiceRef | null) => void>()
  const preview = createVoicePreview({
    pauseEpisode: () => calls.push("pause episode"),
    play,
    stop: () => calls.push("stop clip"),
    onActiveChange,
  })
  return { calls, ends, play, onActiveChange, ...preview }
}

describe("resolveVoicePreviewUrl", () => {
  it.each([
    [origin, salka.previewUrl],
    [`${origin}/`, salka.previewUrl],
    [`${origin}//`, salka.previewUrl.slice(1)],
  ])("joins %s and %s with one slash", (server, path) => {
    expect(resolveVoicePreviewUrl(server, path)).toBe(origin + salka.previewUrl)
  })

  it("keeps a missing preview null", () => {
    expect(resolveVoicePreviewUrl(origin, null)).toBeNull()
  })
})

describe("Voice preview playback", () => {
  it("pauses the Episode before play, then toggles the Voice off", () => {
    const preview = setup()
    preview.toggle(origin, salka)
    expect(preview.calls).toEqual(["pause episode", origin + salka.previewUrl])
    expect(preview.onActiveChange).toHaveBeenLastCalledWith(salka.id)

    preview.toggle(origin, salka)
    expect(preview.calls).toEqual(["pause episode", origin + salka.previewUrl, "stop clip"])
    expect(preview.onActiveChange).toHaveBeenLastCalledWith(null)
  })

  it("stops the previous clip before playing a different Voice", () => {
    const preview = setup()
    preview.toggle(origin, salka)
    preview.toggle(origin, heart)

    expect(preview.calls).toEqual([
      "pause episode", origin + salka.previewUrl,
      "stop clip", "pause episode", origin + heart.previewUrl,
    ])
    expect(preview.onActiveChange).toHaveBeenLastCalledWith(heart.id)
  })

  it("ignores a late finish from an earlier play of the same Voice", () => {
    const preview = setup()
    preview.toggle(origin, salka)
    preview.toggle(origin, heart)
    preview.toggle(origin, salka)
    preview.ends[0]?.()
    preview.ends[1]?.()

    expect(preview.onActiveChange).toHaveBeenLastCalledWith(salka.id)
    expect(preview.calls.at(-1)).toBe(origin + salka.previewUrl)
  })

  it("clears a finished clip and lets it play again", () => {
    const preview = setup()
    preview.toggle(origin, salka)
    preview.ends[0]?.()
    expect(preview.onActiveChange).toHaveBeenLastCalledWith(null)
    expect(preview.calls.at(-1)).toBe("stop clip")

    preview.toggle(origin, salka)
    expect(preview.play).toHaveBeenCalledTimes(2)
  })

  it("clears the active Voice if playback fails to start", async () => {
    const preview = setup()
    preview.play.mockRejectedValueOnce(new Error("Playback failed"))
    preview.toggle(origin, salka)
    await Promise.resolve()

    expect(preview.onActiveChange).toHaveBeenLastCalledWith(null)
    expect(preview.calls.at(-1)).toBe("stop clip")
  })

  it("leaves the current clip active if an old play rejects", async () => {
    const preview = setup()
    preview.play.mockRejectedValueOnce(new Error("Playback failed"))
    preview.toggle(origin, salka)
    preview.toggle(origin, heart)
    await Promise.resolve()

    expect(preview.onActiveChange).toHaveBeenLastCalledWith(heart.id)
    expect(preview.calls.at(-1)).toBe(origin + heart.previewUrl)
  })

  it("stops on close and tolerates a second cleanup on unmount", () => {
    const preview = setup()
    preview.toggle(origin, salka)
    preview.stop()
    preview.stop()
    preview.ends[0]?.()

    expect(preview.calls).toEqual(["pause episode", origin + salka.previewUrl, "stop clip"])
    expect(preview.onActiveChange.mock.calls).toEqual([[salka.id], [null]])
  })

  it("does nothing for a missing clip, including during another preview", () => {
    const preview = setup()
    preview.toggle(origin, missing)
    expect(preview.calls).toEqual([])
    expect(preview.onActiveChange).not.toHaveBeenCalled()

    preview.toggle(origin, salka)
    preview.toggle(origin, missing)
    expect(preview.calls).toEqual(["pause episode", origin + salka.previewUrl])
    expect(preview.onActiveChange).toHaveBeenLastCalledWith(salka.id)
  })
})
