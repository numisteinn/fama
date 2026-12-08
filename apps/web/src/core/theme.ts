import { Schema } from "effect"

/** `localStorage` holds the chosen theme under this key, as the bare name. */
export const THEME_STORAGE_KEY = "fama.theme"

export const Theme = Schema.Literals(["dark", "light"])
export type Theme = typeof Theme.Type

const isTheme = (raw: unknown): raw is Theme => raw === "dark" || raw === "light"

/**
 * The theme a stored value names: the bare name, or the JSON string of it that an older build wrote. Anything else,
 * including broken JSON, gives `null` so the caller falls back to the system.
 */
export const parseTheme = (raw: unknown): Theme | null => {
  if (isTheme(raw)) return raw
  if (typeof raw !== "string" || !raw.startsWith("\"")) return null
  try {
    const decoded: unknown = JSON.parse(raw)
    return isTheme(decoded) ? decoded : null
  } catch {
    return null
  }
}

export const toggleTheme = (theme: Theme): Theme => (theme === "dark" ? "light" : "dark")
