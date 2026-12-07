import type { Source } from "@fama/contracts"
import { Html } from "@effect/ui/html"
import { HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { CoverArtProps } from "~/ui/coverArt"
import { coverArt, coverKind, coverSeed } from "~/ui/coverArt"
import { required } from "../../../../test/required.ts"

const CoverPreviewProps = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  author: Schema.optional(Schema.NullOr(Schema.String)),
  kind: Schema.Literals(["book", "article"]),
  coverUrl: Schema.optional(Schema.NullOr(Schema.String)),
  origin: Schema.optional(Schema.String),
  className: Schema.optional(Schema.String),
})

/** The test schema allows explicit `undefined`; `CoverArtProps` uses exact optional keys. */
const previewProps = (props: typeof CoverPreviewProps.Type): CoverArtProps => ({
  id: props.id,
  title: props.title,
  kind: props.kind,
  ...(props.author !== undefined ? { author: props.author } : {}),
  ...(props.coverUrl !== undefined ? { coverUrl: props.coverUrl } : {}),
  ...(props.origin !== undefined ? { origin: props.origin } : {}),
  ...(props.className !== undefined ? { className: props.className } : {}),
})

const CoverPreview = Html.component({
  name: "CoverPreview",
  props: CoverPreviewProps,
  model: Schema.Number,
  message: Schema.Literal("Noop"),
}).make({
  init: () => 0,
  update: () => 0,
  view: (h) => coverArt(h, previewProps(h.props)),
})

const book = (id: string, title: string, author?: string) => ({ id, title, author, kind: "book" as const })

describe("coverSeed", () => {
  it("is deterministic for one id and bounded to the palette and motif counts", () => {
    expect(coverSeed("quiet")).toEqual(coverSeed("quiet"))
    for (const id of ["quiet", "njals", "glacier", "reykjavik", "", "a very long id " + "x".repeat(80)]) {
      const seed = coverSeed(id)
      expect(seed.paletteIndex).toBeGreaterThanOrEqual(0)
      expect(seed.paletteIndex).toBeLessThan(6)
      expect(seed.motifIndex).toBeGreaterThanOrEqual(0)
      expect(seed.motifIndex).toBeLessThan(5)
    }
  })

  it("spreads different ids across palettes and motifs", () => {
    const palettes = new Set([
      coverSeed("glacier").paletteIndex,
      coverSeed("reykjavik").paletteIndex,
      coverSeed("harbour-days").paletteIndex,
      coverSeed("kleppmann").paletteIndex,
    ])
    expect(palettes.size).toBeGreaterThan(1)
    expect(coverSeed("glacier")).not.toEqual(coverSeed("reykjavik"))
  })
})

describe("coverKind", () => {
  it("maps File to book and Url and Text to article", () => {
    const file: Source = { _tag: "File", fileName: "quiet.epub", contentType: "application/epub+zip" }
    const url: Source = { _tag: "Url", url: "https://example.com/story" }
    const text: Source = { _tag: "Text", title: null, text: "A pasted article" }
    expect(coverKind(file)).toBe("book")
    expect(coverKind(url)).toBe("article")
    expect(coverKind(text)).toBe("article")
  })
})

