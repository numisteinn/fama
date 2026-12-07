import { VoiceRef, type Voice } from "@fama/contracts"
import { UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { languageName, languageOf, sortedVoices } from "~/core/voices"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"

/** The language tabs of the Voice Lab: every voice, English, or Icelandic. */
export const VoiceLanguageFilter = Schema.Literals(["all", "en", "is"])
export type VoiceLanguageFilter = typeof VoiceLanguageFilter.Type

export interface VoiceLabScreenProps<M = never, R = never> {
  readonly voices: ReadonlyArray<Voice>
  readonly selectedVoiceId: string
  readonly playingVoiceId: string | null
  readonly languageFilter: VoiceLanguageFilter
  readonly pronunciationsSlot?: View.Input<M, R>
  readonly isLoading?: boolean
  readonly error?: string | null
}

export const VoiceLabScreenEvents = UiSchema.TaggedEnum({
  ChangedLanguageFilter: { filter: VoiceLanguageFilter },
  ToggledPreview: { voiceId: VoiceRef },
  PickedDefaultVoice: { voiceId: VoiceRef },
})
export type VoiceLabScreenEvents = typeof VoiceLabScreenEvents.Type

const SERIF = "font-[var(--font-serif,'Fraunces_Variable',Georgia,serif)]"
const BADGE = "inline-flex items-center whitespace-nowrap rounded-full bg-accent px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground"
const WAVEFORM = [26, 48, 72, 42, 88, 60, 34, 78, 92, 54, 40, 68, 84, 36, 58, 74, 46, 30] as const

const languageTabs = <M, R>(
  props: VoiceLabScreenProps<M, R>,
  h: Html.H<M>,
  emit: (event: VoiceLabScreenEvents) => M,
  counts: { readonly en: number; readonly is: number },
) => {
  const tabs: ReadonlyArray<{ readonly filter: VoiceLanguageFilter; readonly label: string }> = [
    { filter: "all", label: `All (${props.voices.length})` },
    { filter: "en", label: `English (${counts.en})` },
    { filter: "is", label: `Íslenska (${counts.is})` },
  ]
  return h.div
    .attrs({ role: "group", "aria-label": "Filter voices by language" })
    .class("inline-flex shrink-0 gap-0.5 rounded-[11px] border border-border bg-surface p-[3px]")
    .children(
      ...tabs.map(({ filter, label }) => {
        const isActive = props.languageFilter === filter
        return h.button
          .key(filter)
          .attrs({ type: "button", "aria-pressed": String(isActive) })
          .on("click", emit(VoiceLabScreenEvents.ChangedLanguageFilter({ filter })))
          .class(cx(
            "h-7 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors",
            isActive ? "bg-accent text-foreground" : "text-muted-foreground",
          ))
          .children(label)
      }),
    )
}

const voiceCard = <M, R>(
  props: VoiceLabScreenProps<M, R>,
  h: Html.H<M>,
  emit: (event: VoiceLabScreenEvents) => M,
  voice: Voice,
) => {
  const isDefault = voice.id === props.selectedVoiceId
  const isPlaying = props.playingVoiceId === voice.id
  const language = languageName(voice.language)
  return h.article
    .key(voice.id)
    .class(cx(
      "flex flex-col gap-2.5 rounded-2xl border bg-surface p-3.5 shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))]",
      isDefault ? "border-foreground/40" : "border-transparent",
    ))
    .children(
      h.div.class("flex items-start justify-between gap-2").children(
        h.div.class("min-w-0").children(
          h.div.class("flex flex-wrap items-center gap-2").children(
            h.h2.class(`${SERIF} text-lg font-semibold tracking-[-0.015em]`).children(voice.name),
            h.span.class(BADGE).children(voice.engine),
            h.span.class(BADGE).children(voice.gender === null ? language : `${language} · ${voice.gender}`),
          ),
          h.code.class("mt-1 block truncate font-mono text-[11px] text-muted-foreground/70").children(voice.id),
        ),
        h.button
          .attrs({ type: "button", "aria-pressed": String(isDefault) })
          .on("click", emit(VoiceLabScreenEvents.PickedDefaultVoice({ voiceId: voice.id })))
          .class(buttonClass({ size: "sm", variant: isDefault ? "primary" : "outline" }, "shrink-0"))
          .children(isDefault ? "Default" : "Set default"),
      ),
      h.div.class("mt-auto flex items-center gap-2.5").children(
        h.button
          .attrs({
            type: "button",
            "aria-label": `${isPlaying ? "Stop" : "Preview"} ${voice.name}`,
            "aria-pressed": String(isPlaying),
          })
          .disabled(voice.previewUrl === null)
          .on("click", emit(VoiceLabScreenEvents.ToggledPreview({ voiceId: voice.id })))
          .class(buttonClass({ size: "sm" }, "pl-2 pr-3"))
          .children(
            isPlaying
              ? Icon.pause(h, "size-3.5")
              : Icon.play(h, "size-3.5 translate-x-[1.5px] fill-current"),
            isPlaying ? "Stop" : "Preview",
          ),
        h.div
          .attr("aria-hidden", "true")
          .class("flex h-[26px] flex-1 items-center gap-[2.5px]")
          .children(
            ...WAVEFORM.map((height, index) =>
              h.span
                .key(String(index))
                .class(cx("flex-1 rounded-full", isPlaying ? "bg-foreground" : "bg-faint"))
                .style({ height: `${height}%` }),
            ),
          ),
      ),
    )
}

/**
 * The Voice Lab page: the worker's voice catalog with previews, the personal
 * default per language, and the Pronunciation Dictionary slot below it.
 */
export const VoiceLabScreen = <M, R = never>(
  props: VoiceLabScreenProps<M, R>,
  h: Html.H<M>,
  emit: (event: VoiceLabScreenEvents) => M,
) => {
  const filter = props.languageFilter
  const enCount = props.voices.filter((voice) => languageOf(voice.language) === "en").length
  const isCount = props.voices.filter((voice) => languageOf(voice.language) === "is").length
  const visible = sortedVoices(
    filter === "all" ? props.voices : props.voices.filter((voice) => languageOf(voice.language) === filter),
  )
  const isLoading = props.isLoading === true && props.voices.length === 0
  const hasPronunciations =
    props.pronunciationsSlot !== undefined && props.pronunciationsSlot !== null && props.pronunciationsSlot !== false

  return h.section.class("flex flex-col gap-5").children(
    h.div.class("flex flex-wrap items-start justify-between gap-3").children(
      h.div.class("min-w-0").children(
        h.h1.class(`${SERIF} text-2xl tracking-[-0.015em] sm:text-[28px]`).children("Voice Lab & Pronunciation"),
        h.p.class("mt-1 text-sm text-muted-foreground").children(
          "The voices your worker has registered, with instant previews. Pick a personal default for each language.",
        ),
      ),
      languageTabs(props, h, emit, { en: enCount, is: isCount }),
    ),
    props.error !== undefined &&
      props.error !== null &&
      h.p.attr("role", "alert").class("text-sm text-destructive").children(props.error),
    isLoading &&
      h.p.attr("role", "status").class("text-sm text-muted-foreground").children("Loading voices…"),
    h.div.class("grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3").children(
      ...visible.map((voice) => voiceCard(props, h, emit, voice)),
    ),
    visible.length === 0 &&
      !isLoading &&
      h.p.attr("role", "status").class("text-sm text-muted-foreground").children("No voices for this language yet."),
    hasPronunciations ? h.div.children(props.pronunciationsSlot) : undefined,
  )
}
