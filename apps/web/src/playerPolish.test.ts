import type { Episode } from "@fama/contracts"
import { Component, Subscription } from "@effect/ui"
import { Dialog, DialogEvents } from "@effect/ui-kit"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator, Story } from "@effect/ui/testing"
import { expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { AppComponent } from "~/App"
import { StoreSetting } from "~/command"
import { SetAudioRate } from "~/core/audio"
import { baseModel, defaultFlags, harbourDays, withEpisodes, withPlayback } from "~/fixture"
import { globalKeyMessage, playerKeyMessage } from "~/keyboardShortcuts"
import { Playback } from "~/playback/model"
import { appSubscriptions } from "~/subscription"
import { OpenFilePickerOnKey } from "~/view/addBar"
import { ScrubberOverlay, TrackPointer } from "~/view/scrubberOverlay"
import { required } from "../../../test/required.ts"

const keydown = (key: string, options: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options })

const libraryKeys = { canRead: false, canSearch: true }
const readKeys = { canRead: true, canSearch: false }

const loaded = (episode: Episode) =>
  withPlayback(withEpisodes(baseModel(), [episode]), Playback.Loaded({
    episodeId: episode.id,
    chapter: 0,
    offsetMs: 0,
    url: required(episode.chapters[0]).url,
    isPlaying: false,
    isWaiting: false,
  }))

it("brackets step playback speed and issue no commands when already at the limit", () => {
  const rates = Effect.gen(function* () {
    const story = yield* Story.make(AppComponent, defaultFlags())
    story.given(loaded(harbourDays))
    const stepped = ([["]", 1.25], ["[", 1], ["[", 0.75]] as const).map(([key, rate]) => {
      story.subscription("app/playerKeys", Option.getOrThrow(playerKeyMessage(keydown(key))))
        .expectExact(StoreSetting.make({ key: "fama.rate", value: rate }), SetAudioRate.make({ rate }))
        .resolve(StoreSetting, Component.noop)
        .resolve(SetAudioRate, Component.noop)
      return story.model.rate
    })
    // At the minimum limit (0.75), `[` emits no commands.
    story.subscription("app/playerKeys", Option.getOrThrow(playerKeyMessage(keydown("[")))).expectNone()
    // At the maximum limit (3), `]` emits no commands.
    story.given({ ...loaded(harbourDays), rate: 3 })
    story.subscription("app/playerKeys", Option.getOrThrow(playerKeyMessage(keydown("]")))).expectNone()
    return stepped
  }).pipe(Effect.scoped, Effect.runSync)
  expect(rates).toEqual([1.25, 1, 0.75])
})

it.effect("R toggles Read-along for an Episode with text", () =>
  Effect.gen(function* () {
    const episode = {
      ...harbourDays,
      chapters: harbourDays.chapters.map((chapter) => ({ ...chapter, timingUrl: "/timing.json" })),
    }
    const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
    const textButton = HtmlLocator.role("button", { name: "Text" })
    scene.given(loaded(episode))
      .expectMount(OpenFilePickerOnKey())
      .subscription(Subscription.keyOf("app/globalKeys", [true, true]), Option.getOrThrow(globalKeyMessage(keydown("r"), readKeys)))
      .expect(textButton).toHaveAttribute("aria-pressed", "true")
      .subscription(Subscription.keyOf("app/globalKeys", [true, false]), Option.getOrThrow(globalKeyMessage(keydown("R"), readKeys)))
      .expect(textButton).toHaveAttribute("aria-pressed", "false")
      .expectMount(OpenFilePickerOnKey())
  }),
)

it("R leaves an Episode without text alone", () => {
  const event = keydown("r")
  expect(globalKeyMessage(event, libraryKeys)).toEqual(Option.none())
  expect(event.defaultPrevented).toBe(false)
})

it.effect("question mark toggles help, lists slash only when Library search exists, and Close dismisses it", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
    const dialog = Locator.attr("id", "keyboard-shortcuts")
    const toggle = Option.getOrThrow(globalKeyMessage(keydown("?"), libraryKeys))
    scene.given(withEpisodes(baseModel(), []))
      .expectMount(OpenFilePickerOnKey())
      .subscription(Subscription.keyOf("app/globalKeys", [false, true]), toggle)
      .expect(dialog).toExist()
      .expect(Locator.inside(dialog, Locator.tag("kbd"))).toHaveCount(8)
      .subscription(Subscription.keyOf("app/globalKeys", [false, false]), toggle)
      .expect(dialog).toBeAbsent()

    const search = document.createElement("input")
    search.id = "library-search"
    document.body.append(search)
    try {
      scene
        .subscription(Subscription.keyOf("app/globalKeys", [false, true]), toggle)
        .expect(Locator.inside(dialog, Locator.tag("kbd"))).toHaveCount(9)
        .expect(Locator.inside(dialog, Locator.attr("aria-label", "Close"))).toExist()
        .childEmit(Dialog, DialogEvents.RequestedClose({ reason: "close-press" }))
        .expect(dialog).toBeAbsent()
    } finally {
      search.remove()
    }
  }),
)

