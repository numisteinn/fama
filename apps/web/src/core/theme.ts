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

/** The theme the browser asks for. A browser without a usable preference gets the dark theme. */
export const systemTheme = (): Theme => {
  try {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "dark"
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"
  } catch {
    return "dark"
  }
}

/** The chosen theme, or the system's when storage holds nothing readable or is blocked. */
export const readTheme = (): Theme => {
  try {
    const stored = parseTheme(localStorage.getItem(THEME_STORAGE_KEY))
    if (stored !== null) return stored
  } catch {
    // Storage blocked: the system preference decides.
  }
  return systemTheme()
}

/** Paints the theme onto the document root, where the styles read it. */
export const applyTheme = (theme: Theme): void => {
  try {
    if (typeof document !== "undefined") document.documentElement.dataset.theme = theme
  } catch {
    // No document to paint.
  }
}

/** Remembers the theme for the next load and paints it now. Blocked storage still paints. */
export const persistTheme = (theme: Theme): void => {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage blocked: the theme still applies to this session.
  }
  applyTheme(theme)
}

export const toggleTheme = (theme: Theme): Theme => (theme === "dark" ? "light" : "dark")
