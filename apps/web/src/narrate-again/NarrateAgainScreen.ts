import { ChangeVoice, Document, EpisodeId, Voice, VoiceRef } from "@fama/contracts"
import { Command, Component, UiSchema } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import { Cause, Effect, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { NarrateAgainSubmitTarget, toEditedDocument } from "~/narrate-again/model"
import { narrateAgainView } from "~/narrate-again/narrateAgainView"
import { NarrateAgainDocumentQuery } from "~/core/queries"
import { SPEEDS, languageName, sortedVoices } from "~/core/voices"
import { VoicePicker } from "~/playback/voicePreview"
import { buttonClass } from "~/ui/button"
import * as Icon from "~/ui/icon"

// --- Editor sub-component ---

export const NarrateAgainError = Schema.Struct({
  target: NarrateAgainSubmitTarget,
  message: Schema.String,
})
export type NarrateAgainError = typeof NarrateAgainError.Type

const editorFields = {
  episodeId: EpisodeId,
  episodeTitle: Schema.String,
  origin: Schema.String,
  isMainPlaying: Schema.Boolean,
  initialVoice: Schema.NullOr(VoiceRef),
  initialSpeed: Schema.Number,
  voices: Schema.Array(Voice),
  submittingTarget: Schema.Option(NarrateAgainSubmitTarget),
  maybeSubmitError: Schema.Option(NarrateAgainError),
}
export const NarrateAgainEditorProps = Schema.Struct({ ...editorFields, document: Schema.Option(Document) })
export type NarrateAgainEditorProps = typeof NarrateAgainEditorProps.Type

export const NarrateAgainEditorModel = Schema.Struct({
  loaded: Schema.Option(Document),
  texts: Schema.Array(Schema.String),
  maybeExpandedIndex: Schema.Option(Schema.Number),
  initialVoice: Schema.NullOr(VoiceRef),
  initialSpeed: Schema.Number,
  voice: Schema.NullOr(VoiceRef),
  speed: Schema.Number,
})
export type NarrateAgainEditorModel = typeof NarrateAgainEditorModel.Type

export const NarrateAgainEditorMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  ToggledChapterPanel: { index: Schema.Number, open: Schema.Boolean },
  UpdatedChapterText: { index: Schema.Number, value: Schema.String },
  ChangedVoice: { value: Schema.String },
  ChangedSpeed: { value: Schema.String },
  RequestedPauseMainPlayback: {},
  ClickedNarrateText: {},
  ClickedChangeVoice: {},
})
export type NarrateAgainEditorMessage = typeof NarrateAgainEditorMessage.Type

export const NarrateAgainEditorEvents = UiSchema.TaggedEnum({
  Closed: {},
  RequestedPauseMainPlayback: {},
  SubmittedNarrateText: { episodeId: EpisodeId, document: Document },
  SubmittedChangeVoice: { episodeId: EpisodeId, input: ChangeVoice },
  ClearedSubmitError: { target: NarrateAgainSubmitTarget },
})
export type NarrateAgainEditorEvents = typeof NarrateAgainEditorEvents.Type

const isTextDirty = (doc: Option.Option<Document>, texts: ReadonlyArray<string>): boolean =>
  Option.exists(doc, (document) =>
    document.chapters.some((chapter, index) => chapter.text !== texts[index]),
  )

const isVoiceDirty = (model: NarrateAgainEditorModel): boolean =>
  model.voice !== model.initialVoice || model.speed !== model.initialSpeed

/** The parts of a Voice the picker needs, so an unregistered saved Voice still lists. */
interface VoiceChoice {
  readonly id: VoiceRef
  readonly name: string
  readonly language: string
  readonly previewUrl: string | null
}

const voiceChoiceItem = (voice: VoiceChoice) =>
  voice.language.length > 0
    ? {
        value: voice.id,
        name: voice.name,
        previewUrl: voice.previewUrl,
        group: languageName(voice.language),
      }
    : { value: voice.id, name: voice.name, previewUrl: voice.previewUrl }

