import type { PronunciationRule } from "@fama/contracts"
import { describe, expect, it } from "vitest"
import { RequestPronunciations } from "~/command"
import { apiToken } from "~/core/api"
import { baseModel } from "~/fixture"
import { AppMessage } from "~/message"
import { filterPronunciations } from "~/pronunciationUpdate"
import { updateApp } from "~/update"

const date = "2026-12-02T00:00:00.000Z"
const rule: PronunciationRule = {
  id: "fama-en",
  term: "Fama",
  spoken: "Fah-mah",
  language: "en",
  caseSensitive: true,
  createdAt: date,
  updatedAt: date,
}

const settingsModel = () => updateApp(baseModel(), AppMessage.RequestedOpenSettings()).model

const loadedModel = (rules: ReadonlyArray<PronunciationRule> = []) => {
  const { model } = updateApp(settingsModel(), AppMessage.RequestedOpenPronunciations())
  return updateApp(model, AppMessage.SucceededFetchPronunciations({ generation: 0, rules })).model
}

describe("web Pronunciation dictionary", () => {
  it.each([
    { term: "   ", spoken: "Fah-mah", error: "Enter a term with 1 to 120 characters" },
    { term: "a".repeat(121), spoken: "Fah-mah", error: "Enter a term with 1 to 120 characters" },
    { term: "Fama", spoken: "   ", error: "Enter a spoken form with 1 to 200 characters" },
    { term: "Fama", spoken: "a".repeat(201), error: "Enter a spoken form with 1 to 200 characters" },
  ])("validates trimmed input before sending a request ($#)", ({ term, spoken, error }) => {
    const withTerm = updateApp(loadedModel(), AppMessage.ChangedPronunciationTerm({ value: term })).model
    const withSpoken = updateApp(withTerm, AppMessage.ChangedPronunciationSpoken({ value: spoken })).model
    const submit = updateApp(withSpoken, AppMessage.SubmittedPronunciation())
    expect(submit.commands).toEqual([])
    expect(submit.model.pronunciations.error).toBe(error)
  })

  it("trims a valid draft and sends it with its language and case setting", () => {
    const withTerm = updateApp(loadedModel(), AppMessage.ChangedPronunciationTerm({ value: " Fama " })).model
    const withSpoken = updateApp(withTerm, AppMessage.ChangedPronunciationSpoken({ value: "  Fah-mah  " })).model
    const withLanguage = updateApp(withSpoken, AppMessage.ChangedPronunciationLanguage({ value: "en" })).model
    const ready = updateApp(withLanguage, AppMessage.ChangedPronunciationCase({ value: true })).model
    const saving = updateApp(ready, AppMessage.SubmittedPronunciation())
    expect(saving.commands).toMatchObject([{
      name: RequestPronunciations.key,
      args: {
        connection: ready.connection, generation: 0,
        request: { _tag: "Upsert", input: { term: "Fama", spoken: "Fah-mah", language: "en", caseSensitive: true } },
      },
    }])
    expect(updateApp(saving.model, AppMessage.SubmittedPronunciation()).commands).toEqual([])
  })

  it("prefills Edit, replaces the saved rule and keeps the rule for another language", () => {
    const icelandic = { ...rule, id: "fama-is", language: "is" }
    const editing = updateApp(loadedModel([rule, icelandic]), AppMessage.RequestedEditPronunciation({ id: rule.id })).model
    expect(editing.pronunciations.draft).toEqual({ term: "Fama", spoken: "Fah-mah", language: "en", caseSensitive: true })
    expect(editing.pronunciations.editingId).toBe(rule.id)
    const changed = updateApp(editing, AppMessage.ChangedPronunciationSpoken({ value: "Fama edited" })).model
    const saving = updateApp(changed, AppMessage.SubmittedPronunciation()).model
    const saved = { ...rule, spoken: "Fama edited" }
    const settled = updateApp(saving, AppMessage.SucceededUpsertPronunciation({ generation: 0, rule: saved }))
    expect(settled.model.pronunciations.rules).toEqual([saved, icelandic])
    expect(settled.model.pronunciations.editingId).toBeNull()
    expect(settled.model.pronunciations.draft.term).toBe("")
  })

  it("shows a delete error and removes the rule after a successful retry", () => {
    const loaded = loadedModel([rule])
    const remove = AppMessage.RequestedDeletePronunciation({ id: rule.id })
    const deleting = updateApp(loaded, remove)
    expect(deleting.commands).toMatchObject([{
      name: RequestPronunciations.key,
      args: { connection: loaded.connection, generation: 0, request: { _tag: "Delete", id: rule.id } },
    }])
    const failed = updateApp(deleting.model, AppMessage.FailedPronunciationRequest({
      generation: 0, failure: { status: 500, message: "Delete failed" },
    })).model
    expect(failed.pronunciations.error).toBe("Delete failed")
    expect(failed.pronunciations.rules).toEqual([rule])
    const retry = updateApp(failed, remove).model
    const deleted = updateApp(retry, AppMessage.SucceededDeletePronunciation({ generation: 0, id: rule.id })).model
    expect(deleted.pronunciations.rules).toEqual([])
    expect(deleted.pronunciations.error).toBeNull()
  })

  it("fetches when reopened and ignores a response from the previous connection", () => {
    const closed = updateApp(loadedModel([rule]), AppMessage.RequestedClosePronunciations()).model
    const reopened = updateApp(closed, AppMessage.RequestedOpenPronunciations())
    expect(reopened.commands).toMatchObject([{
      name: RequestPronunciations.key,
      args: { connection: closed.connection, generation: 0, request: { _tag: "Fetch" } },
    }])
    const changed = updateApp(reopened.model, AppMessage.ChangedStoredSettings({
      connection: { origin: "", token: apiToken("other-client-token") },
      maybeVoice: closed.maybeVoice,
      speed: closed.speed,
      rate: closed.rate,
      autoArchiveOnFinish: closed.autoArchiveOnFinish,
    })).model
    const fresh = updateApp(changed, AppMessage.RequestedOpenPronunciations()).model
    const previous = updateApp(fresh, AppMessage.SucceededFetchPronunciations({ generation: 0, rules: [rule] })).model
    expect(previous.pronunciations.rules).toBeNull()
    expect(previous.pronunciations.pending).toBe(true)
  })

  it("filters by term or spoken form regardless of case", () => {
    const other = { ...rule, id: "other", term: "Eyja", spoken: "Ay-ya" }
    const rules = [rule, other]
    const searching = updateApp(loadedModel(rules), AppMessage.ChangedPronunciationSearch({ value: "  AY-YA " })).model
    expect(filterPronunciations(rules, searching.pronunciations.search)).toEqual([other])
    expect(filterPronunciations(rules, "fama")).toEqual([rule])
    expect(filterPronunciations(rules, " ")).toBe(rules)
  })

  it("filters 500 rules in less than 16 ms", () => {
    const rules = Array.from({ length: 500 }, (_, i) => ({ ...rule, id: String(i), term: `Term ${i}`, spoken: `Spoken ${i}` }))
    const started = performance.now()
    const found = filterPronunciations(rules, "Spoken 499")
    const elapsed = performance.now() - started
    expect(found.map(({ id }) => id)).toEqual(["499"])
    expect(elapsed).toBeLessThan(16)
  })
})
