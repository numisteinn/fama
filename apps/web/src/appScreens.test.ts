import { BookmarkId, VoiceRef } from "@fama/contracts"
import { Component } from "@effect/ui"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { it } from "@effect/vitest"
import { Effect, Redacted } from "effect"
import { AppComponent } from "~/App"
import { FetchAllBookmarks, DeleteBookmark } from "~/bookmarkCommands"
import { FetchEpisodes, RequestPronunciations, StoreSetting } from "~/command"
import { VoiceLab, VoiceLabEvents, VoiceLabComponent } from "~/components/VoiceLab"
import { CopyFeedText, FetchFeed, RotateFeed, WaitBeforeResetFeedCopied } from "~/feedCommands"
import { baseModel, defaultFlags, harbourDays, queuedArticle, withEpisodes } from "~/fixture"
import { AppMessage } from "~/message"
import { PersistTheme } from "~/browser/theme"
import { OpenFilePickerOnKey } from "~/view/addBar"
import { FetchAuthConfig } from "~/authCommands"

const button = (name: string) => HtmlLocator.role("button", { name })
const mark = {
  id: BookmarkId.make("saved-morning"), episodeId: harbourDays.id, chapterIndex: 0, offsetMs: 1000,
  endOffsetMs: null, quote: "The harbour is quiet", note: "Remember this", createdAt: harbourDays.createdAt,
  updatedAt: harbourDays.createdAt,
}
const heart = { id: VoiceRef.make("kokoro:af_heart"), name: "Heart", language: "en", engine: "kokoro", gender: null, previewUrl: null }

it.effect("Notebook opens with all Bookmarks and filters the returned data", () => Effect.gen(function* () {
  const s = yield* HtmlScene.make(AppComponent, defaultFlags())
  s.given(withEpisodes(baseModel(), [harbourDays]))
    .expectMount(OpenFilePickerOnKey())
    .click(button("Notebook"))
    .expectExact(FetchAllBookmarks.make({ connection: baseModel().connection, generation: 0, request: 1 }))
    .resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 1, items: [mark] }))
    .expect(Locator.text(mark.quote)).toExist()
    .type(HtmlLocator.role("searchbox", { name: "Search bookmarks" }), "absent")
    .expect(Locator.text(mark.quote)).toBeAbsent()
    .type(HtmlLocator.role("searchbox", { name: "Search bookmarks" }), "harbour")
    .expect(Locator.text(mark.quote)).toExist()
    .click(button("Delete bookmark at 0:01"))
    .expect(Locator.text(mark.quote)).toExist()
    .resolve(DeleteBookmark, AppMessage.SucceededDeleteBookmark({ generation: 0, episodeId: harbourDays.id, id: mark.id }))
    .resolve(FetchAllBookmarks, AppMessage.SucceededFetchAllBookmarks({ generation: 0, request: 2, items: [] }))
    .expect(Locator.text(mark.quote)).toBeAbsent()
}))

it.effect("Voice Lab fetches rules and sends the chosen default to the App", () => Effect.gen(function* () {
  const s = yield* HtmlScene.make(AppComponent, defaultFlags())
  s.given({ ...withEpisodes(baseModel(), []), voices: [heart] })
    .expectMount(OpenFilePickerOnKey())
    .click(button("Voice Lab"))
    .resolve(RequestPronunciations, AppMessage.SucceededFetchPronunciations({ generation: 0, rules: [] }))
    .childEmit(VoiceLab, VoiceLabEvents.PickedDefaultVoice({ voiceId: heart.id }))
    .resolve(StoreSetting, Component.noop)
  const lab = yield* HtmlScene.make(VoiceLabComponent, { voices: [heart], selectedVoiceId: heart.id, origin: "", isMainPlaying: false })
  lab.expect(HtmlLocator.role("heading", { name: "Voice Lab" })).toExist()
    .expect(HtmlLocator.role("heading", { name: "Heart" })).toExist()
}))

it.effect("Feed & Settings copies the Feed URL, changes theme, and rotates the Feed token", () => Effect.gen(function* () {
  const s = yield* HtmlScene.make(AppComponent, defaultFlags())
  const url = Redacted.make("https://test/feed/old/rss.xml")
  s.given({ ...withEpisodes(baseModel(), [harbourDays]), theme: "dark" })
    .expectMount(OpenFilePickerOnKey())
    .click(button("Feed & Settings"))
    .expect(button("Copy feed URL")).toBeDisabled()
    .resolve(FetchFeed, AppMessage.SucceededFetchFeed({ generation: 0, url }))
    .resolve(FetchAuthConfig, AppMessage.GotAuthConfig({ origin: "", openId: 1, config: { email: false, apple: false } }))
    .expect(Locator.text(Redacted.value(url))).toExist()
    .click(button("Copy feed URL"))
    .expectExact(CopyFeedText.make({ target: "feed", text: url }))
    .resolve(CopyFeedText, AppMessage.SucceededCopyFeedText({ target: "feed" }))
    .expect(button("Copied feed URL")).toExist()
    .resolve(WaitBeforeResetFeedCopied, AppMessage.CompletedResetFeedCopied({ target: "feed" }))
    .expect(button("Copy feed URL")).toExist()
    .click(button("Cream Light"))
    .resolve(PersistTheme, Component.noop)
    .expect(button("Cream Light")).toHaveAttribute("aria-pressed", "true")
    .click(button("Rotate token"))
    .resolve(RotateFeed, AppMessage.SucceededRotateFeed({ generation: 0, url: Redacted.make("https://test/feed/new/rss.xml") }))
    .resolve(FetchEpisodes, AppMessage.SucceededFetchEpisodes({ generation: 0, request: 2, episodes: [harbourDays] }))
    .expect(Locator.text("https://test/feed/new/rss.xml")).toExist()
}))

it.effect("Home shows the Hero and Making now, and switches Shelf to List", () => Effect.gen(function* () {
  const s = yield* HtmlScene.make(AppComponent, defaultFlags())
  s.given(withEpisodes(baseModel(), [harbourDays, queuedArticle]))
    .expectMount(OpenFilePickerOnKey())
    .expect(HtmlLocator.role("heading", { name: "Making now" })).toExist()
    .expect(Locator.text("Continue Listening")).toExist()
    .expect(button("Shelf")).toHaveAttribute("aria-pressed", "true")
    .click(button("List"))
    .expect(button("List")).toHaveAttribute("aria-pressed", "true")
    .expect(button("Play Harbour Days")).toExist()
    .click(button("Shelf"))
    .expect(button("Shelf")).toHaveAttribute("aria-pressed", "true")
}))
