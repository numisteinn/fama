import type { Episode, EpisodeId, Voice, VoiceRef } from "@fama/contracts"
import { Component, Subscription } from "@effect/ui"
import { Dialog, DialogEvents } from "@effect/ui-kit"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator, Story } from "@effect/ui/testing"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Redacted, Stream } from "effect"
import { AppComponent } from "~/App"
import { filterLibrary } from "~/core/libraryFilter"
import { baseModel, defaultFlags, harbourDays, withEpisodes, withPlayback } from "~/fixture"
import { globalKeyMessage } from "~/keyboardShortcuts"
import { AppMessage } from "~/message"
import { Screen } from "~/model"
import { FetchAllBookmarks } from "~/bookmarkCommands"
import { FetchFeed } from "~/feedCommands"
import { FetchAuthConfig } from "~/authCommands"
import { RequestPronunciations } from "~/command"
import { PersistTheme } from "~/browser/theme"
import { Playback } from "~/playback/model"
import { appSubscriptions } from "~/subscription"
import { OpenFilePickerOnKey } from "~/view/addBar"
import { COMMAND_PALETTE_DIALOG_ID } from "~/view/commandPalette"
import { required } from "../../../test/required.ts"

const keydown = (key: string, options: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options })

const libraryKeys = { canRead: false, canSearch: true }

const voice = (id: string, name: string, language: string): Voice => ({
  id: id as VoiceRef,
  engine: "kokoro",
  name,
  language,
  gender: null,
  previewUrl: null,
})

const heart = voice("kokoro:af_heart", "Heart", "en")

const reviewEpisode: Episode = {
  ...harbourDays,
  id: "harbour-year" as EpisodeId,
  title: "Harbour Year",
  durationMs: null,
  chapters: [],
  bookUrl: null,
  job: { _tag: "Review" },
}

/** A Library model with a voice, so navigation to Voice Lab and Review Studio needs no fetch. */
const shellModel = (list: ReadonlyArray<Episode> = [harbourDays]) => ({
  ...withEpisodes(baseModel(), list),
  voices: [heart],
})

const loaded = (episode: Episode) =>
  withPlayback(withEpisodes(baseModel(), [episode]), Playback.Loaded({
    episodeId: episode.id,
    chapter: 0,
    offsetMs: 0,
    url: required(episode.chapters[0]).url,
    isPlaying: false,
    isWaiting: false,
  }))

const button = (name: string) => HtmlLocator.role("button", { name })

describe("the shell keys", () => {
  it("⌘K and Ctrl+K open the palette from anywhere, but never on repeat or with Option", () => {
    const opens = Option.some(AppMessage.ToggledCommandPalette())
    for (const modifier of [{ metaKey: true }, { ctrlKey: true }]) {
      const event = keydown("k", modifier)
      expect(globalKeyMessage(event, libraryKeys)).toEqual(opens)
      expect(event.defaultPrevented).toBe(true)
    }
    expect(globalKeyMessage(keydown("K", { metaKey: true }), libraryKeys)).toEqual(opens)

    // The palette key ignores the focused control, unlike the playback keys.
    const seen: Array<Option.Option<AppMessage>> = []
    for (const control of [document.createElement("input"), document.createElement("button")]) {
      control.addEventListener("keydown", (focused) => {
        seen.push(globalKeyMessage(focused, libraryKeys))
      }, { once: true })
      control.dispatchEvent(keydown("k", { metaKey: true }))
    }
    expect(seen).toEqual([opens, opens])

    for (const blocked of [{ repeat: true }, { altKey: true }]) {
      const event = keydown("k", { metaKey: true, ...blocked })
      expect(globalKeyMessage(event, libraryKeys)).toEqual(Option.none())
      expect(event.defaultPrevented).toBe(false)
    }
  })
})

