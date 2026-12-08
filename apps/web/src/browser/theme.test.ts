import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  THEME_STORAGE_KEY,
  parseTheme,
  toggleTheme,
} from "~/core/theme"
import { applyTheme, persistTheme, readTheme, systemTheme } from "~/browser/theme"

const stubLightPreference = (matches: boolean) => {
  const matchMedia = vi.fn<(query: string) => { matches: boolean; media: string }>((query) => ({
    matches,
    media: query,
  }))
  vi.stubGlobal("matchMedia", matchMedia)
  return matchMedia
}

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe("parseTheme", () => {
  test.each([
    ["dark", "dark"],
    ["light", "light"],
    ['"dark"', "dark"],
    ['"light"', "light"],
  ])("reads %s as %s", (raw, theme) => {
    expect(parseTheme(raw)).toBe(theme)
  })

  test.each(["Dark", "cream", "", '"midnight"', '"dark', "null"])("rejects %s", (raw) => {
    expect(parseTheme(raw)).toBeNull()
  })

  test.each([null, undefined, 42, true, {}, ["dark"]])("rejects the non-string %s", (raw) => {
    expect(parseTheme(raw)).toBeNull()
  })
})

describe("systemTheme", () => {
  test("is dark when the browser prefers no light scheme", () => {
    const matchMedia = stubLightPreference(false)
    expect(systemTheme()).toBe("dark")
    expect(matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: light)")
  })

  test("is light when the browser prefers the light scheme", () => {
    stubLightPreference(true)
    expect(systemTheme()).toBe("light")
  })

  test("is dark when the browser has no matchMedia", () => {
    vi.stubGlobal("matchMedia", undefined)
    expect(systemTheme()).toBe("dark")
  })

  test("is dark when matchMedia throws", () => {
    vi.stubGlobal("matchMedia", () => {
      throw new Error("blocked")
    })
    expect(systemTheme()).toBe("dark")
  })
})

describe("readTheme", () => {
  test.each([
    ["light", "light"],
    ["dark", "dark"],
    ['"light"', "light"],
  ])("reads the stored %s as %s", (stored, theme) => {
    stubLightPreference(true)
    localStorage.setItem(THEME_STORAGE_KEY, stored)
    expect(readTheme()).toBe(theme)
  })

  test("falls back to the system preference when storage holds nothing", () => {
    stubLightPreference(true)
    expect(readTheme()).toBe("light")
  })

  test("falls back to the system preference when storage holds a corrupt value", () => {
    stubLightPreference(false)
    localStorage.setItem(THEME_STORAGE_KEY, "chartreuse")
    expect(readTheme()).toBe("dark")
  })

  test("falls back to the system preference when storage throws", () => {
    stubLightPreference(true)
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    expect(readTheme()).toBe("light")
  })
})

describe("applyTheme", () => {
  test.each(["light", "dark"] as const)("paints the %s theme on the document root", (theme) => {
    applyTheme(theme)
    expect(document.documentElement.dataset.theme).toBe(theme)
  })

  test("does nothing without a document", () => {
    const documentBefore = globalThis.document
    vi.stubGlobal("document", undefined)
    expect(() => applyTheme("light")).not.toThrow()
    expect(documentBefore.documentElement.dataset.theme).toBeUndefined()
  })
})

describe("persistTheme", () => {
  test("writes the theme and paints it", () => {
    persistTheme("light")
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(document.documentElement.dataset.theme).toBe("light")
    expect(readTheme()).toBe("light")
  })

  test("still paints when storage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    expect(() => persistTheme("light")).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe("light")
  })
})

describe("toggleTheme", () => {
  test("swaps the two themes", () => {
    expect(toggleTheme("dark")).toBe("light")
    expect(toggleTheme("light")).toBe("dark")
  })
})
