import { Html } from "@effect/ui/html"
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { AppTheme, SettingsScreen, SettingsScreenEvents } from "~/view/settingsScreen"

/**
 * The page is a pure presentational view, so the harness owns a tiny Model:
 * every event it gets is emitted straight back to the test.
 */
const HostProps = Schema.Struct({
  feedUrl: Schema.NullOr(Schema.String),
  feedLoading: Schema.Boolean,
  feedError: Schema.NullOr(Schema.String),
  feedCopied: Schema.Boolean,
  rotatingFeed: Schema.Boolean,
  serverOrigin: Schema.String,
  tokenConfigured: Schema.Boolean,
  connectLink: Schema.NullOr(Schema.String),
  connectCopied: Schema.Boolean,
  theme: AppTheme,
  autoArchiveOnFinish: Schema.Boolean,
  showSignIn: Schema.Boolean,
})

const Host = Html.component({
  name: "SettingsScreenHost",
  props: HostProps,
  model: Schema.Null,
  message: SettingsScreenEvents,
  events: SettingsScreenEvents,
}).make({
  init: () => null,
  update: {
    ClickedCopyFeedUrl: ($) => $.emit(SettingsScreenEvents.ClickedCopyFeedUrl()),
    ClickedRotateFeedToken: ($) => $.emit(SettingsScreenEvents.ClickedRotateFeedToken()),
    ClickedCopyConnectLink: ($) => $.emit(SettingsScreenEvents.ClickedCopyConnectLink()),
    PickedTheme: ($, { theme }) => $.emit(SettingsScreenEvents.PickedTheme({ theme })),
    ToggledAutoArchive: ($, { checked }) => $.emit(SettingsScreenEvents.ToggledAutoArchive({ checked })),
  },
  view: (h) => {
    const { showSignIn, ...rest } = h.props
    return SettingsScreen(
      {
        ...rest,
        signInSlot: showSignIn
          ? h.div.children(
              h.p.children("Sign in with a one-time email link"),
              h.button.attr("type", "button").children("Send sign-in link"),
            )
          : undefined,
      },
      h,
      (event) => event,
    )
  },
})

const screenProps = (overrides: Partial<typeof HostProps.Type> = {}): typeof HostProps.Type => ({
  feedUrl: "https://fama.example/feed/secret-token/rss.xml",
  feedLoading: false,
  feedError: null,
  feedCopied: false,
  rotatingFeed: false,
  serverOrigin: "https://fama.example",
  tokenConfigured: true,
  connectLink: "fama://connect?server=https%3A%2F%2Ffama.example",
  connectCopied: false,
  theme: "dark",
  autoArchiveOnFinish: true,
  showSignIn: false,
  ...overrides,
})

const button = (name: string) => HtmlLocator.role("button", { name })
const autoArchive = HtmlLocator.role("switch", { name: "Auto-archive finished episodes" })

describe("Feed, Devices & Settings", () => {
  it.effect("renders the page header and all four cards", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Host, screenProps())
      s.expect(HtmlLocator.role("heading", { name: "Feed, Devices & Settings" }))
        .toExist()
        .expect(
          Locator.text("Private RSS podcast feed, iPhone connect link, appearance, and playback defaults.", {
            exact: true,
          }),
        )
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Private Podcast RSS" }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Connection & iPhone" }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Appearance & Library" }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Keyboard Shortcuts" }))
        .toExist()
        .expect(Locator.text("Every non-archived Ready episode publishes a chapter-marked "))
        .toExist()
    }),
  )
})

describe("private podcast RSS card", () => {
  it.effect("shows the feed URL, copies it, and rotates the token", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Host, screenProps())
      s.expect(Locator.text("https://fama.example/feed/secret-token/rss.xml", { exact: true }))
        .toExist()
        .expect(Locator.text("Active", { exact: true }))
        .toExist()
        .expect(button("Copy feed URL"))
        .toBeDisabled(false)
        .click(button("Copy feed URL"))
        .emitted(SettingsScreenEvents.ClickedCopyFeedUrl())
        .click(button("Rotate token"))
        .emitted(SettingsScreenEvents.ClickedRotateFeedToken())
        .expect(Locator.text("Rotating immediately closes old "))
        .toExist()
    }),
  )

  it.effect("shows Copied after a copy, and disables Copy while the feed URL is missing or loading", () =>
    Effect.gen(function* () {
      const copied = yield* HtmlScene.make(Host, screenProps({ feedCopied: true }))
      copied
        .expect(button("Copied feed URL"))
        .toBeDisabled(false)
        .expect(Locator.text("Copied", { exact: true }))
        .toExist()

      const missing = yield* HtmlScene.make(Host, screenProps({ feedUrl: null }))
      missing
        .expect(Locator.text("Unavailable", { exact: true }))
        .toExist()
        .expect(button("Copy feed URL"))
        .toBeDisabled()

      const loading = yield* HtmlScene.make(Host, screenProps({ feedUrl: null, feedLoading: true }))
      loading
        .expect(Locator.text("Loading feed URL…", { exact: true }))
        .toExist()
        .expect(button("Copy feed URL"))
        .toBeDisabled()
        .expect(button("Rotate token"))
        .toBeDisabled()
    }),
  )

  it.effect("shows a feed error as an alert and disables Rotate while rotating", () =>
    Effect.gen(function* () {
      const failed = yield* HtmlScene.make(Host, screenProps({ feedUrl: null, feedError: "Feed is not ready" }))
      failed
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Feed is not ready")
        .expect(button("Rotate token"))
        .toBeDisabled(false)

      const rotating = yield* HtmlScene.make(Host, screenProps({ rotatingFeed: true }))
      rotating.expect(button("Rotate token")).toBeDisabled()
    }),
  )
})

