import { Command, Component } from "@effect/ui"
import { Effect } from "effect"
import { Theme, THEME_STORAGE_KEY, parseTheme } from "~/core/theme"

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

/** Remembers the chosen theme for the next load and paints it now. */
export const PersistTheme = Command.make(
  "app/PersistTheme",
  { args: { theme: Theme } },
  ({ theme }) => Effect.sync(() => {
    persistTheme(theme)
    return Component.noop
  }),
)
