import { Schema } from "effect"
import { READER_PREFS_KEY, readStoredJson } from "~/core/flags"

export const ReaderSize = Schema.Literals(["sm", "md", "lg", "xl"])
export type ReaderSize = typeof ReaderSize.Type
export const ReaderFont = Schema.Literals(["sans", "serif"])
export type ReaderFont = typeof ReaderFont.Type
export const ReaderTheme = Schema.Literals(["system", "paper", "sepia", "dark"])
export type ReaderTheme = typeof ReaderTheme.Type

export const ReaderPrefs = Schema.Struct({ size: ReaderSize, font: ReaderFont, theme: ReaderTheme })
export type ReaderPrefs = typeof ReaderPrefs.Type

export const defaultReaderPrefs: ReaderPrefs = { size: "md", font: "sans", theme: "system" }
const isReaderPrefs = Schema.is(ReaderPrefs)

export const loadReaderPrefs = (): ReaderPrefs => {
  const raw = readStoredJson(READER_PREFS_KEY)
  return isReaderPrefs(raw) ? raw : defaultReaderPrefs
}

export const saveReaderPrefs = (prefs: ReaderPrefs): void => {
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs))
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

export const readerTypography = ({ size, font, theme }: ReaderPrefs) => ({
  className: `${sizeClasses[size]} ${fontClasses[font]}`,
  attrs: { "data-reader-size": size, "data-reader-font": font, "data-reader-theme": theme },
})