it("dialog state suppresses shortcut subscriptions cleanly", () => {
  const subKeys = (model: ReturnType<typeof loaded>) =>
    appSubscriptions({ model })
      .filter((entry): entry is Exclude<typeof entry, false> => entry !== false)
      .map((entry) => entry.key)

  const normal = subKeys(loaded(harbourDays))
  expect(normal).toContain("app/playerKeys")
  expect(normal.some((key) => key.startsWith("app/globalKeys"))).toBe(true)

  const withShortcuts = subKeys({ ...loaded(harbourDays), isShortcutsOpen: true })
  expect(withShortcuts).not.toContain("app/playerKeys")
  expect(withShortcuts.some((key) => key.startsWith("app/globalKeys"))).toBe(true)

  const withBookmarks = subKeys({ ...loaded(harbourDays), bookmarkPanelEpisodeId: harbourDays.id })
  expect(withBookmarks).not.toContain("app/playerKeys")
  expect(withBookmarks.some((key) => key.startsWith("app/globalKeys"))).toBe(false)

  const withPalette = subKeys({ ...loaded(harbourDays), isCommandPaletteOpen: true })
  expect(withPalette).not.toContain("app/playerKeys")
  expect(withPalette.some((key) => key.startsWith("app/globalKeys"))).toBe(true)
})

it.effect("only a multi-Chapter Episode renders boundary ticks", () =>
  Effect.gen(function* () {
    const first = yield* HtmlScene.make(ScrubberOverlay, { chapters: harbourDays.chapters })
    const single = yield* HtmlScene.make(ScrubberOverlay, { chapters: harbourDays.chapters.slice(0, 1) })
    const tick = Locator.attr("data-chapter-tick", "")
    const tooltip = Locator.attr("data-scrubber-tooltip", "")
    first.expectMount(TrackPointer()).expect(tick).toHaveCount(1)
      .mounted(TrackPointer, { fraction: 0.75 }).expect(tooltip).toHaveText(/0:35.*Evening/)
      .mounted(TrackPointer, { fraction: null }).expect(tooltip).toBeAbsent()
    single.expectMount(TrackPointer()).expect(tick).toBeAbsent()
      .mounted(TrackPointer, { fraction: 0.75 }).expect(tooltip).toHaveText("0:20")
  }),
)

it("focused controls and modifiers keep their keys, while Option/AltGr brackets work", () => {
  const controls: ReadonlyArray<HTMLElement> = [
    document.createElement("input"),
    document.createElement("textarea"),
    document.createElement("select"),
    document.createElement("button"),
    Object.assign(document.createElement("div"), { contentEditable: "true" }),
    (() => {
      const item = document.createElement("div")
      item.setAttribute("role", "menuitem")
      return item
    })(),
  ]
  for (const control of controls) {
    const event = keydown("?")
    control.addEventListener("keydown", (focusedEvent) => {
      expect(globalKeyMessage(focusedEvent, libraryKeys)).toEqual(Option.none())
      expect(playerKeyMessage(focusedEvent)).toEqual(Option.none())
    }, { once: true })
    control.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  }
  for (const modifier of [{ metaKey: true }, { ctrlKey: true }]) {
    expect(playerKeyMessage(keydown("]", modifier))).toEqual(Option.none())
  }
  for (const modifier of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
    expect(globalKeyMessage(keydown("?", modifier), libraryKeys)).toEqual(Option.none())
  }
  // Nordic / Icelandic / German keyboards type `[` and `]` with Option (`altKey`) or AltGr (`ctrlKey + altKey`).
  expect(Option.isSome(playerKeyMessage(keydown("[", { altKey: true })))).toBe(true)
  expect(Option.isSome(playerKeyMessage(keydown("]", { altKey: true, ctrlKey: true })))).toBe(true)
})

it("slash takes focus and prevents quick find only when Library search is available", () => {
  const before = keydown("/")
  globalKeyMessage(before, libraryKeys)
  expect(before.defaultPrevented).toBe(false)

  const search = document.createElement("input")
  search.id = "library-search"
  document.body.append(search)
  try {
    const outsideLibrary = keydown("/")
    globalKeyMessage(outsideLibrary, { ...libraryKeys, canSearch: false })
    expect(outsideLibrary.defaultPrevented).toBe(false)
    const inLibrary = keydown("/")
    globalKeyMessage(inLibrary, libraryKeys)
    expect(document.activeElement).toBe(search)
    expect(inLibrary.defaultPrevented).toBe(true)
  } finally {
    search.remove()
  }
})
