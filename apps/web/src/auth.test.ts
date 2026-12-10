import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing"
import { Locator } from "@effect/ui/testing"
import { it } from "@effect/vitest"
import { Effect, Option, Redacted } from "effect"
import { describe, expect, test } from "vitest"
import { FetchAuthConfig, LogoutClient, SendEmailLink, VerifyEmailLink } from "~/authCommands"
import { loginLink } from "~/authUpdate"
import { FetchEpisodes, FetchVoices, StoreConnection } from "~/command"
import { FetchQueue } from "~/queueCommands"
import { SignInDialog, type SignInProps } from "~/components/SignInDialog"
import { apiToken } from "~/core/api"
import { FetchFeed } from "~/feedCommands"
import { baseModel, connection, defaultFlags, harbourDays, withEpisodes } from "~/fixture"
import { AppMessage } from "~/message"
import { Screen } from "~/model"
import type { AppCommand } from "~/transition"
import { initApp, updateApp } from "~/update"

const managed = { email: true, apple: false }
const diy = { email: false, apple: false }
const navigateToSettings = AppMessage.ClickedNavigate({ destination: "Settings" })
const describeCommands = (commands: ReadonlyArray<AppCommand>) => commands.map((command) => ({
  name: command.name,
  args: "args" in command ? command.args : undefined,
}))

describe("managed sign-in", () => {
  test("a saved Client token starts Library requests without any auth config request", () => {
    const { model, commands } = initApp(defaultFlags())
    expect(commands.map((command) => command.name)).toEqual([FetchEpisodes.key, FetchQueue.key, FetchVoices.key, "HtmlCommand.focus"])
    expect(model.authConfig).toBeNull()

    const opened = updateApp(model, navigateToSettings)
    expect(opened.model.screen).toEqual(Screen.Settings())
    expect(describeCommands(opened.commands)).toEqual([
      { name: FetchFeed.key, args: { connection, generation: 0 } },
      { name: FetchAuthConfig.key, args: { origin: "", openId: 1 } },
    ])
    expect(updateApp(opened.model, navigateToSettings).commands).toEqual([])
    const reply = AppMessage.GotAuthConfig({ origin: "", openId: 1, config: managed })
    const home = updateApp(opened.model, AppMessage.ClickedNavigate({ destination: "Home" })).model
    expect(updateApp(home, reply).model.authConfig).toBeNull()
    const reopened = updateApp(home, navigateToSettings).model
    expect(updateApp(reopened, reply).model.authConfig).toBeNull()
  })

  test("an email link is scrubbed and exchanged on the page's server before loading Episodes", () => {
    const link = loginLink("https://fama.example/auth?token=link-token")
    expect(link?.cleanPath).toBe("/")
    expect(loginLink("https://fama.example/?loginToken=link-token&view=library")?.cleanPath).toBe("/?view=library")
    expect(loginLink("https://fama.example/#loginToken=link-token")?.cleanPath).toBe("/")
    expect(loginLink("https://fama.example/?token=unrelated")).toBeNull()
    if (link === null) throw new Error("Missing sign-in link")
    expect(Redacted.value(link.token)).toBe("link-token")

    const { model, commands } = initApp({ ...defaultFlags(), origin: "https://other.example", loginToken: link.token })
    expect(describeCommands(commands)).toEqual([{ name: VerifyEmailLink.key, args: { generation: 0, token: link.token } }])
    expect(updateApp(model, AppMessage.BecameVisible()).commands).toEqual([])

    const token = apiToken("minted-token")
    const verified = updateApp(model, AppMessage.FinishedEmailVerify({ generation: 0, token, error: null }))
    expect(verified.model.connection).toEqual({ origin: "", token })
    expect(verified.commands.map((command) => command.name)).toEqual([StoreConnection.key, FetchEpisodes.key, FetchQueue.key, FetchVoices.key])
  })

  test("email submit and logout use the current server, and logout clears the token and Library", () => {
    const opened = updateApp(withEpisodes(baseModel(), [harbourDays]), navigateToSettings).model
    const configured = updateApp(opened, AppMessage.GotAuthConfig({ origin: "", openId: 1, config: managed })).model
    const requested = updateApp(configured, AppMessage.RequestedSignOut())
    expect(describeCommands(requested.commands)).toEqual([{ name: LogoutClient.key, args: { generation: 0, connection } }])
    const signedOut = updateApp(requested.model, AppMessage.FinishedSignOut({ generation: 0, error: null }))
    expect(Redacted.value(signedOut.model.connection.token)).toBe("")
    expect(signedOut.model.maybeEpisodes).toEqual(Option.some([]))
    expect(describeCommands(signedOut.commands)).toEqual([{ name: StoreConnection.key, args: { connection: signedOut.model.connection } }])
    expect(signedOut.model.screen).toEqual(Screen.Settings())

    const sent = updateApp(signedOut.model, AppMessage.RequestedEmailLink({ email: " listener@example.com " }))
    expect(describeCommands(sent.commands)).toEqual([{
      name: SendEmailLink.key, args: { origin: "", generation: 1, email: "listener@example.com" },
    }])
    expect(updateApp(sent.model, AppMessage.FinishedEmailLink({ generation: 1, error: null })).model.emailSent).toBe(true)
  })

  test.each([
    AppMessage.FinishedEmailVerify({ generation: 0, token: null, error: "Login link expired" }),
    AppMessage.FinishedSignOut({ generation: 0, error: "Sign-out failed" }),
  ])("$_tag opens Feed & Settings with the auth error", (reply) => {
    const result = updateApp(baseModel(), reply)
    expect(result.model.screen).toEqual(Screen.Settings())
    expect(result.model.authError).toBe(reply.error)
    expect(describeCommands(result.commands)).toContainEqual({ name: FetchAuthConfig.key, args: { origin: "", openId: 1 } })
  })

  it.effect("shows enabled sign-in actions and keeps DIY on the manual form", () =>
    Effect.gen(function* () {
      const props: SignInProps = { config: managed, signedIn: false, busy: false, emailSent: true, error: null }
      const email = HtmlLocator.role("button", { name: "Send sign-in link" })
      const logout = HtmlLocator.role("button", { name: "Sign out" })
      const signedOut = yield* HtmlScene.make(SignInDialog, props)
      signedOut.expect(email).toExist().expect(Locator.text("Check your email for the sign-in link.")).toExist()
      const signedIn = yield* HtmlScene.make(SignInDialog, { ...props, signedIn: true })
      signedIn.expect(logout).toExist().expect(email).toBeAbsent()
      const manual = yield* HtmlScene.make(SignInDialog, { ...props, config: diy, signedIn: true })
      manual.expect(logout).toBeAbsent().expect(email).toBeAbsent()
    }),
  )
})
