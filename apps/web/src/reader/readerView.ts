import { type Chapter, type Episode, type Segment, segmentIndexAt } from "@fama/contracts"
import type { Component } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import type { Html } from "@effect/ui/html"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type TimingQuery, publicMediaPath } from "~/core/queries"
import { buttonClass, cx } from "~/ui/button"

export const Mark = Schema.Struct({ chapter: Schema.Number, segment: Schema.Number })
export type Mark = typeof Mark.Type

export const isSameMark = (a: Mark, b: Mark): boolean => a.chapter === b.chapter && a.segment === b.segment
export const segmentId = (mark: Mark): string => `segment-${mark.chapter}-${mark.segment}`

export const timingUrlsOf = (episode: Episode): ReadonlyArray<string> =>
  episode.chapters.flatMap((chapter) => (chapter.timingUrl !== null ? [chapter.timingUrl] : []))

const segmentsByPath = (
  results: Component.KeyedResults<typeof TimingQuery>,
): Map<string, ReadonlyArray<Segment>> => {
  const map = new Map<string, ReadonlyArray<Segment>>()
  for (const entry of results) {
    if (AsyncResult.isSuccess(entry.result)) {
      map.set(entry.args.path, entry.result.value.segments)
    }
  }
  return map
}

type ReaderPosition = { episode: Episode; chapter: number; offsetMs: number }

type Timings = Component.KeyedResults<typeof TimingQuery>

export const segmentsForChapter = (episode: Episode, chapterIndex: number, timings: Timings) => {
  const chapter = episode.chapters[chapterIndex]
  return chapter?.timingUrl ? segmentsByPath(timings).get(publicMediaPath(chapter.timingUrl)) : undefined
}

export const currentMarkOf = (props: ReaderPosition, timings: Timings): Option.Option<Mark> => {
  const segments = segmentsForChapter(props.episode, props.chapter, timings)
  if (!segments) return Option.none()
  return Option.map(Option.fromNullishOr(segmentIndexAt(segments, props.offsetMs)), (segment) => ({
    chapter: props.chapter,
    segment,
  }))
}

export const segmentStartsKey = (props: ReaderPosition, timings: Timings): string =>
  segmentsForChapter(props.episode, props.chapter, timings)?.map((segment) => segment.startMs).join(",") ?? ""

const keyOf = (text: string): string => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

interface Paragraph {
  readonly key: string
  readonly segments: ReadonlyArray<{ readonly index: number; readonly segment: Segment }>
}

const paragraphs = (segments: ReadonlyArray<Segment>): ReadonlyArray<Paragraph> => {
  const result: Array<Paragraph> = []
  let open: Array<{ index: number; segment: Segment }> = []
  segments.forEach((segment, index) => {
    open.push({ index, segment })
    if (segment.endsParagraph || index === segments.length - 1) {
      result.push({ key: keyOf(open.map((item) => item.segment.text).join(" ")), segments: open })
      open = []
    }
  })
  return result
}

type Role = "Title" | "Author" | "Heading" | "Text"

const rolesOf = (episode: Episode, chapter: Chapter, list: ReadonlyArray<Paragraph>): ReadonlyArray<Role> => {
  const result: Array<Role> = []
  const found = new Set<Role>()
  const expected: ReadonlyArray<readonly [Role, string | null]> = [
    ["Title", chapter.index === 0 ? episode.title : null],
    ["Author", chapter.index === 0 ? episode.author : null],
    ["Heading", chapter.title],
  ]
  for (const paragraph of list) {
    const match = found.has("Text")
      ? undefined
      : expected.find(([role, text]) => !found.has(role) && text !== null && keyOf(text) === paragraph.key)
    const role = match ? match[0] : "Text"
    found.add(role)
    result.push(role)
  }
  return result
}