describe("coverArt", () => {
  it("draws the same SVG for the same id", () => {
    const markup = Effect.gen(function* () {
      const props = book("quiet", "Quiet Software", "Craig Mod")
      const first = yield* HtmlScene.make(CoverPreview, props)
      const second = yield* HtmlScene.make(CoverPreview, props)
      return [JSON.stringify(first.root), JSON.stringify(second.root)] as const
    }).pipe(Effect.scoped, Effect.runSync)
    expect(markup[0]).toBe(markup[1])
  })

  it("draws a book cover with a 2/3 frame and a spine", () => {
    const labels = Effect.gen(function* () {
      const scene = yield* HtmlScene.make(CoverPreview, book("quiet", "Quiet Software", "Craig Mod"))
      scene.expect(Locator.tag("svg")).toHaveAttribute("viewBox", "0 0 200 300")
      scene.expect(Locator.tag("div")).toHaveAttribute("class", /aspect-\[2\/3\]/)
      scene.expect(Locator.attr("data-spine", "true")).toExist()
      return scene.all(Locator.tag("text")).map((node) => Locator.textOf(node))
    }).pipe(Effect.scoped, Effect.runSync)
    expect(labels).toEqual(["Quiet Software", "CRAIG MOD"])
  })

  it("draws an article cover as a square with no spine", () => {
    const labels = Effect.gen(function* () {
      const scene = yield* HtmlScene.make(CoverPreview, {
        id: "glacier",
        title: "The Quiet Arithmetic of Glaciers",
        author: "Hildur Ásgeirsdóttir",
        kind: "article",
      })
      scene.expect(Locator.tag("svg")).toHaveAttribute("viewBox", "0 0 200 200")
      scene.expect(Locator.tag("div")).toHaveAttribute("class", /aspect-square/)
      scene.expect(Locator.attr("data-spine", "true")).toBeAbsent()
      return scene.all(Locator.tag("text")).map((node) => Locator.textOf(node))
    }).pipe(Effect.scoped, Effect.runSync)
    expect(labels).toEqual(["HILDUR ÁSGEIRSDÓTTIR"])
  })

  it("changes palette and motif across ids", () => {
    const covers = Effect.gen(function* () {
      const props = { id: "glacier", title: "Same Title", kind: "book" as const }
      const first = yield* HtmlScene.make(CoverPreview, props)
      const second = yield* HtmlScene.make(CoverPreview, { ...props, id: "reykjavik" })
      const background = (scene: typeof first) => required(scene.get(Locator.tag("svg")).children?.[0]).attrs?.fill
      return {
        same: JSON.stringify(first.root) === JSON.stringify(second.root),
        first: background(first),
        second: background(second),
      }
    }).pipe(Effect.scoped, Effect.runSync)
    expect(covers.same).toBe(false)
    expect(covers.first).toBe("#172420")
    expect(covers.second).toBe("#2A1B19")
  })

  it("renders a stored cover as an image and keeps the inset outline", () => {
    const shown = Effect.gen(function* () {
      const scene = yield* HtmlScene.make(CoverPreview, {
        id: "quiet",
        title: "Quiet Software",
        kind: "book",
        coverUrl: "/media/episodes/quiet/cover.jpg",
        origin: "https://cdn.example.test",
        className: "w-16",
      })
      const image = scene.get(Locator.tag("img"))
      return {
        src: image.attrs?.src,
        alt: image.attrs?.alt,
        className: scene.get(Locator.tag("div")).attrs?.class ?? "",
        hasSvg: scene.query(Locator.tag("svg")) !== undefined,
      }
    }).pipe(Effect.scoped, Effect.runSync)
    expect(shown.src).toBe("https://cdn.example.test/media/episodes/quiet/cover.jpg")
    expect(shown.alt).toBe("")
    expect(shown.hasSvg).toBe(false)
    expect(shown.className).toContain("outline-1")
    expect(shown.className).toContain("-outline-offset-1")
    expect(shown.className).toContain("w-16")
  })

  it("truncates a long title and keeps the book readable", () => {
    const label = Effect.gen(function* () {
      const title = "The Quick Brown Fox Jumps Over The Lazy Dog And Keeps Running"
      const scene = yield* HtmlScene.make(CoverPreview, book("long-title", title, "A. Writer"))
      const first = scene.all(Locator.tag("text"))[0]
      return first === undefined ? "" : Locator.textOf(first)
    }).pipe(Effect.scoped, Effect.runSync)
    expect(label).toHaveLength(18)
    expect(label.endsWith("…")).toBe(true)
  })

  it("skips empty title and author labels", () => {
    const labels = Effect.gen(function* () {
      const scene = yield* HtmlScene.make(CoverPreview, book("blank", "", ""))
      return {
        textCount: scene.all(Locator.tag("text")).length,
        hasSpine: scene.query(Locator.attr("data-spine", "true")) !== undefined,
      }
    }).pipe(Effect.scoped, Effect.runSync)
    expect(labels.textCount).toBe(0)
    expect(labels.hasSpine).toBe(true)
  })
})
