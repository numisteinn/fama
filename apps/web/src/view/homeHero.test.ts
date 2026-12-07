import { type Chapter, type Episode, type EpisodeId, type VoiceRef } from "@fama/contracts"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  ContinueHero,
  ContinueHeroEvents,
  type ContinueHeroProps,
  FirstRunEmpty,
  FirstRunEmptyEvents,
  MakingNowEvents,
  MakingNowPanel,
} from "~/view/homeHero"

const at = "2026-11-20T00:00:00.000Z"

const chapter = (index: number, title: string, durationMs: number, timingUrl: string | null = null): Chapter => ({
  index,
  title,
  durationMs,
  url: `/media/t/episodes/hero/chapters/${String(index).padStart(3, "0")}.m4a`,
  timingUrl,
})

const heroEpisode: Episode = {
  id: "hero" as EpisodeId,
  createdAt: at,
  source: { _tag: "File", fileName: "quiet-software.epub", contentType: "application/epub+zip" },
  title: "The Architecture of Quiet Software",
  author: "Craig Mod",
  language: "en",
  voice: "kokoro:af_heart" as VoiceRef,
  speed: 1,
  durationMs: 1_140_000,
  chapters: [chapter(0, "Morning", 300_000), chapter(1, "Evening", 280_000)],
  bookUrl: null,
  coverUrl: null,
  archivedAt: null,
  job: { _tag: "Ready", finishedAt: at },
  progress: null,
}

const timedEpisode: Episode = {
  ...heroEpisode,
  id: "timed" as EpisodeId,
  chapters: [chapter(0, "Morning", 300_000, "/media/t/episodes/hero/chapters/000.timing.json")],
}

/** The hero's props, with the cover slot built from the host's `h`. */
type HeroInput = Omit<ContinueHeroProps<ContinueHeroEvents>, "coverSlot">

const heroScene = (
  props: HeroInput,
  coverSlot?: (h: Html.H<ContinueHeroEvents>) => View.Input<ContinueHeroEvents>,
) => {
  const Host = Html.component({
    name: "ContinueHeroHost",
    props: Schema.Null,
    model: Schema.Array(ContinueHeroEvents),
    message: ContinueHeroEvents,
    events: ContinueHeroEvents,
  }).make({
    init: () => [],
    update: ($, message) => $.emit(message),
    view: (h) => h.div.children(ContinueHero({ ...props, coverSlot: coverSlot?.(h) }, h, (event) => event)),
  })
  return HtmlScene.make(Host, null)
}

const makingNowScene = (episodes: ReadonlyArray<Episode>) => {
  const Host = Html.component({
    name: "MakingNowHost",
    props: Schema.Null,
    model: Schema.Array(MakingNowEvents),
    message: MakingNowEvents,
    events: MakingNowEvents,
  }).make({
    init: () => [],
    update: ($, message) => $.emit(message),
    view: (h) => h.div.children(MakingNowPanel({ episodes }, h, (event) => event)),
  })
  return HtmlScene.make(Host, null)
}

const firstRunScene = (props: { englishPresetUrl?: string; icelandicPresetUrl?: string }) => {
  const Host = Html.component({
    name: "FirstRunHost",
    props: Schema.Null,
    model: Schema.Array(FirstRunEmptyEvents),
    message: FirstRunEmptyEvents,
    events: FirstRunEmptyEvents,
  }).make({
    init: () => [],
    update: ($, message) => $.emit(message),
    view: (h) => h.div.children(FirstRunEmpty(props, h, (event) => event)),
  })
  return HtmlScene.make(Host, null)
}

const jobEpisode = (id: string, job: Episode["job"], chapters: ReadonlyArray<Chapter> = []): Episode => ({
  ...heroEpisode,
  id: id as EpisodeId,
  chapters,
  job,
})

