import { describe, expect, it, vi } from "vitest"
import { makeVoicePreview } from "~/playback/voicePreview"

const origin = "https://fama.example"
const heart = "/voice-previews/kokoro%3Aaf_heart?v=first"
const salka = "/voice-previews/piper%3Ais_IS-salka-medium?v=second"

describe("Voice preview audio", () => {
  it("plays a detached clip at the server origin and releases it on stop", () => {
    const clip = new Audio()
    const preview = makeVoicePreview(() => clip)
    const finished = vi.fn<() => void>()
    preview.play(origin, heart, finished)

    expect(clip.src).toBe(origin + heart)
    expect(clip.isConnected).toBe(false)
    expect(clip.paused).toBe(false)
    preview.stop()
    preview.stop()
    expect(clip.paused).toBe(true)
    expect(clip.hasAttribute("src")).toBe(false)
    expect(finished).toHaveBeenCalledTimes(1)
  })

  it("stops the old clip and ignores its late events and rejected play promise", async () => {
    const first = new Audio()
    const second = new Audio()
    const pending = Promise.withResolvers<void>()
    vi.spyOn(first, "play").mockReturnValue(pending.promise)
    const createAudio = vi.fn<() => HTMLAudioElement>(() => second).mockReturnValueOnce(first)
    const preview = makeVoicePreview(createAudio)
    const firstFinished = vi.fn<() => void>()
    const secondFinished = vi.fn<() => void>()
    preview.play(origin, heart, firstFinished)
    preview.play(origin, salka, secondFinished)
    first.dispatchEvent(new Event("error"))
    pending.reject(new Error("replaced"))
    await Promise.resolve()

    expect(first.hasAttribute("src")).toBe(false)
    expect(firstFinished).toHaveBeenCalledTimes(1)
    expect(second.paused).toBe(false)
    expect(second.src).toBe(origin + salka)
    expect(secondFinished).not.toHaveBeenCalled()
    preview.stop()
  })

  it.each(["ended", "error"])("clears the active clip after %s", (event) => {
    const clip = new Audio()
    const preview = makeVoicePreview(() => clip)
    const finished = vi.fn<() => void>()
    preview.play(origin, heart, finished)
    clip.dispatchEvent(new Event(event))
    clip.dispatchEvent(new Event(event))

    expect(finished).toHaveBeenCalledTimes(1)
    expect(clip.paused).toBe(true)
    expect(clip.hasAttribute("src")).toBe(false)
  })

  it("clears the active clip when the browser rejects play", async () => {
    const clip = new Audio()
    vi.spyOn(clip, "play").mockRejectedValue(new Error("Playback denied"))
    const preview = makeVoicePreview(() => clip)
    const finished = vi.fn<() => void>()
    preview.play(origin, heart, finished)
    await Promise.resolve()

    expect(finished).toHaveBeenCalledTimes(1)
    expect(clip.hasAttribute("src")).toBe(false)
  })
})
