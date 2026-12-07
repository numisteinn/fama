import { UiSchema } from "@effect/ui"
import { Button } from "@effect/ui-kit"
import { Html } from "@effect/ui/html"
import { Redacted, Schema } from "effect"
import { ApiToken, Connection, apiToken } from "~/core/api"
import { buttonClass } from "~/ui/button"

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground/60 focus:border-ring sm:h-9 sm:text-sm"
const LABEL_CLASS = "text-[13px] text-muted-foreground"

const defaultOriginPlaceholder = () => (typeof location !== "undefined" ? location.origin : "")

export const ConnectionFormProps = Schema.Struct({
  initialConnection: Connection,
})

export const ConnectionFormModel = Schema.Struct({
  tokenDraft: ApiToken,
  originDraft: Schema.String,
})

export const ConnectionFormMessage = UiSchema.TaggedEnum({
  UpdatedTokenDraft: { value: ApiToken },
  UpdatedOriginDraft: { value: Schema.String },
  Submitted: {},
})

export const ConnectionFormEvents = UiSchema.TaggedEnum({
  Saved: { connection: Connection },
})

/** The server and API token form of the Settings screen. Emits `Saved` with the trimmed connection. */
export const ConnectionForm = Html.component({
  name: "ConnectionForm",
  props: ConnectionFormProps,
  model: ConnectionFormModel,
  message: ConnectionFormMessage,
  events: ConnectionFormEvents,
}).make({
  init: ($) => ({
    tokenDraft: $.props.initialConnection.token,
    originDraft: $.props.initialConnection.origin,
  }),
  update: {
    UpdatedTokenDraft: ($, { value }) => $.evolve({ tokenDraft: value }),
    UpdatedOriginDraft: ($, { value }) => $.evolve({ originDraft: value }),
    Submitted: ($) =>
      $.emit(
        ConnectionFormEvents.Saved({
          connection: {
            token: apiToken(Redacted.value($.model.tokenDraft).trim()),
            origin: $.model.originDraft.trim().replace(/\/+$/, ""),
          },
        }),
      ),
  },
  view: (h, model) =>
    h.form.on("submit", ConnectionFormMessage.Submitted()).class("flex flex-col gap-4").children(
      h.div.class("flex flex-col gap-1.5").children(
        h.label.attr("for", "connection-token").class(LABEL_CLASS).children("API token"),
        h.input
          .id("connection-token")
          .attrs({ type: "password", autocomplete: "off" })
          .value(Redacted.value(model.tokenDraft))
          .on("input", ({ value }) => ConnectionFormMessage.UpdatedTokenDraft({ value: apiToken(value) }))
          .class(INPUT_CLASS),
      ),
      h.div.class("flex flex-col gap-1.5").children(
        h.label.attr("for", "connection-server").class(LABEL_CLASS).children("Server"),
        h.input
          .id("connection-server")
          .attrs({ type: "url", inputmode: "url", placeholder: defaultOriginPlaceholder() })
          .value(model.originDraft)
          .on("input", ({ value }) => ConnectionFormMessage.UpdatedOriginDraft({ value }))
          .class(INPUT_CLASS),
      ),
      Button(h, { props: { type: "submit" } })
        .class(buttonClass({ variant: "primary" }, "self-end"))
        .children("Save"),
    ),
})