describe("ContinueHero", () => {
  it.effect("renders the title, author, source, voice, remaining time, and one progress segment per chapter", () =>
    Effect.gen(function* () {
      const s = yield* heroScene({
        episode: heroEpisode,
        positionMs: 320_000,
        isPlaying: false,
        origin: "",
        subtitle: null,
      })
      const progress = HtmlLocator.role("group", { name: "Chapter progress" })
      s.expect(HtmlLocator.role("heading", { name: "The Architecture of Quiet Software", level: 1 })).toExist()
        .expect(Locator.text("Continue Listening")).toExist()
        .expect(Locator.text("Chapter 2 of 2")).toExist()
        .expect(Locator.text("kokoro:af_heart")).toExist()
        .expect(Locator.text("Craig Mod · EPUB · 14 min remaining")).toExist()
        .expect(progress).toExist()
        .expect(Locator.inside(progress, Locator.attr("aria-hidden", "true"))).toHaveCount(2)
    }),
  )

  it.effect("hides Read-Along without timing text and shows it when a chapter has one", () =>
    Effect.gen(function* () {
      const plain = yield* heroScene({
        episode: heroEpisode,
        positionMs: 0,
        isPlaying: false,
        origin: "",
      })
      plain.expect(HtmlLocator.role("button", { name: "Read-Along" })).toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Play" })).toExist()

      const timed = yield* heroScene({
        episode: timedEpisode,
        positionMs: 0,
        isPlaying: false,
        origin: "",
      })
      timed.expect(HtmlLocator.role("button", { name: "Read-Along" })).toExist()
    }),
  )

  it.effect("renders the caller's cover slot instead of the placeholder", () =>
    Effect.gen(function* () {
      const s = yield* heroScene(
        { episode: heroEpisode, positionMs: 0, isPlaying: true, origin: "https://fama.example" },
        (h) => h.span.class("test-cover").children("Slot cover"),
      )
      s.expect(Locator.text("Slot cover")).toExist()
        .expect(Locator.attr("class", "test-cover")).toExist()
        .expect(HtmlLocator.role("button", { name: "Pause" })).toExist()
    }),
  )

  it.effect("emits Resume, Read-Along, and Edit", () =>
    Effect.gen(function* () {
      const s = yield* heroScene({
        episode: timedEpisode,
        positionMs: 320_000,
        isPlaying: false,
        origin: "",
      })
      s.click(HtmlLocator.role("button", { name: "Resume 5:20" }))
        .emitted(ContinueHeroEvents.ClickedResume({ episodeId: timedEpisode.id }))
        .click(HtmlLocator.role("button", { name: "Read-Along" }))
        .emitted(ContinueHeroEvents.ClickedReadAlong({ episodeId: timedEpisode.id }))
        .click(HtmlLocator.role("button", { name: "Edit episode" }))
        .emitted(ContinueHeroEvents.ClickedEdit({ episodeId: timedEpisode.id }))
    }),
  )
})