describe("sidebar navigation", () => {
  it.effect("each row opens its screen and marks itself current", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given({ ...shellModel([harbourDays, reviewEpisode]), theme: "dark" })
        .expectMount(OpenFilePickerOnKey())
        .expect(button("Settings")).toBeAbsent()
        .click(button("Notebook"))
        .expect(button("Notebook")).toHaveAttribute("aria-current", "page")
        .expect(HtmlLocator.role("heading", { name: "Notebook" })).toExist()
        .resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 1, items: [] }))
        .expect(Locator.text("No bookmarks yet.")).toExist()
        .click(button("Voice Lab"))
        .expect(button("Voice Lab")).toHaveAttribute("aria-current", "page")
        .expect(Locator.inside(Locator.attr("aria-label", "Breadcrumb"), Locator.tag("strong"))).toHaveText("Voice Lab")
        .resolve(RequestPronunciations, AppMessage.SucceededFetchPronunciations({ generation: 0, rules: [] }))
        .expect(button("Voice Lab")).toHaveAttribute("aria-current", "page")
        .click(button("Feed & Settings"))
        .expect(button("Feed & Settings")).toHaveAttribute("aria-current", "page")
        .expect(HtmlLocator.role("heading", { name: "Feed, Devices & Settings" })).toExist()
        .expect(button("Dark Obsidian")).toHaveAttribute("aria-pressed", "true")
        .expect(button("Cream Light")).toHaveAttribute("aria-pressed", "false")
        .resolve(FetchFeed, AppMessage.SucceededFetchFeed({ generation: 0, url: Redacted.make("https://example.test/feed/t.xml") }))
        .resolve(FetchAuthConfig, AppMessage.GotAuthConfig({ origin: "", openId: 1, config: { email: false, apple: false } }))
        .click(button("Review Studio"))
        .expect(button("Review Studio")).toHaveAttribute("aria-current", "page")
        .expect(Locator.inside(Locator.attr("aria-label", "Breadcrumb"), Locator.tag("strong")))
        .toHaveText("Review Studio")
        .expect(button("Play Harbour Days")).toBeAbsent()
        .click(button("Home"))
        .expectMount(OpenFilePickerOnKey())
        .expect(button("Home")).toHaveAttribute("aria-current", "page")
        .expect(button("Play Harbour Days")).toExist()
    }),
  )

  it("navigation sets the screen, and Review Studio needs a waiting episode", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(AppComponent, defaultFlags())
      story.given(shellModel([harbourDays, reviewEpisode]))
      story.send(AppMessage.ClickedNavigate({ destination: "Notebook" }))
      expect(story.model.screen).toEqual(Screen.Notebook())
      story.resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 1, items: [] }))
      story.send(AppMessage.ClickedNavigate({ destination: "Voices" }))
      expect(story.model.screen).toEqual(Screen.Voices())
      story.resolve(RequestPronunciations, AppMessage.SucceededFetchPronunciations({ generation: 0, rules: [] }))
      story.send(AppMessage.ClickedNavigate({ destination: "Settings" }))
      expect(story.model.screen).toEqual(Screen.Settings())
      story.resolve(FetchFeed, AppMessage.SucceededFetchFeed({ generation: 0, url: Redacted.make("https://example.test/feed/t.xml") }))
      story.resolve(FetchAuthConfig, AppMessage.GotAuthConfig({ origin: "", openId: 1, config: { email: false, apple: false } }))
      story.send(AppMessage.ClickedNavigate({ destination: "Review" }))
      expect(story.model.screen).toEqual(Screen.Review({ episodeId: reviewEpisode.id, openId: 1 }))
      story.send(AppMessage.ClickedNavigate({ destination: "Home" }))
      expect(story.model.screen).toEqual(Screen.Library())

      const quiet = yield* Story.make(AppComponent, defaultFlags())
      quiet.given(shellModel([]))
      quiet.send(AppMessage.ClickedNavigate({ destination: "Review" }))
      expect(quiet.model.screen).toEqual(Screen.Library())
    }).pipe(Effect.scoped, Effect.runSync),
  )
})

