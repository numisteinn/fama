import { UiSchema, type View } from "@effect/ui"
import { Switch } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { buttonClass, cx } from "~/ui/button"

/** The two appearances the app can wear. */
export const AppTheme = Schema.Literals(["dark", "light"])
export type AppTheme = typeof AppTheme.Type

/** Everything the Feed, Devices & Settings page shows, computed by the App. */
export interface SettingsScreenProps<M = never, R = never> {
  readonly feedUrl: string | null
  readonly feedLoading?: boolean
  readonly feedError?: string | null
  readonly feedCopied?: boolean
  readonly rotatingFeed?: boolean
  readonly serverOrigin: string
  readonly tokenConfigured: boolean
  readonly connectLink: string | null
  readonly connectCopied?: boolean
  readonly signInSlot?: View.Input<M, R>
  readonly theme: AppTheme
  readonly autoArchiveOnFinish: boolean
}

export const SettingsScreenEvents = UiSchema.TaggedEnum({
  ClickedCopyFeedUrl: {},
  ClickedRotateFeedToken: {},
  ClickedCopyConnectLink: {},
  PickedTheme: { theme: AppTheme },
  ToggledAutoArchive: { checked: Schema.Boolean },
})
export type SettingsScreenEvents = typeof SettingsScreenEvents.Type

const SERIF = "font-[var(--font-serif,'Fraunces_Variable',Georgia,serif)] tracking-[-0.015em]"
const CARD =
  "flex flex-col gap-3 rounded-[18px] border border-transparent bg-surface p-5 shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]"
const MONO = "font-mono text-[12px]"
const CODE = cx(MONO, "rounded bg-accent/60 px-1 py-0.5 text-foreground")
const URL_BAR = "flex items-center gap-2 rounded-xl border border-input bg-accent/50 p-1.5 pl-3"

const badge = <M>(h: Html.H<M>, text: string, tone: "strong" | "quiet" = "quiet") =>
  h.span
    .class(
      cx(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap",
        tone === "strong" ? "bg-accent text-foreground" : "bg-accent/50 text-muted-foreground",
      ),
    )
    .children(text)

const cardTitle = <M>(h: Html.H<M>, title: string, trailing: View.Input<M> = null) =>
  h.div
    .class("flex items-center justify-between gap-2")
    .children(h.h2.class(cx(SERIF, "text-[19px]")).children(title), trailing)

const copyBar = <M>(
  h: Html.H<M>,
  options: {
    readonly value: string
    readonly subject: string
    readonly copied: boolean
    readonly disabled: boolean
    readonly onCopy: M
  },
) =>
  h.div.class(URL_BAR).children(
    h.code.class(cx(MONO, "min-w-0 flex-1 truncate text-muted-foreground")).children(options.value),
    h.button
      .attrs({
        type: "button",
        "aria-label": options.copied ? `Copied ${options.subject}` : `Copy ${options.subject}`,
      })
      .disabled(options.disabled)
      .on("click", options.onCopy)
      .class(buttonClass({ variant: "primary", size: "sm" }))
      .children(options.copied ? "Copied" : "Copy"),
  )

const feedStatus = <M>(h: Html.H<M>, feedUrl: string | null, feedLoading: boolean | undefined) =>
  feedUrl !== null ? badge(h, "Active", "strong") : feedLoading === true ? badge(h, "Loading…") : null

const feedValue = (feedUrl: string | null, feedLoading: boolean | undefined) =>
  feedUrl ?? (feedLoading === true ? "Loading feed URL…" : "Unavailable")

const feedAlert = <M>(h: Html.H<M>, feedError: string | null | undefined) =>
  feedError === undefined || feedError === null
    ? null
    : h.p
        .attr("role", "alert")
        .class("rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] text-destructive")
        .children(feedError)

const tokenBadge = <M>(h: Html.H<M>, tokenConfigured: boolean) =>
  badge(h, tokenConfigured ? "Connected" : "Not configured", tokenConfigured ? "strong" : "quiet")

const signInSection = <M, R>(h: Html.H<M>, slot: View.Input<M, R> | undefined) =>
  slot === undefined || slot === null || slot === false
    ? null
    : h.div.class("rounded-xl border border-border bg-background p-3").children(slot)

const themeOptions: ReadonlyArray<readonly [AppTheme, string]> = [
  ["dark", "Dark Obsidian"],
  ["light", "Cream Light"],
]

const shortcuts: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  ["Command Palette", ["⌘K"]],
  ["Play / Pause", ["Space"]],
  ["Skip ±15 / 30s", ["←", "→"]],
  ["Speed step", ["[", "]"]],
  ["Save Bookmark", ["B"]],
  ["Toggle Read-Along", ["R"]],
  ["Search Library", ["/"]],
  ["Keyboard Shortcuts", ["?"]],
]

