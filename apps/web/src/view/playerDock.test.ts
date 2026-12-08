import type { Chapter } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { HtmlPlay, HtmlScene } from "@effect/ui/html/testing"
import { Locator, TestHost } from "@effect/ui/testing"
import { Effect, Option, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { harbourDays, runningHarbourDays } from "~/fixture"
import { SleepTimer } from "~/playback/sleepTimer"
import { PlayerBar, type PlayerBarProps } from "~/view/playerBar"
import { ScrubberOverlay, TrackPointer, unreadyPercent } from "~/view/scrubberOverlay"

/** Three chapters ready of the six a running job narrates. */
const readyChapters: ReadonlyArray<Chapter> = [
  ...harbourDays.chapters,
  {
    index: 2,
    title: "Night",
    durationMs: 1000,
    url: "/media/t/episodes/harbour-days/chapters/002.m4a",
    timingUrl: null,
  },
]

const basePlayback = { chapter: 0, offsetMs: 0, isPlaying: false, isWaiting: false }

const playerProps = (overrides: Partial<PlayerBarProps> = {}): PlayerBarProps => ({
  playback: basePlayback,
  episode: harbourDays,
  rate: 1,
  rates: [0.75, 1, 1.25],
  skipBackMs: 10_000,
  skipForwardMs: 30_000,
  isReaderOpen: false,
  isPending: false,
  hasText: true,
  maybeScrubMs: Option.none(),
  sleep: SleepTimer.Off(),
  sleepAtMs: 0,
  queueCount: 0,
  isQueueOpen: false,
  origin: "",
  isBookmarksOpen: false,
  bookmarkCapture: "idle",
  bookmarkError: null,
  ...overrides,
})

/** `PlayerBar` is a view function, so a scene hosts it in a component of its own. */
const HostMessage = UiSchema.TaggedEnum({ Ignored: {} })

const hostFor = (props: PlayerBarProps) =>
  Html.component({
    name: "PlayerBarHost",
    props: Schema.Null,
    model: Schema.Null,
    message: HostMessage,
  }).make({
    init: () => null,
    update: () => null,
    view: (h) => PlayerBar(props, h, () => HostMessage.Ignored()),
  })

const playFor = (props: PlayerBarProps) =>
  HtmlPlay.make(hostFor(props), null).pipe(Effect.provide(TestHost.layer()))

/** The attributes of a node on the test host, or none for a text node. */
const attrs = (node: TestHost.TestNode): Readonly<Record<string, string>> =>
  node._tag === "Element" ? node.attrs : {}

describe("unreadyPercent", () => {
  it("is 0 when nothing is known to be missing", () => {
    expect(unreadyPercent(3, undefined)).toBe(0)
    expect(unreadyPercent(3, 3)).toBe(0)
    expect(unreadyPercent(4, 3)).toBe(0)
    expect(unreadyPercent(0, 0)).toBe(0)
    expect(unreadyPercent(0, -2)).toBe(0)
  })

  it("is the share of the chapters still to come, within 0 and 100", () => {
    expect(unreadyPercent(3, 6)).toBe(50)
    expect(unreadyPercent(1, 6)).toBeCloseTo(83.33, 1)
    expect(unreadyPercent(-3, 6)).toBe(100)
  })
})

describe("the hatched unready stretch", () => {
  it("fills the right half of the track when three of six chapters are ready", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const scene = yield* HtmlScene.make(ScrubberOverlay, { chapters: readyChapters, totalChapters: 6 })
          scene
            .expectMount(TrackPointer())
            .expect(Locator.attr("data-scrubber-unready", ""))
            .toHaveAttribute("style", /width:50%/)
          expect(unreadyPercent(readyChapters.length, 6)).toBe(50)
        }),
      ),
    )
  })

  it("stays out of the track without a total and at a total that is fully ready", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const withoutTotal = yield* HtmlScene.make(ScrubberOverlay, { chapters: readyChapters })
          withoutTotal.expectMount(TrackPointer()).expect(Locator.attr("data-scrubber-unready", "")).toBeAbsent()

          const ready = yield* HtmlScene.make(ScrubberOverlay, {
            chapters: readyChapters,
            totalChapters: readyChapters.length,
          })
          ready.expectMount(TrackPointer()).expect(Locator.attr("data-scrubber-unready", "")).toBeAbsent()
          expect(unreadyPercent(readyChapters.length, readyChapters.length)).toBe(0)
        }),
      ),
    )
  })
})

describe("the floating player dock", () => {
  it("floats with side margins and a frosted backdrop on desktop, and fills the width on phones", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const play = yield* playFor(playerProps())
          const footer = attrs(play.root.get(Locator.tag("footer")))
          expect(footer.class).toContain("fixed inset-x-0 bottom-0")
          expect(footer.class).toContain("lg:left-sidebar")
          expect(footer.class).toContain("sm:mx-3")
          expect(footer.class).toContain("sm:mb-3")
          expect(footer.class).toContain("sm:rounded-[18px]")
          const backdropClass = "absolute inset-0 -z-10 bg-surface/90 backdrop-blur-xl sm:rounded-[18px]"
          expect(attrs(play.root.get(Locator.attr("class", backdropClass))).class).toBe(backdropClass)
        }),
      ),
    )
  })

  it("nudges Play to optical center and leaves Pause alone", async () => {
    const mobilePlay = Locator.inside(Locator.attr("class", "sm:hidden"), Locator.tag("svg"))
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const paused = yield* playFor(playerProps())
          expect(attrs(paused.root.get(mobilePlay)).class).toContain("translate-x-[1.5px]")

          const playing = yield* playFor(playerProps({ playback: { ...basePlayback, isPlaying: true } }))
          const pause = attrs(playing.root.get(mobilePlay)).class
          expect(pause).toContain("lucide-pause")
          expect(pause).not.toContain("translate-x-[1.5px]")
        }),
      ),
    )
  })

  it("shows the cover from small screens up, and nothing without one", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const covered = yield* playFor(
            playerProps({
              episode: { ...harbourDays, coverUrl: "/media/t/episodes/harbour-days/cover.jpg" },
              origin: "https://fama.example",
            }),
          )
          const cover = attrs(covered.root.get(Locator.tag("img")))
          expect(cover.src).toBe("https://fama.example/media/t/episodes/harbour-days/cover.jpg")
          expect(cover.class).toContain("sm:block")
          expect(cover.alt).toBe("")

          const bare = yield* playFor(playerProps())
          expect(bare.root.query(Locator.tag("img"))).toBeUndefined()
        }),
      ),
    )
  })

  it("hatches the track while a running job still has chapters to narrate", async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const running = yield* playFor(playerProps({ episode: runningHarbourDays }))
          const unready = attrs(
            running.root.get(Locator.inside(Locator.tag("footer"), Locator.attr("data-scrubber-unready", ""))),
          )
          expect(unready.style).toContain("width:83.33")
        }),
      ),
    )
  })
})
