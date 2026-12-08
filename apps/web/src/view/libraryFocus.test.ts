import { Html } from "@effect/ui/html"
import { HtmlPlay } from "@effect/ui/html/testing"
import { Locator, TestHost } from "@effect/ui/testing"
import { it, expect } from "vitest"
import { Effect, Option, Schema } from "effect"
import { LibraryQuery, defaultLibraryQuery } from "~/core/libraryFilter"
import { harbourDays } from "~/fixture"
import { Library, LibraryEvents } from "~/view/library"

// Mount the real Library with a controlled query. TestHost retains element identity,
// unlike a Scene, which renders a fresh view for each assertion.
const Host = Html.component({
  name: "LibraryFocus",
  props: Schema.Null,
  model: LibraryQuery,
  message: LibraryEvents,
}).make({
  init: () => defaultLibraryQuery,
  update: ($, event) => event._tag === "Organize" && event.action._tag === "Search"
    ? { ...$.model, search: event.action.value }
    : $.model,
  view: (h, query) => h.div.children(Library({
    episodes: Option.some([harbourDays]),
    maybeLibraryFailure: Option.none(),
    currentEpisodeId: Option.none(),
    isCurrentPlaying: false,
    rowErrors: {}, armedDeletes: [], origin: "", edit: null, writes: {}, stamping: {},
    query, localProgress: {},
  }, h, (event) => event)),
})

it("keeps the same search input as the Home hero hides and returns", async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Host, null)
      const search = Locator.attr("id", "library-search")
      const input = play.root.get(search)
      yield* play.type(search, "E")
      expect(play.root.get(search)).toBe(input)
      yield* play.type(search, "EVENING")
      expect(play.root.get(search)).toBe(input)
      yield* play.type(search, "")
      expect(play.root.get(search)).toBe(input)
    }).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
  )
})