export const NarrateAgainEditor = Html.component({
  name: "NarrateAgainEditor",
  props: NarrateAgainEditorProps,
  model: NarrateAgainEditorModel,
  message: NarrateAgainEditorMessage,
  events: NarrateAgainEditorEvents,
}).make({
  init: ($) => {
    const chapters = Option.match($.props.document, {
      onNone: () => [],
      onSome: (stored) => stored.chapters,
    })
    return {
      loaded: $.props.document,
      texts: chapters.map((chapter) => chapter.text),
      maybeExpandedIndex: chapters.length === 1 ? Option.some(0) : Option.none(),
      initialVoice: $.props.initialVoice,
      initialSpeed: $.props.initialSpeed,
      voice: $.props.initialVoice,
      speed: $.props.initialSpeed,
    }
  },
  update: {
    ClickedBack: ($) => $.emit(NarrateAgainEditorEvents.Closed()),
    RequestedPauseMainPlayback: ($) => $.emit(NarrateAgainEditorEvents.RequestedPauseMainPlayback()),
    ToggledChapterPanel: ($, { index, open }) =>
      $.evolve({ maybeExpandedIndex: open ? Option.some(index) : Option.none() }),
    UpdatedChapterText: ($, { index, value }) => {
      const next = $.evolve({
        texts: $.model.texts.map((text, chapter) => (chapter === index ? value : text)),
      })
      return Option.exists($.props.maybeSubmitError, (error) => error.target === "text")
        ? next.emit(NarrateAgainEditorEvents.ClearedSubmitError({ target: "text" }))
        : next
    },
    ChangedVoice: ($, { value }) => {
      const next = $.evolve({
        voice: value === "" ? null : (value as VoiceRef),
      })
      return Option.exists($.props.maybeSubmitError, (error) => error.target === "voice")
        ? next.emit(NarrateAgainEditorEvents.ClearedSubmitError({ target: "voice" }))
        : next
    },
    ChangedSpeed: ($, { value }) => {
      const speed = Number(value)
      if (!SPEEDS.includes(speed as (typeof SPEEDS)[number])) return $.model
      const next = $.evolve({ speed })
      return Option.exists($.props.maybeSubmitError, (error) => error.target === "voice")
        ? next.emit(NarrateAgainEditorEvents.ClearedSubmitError({ target: "voice" }))
        : next
    },
    ClickedNarrateText: ($) => {
      if (Option.isSome($.props.submittingTarget) || !isTextDirty($.model.loaded, $.model.texts)) {
        return $.model
      }
      return Option.match(toEditedDocument($.model.loaded, $.model.texts), {
        onNone: () => $.model,
        onSome: (document) =>
          $.emit(NarrateAgainEditorEvents.SubmittedNarrateText({ episodeId: $.props.episodeId, document })),
      })
    },
    ClickedChangeVoice: ($) => {
      if (
        Option.isSome($.props.submittingTarget) ||
        !isVoiceDirty($.model) ||
        $.model.voice === null ||
        !Number.isFinite($.model.speed) ||
        $.model.speed <= 0
      ) {
        return $.model
      }
      return $.emit(
        NarrateAgainEditorEvents.SubmittedChangeVoice({
          episodeId: $.props.episodeId,
          input: { voice: $.model.voice, speed: $.model.speed },
        }),
      )
    },
  },
  view: (h, model) => {
    const registered = sortedVoices(h.props.voices)
    const voices =
      model.voice !== null && !registered.some((voice) => voice.id === model.voice)
        ? [{ id: model.voice, name: model.voice, language: "", previewUrl: null }, ...registered]
        : registered
    const voiceName = voices.find((voice) => voice.id === model.voice)?.name ?? "Choose a voice"

    return narrateAgainView(h, {
      model,
      episodeTitle: h.props.episodeTitle,
      submittingTarget: h.props.submittingTarget,
      maybeSubmitError: h.props.maybeSubmitError,
      isVoiceUnavailable: voices.length === 0,
      voicePanel: VoicePicker(h, {
        key: `voice:${h.props.origin}`,
        props: {
          origin: h.props.origin,
          isMainPlaying: h.props.isMainPlaying,
          picker: {
            label: `Voice: ${voiceName}`,
            triggerText: voiceName,
            triggerKind: "voice",
            triggerClass: "flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
            selectedValue: model.voice,
            disabled:
              Option.isSome(h.props.submittingTarget) || voices.length === 0,
            items: voices.map(voiceChoiceItem),
          },
        },
        onEmit: {
          Picked: ({ value }) => NarrateAgainEditorMessage.ChangedVoice({ value }),
          RequestedPauseMainPlayback: () => NarrateAgainEditorMessage.RequestedPauseMainPlayback(),
        },
      }),
      onBack: NarrateAgainEditorMessage.ClickedBack(),
      onToggleChapterPanel: (index, open) => NarrateAgainEditorMessage.ToggledChapterPanel({ index, open }),
      onUpdateChapterText: (index, value) => NarrateAgainEditorMessage.UpdatedChapterText({ index, value }),
      onChangeSpeed: (value) => NarrateAgainEditorMessage.ChangedSpeed({ value }),
      onNarrateText: NarrateAgainEditorMessage.ClickedNarrateText(),
      onChangeVoice: NarrateAgainEditorMessage.ClickedChangeVoice(),
    })
  },
})

// --- Outer NarrateAgainScreen (reuses DocumentQuery; 404 opens voice-only legacy mode) ---

export const NarrateAgainScreenProps = Schema.Struct({ ...editorFields, openId: Schema.Number })
export type NarrateAgainScreenProps = typeof NarrateAgainScreenProps.Type

export const NarrateAgainScreenMessage = UiSchema.TaggedEnum({
  ClickedBack: {},
  ClickedTryAgain: {},
  RequestedPauseMainPlayback: {},
  SubmittedNarrateText: { episodeId: EpisodeId, document: Document },
  SubmittedChangeVoice: { episodeId: EpisodeId, input: ChangeVoice },
  ClearedSubmitError: { target: NarrateAgainSubmitTarget },
})
export type NarrateAgainScreenMessage = typeof NarrateAgainScreenMessage.Type