describe("smart shelves", () => {
  const icelandic: Episode = { ...harbourDays, id: "is-book" as EpisodeId, title: "Íslensk bók", language: "is-IS" }
  const archived: Episode = {
    ...harbourDays,
    id: "old-days" as EpisodeId,
    title: "Old Days",
    archivedAt: "2026-11-25T10:30:00.000Z",
  }
  const list = [harbourDays, icelandic, archived]
  const row = (title: string) => HtmlLocator.role("button", { name: `Play ${title}` })

  it("a shelf narrows the Library rows and writes the query", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given(shellModel(list))
        .expectMount(OpenFilePickerOnKey())
        .expect(row("Harbour Days")).toExist()
        .click(button("Á íslensku"))
        .expect(button("Á íslensku")).toHaveAttribute("aria-current", "page")
        .expect(row("Íslensk bók")).toExist()
        .expect(row("Harbour Days")).toBeAbsent()
        .click(button("Under 20 min"))
        .expect(button("Under 20 min")).toHaveAttribute("aria-current", "page")
        .expect(row("Harbour Days")).toExist()
        .expect(row("Íslensk bók")).toExist()
        .expect(row("Old Days")).toBeAbsent()
        .click(button("Books & PDFs"))
        .expect(button("Books & PDFs")).toHaveAttribute("aria-current", "page")
        .expect(row("Harbour Days")).toExist()
        .expect(row("Old Days")).toBeAbsent()
        .click(button("Archive"))
        .expect(button("Archive")).toHaveAttribute("aria-current", "page")
        .expect(row("Old Days")).toExist()
        .expect(row("Harbour Days")).toBeAbsent()

      const story = yield* Story.make(AppComponent, defaultFlags())
      story.given(shellModel(list))
      story.send(AppMessage.SelectedSmartShelf({ shelf: "Icelandic" }))
      expect(story.model.libraryQuery).toEqual({ ...baseModel().libraryQuery, filter: "Inbox", shelf: "Icelandic" })
      story.send(AppMessage.SelectedSmartShelf({ shelf: "Archive" }))
      expect(story.model.libraryQuery).toEqual({ ...baseModel().libraryQuery, filter: "Archived", shelf: "All" })

      const { rows } = filterLibrary(list, {}, { ...baseModel().libraryQuery, filter: "Inbox", shelf: "Icelandic" })
      expect(rows.map((entry) => entry.episode.id)).toEqual([icelandic.id])
    }).pipe(Effect.scoped, Effect.runSync),
  )
})

describe("theme", () => {
  it("the toggle persists the next theme and the subscription paints the root", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given({ ...shellModel(), theme: "dark" })
        .expectMount(OpenFilePickerOnKey())
        .expect(button("Toggle theme")).toExist()
        .click(button("Toggle theme"))
        .expectExact(PersistTheme.make({ theme: "light" }))
        .resolve(PersistTheme, Component.noop)

      const story = yield* Story.make(AppComponent, defaultFlags())
      story.given({ ...shellModel(), theme: "dark" })
      story.send(AppMessage.ToggledTheme())
        .expectExact(PersistTheme.make({ theme: "light" }))
        .resolve(PersistTheme, Component.noop)
      expect(story.model.theme).toBe("light")

      const model = { ...shellModel(), theme: "light" as const }
      const painted = appSubscriptions({ model })
        .filter((entry): entry is Exclude<typeof entry, false> => entry !== false)
        .find((entry) => entry.name === "app/theme")
      expect(painted).toBeDefined()
      if (painted === undefined) return
      const stream = painted.stream as Stream.Stream<AppMessage>
      try {
        yield* Effect.scoped(Effect.gen(function* () {
          yield* Effect.forkScoped(Stream.runDrain(stream))
          yield* Effect.yieldNow
          yield* Effect.yieldNow
          expect(document.documentElement.dataset.theme).toBe("light")
        }))
      } finally {
        delete document.documentElement.dataset.theme
      }
    }).pipe(Effect.scoped, Effect.runSync),
  )
})

