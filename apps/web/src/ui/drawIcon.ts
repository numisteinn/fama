import type { Html } from "@effect/ui/html"

/** Lucide icons (ISC license), drawn inline via `h.el("svg")`. */
export type Shape = readonly ["path", string] | readonly ["circle", string, string, string]

export const icon =
  (name: string, shapes: ReadonlyArray<Shape>) =>
  <M>(h: Html.H<M>, className = "") =>
    h
      .el("svg")
      .attrs({
        xmlns: "http://www.w3.org/2000/svg",
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        class: ["lucide", `lucide-${name}`, className].filter(Boolean).join(" "),
        "aria-hidden": "true",
      })
      .children(
        ...shapes.map((shape) =>
          shape[0] === "path"
            ? h.el("path").attr("d", shape[1])
            : h.el("circle").attrs({ cx: shape[1], cy: shape[2], r: shape[3] }),
        ),
      )
