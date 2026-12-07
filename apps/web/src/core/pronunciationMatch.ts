import type { PronunciationRule } from "@fama/contracts"

/** The fields `matchPronunciations` reads. A stored `PronunciationRule` has them all. */
export type MatchablePronunciationRule = Pick<PronunciationRule, "term" | "spoken" | "language" | "caseSensitive">

/** One run of a Segment's spoken text: unmatched plain text, or a term with the rule that claimed it. */
export type PronunciationSpan<R extends MatchablePronunciationRule = PronunciationRule> =
  | { readonly _tag: "Plain"; readonly text: string }
  | { readonly _tag: "Match"; readonly text: string; readonly rule: R }

/** The language subtag of a language tag: `en_GB` and `en-US` both give `en`. */
export const primaryLanguage = (language: string): string =>
  language.trim().toLowerCase().replace(/_/g, "-").split("-")[0] ?? ""

/** Code-unit compare, the same order Python's string sort gives, with no locale. */
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/**
 * The Worker's rule order (`worker/src/fama_worker/pronounce.py`): longest term first, then case-sensitive before
 * case-insensitive, then a rule for the Document's language before a global one, then the stored fields in turn.
 */
const compareRules = <R extends MatchablePronunciationRule>(a: R, b: R): number => {
  const byLength = b.term.length - a.term.length
  if (byLength !== 0) return byLength
  const byCase = (a.caseSensitive ? 0 : 1) - (b.caseSensitive ? 0 : 1)
  if (byCase !== 0) return byCase
  const byScope = (a.language !== null ? 0 : 1) - (b.language !== null ? 0 : 1)
  if (byScope !== 0) return byScope
  return compareText(a.term, b.term) ||
    compareText(a.language ?? "", b.language ?? "") ||
    compareText(a.spoken, b.spoken)
}

/**
 * The rules that apply to an Episode of `episodeLanguage`, in the order that decides a tie at one position.
 * A global rule (`language: null`) always applies. A rule with a language applies when its primary subtag is the
 * Episode's. An Episode with no language, or an empty one, takes only the global rules.
 */
export const applicablePronunciationRules = <R extends MatchablePronunciationRule>(
  rules: ReadonlyArray<R>,
  episodeLanguage: string | null,
): ReadonlyArray<R> => {
  const target = episodeLanguage === null ? "" : primaryLanguage(episodeLanguage)
  const applicable = rules.filter((rule) =>
    rule.term.length > 0 &&
    (rule.language === null || (target.length > 0 && primaryLanguage(rule.language) === target))
  )
  return applicable.toSorted(compareRules)
}

const WORD_CHARACTER = /^[\p{L}\p{M}\p{N}_]$/u

/** A letter, a mark or a digit in any script, or `_`. `\w` would miss every term outside ASCII. */
export const isWordChar = (character: string): boolean => WORD_CHARACTER.test(character)

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff

/** 2 when a surrogate pair starts at `index`. */
const characterWidth = (text: string, index: number): number => {
  const code = text.charCodeAt(index)
  const next = index + 1 < text.length ? text.charCodeAt(index + 1) : -1
  return isHighSurrogate(code) && isLowSurrogate(next) ? 2 : 1
}

/** The whole code point that ends just before `index`. */
const characterBefore = (text: string, index: number): string => {
  if (index >= 2) {
    const high = text.charCodeAt(index - 2)
    const low = text.charCodeAt(index - 1)
    if (isHighSurrogate(high) && isLowSurrogate(low)) return text.slice(index - 2, index)
  }
  return text.slice(index - 1, index)
}

const startsAtBoundary = (text: string, index: number): boolean =>
  index === 0 || !isWordChar(characterBefore(text, index))

const endsAtBoundary = (text: string, end: number): boolean => {
  if (end >= text.length) return true
  const code = text.codePointAt(end)
  return code === undefined ? true : !isWordChar(String.fromCodePoint(code))
}

interface IndexEntry<R extends MatchablePronunciationRule> {
  readonly rule: R
  readonly lowerTerm: string
}

interface PronunciationIndex<R extends MatchablePronunciationRule> {
  /** Applicable rules keyed by the lowercase of their first code point. */
  readonly buckets: ReadonlyMap<string, ReadonlyArray<IndexEntry<R>>>
  /** Rules whose first code point case-folds to a different length. Rare, so every position tests them. */
  readonly fallback: ReadonlyArray<IndexEntry<R>>
  readonly isEmpty: boolean
}

/** The lowercase of a term's first code point, or `null` when case folding changes its length. */
const bucketKey = (term: string): string | null => {
  const code = term.codePointAt(0)
  if (code === undefined) return null
  const character = String.fromCodePoint(code)
  const lower = character.toLowerCase()
  return lower.length === character.length ? lower : null
}

