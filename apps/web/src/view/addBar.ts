import { Component, Mount, UiSchema } from "@effect/ui"
import { Switch } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { Effect, Option, Schema } from "effect"
import { ACCEPT, type BatchFile, type FileState, isSending } from "~/core/batch"
import { SPEEDS } from "~/core/voices"
import { formatRate } from "~/lib/format"
import { VoicePicker } from "~/playback/voicePreview"
import { Picker, type PickerOption } from "~/ui/Picker"
import { buttonClass, cx } from "~/ui/button"
import * as Icon from "~/ui/icon"
import { ADD_TEXT_ID, AddTextRef, FILE_INPUT_ID } from "~/ui/refs"

/** What the add bar asks the App for. Narrow data, computed by the App. */
export interface AddBarProps {
  readonly addText: string
  readonly batch: ReadonlyArray<BatchFile>
  readonly isAdding: boolean
  readonly maybeAddError: Option.Option<string>
  readonly isReviewOn: boolean
  readonly isMainPlaying: boolean
  readonly origin: string
  readonly isDragging: boolean
  readonly canSubmit: boolean
  readonly speed: number
  readonly voiceName: string
  readonly selectedVoiceId: string
  readonly voiceOptions: ReadonlyArray<PickerOption>
}

export const AddBarEvents = UiSchema.TaggedEnum({
  UpdatedText: { value: Schema.String },
  PressedEnter: {},
  Submitted: {},
  ToggledReview: { checked: Schema.Boolean },
  ChangedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  RemovedFile: { key: Schema.Number },
  RetriedFile: { key: Schema.Number },
  RequestedPauseMainPlayback: {},
  PickedVoice: { value: Schema.String },
  PickedVoiceSpeed: { value: Schema.String },
})
export type AddBarEvents = typeof AddBarEvents.Type

/**
 * Enter and Space on the Attach file label open the file picker, as a click on it does.
 * The picker opens inside the key event, so the browser sees the user's activation.
 */
export const OpenFilePickerOnKey = Mount.make(
  "app/OpenFilePickerOnKey",
  { args: {} },
  (element: HTMLLabelElement) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const onKeyDown = (event: KeyboardEvent) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          const control = element.control
          ;(control ?? document.getElementById(FILE_INPUT_ID))?.click()
        }
        element.addEventListener("keydown", onKeyDown)
        return onKeyDown
      }),
      (onKeyDown) => Effect.sync(() => element.removeEventListener("keydown", onKeyDown)),
    ).pipe(Effect.andThen(Effect.never), Effect.as(Component.noop)),
)

const speedOptions: ReadonlyArray<PickerOption> = SPEEDS.map((speed) => ({
  value: String(speed),
  name: formatRate(speed),
}))

const reasonOf = (state: FileState): string | undefined =>
  state._tag === "Failed" ? state.reason : state._tag === "Refused" ? "Unsupported type" : undefined

const statusIcon = <M>(state: FileState, hasError: boolean, h: Html.H<M>) =>
  state._tag === "Uploading"
    ? Icon.loaderCircle(h, "size-4 shrink-0 animate-spin text-muted-foreground")
    : state._tag === "Done"
      ? Icon.check(h, "size-4 shrink-0 text-muted-foreground")
      : Icon.fileText(h, cx("size-4 shrink-0", hasError ? "text-destructive" : "text-muted-foreground"))

const fileChip = <M>({ key, file, state }: BatchFile, h: Html.H<M>, emit: (e: AddBarEvents) => M) => {
  const maybeReason = reasonOf(state)

  const chipButton = (label: string, message: M, content: ReturnType<typeof Icon.x<M>>) =>
    h.button
      .attrs({ type: "button", "aria-label": label })
      .on("click", message)
      .class(buttonClass({ size: "icon-sm" }, "size-7 rounded-md"))
      .children(content)

  return h.li
    .key(String(key))
    .class(
      "flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-2.5 pr-1.5",
    )
    .children(
      statusIcon(state, maybeReason !== undefined, h),
      h.span
        .class(cx("min-w-0 truncate text-[13px]", state._tag === "Pending" && "text-muted-foreground"))
        .children(file.name),
      maybeReason !== undefined &&
        h.span
          .attr("role", "alert")
          .class("max-w-1/2 shrink-0 truncate text-[12px] text-destructive")
          .children(maybeReason),
      state._tag === "Failed" && chipButton(`Retry ${file.name}`, emit(AddBarEvents.RetriedFile({ key })), Icon.rotateCcw(h)),
      state._tag !== "Uploading" &&
        state._tag !== "Done" &&
        chipButton(`Remove ${file.name}`, emit(AddBarEvents.RemovedFile({ key })), Icon.x(h)),
    )
}

