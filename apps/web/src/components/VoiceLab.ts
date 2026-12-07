import { Voice, VoiceRef } from "@fama/contracts"
import { Command, Component, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Layer, Schema, Stream } from "effect"
import { VoicePreviewAudio } from "~/playback/voicePreview"
import { VoiceLabScreen, VoiceLabScreenEvents, VoiceLanguageFilter } from "~/view/voiceLabScreen"

const Message = UiSchema.TaggedEnum({
  ChangedLanguageFilter: { filter: VoiceLanguageFilter },
  ToggledPreview: { voiceId: VoiceRef },
  PickedDefaultVoice: { voiceId: VoiceRef },
  Stopped: {},
  Finished: { request: Schema.Number },
})

export class PlayLabPreview extends Command.Service<PlayLabPreview>()("voice-lab/Play", {
  args: { origin: Schema.String, path: Schema.String, request: Schema.Number },
  success: Message.cases.Finished,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const audio = yield* VoicePreviewAudio
      return ({ origin, path, request }) => Effect.callback<typeof Message.cases.Finished.Type>((resume) => {
        const stop = audio.play(origin, path, () => resume(Effect.succeed(Message.Finished({ request }))))
        return Effect.sync(stop)
      })
    }),
  )
}

export class StopLabPreview extends Command.Service<StopLabPreview>()("voice-lab/Stop", {
  args: {},
  success: Component.Noop,
}) {
  static readonly layer = this.toLayer(
    Effect.map(VoicePreviewAudio, (audio) => () => Effect.sync(() => {
      audio.stop()
      return Component.noop
    })),
  )
}

const Props = Schema.Struct({
  voices: Schema.Array(Voice),
  selectedVoiceId: Schema.String,
  origin: Schema.String,
  isMainPlaying: Schema.Boolean,
})

const Model = Schema.Struct({
  languageFilter: VoiceLanguageFilter,
  request: Schema.Number,
  playing: Schema.optional(Schema.Struct({ voiceId: VoiceRef, path: Schema.String })),
})

export const VoiceLabEvents = UiSchema.TaggedEnum({
  PickedDefaultVoice: { voiceId: VoiceRef },
  RequestedPauseMainPlayback: {},
})

/** The Voice Lab page, with the worker's preview clips played through one replaceable audio element. */
export const VoiceLabComponent = Html.component({
  name: "VoiceLab",
  props: Props,
  model: Model,
  message: Message,
  events: VoiceLabEvents,
  slots: ["pronunciations"],
}).make({
  init: (): typeof Model.Type => ({ languageFilter: "all", request: 0 }),
  update: {
    ChangedLanguageFilter: ($, { filter }) => $.evolve({ languageFilter: filter }),
    ToggledPreview: ($, { voiceId }) => {
      if ($.model.playing?.voiceId === voiceId) {
        return $.set({ languageFilter: $.model.languageFilter, request: $.model.request })
          .run(StopLabPreview.make({}))
      }
      const path = $.props.voices.find((voice) => voice.id === voiceId)?.previewUrl
      if (path === undefined || path === null) return $.model
      const request = $.model.request + 1
      return $.set({ languageFilter: $.model.languageFilter, request, playing: { voiceId, path } })
        .emit(VoiceLabEvents.RequestedPauseMainPlayback())
        .run(PlayLabPreview.make({ origin: $.props.origin, path, request }))
    },
    PickedDefaultVoice: ($, { voiceId }) => $.emit(VoiceLabEvents.PickedDefaultVoice({ voiceId })),
    Stopped: ($) => $.model.playing === undefined
      ? $.model
      : $.set({ languageFilter: $.model.languageFilter, request: $.model.request }).run(StopLabPreview.make({})),
    Finished: ($, { request }) => request === $.model.request
      ? { languageFilter: $.model.languageFilter, request }
      : $.model,
  },
  subscriptions: ({ props, model: { playing } }) => [
    props.isMainPlaying && Subscription.make("voice-lab/main-playback-started", Stream.make(Message.Stopped())),
    playing !== undefined &&
      !props.voices.some((voice) => voice.id === playing.voiceId && voice.previewUrl === playing.path) &&
      Subscription.make("voice-lab/preview-unavailable", Stream.make(Message.Stopped())),
  ],
  view: (h, model) =>
    VoiceLabScreen(
      {
        voices: h.props.voices,
        selectedVoiceId: h.props.selectedVoiceId,
        playingVoiceId: model.playing?.voiceId ?? null,
        languageFilter: model.languageFilter,
        pronunciationsSlot: h.slots.pronunciations,
      },
      h,
      (event) =>
        VoiceLabScreenEvents.match(event, {
          ChangedLanguageFilter: ({ filter }) => Message.ChangedLanguageFilter({ filter }),
          ToggledPreview: ({ voiceId }) => Message.ToggledPreview({ voiceId }),
          PickedDefaultVoice: ({ voiceId }) => Message.PickedDefaultVoice({ voiceId }),
        }),
    ),
})

export const voiceLabCommandsLayer = Layer.mergeAll(PlayLabPreview.layer, StopLabPreview.layer)
  .pipe(Layer.provide(VoicePreviewAudio.layer))

export const VoiceLab = VoiceLabComponent
