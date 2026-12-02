import { UpsertPronunciation, type ClaimPronunciation, type PronunciationRule } from "@fama/contracts"
import { Option, Schema } from "effect"
import { useEffect, useRef, useState } from "react"
import type { Api } from "./api"

type RuleKey = Pick<ClaimPronunciation, "term" | "language">

function sameKey(a: RuleKey, b: RuleKey): boolean {
  return a.term === b.term && a.language === b.language
}

export function upsertRule(rules: ReadonlyArray<PronunciationRule>, saved: PronunciationRule): ReadonlyArray<PronunciationRule> {
  return [...rules.filter((rule) => rule.id !== saved.id && !sameKey(rule, saved)), saved]
}

const byTerm = new Intl.Collator(undefined, { sensitivity: "accent" })

export function sortRules(rules: ReadonlyArray<PronunciationRule>): ReadonlyArray<PronunciationRule> {
  // oxlint-disable-next-line unicorn/no-array-sort -- Hermes lacks toSorted. This array is new.
  return [...rules].sort((a, b) => byTerm.compare(a.term, b.term) || byTerm.compare(a.id, b.id))
}

export function filterRules(rules: ReadonlyArray<PronunciationRule>, query: string): ReadonlyArray<PronunciationRule> {
  const search = query.trim().toLowerCase()
  if (search === "") return rules
  return rules.filter((rule) => rule.term.toLowerCase().includes(search) || rule.spoken.toLowerCase().includes(search))
}

const decodeForm = Schema.decodeUnknownOption(UpsertPronunciation)

export function validatePronunciation(form: ClaimPronunciation): ClaimPronunciation | null {
  const decoded = decodeForm(form)
  if (Option.isNone(decoded)) return null
  const { term, spoken, language = null, caseSensitive = false } = decoded.value
  return { term, spoken, language, caseSensitive }
}

export function hasEditConflict(
  rules: ReadonlyArray<PronunciationRule>, form: ClaimPronunciation, original: PronunciationRule,
): boolean {
  return !sameKey(form, original) && rules.some((rule) => rule.id !== original.id && sameKey(rule, form))
}

export function usePronunciations(api: Api) {
  const [rules, setRules] = useState<ReadonlyArray<PronunciationRule> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)

  useEffect(() => {
    let active = true
    void api.fetchPronunciations().then(
      (loaded) => {
        if (active) setRules(loaded)
      },
      (cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load Pronunciation rules.")
      },
    )
    return () => { active = false }
  }, [api, attempt])

  function reload() {
    setError(null)
    setAttempt((count) => count + 1)
  }

  async function mutate(write: () => Promise<void>): Promise<boolean> {
    if (rules === null || writing.current) return false
    writing.current = true
    setBusy(true)
    setError(null)
    try {
      await write()
      return true
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  function forget(id: string) {
    setRules((current) => current?.filter((rule) => rule.id !== id) ?? null)
  }

  function save(form: ClaimPronunciation, original: PronunciationRule | null): Promise<boolean> {
    return mutate(async () => {
      if (original !== null && hasEditConflict(rules ?? [], form, original)) {
        throw new Error("A rule already uses this Term and Language.")
      }
      const saved = await api.upsertPronunciation(form)
      setRules((current) => upsertRule(current ?? [], saved))
      // The API keys a rule by Term and Language. Save the replacement before removing the original.
      if (original === null || original.id === saved.id) return
      try {
        await api.deletePronunciation(original.id)
        forget(original.id)
      } catch {
        setError(`Saved the new rule. Could not delete the original rule for “${original.term}”.`)
      }
    })
  }

  async function remove(id: string): Promise<void> {
    try {
      await mutate(async () => {
        await api.deletePronunciation(id)
        forget(id)
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the Pronunciation rule.")
    }
  }

  return { rules, error, busy, reload, save, remove }
}
