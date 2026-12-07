import type { Html } from "@effect/ui/html"
import { icon } from "~/ui/drawIcon"

/** The Fama contour ear, drawn in its native 700x773 coordinate space. */
export const brandEar = <M>(h: Html.H<M>, className = "") =>
  h
    .el("svg")
    .attrs({
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 700 773",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "58",
      "stroke-linecap": "round",
      class: ["brand-ear", className].filter(Boolean).join(" "),
      "aria-hidden": "true",
    })
    .children(
      h
        .el("path")
        .attrs({
          d: "M57.69 417.49 A300 300 0 1 1 604.41 508.98 A560 560 0 0 1 409.51 697.2 A190 190 0 0 1 213.82 693.78 A88 88 0 0 1 195.06 560.27",
        }),
      h
        .el("path")
        .attrs({
          d: "M166.82 392.29 A188 188 0 1 1 509.43 449.62 A448 448 0 0 1 353.51 600.2 A78 78 0 0 1 313.15 610.64",
        }),
      h.el("path").attrs({ d: "M275.95 367.1 A76 76 0 1 1 391.39 413.74" }),
    )

export const home = icon(
  "home",
  [["path", "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"]],
  [
    [
      "path",
      "M12 2.2 2.4 10.2A1 1 0 0 0 3 12h1v8a1 1 0 0 0 1 1h5v-6h4v6h5a1 1 0 0 0 1-1v-8h1a1 1 0 0 0 .6-1.8Z",
    ],
  ],
)

export const bookOpen = icon(
  "book-open",
  [
    [
      "path",
      "M2 5.5A2.5 2.5 0 0 1 4.5 3H10a3 3 0 0 1 2 1 3 3 0 0 1 2-1h5.5A2.5 2.5 0 0 1 22 5.5V19a1 1 0 0 1-1 1h-6.5a2.5 2.5 0 0 0-2.5 2.5A2.5 2.5 0 0 0 9.5 20H3a1 1 0 0 1-1-1z",
    ],
    ["path", "M12 4v18"],
  ],
  [
    [
      "path",
      "M4.5 3A2.5 2.5 0 0 0 2 5.5V19a1 1 0 0 0 1 1h6.5a2.5 2.5 0 0 1 2 1V4.5A2.5 2.5 0 0 0 9.5 3Zm15 0h-5A2.5 2.5 0 0 0 12.5 4.5V21a2.5 2.5 0 0 1 2-1H21a1 1 0 0 0 1-1V5.5A2.5 2.5 0 0 0 19.5 3Z",
    ],
  ],
)

const bookmarkPath = "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"

export const bookmark = icon("bookmark", [["path", bookmarkPath]], [["path", bookmarkPath]])

export const listChecks = icon(
  "list-checks",
  [
    ["path", "M4 7h16"],
    ["path", "M4 12h10"],
    ["path", "M4 17h7"],
    ["path", "m16 14 2 2 4-4"],
  ],
  [
    ["rect", "3", "5", "18", "3", "1.5"],
    ["rect", "3", "10.5", "11", "3", "1.5"],
    ["rect", "3", "16", "8", "3", "1.5"],
    ["path", "m15.3 15.7 2.2 2.2 4.3-4.3-1.4-1.4-2.9 2.9-.8-.8z"],
  ],
)

export const audioWaveform = icon(
  "audio-waveform",
  [
    ["path", "M4 10v4"],
    ["path", "M8 6v12"],
    ["path", "M12 3v18"],
    ["path", "M16 7v10"],
    ["path", "M20 10v4"],
  ],
  [
    ["rect", "3", "9", "2.4", "6", "1.2"],
    ["rect", "7", "5", "2.4", "14", "1.2"],
    ["rect", "11", "2.5", "2.4", "19", "1.2"],
    ["rect", "15", "6", "2.4", "12", "1.2"],
    ["rect", "19", "9", "2.4", "6", "1.2"],
  ],
)

export const rss = icon(
  "rss",
  [
    ["path", "M4 11a9 9 0 0 1 9 9"],
    ["path", "M4 4a16 16 0 0 1 16 16"],
    ["circle", "5", "19", "1.5"],
  ],
  [
    ["circle", "5.5", "18.5", "2.5"],
    ["path", "M4 10a10 10 0 0 1 10 10h-2.5A7.5 7.5 0 0 0 4 12.5Zm0-6a16 16 0 0 1 16 16h-2.5A13.5 13.5 0 0 0 4 6.5Z"],
  ],
)

export const sun = icon("sun", [
  ["circle", "12", "12", "4"],
  ["path", "M12 2v2"],
  ["path", "M12 20v2"],
  ["path", "M4.93 4.93l1.41 1.41"],
  ["path", "M17.66 17.66l1.41 1.41"],
  ["path", "M2 12h2"],
  ["path", "M20 12h2"],
  ["path", "M4.93 19.07l1.41-1.41"],
  ["path", "M17.66 6.34l1.41-1.41"],
])

export const search = icon("search", [
  ["circle", "11", "11", "7"],
  ["path", "m20 20-3.5-3.5"],
])

export const layoutGrid = icon("layout-grid", [
  ["rect", "3", "3", "7", "7", "1"],
  ["rect", "14", "3", "7", "7", "1"],
  ["rect", "14", "14", "7", "7", "1"],
  ["rect", "3", "14", "7", "7", "1"],
])

export const list = icon("list", [
  ["path", "M8 6h13"],
  ["path", "M8 12h13"],
  ["path", "M8 18h13"],
  ["path", "M3 6h.01"],
  ["path", "M3 12h.01"],
  ["path", "M3 18h.01"],
])

export const menu = icon("menu", [
  ["path", "M4 6h16"],
  ["path", "M4 12h16"],
  ["path", "M4 18h16"],
])

export { moon } from "~/ui/icon"