/** Paste a link or text, or attach files, then add them. */
export const AddBar = <M>(props: AddBarProps, h: Html.H<M>, emit: (e: AddBarEvents) => M) => {
  const isBusy = props.isAdding || isSending(props.batch)

  const composerContent =
    props.batch.length > 0
      ? [
          h.ul
            .class("max-h-60 min-w-0 flex-1 overflow-y-auto overscroll-contain flex flex-wrap gap-1.5 py-1")
            .children(...props.batch.map((item) => fileChip(item, h, emit))),
        ]
      : [
          Icon.link(h, "mt-2.5 size-4 shrink-0 text-muted-foreground"),
          h.textarea
            .ref(AddTextRef)
            .attrs({
              id: ADD_TEXT_ID,
              placeholder: "Paste an article URL, drop a PDF / EPUB, or paste text…",
              "aria-label": "Link or text",
              rows: "1",
            })
            .value(props.addText)
            .on("input", ({ value }) => emit(AddBarEvents.UpdatedText({ value })))
            .on(
              "keydown",
              ({ key, shift, composing }) =>
                key === "Enter" && !shift && !composing ? emit(AddBarEvents.PressedEnter()) : undefined,
              { preventDefault: true },
            )
            .class(
              "field-sizing-content block max-h-60 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-[15px] leading-5 outline-none placeholder:text-muted-foreground",
            ),
        ]

  const submit = h.button
    .attrs({ type: "submit", "aria-label": "Add" })
    .disabled(!props.canSubmit || props.isAdding)
    .class(buttonClass({ variant: "primary", size: "sm" }, "shrink-0 rounded-lg pl-2.5 pr-3.5"))
    .children(
      isBusy ? Icon.loaderCircle(h, "animate-spin") : Icon.arrowUp(h),
      h.span.class("hidden sm:inline").children("Narrate"),
    )

  const form = h.form
    .on("submit", emit(AddBarEvents.Submitted()))
    .class(
      cx(
        "flex flex-col gap-2 rounded-[20px] p-2 transition-[border-color,box-shadow,background-color] duration-200",
        "border border-transparent bg-surface shadow-[var(--shadow-border,0_0_0_1px_oklch(1_0_0/0.08))] focus-within:shadow-[var(--shadow-border-hover,0_0_0_1px_oklch(1_0_0/0.16))]",
        props.isDragging && "border-ring bg-accent",
      ),
    )
    .children(
      h.div.class("flex items-start gap-2 rounded-xl bg-accent/60 p-1.5 pl-3").children(...composerContent, submit),
      h.div.class("flex flex-wrap items-center justify-between gap-2 px-1 pt-1.5").children(
        h.div.class("flex flex-wrap items-center gap-1.5").children(
          h.label
            .attrs({
              for: FILE_INPUT_ID,
              role: "button",
              tabindex: "0",
              "aria-label": "Attach file",
            })
            .onMount(OpenFilePickerOnKey())
            .class(buttonClass({ size: "sm" }, "pl-2 pr-2.5"))
            .children(Icon.paperclip(h), "Upload PDF / EPUB"),
          h.input
            .attrs({
              id: FILE_INPUT_ID,
              type: "file",
              accept: ACCEPT,
              multiple: "",
              hidden: "",
            })
            .value("")
            .on("change", ({ files }) => emit(AddBarEvents.ChangedFiles({ files }))),
          VoicePicker(h, {
            key: `voice:${props.origin}`,
            props: {
              origin: props.origin,
              isMainPlaying: props.isMainPlaying,
              picker: {
                label: `Voice: ${props.voiceName}`,
                triggerText: props.voiceName,
                triggerKind: "voice",
                triggerClass: buttonClass({ size: "sm" }, "max-w-48"),
                selectedValue: props.selectedVoiceId,
                items: props.voiceOptions,
              },
            },
            onEmit: {
              Picked: ({ value }) => emit(AddBarEvents.PickedVoice({ value })),
              RequestedPauseMainPlayback: () => emit(AddBarEvents.RequestedPauseMainPlayback()),
            },
          }),
          Picker(h, {
            key: "voice-speed",
            props: {
              label: `Voice speed: ${formatRate(props.speed)}`,
              triggerText: formatRate(props.speed),
              triggerKind: "voiceSpeed",
              triggerClass: buttonClass({ size: "sm" }),
              selectedValue: String(props.speed),
              items: speedOptions,
            },
            onEmit: (event) =>
              event._tag === "Picked" ? emit(AddBarEvents.PickedVoiceSpeed({ value: event.value })) : undefined,
          }),
        ),
        h.div.class("ml-auto flex flex-wrap items-center gap-2").children(
          Option.match(props.maybeAddError, {
            onNone: () => null,
            onSome: (error) =>
              h.p.attr("role", "alert").class("min-w-0 truncate text-[13px] text-destructive").children(error),
          }),
          Switch(h, {
            props: { checked: props.isReviewOn },
            onToggle: ({ checked }) => emit(AddBarEvents.ToggledReview({ checked })),
            view: (parts) =>
              parts
                .root(
                  h.button.class(
                    buttonClass(
                      { size: "sm" },
                      "gap-1.5 aria-checked:border-ring aria-checked:bg-accent aria-checked:text-foreground",
                    ),
                  ),
                )
                .children(
                  "Review",
                  h.span
                    .attr("aria-hidden", "true")
                    .class(
                      cx(
                        "inline-flex h-[15px] w-[26px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-150",
                        parts.checked ? "bg-foreground" : "bg-faint",
                      ),
                    )
                    .children(
                      parts.thumb(
                        h.span.class(
                          cx(
                            "size-[11px] rounded-full bg-background transition-transform duration-150",
                            parts.checked && "translate-x-[11px]",
                          ),
                        ),
                      ),
                    ),
                ),
          }),
        ),
      ),
    )

  return [
    form,
    props.isDragging &&
      h.div
        .class(
          "pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-3xl border-2 border-dashed border-foreground/40 bg-background/80 backdrop-blur-sm",
        )
        .children(h.span.class("text-lg font-medium").children("Drop to add")),
  ]
}