export const SettingsScreen = <M, R = never>(
  props: SettingsScreenProps<M, R>,
  h: Html.H<M>,
  emit: (e: SettingsScreenEvents) => M,
) => {
  const feedDisabled = props.feedUrl === null || props.feedLoading === true

  const feedCard = h.section.attr("aria-label", "Private Podcast RSS").class(CARD).children(
    cardTitle(h, "Private Podcast RSS", feedStatus(h, props.feedUrl, props.feedLoading)),
    h.p.class("text-[13px] text-muted-foreground").children(
      "Every non-archived Ready episode publishes a chapter-marked ",
      h.code.class(CODE).children(".m4b"),
      " Book file and ",
      h.code.class(CODE).children("podcast:transcript"),
      " WebVTT.",
    ),
    feedAlert(h, props.feedError),
    copyBar(h, {
      value: feedValue(props.feedUrl, props.feedLoading),
      subject: "feed URL",
      copied: props.feedCopied === true,
      disabled: feedDisabled,
      onCopy: emit(SettingsScreenEvents.ClickedCopyFeedUrl()),
    }),
    h.div.class("flex flex-wrap items-center gap-2").children(
      h.button
        .attr("type", "button")
        .disabled(props.rotatingFeed === true || props.feedLoading === true)
        .on("click", emit(SettingsScreenEvents.ClickedRotateFeedToken()))
        .class(buttonClass({ variant: "outline", size: "sm" }))
        .children("Rotate token"),
      h.span.class("text-[12px] text-muted-foreground").children(
        "Rotating immediately closes old ",
        h.code.class(CODE).children("/feed/"),
        " and ",
        h.code.class(CODE).children("/media/"),
        " URLs.",
      ),
    ),
  )

  const connectionCard = h.section.attr("aria-label", "Connection & iPhone").class(CARD).children(
    cardTitle(
      h,
      "Connection & iPhone",
      h.span
        .class(cx(MONO, "shrink-0 rounded-full bg-accent/50 px-2 py-0.5 text-muted-foreground"))
        .children("fama://connect"),
    ),
    h.div.class("flex flex-col gap-1.5 text-[13px]").children(
      h.div.class("flex items-center justify-between gap-2").children(
        h.span.class("text-muted-foreground").children("Server"),
        h.code.class(cx(MONO, "min-w-0 truncate text-foreground")).children(
          props.serverOrigin || "Current origin",
        ),
      ),
      h.div.class("flex items-center justify-between gap-2").children(
        h.span.class("text-muted-foreground").children("Client token"),
        tokenBadge(h, props.tokenConfigured),
      ),
    ),
    props.connectLink !== null
      ? copyBar(h, {
          value: props.connectLink,
          subject: "connect link",
          copied: props.connectCopied === true,
          disabled: false,
          onCopy: emit(SettingsScreenEvents.ClickedCopyConnectLink()),
        })
      : null,
    signInSection(h, props.signInSlot),
  )

  const appearanceCard = h.section.attr("aria-label", "Appearance & Library").class(CARD).children(
    cardTitle(h, "Appearance & Library"),
    h.div.class("flex items-center justify-between gap-3 border-b border-border pb-3").children(
      h.div.class("flex flex-col").children(
        h.span.class("text-sm font-medium").children("Theme"),
        h.span.class("text-xs text-muted-foreground").children("Dark Obsidian (default) or Warm Cream Paper"),
      ),
      h.div
        .attrs({ role: "group", "aria-label": "Theme" })
        .class("inline-flex gap-0.5 rounded-[11px] border border-border bg-background p-[3px]")
        .children(
          ...themeOptions.map(([value, label]) => {
            const selected = props.theme === value
            return h.button
              .key(value)
              .attrs({ type: "button", "aria-pressed": String(selected) })
              .on("click", emit(SettingsScreenEvents.PickedTheme({ theme: value })))
              .class(
                cx(
                  "h-7 rounded-lg px-2.5 text-[12.5px] font-medium",
                  selected ? "bg-accent text-foreground" : "text-muted-foreground",
                ),
              )
              .children(label)
          }),
        ),
    ),
    h.div.class("flex items-center justify-between gap-3").children(
      h.div.class("flex flex-col").children(
        h.span.class("text-sm font-medium").children("Auto-archive finished episodes"),
        h.span.class("text-xs text-muted-foreground").children(
          "Move episodes out of Inbox and the RSS feed when playback reaches the end",
        ),
      ),
      Switch(h, {
        props: { checked: props.autoArchiveOnFinish },
        onToggle: ({ checked }) => emit(SettingsScreenEvents.ToggledAutoArchive({ checked })),
        view: (parts) =>
          parts
            .root(
              h.button.attr("aria-label", "Auto-archive finished episodes").class(
                cx(
                  "inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors",
                  parts.checked ? "border-input bg-foreground" : "border-input bg-accent",
                ),
              ),
            )
            .children(
              parts.thumb(
                h.span.class(
                  cx(
                    "size-4 rounded-full transition-transform",
                    parts.checked ? "translate-x-5 bg-background" : "bg-muted-foreground",
                  ),
                ),
              ),
            ),
      }),
    ),
  )

  const shortcutsCard = h.section.attr("aria-label", "Keyboard Shortcuts").class(CARD).children(
    cardTitle(h, "Keyboard Shortcuts"),
    h.dl.class("grid grid-cols-1 gap-2 text-[13px] sm:grid-cols-2").children(
      ...shortcuts.map(([label, keys]) =>
        h.div.key(label).class("flex items-center justify-between gap-2").children(
          h.dt.class("text-muted-foreground").children(label),
          h.dd.class("flex items-center gap-1").children(
            ...keys.map((key) =>
              h.kbd
                .key(key)
                .class(
                  "inline-flex min-w-6 items-center justify-center rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground",
                )
                .children(key),
            ),
          ),
        ),
      ),
    ),
  )

  return h.section.class("flex flex-col gap-5").children(
    h.header.class("flex flex-col gap-1").children(
      h.h1.class(cx(SERIF, "text-2xl sm:text-[28px]")).children("Feed, Devices & Settings"),
      h.p.class("text-[13px] text-muted-foreground").children(
        "Private RSS podcast feed, iPhone connect link, appearance, and playback defaults.",
      ),
    ),
    h.div.class("grid grid-cols-1 gap-4 md:grid-cols-2").children(
      feedCard,
      connectionCard,
      appearanceCard,
      shortcutsCard,
    ),
  )
}
