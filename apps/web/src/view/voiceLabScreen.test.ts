import { Voice, type VoiceRef } from "@fama/contracts"
import { Html } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { VoiceLabScreen, VoiceLabScreenEvents, VoiceLanguageFilter } from "~/view/voiceLabScreen"

const heart = "kokoro:af_heart" as VoiceRef
const sarah = "kokoro:af_sarah" as VoiceRef
const salka = "piper:is_IS-salka-medium" as VoiceRef

const voices: ReadonlyArray<Voice> = [
  {
    id: heart,
    engine: "kokoro",
    name: "Heart",
    language: "en-US",
    gender: "female",
    previewUrl: "/voice-previews/kokoro%3Aaf_heart?v=1",
  },
  {
    id: sarah,
    engine: "kokoro",
    name: "Sarah",
    language: "en",
    gender: "female",
    previewUrl: "/voice-previews/kokoro%3Aaf_sarah?v=1",
  },
  {
    id: salka,
    engine: "piper",
    name: "Salka",
    language: "is_IS",
    gender: "female",
    previewUrl: null,
  },
]

const HostProps = Schema.Struct({
  voices: Schema.Array(Voice),
  isLoading: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  pronunciations: Schema.Boolean,
})
type HostProps = typeof HostProps.Type

const HostModel = Schema.Struct({
  languageFilter: VoiceLanguageFilter,
  selectedVoiceId: Schema.String,
  playingVoiceId: Schema.NullOr(Schema.String),
})
type HostModel = typeof HostModel.Type

/** The presentational view behind a small stateful host, so each test drives it as the app will. */
const VoiceLabHost = Html.component({
  name: "VoiceLabScreenHost",
  props: HostProps,
  model: HostModel,
  message: VoiceLabScreenEvents,
  events: VoiceLabScreenEvents,
}).make({
  init: () => ({ languageFilter: "all", selectedVoiceId: heart, playingVoiceId: null }),
  update: {
    ChangedLanguageFilter: ($, { filter }) =>
      $.evolve({ languageFilter: filter }).emit(VoiceLabScreenEvents.ChangedLanguageFilter({ filter })),
    ToggledPreview: ($, { voiceId }) =>
      $.evolve({ playingVoiceId: $.model.playingVoiceId === voiceId ? null : voiceId })
        .emit(VoiceLabScreenEvents.ToggledPreview({ voiceId })),
    PickedDefaultVoice: ($, { voiceId }) =>
      $.evolve({ selectedVoiceId: voiceId }).emit(VoiceLabScreenEvents.PickedDefaultVoice({ voiceId })),
  },
  view: (h, model) =>
    h.div.children(
      VoiceLabScreen(
        {
          voices: h.props.voices,
          selectedVoiceId: model.selectedVoiceId,
          playingVoiceId: model.playingVoiceId,
          languageFilter: model.languageFilter,
          isLoading: h.props.isLoading,
          error: h.props.error,
          pronunciationsSlot: h.props.pronunciations
            ? h.p.class("rounded-xl border border-border bg-surface p-4").children("Pronunciation Dictionary")
            : undefined,
        },
        h,
        (event) => event,
      ),
    ),
})

const hostProps = (overrides: Partial<HostProps> = {}): HostProps => ({
  voices,
  isLoading: false,
  error: null,
  pronunciations: false,
  ...overrides,
})

const model = (overrides: Partial<HostModel> = {}): HostModel => ({
  languageFilter: "all",
  selectedVoiceId: heart,
  playingVoiceId: null,
  ...overrides,
})

/** The one `article` whose text holds `name`, so a test can read that voice card alone. */
const voiceCard = (root: Locator.Node, name: string): Locator.Node => {
  const card = Locator.elements(root).find((node) => node.tag === "article" && Locator.textOf(node).includes(name))
  if (card === undefined) throw new Error(`No voice card for ${name}`)
  return card
}

const required = <A>(value: A | undefined, description: string): A => {
  if (value === undefined) throw new Error(`Missing ${description}`)
  return value
}

const sectionOf = (root: Locator.Node): Locator.Node => {
  const section = Locator.elements(root).find((node) => node.tag === "section")
  if (section === undefined) throw new Error("No Voice Lab section")
  return section
}

