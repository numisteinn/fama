import type { Html } from "@effect/ui/html"
import type { Source } from "@fama/contracts"
import { cx } from "~/ui/button"

export type CoverKind = "book" | "article"

export interface CoverArtProps {
  readonly id: string
  readonly title: string
  readonly author?: string | null
  readonly kind: CoverKind
  readonly coverUrl?: string | null
  readonly origin?: string
  readonly className?: string
}

export const coverKind = (source: Source): CoverKind => (source._tag === "File" ? "book" : "article")

interface Palette {
  readonly base: string
  readonly accent: string
  readonly ink: string
  readonly muted: string
}

const SPRUCE: Palette = { base: "#172420", accent: "#EABB9F", ink: "#FBF3E9", muted: "#9BB3AA" }

const PALETTE: ReadonlyArray<Palette> = [
  SPRUCE,
  { base: "#2A1B19", accent: "#EABB9F", ink: "#FBF3E9", muted: "#D4B5A5" },
  { base: "#182532", accent: "#9BC0D9", ink: "#FBF3E9", muted: "#9BC0D9" },
  { base: "#1A1D24", accent: "#7BC4AE", ink: "#FBF3E9", muted: "#9DA7B8" },
  { base: "#162229", accent: "#EABB9F", ink: "#FBF3E9", muted: "#9BC0D9" },
  { base: "#231F1B", accent: "#EABB9F", ink: "#FBF3E9", muted: "#C9C1B8" },
]

const MOTIF_COUNT = 5

/** FNV-1a, 32 bit: small, pure and stable across runs. */
const hash = (value: string): number => {
  let result = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 0x01000193)
  }
  return result >>> 0
}

export const coverSeed = (id: string): { readonly paletteIndex: number; readonly motifIndex: number } => {
  const value = hash(id)
  return { paletteIndex: value % PALETTE.length, motifIndex: (value >>> 8) % MOTIF_COUNT }
}

