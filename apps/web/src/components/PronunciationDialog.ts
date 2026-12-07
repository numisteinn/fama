import { Button, Dialog } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import type { ClaimPronunciation, PronunciationRule } from "@fama/contracts"
import { buttonClass } from "~/ui/button"
import * as Icon from "~/ui/icon"

const FIELD = "flex flex-col gap-1.5 text-sm"
const INPUT = "h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus:border-ring disabled:opacity-60 sm:text-sm"

const languages: ReadonlyArray<readonly [string, string]> = [
  ["", "All languages"],
  ["en", "English (en)"],
  ["is", "Icelandic (is)"],
]

const languageName = (value: string | null) => languages.find(([code]) => code === (value ?? ""))?.[1] ?? value

type Props = {
  readonly open: boolean
  readonly rules: ReadonlyArray<PronunciationRule> | null
  readonly search: string
  readonly draft: ClaimPronunciation
  readonly editingId: string | null
  readonly pending: boolean
  readonly error: string | null
}

type Actions<M> = {
  readonly close: M
  readonly retry: M
  readonly save: M
  readonly cancel: M
  readonly search: (value: string) => M
  readonly term: (value: string) => M
  readonly spoken: (value: string) => M
  readonly language: (value: string | null) => M
  readonly caseSensitive: (value: boolean) => M
  readonly edit: (id: string) => M
  readonly remove: (id: string) => M
}

export type PronunciationBodyProps = Omit<Props, "open">
export type PronunciationBodyActions<M> = Omit<Actions<M>, "close">

export const PronunciationSpoken = Html.ref("PronunciationSpoken", "input")
export const PronunciationSearch = Html.ref("PronunciationSearch", "input")

const form = <M>(h: Html.H<M>, props: PronunciationBodyProps, actions: PronunciationBodyActions<M>) => {
  const { draft, editingId, pending } = props
  const editing = editingId !== null
  const disabled = pending || props.rules === null
  const language = draft.language ?? ""
  return h.form.class("grid gap-3 sm:grid-cols-2").on("submit", actions.save).children(
    h.label.class(FIELD).children(
      "Term",
      h.input.attr("type", "text").class(INPUT).value(draft.term).disabled(disabled).prop("readOnly", editing)
        .on("input", ({ value }) => actions.term(value)),
    ),
    h.label.class(FIELD).children(
      "Spoken as",
      h.input.ref(PronunciationSpoken).attr("type", "text").class(INPUT).value(draft.spoken).disabled(disabled)
        .on("input", ({ value }) => actions.spoken(value)),
    ),
    h.label.class(FIELD).children(
      "Language",
      h.select.class(INPUT).value(language).disabled(disabled || editing)
        .on("change", ({ value }) => actions.language(value === "" ? null : value))
        .children(
          ...languages.map(([code, name]) => h.option.key(code).attr("value", code).children(name)),
          languages.some(([code]) => code === language) ? null : h.option.attr("value", language).children(language),
        ),
    ),
    h.label.class("flex items-center gap-2 self-end pb-2.5 text-sm").children(
      h.input.attr("type", "checkbox").checked(draft.caseSensitive).disabled(disabled)
        .class("size-4 accent-primary").on("change", ({ checked }) => actions.caseSensitive(checked)),
      "Case-sensitive",
    ),
    h.div.class("flex flex-wrap justify-end gap-2 sm:col-span-2").children(
      editing && h.button.attr("type", "button").disabled(disabled).class(buttonClass({ variant: "outline" }))
        .on("click", actions.cancel).children("Cancel edit"),
      Button(h, { props: { type: "submit", disabled, focusableWhenDisabled: pending } })
        .class(buttonClass({ variant: "primary" })).children("Save"),
    ),
  )
}

const ruleRow = <M>(
  h: Html.H<M>,
  rule: PronunciationRule,
  pending: boolean,
  actions: PronunciationBodyActions<M>,
) => {
  const language = languageName(rule.language)
  const label = `${rule.term}, ${language}`
  return h.li.key(rule.id).class("flex flex-wrap items-center justify-between gap-2 py-3").children(
    h.div.class("min-w-0 grow basis-40 wrap-anywhere text-sm").children(
      h.p.class("font-medium").children(rule.term),
      h.p.children(rule.spoken),
      h.p.class("mt-1 text-xs text-muted-foreground").children(language, rule.caseSensitive ? " · Case-sensitive" : ""),
    ),
    h.div.class("flex shrink-0 gap-1").children(
      h.button.attrs({ type: "button", "aria-label": `Edit ${label}` }).disabled(pending)
        .class(buttonClass({ size: "sm", variant: "outline" })).on("click", actions.edit(rule.id)).children("Edit"),
      Button(h, { props: { disabled: pending, focusableWhenDisabled: true }, onPress: actions.remove(rule.id) })
        .attr("aria-label", `Delete ${label}`).class(buttonClass({ size: "sm", variant: "destructive" })).children("Delete"),
    ),
  )
}

const ruleList = <M>(
  h: Html.H<M>,
  { rules, search, pending }: PronunciationBodyProps,
  actions: PronunciationBodyActions<M>,
) => {
  if (rules === null) return pending ? h.p.attr("role", "status").class("text-sm").children("Loading rules…") : null
  return h.div.class("flex flex-col gap-2").children(
    h.label.class(FIELD).children(
      "Search rules",
      h.input.ref(PronunciationSearch).attr("type", "search").class(INPUT).value(search)
        .on("input", ({ value }) => actions.search(value)),
    ),
    rules.length === 0
      ? h.p.attr("role", "status").class("py-2 text-sm text-muted-foreground")
        .children(search.trim() === "" ? "No rules yet" : "No matching rules")
      : h.ul.attr("aria-label", "Pronunciation rules").class("divide-y divide-border")
        .children(...rules.map((rule) => ruleRow(h, rule, pending, actions))),
  )
}

/** The form, error alert, retry and rule list: everything a Pronunciation screen shows above the dialog's shell. */
export const PronunciationBody = <M>(
  h: Html.H<M>,
  props: PronunciationBodyProps,
  actions: PronunciationBodyActions<M>,
) => [
  form(h, props, actions),
  h.div.class("mt-4 flex flex-col gap-3 border-t border-border pt-4").children(
    props.error === null ? null : h.p.attr("role", "alert").class("text-sm text-destructive").children(props.error),
    props.error !== null && props.rules === null && h.button.attr("type", "button").on("click", actions.retry)
      .class(buttonClass({ variant: "outline" }, "self-start")).children("Retry"),
    ruleList(h, props, actions),
  ),
]

export const PronunciationDialog = <M>(h: Html.H<M>, id: string, props: Props, actions: Actions<M>) =>
  Dialog(h, {
    key: id,
    props: { id, open: props.open, forceRenderBackdrop: true },
    onEmit: { RequestedOpen: () => undefined, RequestedClose: () => actions.close, Settled: () => undefined },
    view: (dialog) =>
      dialog.portal(h.dialog)?.children(
        dialog.backdrop(h.div.class("fixed inset-0 z-50 bg-black/60")),
        dialog.popup(h.div.class(
          "fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-5 text-foreground shadow-xl outline-none",
        )).children(
          h.div.class("mb-4 flex items-center justify-between").children(
            dialog.initialFocus(dialog.title(h.h2).attr("tabindex", "-1"))
              .class("text-base font-semibold outline-none").children("Pronunciations"),
            dialog.close(h.button.attr("aria-label", "Close").class(buttonClass({ size: "icon-sm" }))).children(Icon.x(h)),
          ),
          ...PronunciationBody(h, props, actions),
        ),
      ) ?? h.span,
  })
