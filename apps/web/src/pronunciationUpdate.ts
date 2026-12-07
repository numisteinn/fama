import type { ClaimPronunciation, PronunciationRule } from "@fama/contracts"
import { Component } from "@effect/ui"
import { HtmlCommand } from "@effect/ui/html"
import { Option } from "effect"
import { RequestPronunciations } from "~/command"
import { PronunciationSearch, PronunciationSpoken } from "~/components/PronunciationDialog"
import type { AppMessage } from "~/message"
import type { AppModel } from "~/model"
import type { StepReturn } from "~/transition"

type Pronunciations = AppModel["pronunciations"]
type Request = Parameters<typeof RequestPronunciations.make>[0]["request"]

const emptyDraft: ClaimPronunciation = { term: "", spoken: "", language: null, caseSensitive: false }
const resetDraft = { draft: emptyDraft, editingId: null }

export const pronunciationDefaults: Pick<AppModel, "pronunciations"> = {
  pronunciations: { open: false, rules: null, search: "", pending: false, error: null, ...resetDraft },
}

export const filterPronunciations = (rules: ReadonlyArray<PronunciationRule>, search: string) => {
  const query = search.trim().toLowerCase()
  if (query === "") return rules
  return rules.filter(({ term, spoken }) => term.toLowerCase().includes(query) || spoken.toLowerCase().includes(query))
}

const isSameRule = (a: PronunciationRule, b: PronunciationRule) =>
  a.id === b.id || (a.term === b.term && a.language === b.language)

const sortRules = (rules: ReadonlyArray<PronunciationRule>) =>
  rules.toSorted((a, b) => a.term.localeCompare(b.term) || a.id.localeCompare(b.id))

const change = (model: AppModel, patch: Partial<Pronunciations>): StepReturn => ({
  model: { ...model, pronunciations: { ...model.pronunciations, ...patch } },
})

const request = (model: AppModel, req: Request, patch: Partial<Pronunciations> = {}): StepReturn => ({
  ...change(model, { ...patch, pending: true, error: null }),
  commands: [RequestPronunciations.make({ connection: model.connection, generation: model.connectionGeneration, request: req })],
})

/** The list is in use: the Settings dialog, the Voice Lab, or the Reader that marks its rules. */
const isPronunciationActive = (model: AppModel) => model.pronunciations.open || model.screen._tag === "Voices"

const canWrite = (model: AppModel) =>
  isPronunciationActive(model) && model.pronunciations.rules !== null && !model.pronunciations.pending

export const ensurePronunciations = (model: AppModel): StepReturn =>
  model.pronunciations.rules === null && !model.pronunciations.pending
    ? request(model, { _tag: "Fetch" })
    : { model }

const submit = (model: AppModel): StepReturn => {
  const state = model.pronunciations
  if (!canWrite(model)) return { model }
  const term = state.draft.term.trim()
  const spoken = state.draft.spoken.trim()
  if (term.length < 1 || term.length > 120) return change(model, { error: "Enter a term with 1 to 120 characters" })
  if (spoken.length < 1 || spoken.length > 200) {
    return change(model, { error: "Enter a spoken form with 1 to 200 characters" })
  }
  return request(model, { _tag: "Upsert", input: { ...state.draft, term, spoken } })
}

type Handlers = {
  [Tag in Extract<AppMessage["_tag"], `${string}Pronunciation${string}`>]:
    (message: Extract<AppMessage, { _tag: Tag }>) => StepReturn
}

export const pronunciationHandlers = (model: AppModel): Handlers => {
  const state = model.pronunciations
  const canChange = canWrite(model)
  const canChangeKey = canChange && state.editingId === null
  const changeDraft = (patch: Partial<ClaimPronunciation>) =>
    change(model, { draft: { ...state.draft, ...patch }, error: null })
  const settle = (generation: number, patch: Partial<Pronunciations>) =>
    generation === model.connectionGeneration && state.pending
      ? change(model, { pending: false, ...patch })
      : { model }

  return {
    RequestedOpenPronunciations: () => {
      if (state.open || !model.isSettingsOpen) return { model }
      if (state.pending) return change(model, { open: true })
      return request(model, { _tag: "Fetch" }, { open: true, rules: null })
    },
    RequestedClosePronunciations: () => change(model, { open: false, search: "" }),
    RequestedFetchPronunciations: () =>
      (isPronunciationActive(model) || Option.isSome(model.maybeReaderEpisodeId)) && !state.pending &&
        state.rules === null
        ? request(model, { _tag: "Fetch" })
        : { model },
    ChangedPronunciationSearch: ({ value }) => change(model, { search: value }),
    ChangedPronunciationTerm: ({ value }) => canChangeKey ? changeDraft({ term: value }) : { model },
    ChangedPronunciationSpoken: ({ value }) => canChange ? changeDraft({ spoken: value }) : { model },
    ChangedPronunciationLanguage: ({ value }) => canChangeKey ? changeDraft({ language: value }) : { model },
    ChangedPronunciationCase: ({ value }) => canChange ? changeDraft({ caseSensitive: value }) : { model },
    RequestedEditPronunciation: ({ id }) => {
      const rule = state.rules?.find((item) => item.id === id)
      if (!canChange || rule === undefined) return { model }
      const { term, spoken, language, caseSensitive } = rule
      return {
        ...change(model, { editingId: id, draft: { term, spoken, language, caseSensitive }, error: null }),
        commands: [HtmlCommand.focus(PronunciationSpoken, () => Component.noop)],
      }
    },
    CancelledEditPronunciation: () => canChange ? change(model, { ...resetDraft, error: null }) : { model },
    SubmittedPronunciation: () => submit(model),
    RequestedDeletePronunciation: ({ id }) =>
      canChange && state.rules?.some((rule) => rule.id === id) === true
        ? request(model, { _tag: "Delete", id })
        : { model },
    SucceededFetchPronunciations: ({ generation, rules }) => settle(generation, {
      rules: sortRules(rules),
      ...(state.editingId !== null && rules.every(({ id }) => id !== state.editingId) ? resetDraft : {}),
    }),
    SucceededUpsertPronunciation: ({ generation, rule }) => settle(generation, {
      rules: sortRules([...(state.rules ?? []).filter((existing) => !isSameRule(existing, rule)), rule]),
      ...resetDraft,
    }),
    SucceededDeletePronunciation: ({ generation, id }) => {
      const result = settle(generation, {
        rules: (state.rules ?? []).filter((rule) => rule.id !== id),
        ...(state.editingId === id ? resetDraft : {}),
      })
      return isPronunciationActive(model) && result.model !== model
        ? { ...result, commands: [HtmlCommand.focus(PronunciationSearch, () => Component.noop)] }
        : result
    },
    FailedPronunciationRequest: ({ generation, failure }) => settle(generation, { error: failure.message }),
  }
}