describe("the ⌘K palette", () => {
  const search = HtmlLocator.role("combobox", { name: "Search episodes, screens, or commands", hidden: true })
  const option = (name: RegExp) => HtmlLocator.role("option", { name, hidden: true })
  const palette = Locator.attr("id", COMMAND_PALETTE_DIALOG_ID)
  const shortcuts = Locator.attr("id", "keyboard-shortcuts")
  const open = () => Option.getOrThrow(globalKeyMessage(keydown("k", { metaKey: true }), libraryKeys))

  it("opens over a loaded player, filters, moves, runs and closes beside the shortcuts dialog", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given(loaded(harbourDays)).expectMount(OpenFilePickerOnKey())
      expect(scene.subscriptions).toContain("app/playerKeys")

      scene
        .subscription(Subscription.keyOf("app/globalKeys", [false, true]), open())
        .expect(palette).toExist()
      scene
        .expect(search).toExist()
      expect(scene.subscriptions).not.toContain("app/playerKeys")

      scene
        .type(search, "notebook")
        .expect(option(/Go to Notebook/)).toExist()
        .expect(option(/Go to Voice Lab/)).toBeAbsent()
        .type(search, "")
        .keydown(search, "ArrowDown")
        .expect(option(/Go to Notebook/)).toHaveAttribute("aria-selected", "true")
        .keydown(search, "ArrowUp")
        .expect(option(/Go to Home & Library/)).toHaveAttribute("aria-selected", "true")
        .keydown(search, "ArrowDown")
        .keydown(search, "Enter")
        .expect(palette).toBeAbsent()
        .expect(HtmlLocator.role("heading", { name: "Notebook" })).toExist()
        .resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 1, items: [] }))

      // A row click runs the item it stands for.
      scene
        .click(button("Open command palette"))
        .expect(palette).toExist()
        .type(search, "notebook")
        .click(option(/Go to Notebook/))
        .resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 2, items: [] }))
        .expect(palette).toBeAbsent()

      // The keyed palette closes on its own, leaving the unkeyed shortcuts dialog alone.
      scene
        .click(button("Open command palette"))
        .childEmit(Dialog, COMMAND_PALETTE_DIALOG_ID, DialogEvents.RequestedClose({ reason: "close-press" }))
        .expect(palette).toBeAbsent()
        .subscription(
          Subscription.keyOf("app/globalKeys", [false, false]),
          Option.getOrThrow(globalKeyMessage(keydown("?"), libraryKeys)),
        )
        .expect(shortcuts).toExist()
        .childEmit(Dialog, DialogEvents.RequestedClose({ reason: "close-press" }))
        .expect(shortcuts).toBeAbsent()
    }).pipe(Effect.scoped, Effect.runSync),
  )
})

describe("Read-Along over Review", () => {
  const textEpisode: Episode = {
    ...harbourDays,
    chapters: [
      { ...required(harbourDays.chapters[0]), timingUrl: "/timing.json" },
      { ...required(harbourDays.chapters[1]), timingUrl: "/timing.json" },
    ],
  }
  const playing = withPlayback(withEpisodes(baseModel(), [textEpisode, reviewEpisode]), Playback.Loaded({
    episodeId: textEpisode.id,
    chapter: 0,
    offsetMs: 0,
    url: required(textEpisode.chapters[0]).url,
    isPlaying: false,
    isWaiting: false,
  }))
  const onReview = {
    ...playing,
    voices: [heart],
    screen: Screen.Review({ episodeId: reviewEpisode.id, openId: 1 }),
  }
  const review = Screen.Review({ episodeId: reviewEpisode.id, openId: 1 })

  it("opening Read-Along keeps Review, and closing it leaves Review in place", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(AppComponent, defaultFlags())
      story.given(onReview)
      story.send(AppMessage.ClickedToggleReader())
      expect(Option.getOrThrow(story.model.maybeReaderEpisodeId)).toBe(textEpisode.id)
      expect(story.model.screen).toEqual(review)
      story.send(AppMessage.ClickedToggleReader())
      expect(Option.isNone(story.model.maybeReaderEpisodeId)).toBe(true)
      expect(story.model.screen).toEqual(review)

      story.send(AppMessage.ClickedNavigate({ destination: "ReadAlong" }))
      expect(Option.getOrThrow(story.model.maybeReaderEpisodeId)).toBe(textEpisode.id)
      expect(story.model.screen).toEqual(review)
    }).pipe(Effect.scoped, Effect.runSync),
  )

  it.effect("the crumb names Read-Along while it covers the Review screen", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(AppComponent, defaultFlags())
      scene.given({ ...onReview, maybeReaderEpisodeId: Option.some(textEpisode.id) })
        .expect(Locator.inside(Locator.attr("aria-label", "Breadcrumb"), Locator.tag("strong")))
        .toHaveText("Read-Along")
    }),
  )
})