const truncate = (value: string, max: number): string => {
  const text = value.trim()
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

interface Frame {
  readonly cx: number
  readonly cy: number
  readonly scale: number
}

const concentric = <M>(h: Html.H<M>, palette: Palette) =>
  h
    .el("g")
    .children(
      h.el("circle").attrs({
        cx: "0",
        cy: "0",
        r: "54",
        fill: "none",
        stroke: palette.accent,
        "stroke-opacity": "0.28",
        "stroke-width": "1.5",
      }),
      h.el("circle").attrs({
        cx: "0",
        cy: "0",
        r: "34",
        fill: "none",
        stroke: palette.accent,
        "stroke-opacity": "0.55",
        "stroke-width": "1.5",
      }),
      h.el("circle").attrs({ cx: "0", cy: "0", r: "14", fill: palette.accent, stroke: "none" }),
    )

const ridges = <M>(h: Html.H<M>, palette: Palette) =>
  h
    .el("g")
    .children(
      h.el("path").attrs({ d: "M-82 42 L-32 -24 L14 30 L48 -12 L78 42 Z", fill: palette.accent, opacity: "0.65" }),
      h.el("path").attrs({ d: "M-82 60 L-10 -2 L70 60 Z", fill: palette.accent, opacity: "0.25" }),
      h.el("circle").attrs({ cx: "42", cy: "-54", r: "16", fill: palette.accent, opacity: "0.88" }),
    )

const waves = <M>(h: Html.H<M>, palette: Palette) =>
  h
    .el("g")
    .children(
      h.el("path").attrs({
        d: "M-86 24 Q-6 -34 78 24",
        fill: "none",
        stroke: palette.accent,
        "stroke-width": "2",
        opacity: "0.75",
      }),
      h.el("path").attrs({
        d: "M-86 42 Q-6 -14 78 42",
        fill: "none",
        stroke: palette.accent,
        "stroke-width": "1.5",
        opacity: "0.6",
      }),
      h.el("path").attrs({
        d: "M-86 60 Q-6 6 78 60",
        fill: "none",
        stroke: palette.accent,
        "stroke-width": "1",
        opacity: "0.4",
      }),
    )

const nodes = <M>(h: Html.H<M>, palette: Palette) =>
  h
    .el("g")
    .children(
      h.el("line").attrs({ x1: "-70", y1: "-42", x2: "64", y2: "-42", stroke: palette.accent, "stroke-width": "1.5", opacity: "0.75" }),
      h.el("line").attrs({ x1: "-70", y1: "-14", x2: "64", y2: "-14", stroke: palette.accent, "stroke-width": "1.5", opacity: "0.75" }),
      h.el("line").attrs({ x1: "-70", y1: "14", x2: "64", y2: "14", stroke: palette.accent, "stroke-width": "1.5", opacity: "0.75" }),
      h.el("circle").attrs({ cx: "-32", cy: "-42", r: "6", fill: palette.accent }),
      h.el("circle").attrs({ cx: "30", cy: "-14", r: "6", fill: palette.accent }),
      h.el("circle").attrs({ cx: "-10", cy: "14", r: "6", fill: palette.ink }),
    )

const BARS = [
  { x: -72, y: -30, height: 66 },
  { x: -52, y: -52, height: 88 },
  { x: -32, y: -72, height: 108 },
  { x: -12, y: -90, height: 126 },
  { x: 8, y: -72, height: 108 },
  { x: 28, y: -52, height: 88 },
  { x: 48, y: -30, height: 66 },
] as const

const bars = <M>(h: Html.H<M>, palette: Palette) =>
  h.el("g").children(
    ...BARS.map((bar) =>
      h.el("rect").attrs({
        x: String(bar.x),
        y: String(bar.y),
        width: "14",
        height: String(bar.height),
        rx: "2",
        fill: palette.accent,
        opacity: "0.78",
      }),
    ),
  )

const motif = <M>(h: Html.H<M>, index: number, frame: Frame, palette: Palette) => {
  const group = h
    .el("g")
    .attrs({ transform: `translate(${frame.cx} ${frame.cy}) scale(${frame.scale})` })
  switch (index) {
    case 1:
      return group.children(ridges(h, palette))
    case 2:
      return group.children(waves(h, palette))
    case 3:
      return group.children(nodes(h, palette))
    case 4:
      return group.children(bars(h, palette))
    default:
      return group.children(concentric(h, palette))
  }
}

const bookCover = <M>(h: Html.H<M>, props: CoverArtProps, palette: Palette) => {
  const seed = coverSeed(props.id)
  const title = truncate(props.title, 18)
  const author = props.author === undefined || props.author === null ? "" : truncate(props.author, 22)
  return h
    .el("svg")
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 200 300",
      class: "block size-full",
      "aria-hidden": "true",
    })
    .children(
      h.el("rect").attrs({ width: "200", height: "300", fill: palette.base }),
      h
        .el("rect")
        .attrs({ x: "0", y: "0", width: "12", height: "300", fill: "rgba(0,0,0,0.32)", "data-spine": "true" }),
      h.el("rect").attrs({ x: "12", y: "0", width: "1", height: "300", fill: "rgba(255,255,255,0.08)" }),
      motif(h, seed.motifIndex, { cx: 106, cy: 126, scale: 1 }, palette),
      title === ""
        ? false
        : h
            .el("text")
            .attrs({
              x: "26",
              y: "236",
              fill: palette.ink,
              "font-family": "Georgia,serif",
              "font-size": "16",
            })
            .children(title),
      author === ""
        ? false
        : h
            .el("text")
            .attrs({
              x: "26",
              y: "256",
              fill: palette.muted,
              "font-family": "sans-serif",
              "font-size": "10",
              "letter-spacing": "1.4",
            })
            .children(author.toUpperCase()),
    )
}

const articleCover = <M>(h: Html.H<M>, props: CoverArtProps, palette: Palette) => {
  const seed = coverSeed(props.id)
  const named = props.author !== undefined && props.author !== null && props.author.trim() !== ""
  const label = truncate(named ? (props.author ?? "") : props.title, 22)
  return h
    .el("svg")
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 200 200",
      class: "block size-full",
      "aria-hidden": "true",
    })
    .children(
      h.el("rect").attrs({ width: "200", height: "200", fill: palette.base }),
      motif(h, seed.motifIndex, { cx: 100, cy: 112, scale: 1.04 }, palette),
      label === ""
        ? false
        : h
            .el("text")
            .attrs({
              x: "18",
              y: "28",
              fill: palette.muted,
              "font-family": "sans-serif",
              "font-size": "9.5",
              "letter-spacing": "1.3",
            })
            .children(label.toUpperCase()),
    )
}

export const coverArt = <M>(h: Html.H<M>, props: CoverArtProps) => {
  const outer = cx(
    "relative overflow-hidden outline-1 -outline-offset-1 outline-[var(--image-outline)] select-none",
    props.kind === "book" ? "aspect-[2/3]" : "aspect-square",
    props.className,
  )
  const seeded = coverSeed(props.id)
  const palette = PALETTE[seeded.paletteIndex] ?? SPRUCE
  const hasCover = props.coverUrl !== undefined && props.coverUrl !== null && props.coverUrl !== ""
  return h
    .div()
    .class(outer)
    .children(
      hasCover
        ? h
            .img
            .attrs({ src: `${props.origin ?? ""}${props.coverUrl ?? ""}`, alt: "", loading: "lazy" })
            .class("block size-full object-cover")
        : props.kind === "book"
          ? bookCover(h, props, palette)
          : articleCover(h, props, palette),
    )
}