describe("MakingNowPanel", () => {
  it.effect("returns nothing when every job is Ready", () =>
    Effect.gen(function* () {
      const s = yield* makingNowScene([heroEpisode])
      s.expect(Locator.text("Making now")).toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Play ready chapters" })).toBeAbsent()
    }),
  )

  it.effect("a running job shows the chapter grid, progress, and Play ready chapters when it has chapters", () =>
    Effect.gen(function* () {
      const running = jobEpisode(
        "running",
        { _tag: "Running", workerId: "w" as never, stage: "synthesizing", done: 3, total: 6, heartbeatAt: at, remainingMs: 130_000 },
        [chapter(0, "One", 60_000), chapter(1, "Two", 60_000), chapter(2, "Three", 60_000)],
      )
      const s = yield* makingNowScene([heroEpisode, running])
      const grid = HtmlLocator.role("img", { name: "3 of 6 chapters ready" })
      s.expect(HtmlLocator.role("heading", { name: "Making now" })).toExist()
        .expect(Locator.text("The Architecture of Quiet Software")).toExist()
        .expect(grid).toExist()
        .expect(Locator.inside(grid, Locator.attr("data-state", "ready"))).toHaveCount(3)
        .expect(Locator.inside(grid, Locator.attr("data-state", "working"))).toHaveCount(1)
        .expect(Locator.inside(grid, Locator.attr("data-state", "pending"))).toHaveCount(2)
        .expect(Locator.text("3 / 6 chapters · 2 min left")).toExist()
        .expect(Locator.text("kokoro:af_heart · Narrating")).toExist()
        .click(HtmlLocator.role("button", { name: "Play ready chapters" }))
        .emitted(MakingNowEvents.ClickedPlayReady({ episodeId: running.id }))
    }),
  )

  it.effect("a running job without chapters hides Play ready chapters", () =>
    Effect.gen(function* () {
      const running = jobEpisode("empty-running", {
        _tag: "Running",
        workerId: "w" as never,
        stage: "extracting",
        done: 0,
        total: 4,
        heartbeatAt: at,
        remainingMs: null,
      })
      const s = yield* makingNowScene([running])
      s.expect(HtmlLocator.role("img", { name: "0 of 4 chapters ready" })).toExist()
        .expect(HtmlLocator.role("button", { name: "Play ready chapters" })).toBeAbsent()
        .expect(Locator.text("0 / 4 chapters")).toExist()
    }),
  )

  it.effect("a queued job shows its badge and waiting copy", () =>
    Effect.gen(function* () {
      const s = yield* makingNowScene([jobEpisode("queued", { _tag: "Queued" })])
      s.expect(Locator.text("Queued")).toExist()
        .expect(Locator.text("Waiting for a worker")).toExist()
        .expect(Locator.text("Narration starts when a worker picks it up.")).toExist()
    }),
  )

  it.effect("a Review job emits Review", () =>
    Effect.gen(function* () {
      const review = jobEpisode("review", { _tag: "Review" })
      const s = yield* makingNowScene([review])
      s.expect(Locator.text("Review")).toExist()
        .click(HtmlLocator.role("button", { name: "Review →" }))
        .emitted(MakingNowEvents.ClickedReview({ episodeId: review.id }))
    }),
  )

  it.effect("a failed job shows its reason as an alert and emits Retry", () =>
    Effect.gen(function* () {
      const failed = jobEpisode("failed", { _tag: "Failed", reason: "The source page could not be read", failedAt: at })
      const s = yield* makingNowScene([failed])
      s.expect(HtmlLocator.role("alert")).toHaveText("The source page could not be read")
        .click(HtmlLocator.role("button", { name: "Retry" }))
        .emitted(MakingNowEvents.ClickedRetry({ episodeId: failed.id }))
    }),
  )
})

describe("FirstRunEmpty", () => {
  it.effect("renders the three presets and emits each choice, with the default URLs", () =>
    Effect.gen(function* () {
      const s = yield* firstRunScene({})
      s.expect(HtmlLocator.role("heading", { name: "Your listening shelf is quiet." })).toExist()
        .expect(HtmlLocator.role("button", { name: "Try English essay" })).toExist()
        .expect(HtmlLocator.role("button", { name: "Prófa íslenska grein" })).toExist()
        .expect(HtmlLocator.role("button", { name: "Upload PDF / EPUB" })).toExist()
        .click(HtmlLocator.role("button", { name: "Try English essay" }))
        .emitted(
          FirstRunEmptyEvents.ClickedPresetUrl({ url: "https://craigmod.com/essays/quiet_software/", language: "en" }),
        )
        .click(HtmlLocator.role("button", { name: "Prófa íslenska grein" }))
        .emitted(
          FirstRunEmptyEvents.ClickedPresetUrl({
            url: "https://heimildin.is/grein/islensk-tunga-gervigreind/",
            language: "is",
          }),
        )
        .click(HtmlLocator.role("button", { name: "Upload PDF / EPUB" }))
        .emitted(FirstRunEmptyEvents.ClickedUploadFile())
    }),
  )

  it.effect("uses the preset URLs the caller passes", () =>
    Effect.gen(function* () {
      const s = yield* firstRunScene({
        englishPresetUrl: "https://example.com/english",
        icelandicPresetUrl: "https://example.com/islenska",
      })
      s.click(HtmlLocator.role("button", { name: "Try English essay" }))
        .emitted(FirstRunEmptyEvents.ClickedPresetUrl({ url: "https://example.com/english", language: "en" }))
        .click(HtmlLocator.role("button", { name: "Prófa íslenska grein" }))
        .emitted(FirstRunEmptyEvents.ClickedPresetUrl({ url: "https://example.com/islenska", language: "is" }))
    }),
  )
})