const buildIndex = <R extends MatchablePronunciationRule>(
  rules: ReadonlyArray<R>,
  episodeLanguage: string | null,
): PronunciationIndex<R> => {
  const buckets = new Map<string, IndexEntry<R>[]>()
  const fallback: IndexEntry<R>[] = []
  for (const rule of applicablePronunciationRules(rules, episodeLanguage)) {
    // `applicablePronunciationRules` drops empty terms, so every entry has a first code point.
    const entry: IndexEntry<R> = { rule, lowerTerm: rule.term.toLowerCase() }
    const key = bucketKey(rule.term)
    if (key === null) {
      fallback.push(entry)
      continue
    }
    const bucket = buckets.get(key)
    if (bucket === undefined) {
      buckets.set(key, [entry])
    } else {
      bucket.push(entry)
    }
  }
  return { buckets, fallback, isEmpty: buckets.size === 0 && fallback.length === 0 }
}

const languageKey = (episodeLanguage: string | null): string =>
  episodeLanguage === null ? "" : primaryLanguage(episodeLanguage)

/** Erased rule type: one entry per rules array and language key. */
const indexCache = new WeakMap<ReadonlyArray<MatchablePronunciationRule>, Map<string, unknown>>()

const cachedIndex = <R extends MatchablePronunciationRule>(
  rules: ReadonlyArray<R>,
  episodeLanguage: string | null,
): PronunciationIndex<R> => {
  const key = languageKey(episodeLanguage)
  let byLanguage = indexCache.get(rules)
  if (byLanguage === undefined) {
    byLanguage = new Map()
    indexCache.set(rules, byLanguage)
  }
  const cached = byLanguage.get(key)
  if (cached !== undefined) return cached as PronunciationIndex<R>
  const built = buildIndex(rules, episodeLanguage)
  byLanguage.set(key, built)
  return built
}

/** The entries to test at one position, in precedence order. */
const candidatesAt = <R extends MatchablePronunciationRule>(
  index: PronunciationIndex<R>,
  key: string,
): ReadonlyArray<IndexEntry<R>> => {
  const bucket = index.buckets.get(key)
  if (index.fallback.length === 0) return bucket ?? []
  if (bucket === undefined) return index.fallback
  return [...bucket, ...index.fallback].toSorted((a, b) => compareRules(a.rule, b.rule))
}

/** The winning rule at `start`, or `null` when no term matches there. */
const ruleAt = <R extends MatchablePronunciationRule>(
  text: string,
  start: number,
  index: PronunciationIndex<R>,
): R | null => {
  if (!startsAtBoundary(text, start)) return null
  const code = text.codePointAt(start)
  if (code === undefined) return null
  for (const entry of candidatesAt(index, String.fromCodePoint(code).toLowerCase())) {
    const end = start + entry.rule.term.length
    if (end > text.length) continue
    const slice = text.slice(start, end)
    const hit = entry.rule.caseSensitive ? slice === entry.rule.term : slice.toLowerCase() === entry.lowerTerm
    if (hit && endsAtBoundary(text, end)) return entry.rule
  }
  return null
}

/**
 * Split one Segment's spoken text into plain runs and matched terms, left to right, without overlap. The Worker
 * applies the same rules at the same boundaries. `Match.text` keeps the original spelling of the text.
 */
export const matchPronunciations = <R extends MatchablePronunciationRule>(
  text: string,
  episodeLanguage: string | null,
  rules: ReadonlyArray<R>,
): ReadonlyArray<PronunciationSpan<R>> => {
  if (text.length === 0) return []
  if (rules.length === 0) return [{ _tag: "Plain", text }]
  const index = cachedIndex(rules, episodeLanguage)
  if (index.isEmpty) return [{ _tag: "Plain", text }]
  const spans: PronunciationSpan<R>[] = []
  let plainStart = 0
  let position = 0
  while (position < text.length) {
    const rule = ruleAt(text, position, index)
    if (rule === null) {
      position += characterWidth(text, position)
      continue
    }
    if (position > plainStart) spans.push({ _tag: "Plain", text: text.slice(plainStart, position) })
    const end = position + rule.term.length
    spans.push({ _tag: "Match", text: text.slice(position, end), rule })
    position = end
    plainStart = end
  }
  if (plainStart < text.length) spans.push({ _tag: "Plain", text: text.slice(plainStart) })
  return spans
}

/** Every rule that matches in `texts`, once each, in the order the text first matches them. */
export const matchedPronunciationRules = <R extends MatchablePronunciationRule>(
  texts: ReadonlyArray<string>,
  episodeLanguage: string | null,
  rules: ReadonlyArray<R>,
): ReadonlyArray<R> => {
  const matched: R[] = []
  const seen = new Set<R>()
  for (const text of texts) {
    for (const span of matchPronunciations(text, episodeLanguage, rules)) {
      if (span._tag === "Plain") continue
      if (seen.has(span.rule)) continue
      seen.add(span.rule)
      matched.push(span.rule)
    }
  }
  return matched
}