export const NarrateAgainScreenEvents = UiSchema.TaggedEnum({
  Closed: {},
  RequestedPauseMainPlayback: {},
  SubmittedNarrateText: { episodeId: EpisodeId, document: Document },
  SubmittedChangeVoice: { episodeId: EpisodeId, input: ChangeVoice },
  ClearedSubmitError: { target: NarrateAgainSubmitTarget },
})
export type NarrateAgainScreenEvents = typeof NarrateAgainScreenEvents.Type

const RetryNarrateAgainDocument = Command.make(
  "review/RetryNarrateAgainDocument",
  { args: { episodeId: EpisodeId, origin: Schema.String, openId: Schema.Number } },
  (args) => NarrateAgainDocumentQuery.invalidate(args).pipe(Effect.as(Component.noop)),
)

export const NarrateAgainScreen = Html.component({
  name: "NarrateAgainScreen",
  props: NarrateAgainScreenProps,
  model: Schema.Null,
  message: NarrateAgainScreenMessage,
  events: NarrateAgainScreenEvents,
  queries: {
    document: {
      query: NarrateAgainDocumentQuery,
      args: ({ props }) => ({
        episodeId: props.episodeId,
        origin: props.origin,
        openId: props.openId,
      }),
    },
  },
}).make({
  init: () => null,
  update: {
    ClickedBack: ($) => $.emit(NarrateAgainScreenEvents.Closed()),
    RequestedPauseMainPlayback: ($) => $.emit(NarrateAgainScreenEvents.RequestedPauseMainPlayback()),
    ClickedTryAgain: ($) =>
      $.run(
        RetryNarrateAgainDocument.make({
          episodeId: $.props.episodeId,
          origin: $.props.origin,
          openId: $.props.openId,
        }),
      ),
    SubmittedNarrateText: ($, { episodeId, document }) =>
      $.emit(NarrateAgainScreenEvents.SubmittedNarrateText({ episodeId, document })),
    SubmittedChangeVoice: ($, { episodeId, input }) =>
      $.emit(NarrateAgainScreenEvents.SubmittedChangeVoice({ episodeId, input })),
    ClearedSubmitError: ($, { target }) =>
      $.emit(NarrateAgainScreenEvents.ClearedSubmitError({ target })),
  },
  view: (h) => {
    const renderEditor = (document: Option.Option<Document>) =>
      NarrateAgainEditor(h, {
        key: h.props.episodeId,
        props: { ...h.props, document },
        onEmit: {
          Closed: () => NarrateAgainScreenMessage.ClickedBack(),
          RequestedPauseMainPlayback: () => NarrateAgainScreenMessage.RequestedPauseMainPlayback(),
          SubmittedNarrateText: ({ episodeId, document: edited }) =>
            NarrateAgainScreenMessage.SubmittedNarrateText({ episodeId, document: edited }),
          SubmittedChangeVoice: ({ episodeId, input }) =>
            NarrateAgainScreenMessage.SubmittedChangeVoice({ episodeId, input }),
          ClearedSubmitError: ({ target }) => NarrateAgainScreenMessage.ClearedSubmitError({ target }),
        },
      })

    return AsyncResult.match(h.queries.document, {
      onInitial: () =>
        h.section.class("mt-2 flex flex-col gap-4").children(
          h.div.class("flex items-center").children(
            Button(h, { onPress: NarrateAgainScreenMessage.ClickedBack() })
              .class(buttonClass({ size: "sm" }, "-ml-2"))
              .children(Icon.arrowLeft(h), "Back"),
          ),
          h.h1.class("text-2xl font-semibold leading-tight").children("Narrate again"),
          h.p.class("text-muted-foreground").children(h.props.episodeTitle),
          h.div
            .attrs({ role: "status", "aria-label": "Loading" })
            .class("flex items-center justify-center py-12")
            .children(Icon.loaderCircle(h, "size-5 animate-spin text-muted-foreground")),
        ),
      onFailure: ({ cause, previousSuccess }) => {
        if (Option.isSome(previousSuccess)) {
          return renderEditor(previousSuccess.value.value)
        }
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause))
        return h.section.class("mt-2 flex flex-col gap-4").children(
          h.div.class("flex items-center").children(
            Button(h, { onPress: NarrateAgainScreenMessage.ClickedBack() })
              .class(buttonClass({ size: "sm" }, "-ml-2"))
              .children(Icon.arrowLeft(h), "Back"),
          ),
          h.h1.class("text-2xl font-semibold leading-tight").children("Narrate again"),
          h.div
            .class("flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3 text-sm")
            .children(
              h.span
                .attr("role", "alert")
                .class("text-destructive")
                .children(failure?.message ?? "Could not load document"),
              Button(h, { onPress: NarrateAgainScreenMessage.ClickedTryAgain() })
                .class(buttonClass({ variant: "outline", size: "sm" }))
                .children("Try again"),
            ),
        )
      },
      onSuccess: ({ value: doc }) => renderEditor(doc),
    })
  },
}).pipe(Component.provide(NarrateAgainDocumentQuery.layer))
