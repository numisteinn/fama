import { Command, Component, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Context, Effect, Layer, Schema, Stream } from "effect"
import { Picker, PickerProps } from "~/ui/Picker"

export const makeVoicePreview = (createAudio = () => new Audio()) => {
  let finishActive: (() => void) | undefined
  const stop = () => finishActive?.()

  const play = (origin: string, path: string, finished: () => void) => {
    stop()
    const audio = createAudio()
    const finish = () => {
      // A late event or rejected play from a replaced clip cannot stop the new clip.
      if (finishActive !== finish) return
      finishActive = undefined
      audio.removeEventListener("ended", finish)
      audio.removeEventListener("error", finish)
      audio.pause()
      audio.removeAttribute("src")
      audio.load()
      finished()
    }
    finishActive = finish
    audio.addEventListener("ended", finish)
    audio.addEventListener("error", finish)
    audio.src = origin + path
    void audio.play().catch(finish)
    return finish
  }
  return { play, stop }
}

export class VoicePreviewAudio extends Context.Service<VoicePreviewAudio, ReturnType<typeof makeVoicePreview>>()(
  "fama/web/VoicePreviewAudio",
) {
  static readonly layer = Layer.effect(
    VoicePreviewAudio,
    Effect.acquireRelease(Effect.sync(() => makeVoicePreview()), (audio) => Effect.sync(audio.stop)),
  )
}

const Message = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  ToggledPreview: { value: Schema.String },
  Stopped: {},
  Finished: { request: Schema.Number },
})

export const VoicePickerEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  RequestedPauseMainPlayback: {},
})

class PlayVoicePreview extends Command.Service<PlayVoicePreview>()("voice-preview/Play", {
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

class StopVoicePreview extends Command.Service<StopVoicePreview>()("voice-preview/Stop", {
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

const VoicePickerComponent = Html.component({
  name: "VoicePicker",
  props: Schema.Struct({ origin: Schema.String, isMainPlaying: Schema.Boolean, picker: PickerProps }),
  model: Schema.Struct({
    request: Schema.Number,
    playing: Schema.optional(Schema.Struct({ value: Schema.String, path: Schema.String })),
  }),
  message: Message,
  events: VoicePickerEvents,
}).make({
  init: () => ({ request: 0 }),
  update: {
    Picked: ($, { value }) => {
      const next = $.emit(VoicePickerEvents.Picked({ value }))
      return $.model.playing === undefined
        ? next
        : next.set({ request: $.model.request }).run(StopVoicePreview.make({}))
    },
    ToggledPreview: ($, { value }) => {
      if ($.model.playing?.value === value) {
        return $.set({ request: $.model.request }).run(StopVoicePreview.make({}))
      }
      const path = $.props.picker.items.find((item) => item.value === value)?.previewUrl
      if (path === undefined || path === null) return $.model
      const request = $.model.request + 1
      return $.set({ request, playing: { value, path } })
        .emit(VoicePickerEvents.RequestedPauseMainPlayback())
        .run(PlayVoicePreview.make({ origin: $.props.origin, path, request }))
    },
    Stopped: ($) => $.model.playing === undefined
      ? $.model
      : $.set({ request: $.model.request }).run(StopVoicePreview.make({})),
    Finished: ($, { request }) => request === $.model.request
      ? { request }
      : $.model,
  },
  subscriptions: ({ props, model: { playing } }) => [
    props.isMainPlaying && Subscription.make("main-playback-started", Stream.make(Message.Stopped())),
    playing !== undefined &&
      (props.picker.disabled === true || !props.picker.items.some((item) =>
        item.value === playing.value && item.previewUrl === playing.path
      )) &&
      Subscription.make("preview-unavailable", Stream.make(Message.Stopped())),
  ],
  view: (h, model) => Picker(h, {
    props: {
      ...h.props.picker,
      ...(model.playing === undefined ? {} : { previewingValue: model.playing.value }),
    },
    onEmit: {
      Picked: ({ value }) => Message.Picked({ value }),
      Closed: () => Message.Stopped(),
      ToggledPreview: ({ value }) => Message.ToggledPreview({ value }),
    },
  }),
})

export const VoicePicker = VoicePickerComponent.pipe(
  Component.provide(
    Layer.mergeAll(PlayVoicePreview.layer, StopVoicePreview.layer).pipe(Layer.provide(VoicePreviewAudio.layer)),
  ),
)