export const readerView = <M>(
  h: Html.H<M>,
  props: ReaderPosition,
  timings: Timings,
  isFollowing: boolean,
  actions: {
    clickedSegment: (mark: Mark) => M
    keyboardSegment: (mark: Mark) => M
    clickedFollow: () => M
  },
) => {
  const { episode } = props
  const byPath = segmentsByPath(timings)
  const maybeMark = currentMarkOf(props, timings)

  const segmentSpans = (paragraph: Paragraph, chapterIndex: number) =>
    paragraph.segments.flatMap(({ index, segment }, position) => {
      const mark = { chapter: chapterIndex, segment: index }
      const isCurrent = Option.exists(maybeMark, (current) => isSameMark(current, mark))
      const element = h.span
        .id(segmentId(mark))
        .attrs({
          role: "button",
          tabindex: "0",
          ...(isCurrent ? { "aria-current": "true" } : {}),
        })
        .class(
          cx(
            "cursor-pointer rounded-[0.3em] px-[0.12em] -mx-[0.12em] py-[0.08em] [box-decoration-break:clone] transition-colors duration-200",
            isCurrent
              ? "bg-[light-dark(rgb(147_88_65/0.14),rgb(234_187_159/0.16))] text-foreground"
              : "hover:bg-accent",
          ),
        )
        .on("click", actions.clickedSegment(mark))
        .on(
          "keydown",
          ({ key }) =>
            key === "Enter" || key === " "
              ? actions.keyboardSegment(mark)
              : undefined,
          { preventDefault: true },
        )
        .children(segment.text)
      return position === 0 ? [element] : [" ", element]
    })

  const chapterContent = (chapter: Chapter) => {
    const segments = chapter.timingUrl ? byPath.get(publicMediaPath(chapter.timingUrl)) : undefined
    if (!segments) return []
    const list = paragraphs(segments)
    const listRoles = rolesOf(episode, chapter, list)
    const headingClass = "mt-14 mb-5 text-xl font-semibold leading-snug text-foreground first:mt-0"
    const blocks = list.map((paragraph, index) => {
      const spans = segmentSpans(paragraph, chapter.index)
      switch (listRoles[index]) {
        case "Title":
          return h.h1.class("mb-1 text-2xl font-semibold leading-tight text-foreground").children(...spans)
        case "Author":
          return h.p.class("text-muted-foreground").children(...spans)
        case "Heading":
          return h.h2.class(headingClass).children(...spans)
        case "Text":
        case undefined: return h.p.class("mb-[1.1em]").children(...spans)
      }
    })
    const hasTitle = listRoles.includes("Title")
    const hasHeading = listRoles.includes("Heading")
    const firstBody = listRoles.findIndex((role) => role !== "Title" && role !== "Author")
    const prefixCount = firstBody === -1 ? blocks.length : firstBody
    const isFirst = chapter.index === 0
    return [
      isFirst && !hasTitle && h.h1.class("mb-1 text-2xl font-semibold leading-tight").children(episode.title),
      isFirst && !hasTitle && episode.author && h.p.class("text-muted-foreground").children(episode.author),
      ...blocks.slice(0, prefixCount),
      !hasHeading && episode.chapters.length > 1 && h.h2.class(headingClass).children(chapter.title),
      ...blocks.slice(prefixCount),
    ]
  }

  return h.div.children(
    h.article
      .id("reader")
      .attr("lang", episode.language ?? "")
      .class("mt-4 text-[17px] leading-[1.7] text-foreground/85 sm:text-lg")
      .children(
        ...episode.chapters.map((chapter) =>
          h.section.key(`${episode.id}-${chapter.index}`).children(...chapterContent(chapter)),
        ),
      ),
    !isFollowing &&
      Option.isSome(maybeMark) &&
      h.div.class("pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center sm:bottom-24").children(
        Button(h, { onPress: actions.clickedFollow() })
          .class(
            buttonClass(
              { variant: "outline", size: "sm" },
              "pointer-events-auto rounded-full bg-popover shadow-[0_8px_24px_rgb(0_0_0/0.35)] hover:bg-popover",
            ),
          )
          .children("Current sentence"),
      ),
  )
}
