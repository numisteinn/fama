import type { Document, Voice } from "@fama/contracts"
import { HtmlLocator, HtmlPlay, HtmlScene } from "@effect/ui/html/testing"
import { Locator, TestHost } from "@effect/ui/testing"
import { Effect, Option } from "effect"
import { describe, expect, it } from "vitest"
import type { ChapterNarrationStatus } from "~/core/narrateAgainDiff"
import { harbourDays } from "~/fixture"
import { NarrateAgainEditor } from "~/narrate-again/NarrateAgainScreen"

const storedDocument: Document = {
  title: "Harbour Days",
  author: "Fama Fixtures",
  language: "en",
  chapters: [
    { title: "Morning", text: "The harbour wakes before the town does." },
    { title: "Evening", text: "In the evening the light turns gold." },
  ],
}

const heart: Voice = {
  id: "kokoro:af_heart" as Voice["id"],
  engine: "kokoro",
  name: "Heart",
  language: "en",
  gender: null,
  previewUrl: null,
}
const sarah: Voice = { ...heart, id: "kokoro:af_sarah" as Voice["id"], name: "Sarah" }

const editorProps = (document: Option.Option<Document>) => ({
  episodeId: harbourDays.id,
  episodeTitle: harbourDays.title,
  document,
  origin: "",
  isMainPlaying: false,
  initialVoice: harbourDays.voice,
  initialSpeed: harbourDays.speed,
  voices: [heart, sarah],
  submittingTarget: Option.none(),
  maybeSubmitError: Option.none(),
})

type StudioScene = HtmlScene.Steps<typeof NarrateAgainEditor>

/** Runs the editor as a scene, so every step and assertion sees the current view. */
const studio = (document: Option.Option<Document>, steps: (scene: StudioScene) => void): Promise<void> =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const scene = yield* HtmlScene.make(NarrateAgainEditor, editorProps(document))
        steps(scene)
      }),
    ),
  )

const statusCount = (scene: StudioScene, status: ChapterNarrationStatus): number =>
  scene.all(
    Locator.inside(Locator.tag("ul"), Locator.attr("data-chapter-status", status)),
  ).length

const eveningButton = HtmlLocator.role("button", { name: "2 Evening" })
const morningButton = HtmlLocator.role("button", { name: "1 Morning" })
const eveningText = HtmlLocator.role("textbox", { name: "Text of Evening" })
const willNarrate = Locator.attr("data-chapter-status", "will-narrate")
const reused = Locator.attr("data-chapter-status", "reused")

describe("Narrate again studio", () => {
  it("marks every chapter as Reused before an edit", () =>
    studio(Option.some(storedDocument), (scene) => {
      expect(statusCount(scene, "reused")).toBe(2)
      expect(statusCount(scene, "will-narrate")).toBe(0)
    }))

  it("marks only the edited chapter as Will re-narrate", () =>
    studio(Option.some(storedDocument), (scene) => {
      scene
        .click(eveningButton)
        .type(eveningText, "Orange lanterns guide the last ship home.")
      expect(statusCount(scene, "will-narrate")).toBe(1)
      expect(statusCount(scene, "reused")).toBe(1)
      scene
        .expect(Locator.inside(eveningButton, willNarrate))
        .toExist()
        .expect(Locator.inside(morningButton, reused))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Narrate chapter edits" }))
        .toBeDisabled(false)
    }))

  it("restores Reused when the edited text matches the stored text again", () =>
    studio(Option.some(storedDocument), (scene) => {
      scene
        .click(eveningButton)
        .type(eveningText, "Orange lanterns guide the last ship home.")
      expect(statusCount(scene, "will-narrate")).toBe(1)
      scene.type(eveningText, "In the evening the light turns gold.")
      expect(statusCount(scene, "reused")).toBe(2)
      expect(statusCount(scene, "will-narrate")).toBe(0)
    }))

  it("marks every chapter as Will re-narrate when the speed changes", () =>
    studio(Option.some(storedDocument), (scene) => {
      scene.change(HtmlLocator.role("combobox", { name: "Speed" }), "1.2")
      expect(statusCount(scene, "will-narrate")).toBe(2)
      expect(statusCount(scene, "reused")).toBe(0)
    }))

  it("marks every chapter as Will re-narrate when the voice changes", async () => {
    const willNarrateCount = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(NarrateAgainEditor, editorProps(Option.some(storedDocument))).pipe(
            Effect.provide(TestHost.layer()),
          )
          yield* play.click(HtmlLocator.role("button", { name: "Voice: Heart" }))
          yield* play.click(HtmlLocator.role("menuitemradio", { name: "Sarah" }))
          return play.root.all(willNarrate).length
        }),
      ),
    )
    expect(willNarrateCount).toBe(2)
  })

  it("shows the voice-only layout when no chapter text is stored", () =>
    studio(Option.none(), (scene) => {
      scene
        .expect(Locator.text("Chapter text is not stored")).toExist()
        .expect(HtmlLocator.role("button", { name: "Narrate chapter edits" })).toBeAbsent()
        .expect(Locator.tag("ul")).toBeAbsent()
        .expect(Locator.text("Voice and speed")).toExist()
        .expect(HtmlLocator.role("combobox", { name: "Speed" })).toHaveValue("1")
      expect(statusCount(scene, "reused")).toBe(0)
      expect(statusCount(scene, "will-narrate")).toBe(0)
    }))
})
