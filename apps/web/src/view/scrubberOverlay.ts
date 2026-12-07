import { Chapter } from "@fama/contracts"
import { Mount } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { formatClock } from "~/lib/format"
import { chapterTickPercents, scrubberFraction, scrubberHover } from "~/view/scrubberMath"

const hoverFraction = Schema.NullOr(Schema.Number)
const trackHover = Schema.Struct({ fraction: hoverFraction })

export const TrackPointer = Mount.makeStream(
  "app/TrackPointer",
  { args: {} },
  (track: HTMLDivElement) =>
    Stream.callback<typeof trackHover.Type>((queue) =>
      Effect.gen(function* () {
        const wrapper = track.parentElement
        if (wrapper === null) return
        const controller = new AbortController()
        const { signal } = controller
        yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()))
        wrapper.addEventListener("pointermove", (event) => {
          if (event.pointerType === "touch") return
          const { left, width } = track.getBoundingClientRect()
          Queue.offerUnsafe(queue, { fraction: scrubberFraction(event.clientX, left, width) })
        }, { signal, passive: true })
        const hide = () => {
          Queue.offerUnsafe(queue, { fraction: null })
        }
        wrapper.addEventListener("pointerleave", hide, { signal, passive: true })
        wrapper.addEventListener("pointercancel", hide, { signal, passive: true })
        return yield* Effect.never
      }),
    ),
)

/** How much of the track the chapters not ready yet take: the right stretch, hatched. */
export const unreadyPercent = (readyCount: number, totalChapters: number | undefined): number => {
  if (totalChapters === undefined || totalChapters <= readyCount || totalChapters <= 0) return 0
  return Math.min(100, Math.max(0, ((totalChapters - readyCount) / totalChapters) * 100))
}

const tooltip = <M>(h: Html.H<M>, chapters: ReadonlyArray<Chapter>, fraction: number) => {
  const { timeMs, title } = scrubberHover(chapters, fraction)
  return h.div
    .attr("data-scrubber-tooltip", "")
    .class(
      "absolute bottom-full z-10 mb-1 flex items-center justify-center gap-2 rounded-lg border border-border bg-popover px-2 py-1 text-xs text-foreground shadow-md",
    )
    .style({
      "--tooltip-width": title === undefined ? "min(100%, 4.5rem)" : "min(100%, 11rem)",
      width: "var(--tooltip-width)",
      left: `clamp(0px, calc(${fraction * 100}% - var(--tooltip-width) / 2), calc(100% - var(--tooltip-width)))`,
    })
    .children(
      h.span.class("shrink-0").children(formatClock(timeMs)),
      title === undefined ? null : h.span.class("min-w-0 truncate text-muted-foreground").children(title),
    )
}

export const ScrubberOverlay = Html.component({
  name: "ScrubberOverlay",
  props: Schema.Struct({ chapters: Schema.Array(Chapter), totalChapters: Schema.optionalKey(Schema.Number) }),
  model: hoverFraction,
  message: trackHover,
}).make({
  init: () => null,
  update: ($, { fraction }) => $.set(fraction),
  view: (h, fraction) => {
    const percent = unreadyPercent(h.props.chapters.length, h.props.totalChapters)
    return h.div
      .attr("aria-hidden", "true")
      // The native range thumb is 0.75rem wide. Its center travels between these insets.
      .class("pointer-events-none absolute inset-y-0 inset-x-1.5")
      .onMount(TrackPointer())
      .children(
        percent > 0
          ? h.span
              .attr("data-scrubber-unready", "")
              .class("absolute right-0 top-1/2 h-1 -translate-y-1/2 rounded-r-full")
              .style({
                width: `${percent}%`,
                backgroundImage:
                  "repeating-linear-gradient(-55deg, light-dark(rgb(147 88 65 / 0.35), rgb(234 187 159 / 0.35)) 0 4px, transparent 4px 8px)",
              })
          : null,
        ...chapterTickPercents(h.props.chapters).map((tickPercent) =>
          h.span
            .attr("data-chapter-tick", "")
            .class("absolute top-1/2 h-1 w-px -translate-x-1/2 -translate-y-1/2 bg-muted-foreground")
            .style({ left: `${tickPercent}%` }),
        ),
        fraction === null ? null : tooltip(h, h.props.chapters, fraction),
      )
  },
})
