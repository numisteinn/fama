import { useRef, useState } from "react"
import { jsonFile } from "../lib/jsonFile"
import { colors, fonts } from "../theme"

export type ReaderSize = "sm" | "md" | "lg" | "xl"
export type ReaderFont = "sans" | "serif"
export type ReaderPalette = "dark" | "sepia" | "light"
export type ReaderPrefs = { readonly size: ReaderSize; readonly font: ReaderFont; readonly palette: ReaderPalette }

export const readerSizes = {
  sm: { fontSize: 15, lineHeight: 22, headingSize: 19 },
  md: { fontSize: 18, lineHeight: 26, headingSize: 22 },
  lg: { fontSize: 22, lineHeight: 32, headingSize: 26 },
  xl: { fontSize: 26, lineHeight: 38, headingSize: 30 },
} as const satisfies Record<ReaderSize, object>

export const readerFonts = {
  sans: { body: fonts.regular, heading: fonts.bold },
  serif: { body: "Georgia", heading: "Georgia-Bold" },
} as const satisfies Record<ReaderFont, object>

export const readerPalettes = {
  dark: {
    background: colors.background, surface: colors.surfaceRaised, text: colors.text, muted: colors.textSecondary,
    accent: colors.accent, onAccent: colors.onAccent, match: "#574922", onMatch: "#FFF4CC",
    activeMatch: "#F5D46D", onActiveMatch: "#211908",
  },
  sepia: {
    background: "#F7EDD8", surface: "#EADDC2", text: "#332A20", muted: "#655540",
    accent: "#74432B", onAccent: "#FFF5E6", match: "#EADB9E", onMatch: "#332A20",
    activeMatch: "#8B5618", onActiveMatch: "#FFFFFF",
  },
  light: {
    background: "#FAFAF8", surface: "#EAEAE6", text: "#20201E", muted: "#555551",
    accent: "#803B25", onAccent: "#FFFFFF", match: "#F4E6A8", onMatch: "#20201E",
    activeMatch: "#805812", onActiveMatch: "#FFFFFF",
  },
} as const satisfies Record<ReaderPalette, object>

const defaults: ReaderPrefs = { size: "md", font: "sans", palette: "dark" }
const file = jsonFile<unknown>("reader-prefs.json", defaults)

function readPrefs(): ReaderPrefs {
  const saved = file.read()
  if (typeof saved !== "object" || saved === null) return defaults
  const size = "size" in saved ? saved.size : undefined
  const font = "font" in saved ? saved.font : undefined
  const palette = "palette" in saved ? saved.palette : undefined
  return {
    size: size === "sm" || size === "lg" || size === "xl" ? size : defaults.size,
    font: font === "serif" ? font : defaults.font,
    palette: palette === "sepia" || palette === "light" ? palette : defaults.palette,
  }
}

export function useReaderPrefs() {
  const [prefs, setPrefs] = useState(readPrefs)
  const current = useRef(prefs)
  return {
    prefs,
    palette: readerPalettes[prefs.palette],
    size: readerSizes[prefs.size],
    font: readerFonts[prefs.font],
    changePrefs: (change: Partial<ReaderPrefs>) => {
      const next = { ...current.current, ...change }
      current.current = next
      file.write(next)
      setPrefs(next)
    },
  }
}