describe("Voice Lab languages", () => {
  it.effect("counts each language and filters the grid when a tab is pressed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VoiceLabHost, hostProps())
      s.given(model())
        .expect(HtmlLocator.role("button", { name: "All (3)" })).toHaveAttribute("aria-pressed", "true")
        .expect(HtmlLocator.role("button", { name: "English (2)" })).toHaveAttribute("aria-pressed", "false")
        .expect(HtmlLocator.role("button", { name: "Íslenska (1)" })).toHaveAttribute("aria-pressed", "false")
        .expect(HtmlLocator.role("heading", { name: "Heart", level: 2 })).toExist()
        .expect(HtmlLocator.role("heading", { name: "Sarah", level: 2 })).toExist()
        .expect(HtmlLocator.role("heading", { name: "Salka", level: 2 })).toExist()
        .click(HtmlLocator.role("button", { name: "English (2)" }))
        .emitted(VoiceLabScreenEvents.ChangedLanguageFilter({ filter: "en" }))
        .expect(HtmlLocator.role("heading", { name: "Salka" })).toBeAbsent()
        .expect(HtmlLocator.role("heading", { name: "Heart" })).toExist()
        .expect(HtmlLocator.role("button", { name: "English (2)" })).toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: "Íslenska (1)" }))
        .emitted(VoiceLabScreenEvents.ChangedLanguageFilter({ filter: "is" }))
        .expect(HtmlLocator.role("heading", { name: "Heart" })).toBeAbsent()
        .expect(HtmlLocator.role("heading", { name: "Salka" })).toExist()
    }),
  )
})

describe("voice defaults", () => {
  it.effect("shows Default on the selected voice and picks a new default when Set default is pressed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(
        VoiceLabHost,
        hostProps({ voices: voices.filter((voice) => voice.id !== sarah) }),
      )
      s.given(model())
        .expect(HtmlLocator.role("button", { name: "Default" })).toHaveAttribute("aria-pressed", "true")
        .expect(HtmlLocator.role("button", { name: "Set default" })).toHaveAttribute("aria-pressed", "false")
        .click(HtmlLocator.role("button", { name: "Set default" }))
        .emitted(VoiceLabScreenEvents.PickedDefaultVoice({ voiceId: salka }))
        .expect(HtmlLocator.role("button", { name: "Default" })).toHaveAttribute("aria-pressed", "true")

      required(
        HtmlLocator.getByRole(voiceCard(s.root, "Salka"), "button", { name: "Default" }),
        "Default on Salka",
      )
      required(
        HtmlLocator.getByRole(voiceCard(s.root, "Heart"), "button", { name: "Set default" }),
        "Set default on Heart",
      )
    }),
  )
})

describe("voice previews", () => {
  it.effect("toggles Preview to Stop and disables a voice with no preview URL", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VoiceLabHost, hostProps())
      s.given(model())
        .expect(HtmlLocator.role("button", { name: "Preview Heart" })).toBeDisabled(false)
        .expect(HtmlLocator.role("button", { name: "Stop Heart" })).toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Preview Salka" })).toBeDisabled()
        .click(HtmlLocator.role("button", { name: "Preview Heart" }))
        .emitted(VoiceLabScreenEvents.ToggledPreview({ voiceId: heart }))
        .expect(HtmlLocator.role("button", { name: "Stop Heart" })).toExist()
        .expect(HtmlLocator.role("button", { name: "Preview Heart" })).toBeAbsent()
        .click(HtmlLocator.role("button", { name: "Stop Heart" }))
        .emitted(VoiceLabScreenEvents.ToggledPreview({ voiceId: heart }))
        .expect(HtmlLocator.role("button", { name: "Preview Heart" })).toExist()
    }),
  )
})

describe("Voice Lab states", () => {
  it.effect("shows a loading status, then an empty state, and an error alert", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VoiceLabHost, hostProps({ voices: [], isLoading: true }))
      s.given(model())
        .expect(HtmlLocator.role("status")).toHaveText("Loading voices…")
        .props(hostProps({ voices: [] }))
        .expect(HtmlLocator.role("status")).toHaveText("No voices for this language yet.")
        .props(hostProps({ voices: [], error: "Could not load voices" }))
        .expect(HtmlLocator.role("alert")).toHaveText("Could not load voices")
    }),
  )

  it.effect("renders the pronunciations slot directly below the voice grid", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(VoiceLabHost, hostProps({ pronunciations: true }))
      s.given(model())
        .expect(Locator.text("Pronunciation Dictionary")).toExist()
        .expect(Locator.text("Heart")).toExist()

      const children = sectionOf(s.root).children ?? []
      const gridIndex = children.findIndex((child) => Locator.textOf(child).includes("Heart"))
      const slotIndex = children.findIndex((child) => Locator.textOf(child).includes("Pronunciation Dictionary"))
      if (gridIndex < 0) throw new Error("No voice grid below the header")
      if (slotIndex !== gridIndex + 1) throw new Error("The pronunciations slot is not directly below the voice grid")
    }),
  )
})
