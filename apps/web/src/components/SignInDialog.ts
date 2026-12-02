import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Button } from "@effect/ui-kit"
import { AuthConfig } from "@fama/contracts"
import { Schema } from "effect"
import { buttonClass } from "~/ui/button"

export const SignInProps = Schema.Struct({
  config: Schema.NullOr(AuthConfig),
  signedIn: Schema.Boolean,
  busy: Schema.Boolean,
  emailSent: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
})
export type SignInProps = typeof SignInProps.Type

const Message = UiSchema.TaggedEnum({
  TypedEmail: { email: Schema.String },
  SendLink: {},
  SignOut: {},
})
const Events = UiSchema.TaggedEnum({
  RequestLink: { email: Schema.String },
  SignOut: {},
})

export const SignInDialog = Html.component({
  name: "SignInDialog",
  props: SignInProps,
  model: Schema.Struct({ email: Schema.String }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ email: "" }),
  update: {
    TypedEmail: ($, { email }) => $.evolve({ email }),
    SendLink: ($) => $.emit(Events.RequestLink({ email: $.model.email })),
    SignOut: ($) => $.emit(Events.SignOut()),
  },
  view: (h, { email }) => {
    const { config, signedIn, busy, emailSent, error } = h.props
    const canSignOut = signedIn && (config?.email === true || config?.apple === true)
    const canEmail = !signedIn && config?.email === true
    if (!canSignOut && !canEmail && error === null) return h.div.class("hidden")
    return h.div.class("mb-4 flex flex-col gap-3").children(
      error === null ? undefined : h.p.attr("role", "alert").class("text-sm text-destructive").children(error),
      canSignOut ? Button(h, { props: { disabled: busy }, onPress: Message.SignOut() })
        .class(buttonClass({ variant: "outline" }))
        .children("Sign out") : undefined,
      canEmail ? h.form.class("flex flex-col gap-2").on("submit", Message.SendLink()).children(
        h.label.attr("for", "sign-in-email").class("text-[13px] text-muted-foreground").children("Email"),
        h.input
          .id("sign-in-email")
          .attrs({ type: "email", autocomplete: "email", required: "" })
          .value(email)
          .on("input", ({ value }) => Message.TypedEmail({ email: value }))
          .class("h-10 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus:border-ring sm:h-9 sm:text-sm"),
        Button(h, { props: { type: "submit", disabled: busy || email.trim() === "" } })
          .class(buttonClass({ variant: "primary" }, "self-end"))
          .children("Send sign-in link"),
        emailSent ? h.p.attr("role", "status").class("text-sm").children("Check your email for the sign-in link.") : undefined,
      ) : undefined,
    )
  },
})
