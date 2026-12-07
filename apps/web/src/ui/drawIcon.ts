import type { Html } from "@effect/ui/html"

/** Lucide icons (ISC license), drawn inline via `h.el("svg")`. */
export type Shape =
  | readonly ["path", string]
  | readonly ["circle", string, string, string]
  | readonly ["rect", string, string, string, string, string?]

export interface IconOptions {
  readonly strokeWidth?: number
  readonly filled?: boolean
}

const NON_SCALING = { "vector-effect": "non-scaling-stroke" }

const shapeElement =
  <M>(h: Html.H<M>) =>
  (shape: Shape) => {
    switch (shape[0]) {
      case "path":
        return h.el("path").attrs({ d: shape[1], ...NON_SCALING })
      case "circle":
        return h.el("circle").attrs({ cx: shape[1], cy: shape[2], r: shape[3], ...NON_SCALING })
      case "rect":
        return h
          .el("rect")
          .attrs({
            x: shape[1],
            y: shape[2],
            width: shape[3],
            height: shape[4],
            ...(shape[5] !== undefined ? { rx: shape[5] } : {}),
            ...NON_SCALING,
          })
    }
  }

export const icon =
  (name: string, shapes: ReadonlyArray<Shape>, filledShapes?: ReadonlyArray<Shape>) =>
  <M>(h: Html.H<M>, className = "", options?: IconOptions) => {
    const filled = options?.filled === true
    const solidOnly = filled && filledShapes !== undefined
    const painted = solidOnly ? filledShapes : shapes
    const strokeWidth = solidOnly ? undefined : String(options?.strokeWidth ?? 2)
    return h
      .el("svg")
      .attrs({
        xmlns: "http://www.w3.org/2000/svg",
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        fill: filled ? "currentColor" : "none",
        stroke: solidOnly ? "none" : "currentColor",
        ...(strokeWidth !== undefined ? { "stroke-width": strokeWidth } : {}),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        class: ["lucide", `lucide-${name}`, className].filter(Boolean).join(" "),
        "aria-hidden": "true",
      })
      .children(...painted.map(shapeElement(h)))
  }
