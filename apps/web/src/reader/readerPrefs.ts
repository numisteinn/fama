import { Schema } from "effect"
import { READER_PREFS_KEY, readStoredJson } from "~/core/flags"

export const ReaderSize = Schema.Literals(["sm", "md", "lg", "xl"])
export type ReaderSize = typeof ReaderSize.Type
export const ReaderFont = Schema.Literals(["sans", "serif"])
export type ReaderFont = typeof ReaderFont.Type
export const ReaderTheme = Schema.Literals(["system", "paper", "sepia", "dark"])
export type ReaderTheme = typeof ReaderTheme.Type

export const ReaderPrefs = Schema.Struct({
  size: ReaderSize,
  font: ReaderFont,
  theme: ReaderTheme,
  focusDim: Schema.optionalKey(Schema.Boolean),
})
export type ReaderPrefs = typeof ReaderPrefs.Type

export const defaultReaderPrefs: ReaderPrefs = { size: "md", font: "sans", theme: "system" }
const isReaderPrefs = Schema.is(ReaderPrefs)

/** Focus dim is on only when the stored key says so, never for a missing or decoded-away value. */
export const isFocusDim = (prefs: ReaderPrefs): boolean => prefs.focusDim === true

/** The stored shape of `prefs`: an off Focus dim holds no key, so stored JSON stays byte-identical to an older prefs. */
export const normalizeReaderPrefs = (prefs: ReaderPrefs): ReaderPrefs =>
  prefs.focusDim === true
    ? { size: prefs.size, font: prefs.font, theme: prefs.theme, focusDim: true }
    : { size: prefs.size, font: prefs.font, theme: prefs.theme }

export const loadReaderPrefs = (): ReaderPrefs => {
  const raw = readStoredJson(READER_PREFS_KEY)
  return isReaderPrefs(raw) ? normalizeReaderPrefs(raw) : defaultReaderPrefs
}

export const saveReaderPrefs = (prefs: ReaderPrefs): void => {
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(normalizeReaderPrefs(prefs)))
  } catch {
    // Storage can be blocked. The current settings still apply.
  }
}

const sizeClasses: Readonly<Record<ReaderSize, string>> = {
  sm: "text-[15px] sm:text-base",
  md: "text-[17px] sm:text-lg",
  lg: "text-xl sm:text-[22px]",
  xl: "text-2xl sm:text-[26px]",
}
const fontClasses: Readonly<Record<ReaderFont, string>> = { sans: "font-sans", serif: "font-serif" }

export const readerTypography = (prefs: ReaderPrefs) => ({
  className: `${sizeClasses[prefs.size]} ${fontClasses[prefs.font]}`,
  attrs: {
    "data-reader-size": prefs.size,
    "data-reader-font": prefs.font,
    "data-reader-theme": prefs.theme,
    "data-reader-focus": String(isFocusDim(prefs)),
  },
})