describe("connection & iPhone card", () => {
  it.effect("shows the server, the token status, and copies the connect link", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Host, screenProps())
      s.expect(Locator.text("https://fama.example", { exact: true }))
        .toExist()
        .expect(Locator.text("Connected", { exact: true }))
        .toExist()
        .expect(Locator.text("fama://connect", { exact: true }))
        .toExist()
        .expect(Locator.text("fama://connect?server=https%3A%2F%2Ffama.example", { exact: true }))
        .toExist()
        .expect(button("Copy connect link"))
        .toBeDisabled(false)
        .click(button("Copy connect link"))
        .emitted(SettingsScreenEvents.ClickedCopyConnectLink())
        .expect(button("Send sign-in link"))
        .toBeAbsent()
    }),
  )

  it.effect("falls back to the current origin, marks a missing token, and renders the sign-in slot", () =>
    Effect.gen(function* () {
      const bare = yield* HtmlScene.make(
        Host,
        screenProps({ serverOrigin: "", tokenConfigured: false, connectLink: null }),
      )
      bare
        .expect(Locator.text("Current origin", { exact: true }))
        .toExist()
        .expect(Locator.text("Not configured", { exact: true }))
        .toExist()
        .expect(button("Copy connect link"))
        .toBeAbsent()

      const signIn = yield* HtmlScene.make(Host, screenProps({ showSignIn: true }))
      signIn
        .expect(Locator.text("Sign in with a one-time email link", { exact: true }))
        .toExist()
        .expect(button("Send sign-in link"))
        .toExist()

      const noSlot = yield* HtmlScene.make(Host, screenProps())
      noSlot.expect(Locator.text("Sign in with a one-time email link")).toBeAbsent()
    }),
  )
})

describe("appearance & library card", () => {
  it.effect("reflects the theme in the segmented control and picks a new one", () =>
    Effect.gen(function* () {
      const dark = yield* HtmlScene.make(Host, screenProps())
      dark.expect(HtmlLocator.role("group", { name: "Theme" }))
        .toExist()
        .expect(button("Dark Obsidian"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(button("Cream Light"))
        .toHaveAttribute("aria-pressed", "false")
        .click(button("Cream Light"))
        .emitted(SettingsScreenEvents.PickedTheme({ theme: "light" }))

      const light = yield* HtmlScene.make(Host, screenProps({ theme: "light" }))
      light
        .expect(button("Cream Light"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(button("Dark Obsidian"))
        .toHaveAttribute("aria-pressed", "false")
    }),
  )

  it.effect("reflects auto-archive state and toggles it", () =>
    Effect.gen(function* () {
      const on = yield* HtmlScene.make(Host, screenProps())
      on.expect(autoArchive)
        .toHaveAttribute("aria-checked", "true")
        .click(autoArchive)
        .emitted(SettingsScreenEvents.ToggledAutoArchive({ checked: false }))

      const off = yield* HtmlScene.make(Host, screenProps({ autoArchiveOnFinish: false }))
      off.expect(autoArchive).toHaveAttribute("aria-checked", "false")
    }),
  )
})

describe("keyboard shortcuts card", () => {
  it.effect("lists every shortcut inside a kbd element", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Host, screenProps())
      s.expect(Locator.tag("kbd")).toHaveCount(10)
      for (const key of ["⌘K", "Space", "←", "→", "[", "]", "B", "R", "/", "?"]) {
        s.expect(Locator.text(key, { exact: true })).toExist()
      }
      for (const label of [
        "Command Palette",
        "Play / Pause",
        "Skip ±15 / 30s",
        "Speed step",
        "Save Bookmark",
        "Toggle Read-Along",
        "Search Library",
        "Keyboard Shortcuts",
      ]) {
        s.expect(Locator.text(label, { exact: true })).toExist()
      }
    }),
  )
})
