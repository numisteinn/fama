import { Option, Redacted } from "effect"
import { FetchAuthConfig, LogoutClient, SendEmailLink, VerifyEmailLink } from "~/authCommands"
import { bookmarkDefaults } from "~/bookmarkUpdate"
import { FetchVoices, StoreConnection, focusAddText } from "~/command"
import { apiToken, isSameConnection, type ApiToken, type Connection } from "~/core/api"
import { feedDefaults, loadFeed } from "~/feedUpdate"
import { libraryOrganizeDefaults } from "~/libraryOrganize"
import { fetchLibrary } from "~/libraryState"
import type { AppMessage } from "~/message"
import { Screen, type AppModel } from "~/model"
import { notebookDefaults } from "~/notebookUpdate"
import { pronunciationDefaults } from "~/pronunciationUpdate"
import { queueDefaults, requestQueue } from "~/queueUpdate"
import { combine, type Step, type StepReturn, type UpdateResult } from "~/transition"

export const authDefaults = {
  authConfig: null,
  authAction: null,
  authError: null,
  emailSent: false,
}

/** Moves to `connection` as a new generation, dropping old voices and responses and refreshing queries. */
const changeConnection = (model: AppModel, connection: Connection): AppModel => {
  const sameOrigin = connection.origin === model.connection.origin
  return {
    ...model,
    connection,
    connectionGeneration: model.connectionGeneration + 1,
    ...libraryOrganizeDefaults,
    ...authDefaults,
    ...bookmarkDefaults,
    ...notebookDefaults,
    ...feedDefaults,
    ...pronunciationDefaults,
    ...queueDefaults,
    voices: [],
    reviewSaves: sameOrigin ? model.reviewSaves : {},
    reviewVoices: sameOrigin ? model.reviewVoices : {},
    reviewStarts: sameOrigin ? model.reviewStarts : {},
    narrateAgainSubmits: sameOrigin ? model.narrateAgainSubmits : {},
  }
}

const loadLibrary = (model: AppModel): UpdateResult => {
  const { connection, connectionGeneration } = model
  return combine(model, [
    (state) => {
      const library = fetchLibrary(state)
      return { model: library.model, commands: [library.command] }
    },
    requestQueue,
    (state) => ({
      model: state,
      commands: [FetchVoices.make({ connection, generation: connectionGeneration })],
    }),
  ])
}

export const initAuth = (model: AppModel, loginToken: ApiToken | undefined): UpdateResult => {
  if (loginToken !== undefined) {
    return {
      model: { ...model, authAction: "verify" },
      commands: [VerifyEmailLink.make({ generation: model.connectionGeneration, token: loginToken })],
    }
  }
  const library = loadLibrary(model)
  return { model: library.model, commands: [...library.commands, focusAddText()] }
}

/** Config belongs to this Settings open and this server. A DIY server can lack the endpoint. */
const loadAuthConfig = (model: AppModel): UpdateResult => ({
  model: { ...model, authConfig: null, emailSent: false },
  commands: [FetchAuthConfig.make({
    origin: model.connection.origin,
    openId: model.settingsOpens,
  })],
})

export const openSettings = (model: AppModel): UpdateResult =>
  model.isSettingsOpen
    ? { model, commands: [] }
    : loadAuthConfig({ ...model, isSettingsOpen: true, settingsOpens: model.settingsOpens + 1 })

const saveSettings = (model: AppModel, connection: Connection): UpdateResult => {
  const closed = { ...model, isSettingsOpen: false }
  const store = StoreConnection.make({ connection })
  if (isSameConnection(connection, model.connection)) return { model: closed, commands: [store] }
  const library = loadLibrary(changeConnection(closed, connection))
  if (model.screen._tag !== "Settings") return { model: library.model, commands: [store, ...library.commands] }
  const feed = loadFeed(library.model)
  const feedCommands = feed.commands ?? []
  if (connection.origin === model.connection.origin) {
    return { model: { ...feed.model, authConfig: model.authConfig }, commands: [store, ...library.commands, ...feedCommands] }
  }
  const config = loadAuthConfig({ ...feed.model, settingsOpens: feed.model.settingsOpens + 1 })
  return { model: config.model, commands: [store, ...library.commands, ...feedCommands, ...config.commands] }
}

const clearAccount = (model: AppModel, connection: Connection): AppModel => ({
  ...changeConnection(model, connection),
  maybeEpisodes: Option.some([]),
  maybeLibraryFailure: Option.none(),
  libraryRequestsInFlight: [],
  screen: Screen.Library(),
  maybeReaderEpisodeId: Option.none(),
  reviewSaves: {},
  reviewVoices: {},
  reviewStarts: {},
  narrateAgainSubmits: {},
  batch: [],
  addText: "",
  isAdding: false,
  maybeAddError: Option.none(),
  rowErrors: {},
  armedDeletes: [],
})

/** Follows settings saved in another tab. */
export const followStoredConnection = (connection: Connection): Step => (model) => {
  if (isSameConnection(connection, model.connection)) return { model }
  const signedOut = Redacted.value(connection.token) === ""
  const sameOrigin = model.connection.origin === connection.origin
  const changed = {
    ...(signedOut ? clearAccount(model, connection) : changeConnection(model, connection)),
    authConfig: sameOrigin ? model.authConfig : null,
  }
  const library = signedOut ? { model: changed, commands: [] } : loadLibrary(changed)
  const refreshed = model.screen._tag === "Settings" && !signedOut ? loadFeed(library.model) : { model: library.model, commands: [] }
  const feed = { model: refreshed.model, commands: [...library.commands, ...(refreshed.commands ?? [])] }
  if (!(model.isSettingsOpen || model.screen._tag === "Settings") || sameOrigin) return feed
  const auth = loadAuthConfig({ ...feed.model, settingsOpens: model.settingsOpens + 1 })
  return { model: auth.model, commands: [...feed.commands, ...auth.commands] }
}

const finishVerify = (model: AppModel, token: ApiToken | null, error: string | null): UpdateResult => {
  if (token === null) {
    const auth = openSettings({ ...model, authAction: null, authError: error })
    const library = loadLibrary(auth.model)
    return { model: library.model, commands: [...auth.commands, ...library.commands] }
  }
  const connection = { origin: "", token }
  const cleared = clearAccount(model, connection)
  const library = loadLibrary({ ...cleared, maybeEpisodes: Option.none(), isSettingsOpen: false })
  return { model: library.model, commands: [StoreConnection.make({ connection }), ...library.commands] }
}

const finishSignOut = (model: AppModel, error: string | null): UpdateResult => {
  if (error !== null) {
    const auth = openSettings({ ...model, authAction: null, authError: error })
    return auth
  }
  const connection = { ...model.connection, token: apiToken("") }
  const cleared = clearAccount(model, connection)
  const auth = openSettings({ ...cleared, authConfig: model.authConfig })
  return { model: auth.model, commands: [StoreConnection.make({ connection }), ...auth.commands] }
}

type AuthMessage = Extract<AppMessage, { _tag:
  | "RequestedOpenSettings" | "RequestedCloseSettings" | "SavedSettings"
  | "GotAuthConfig" | "RequestedEmailLink" | "FinishedEmailLink" | "FinishedEmailVerify"
  | "RequestedSignOut" | "FinishedSignOut"
}>
type AuthHandlers = { [K in AuthMessage["_tag"]]: (message: Extract<AuthMessage, { _tag: K }>) => StepReturn }

export const authHandlers = (model: AppModel): AuthHandlers => {
  const { connection, connectionGeneration: generation } = model
  return {
    RequestedOpenSettings: () => openSettings({ ...model, authError: null }),
    RequestedCloseSettings: () => ({ model: { ...model, isSettingsOpen: false } }),
    SavedSettings: ({ connection: next }) => saveSettings(model, next),
    GotAuthConfig: (reply) => ({
      model: (model.isSettingsOpen || model.screen._tag === "Settings") &&
        reply.origin === connection.origin && reply.openId === model.settingsOpens
        ? { ...model, authConfig: reply.config }
        : model,
    }),
    RequestedEmailLink: ({ email }) =>
      model.authConfig?.email === true && model.authAction === null && email.trim() !== ""
        ? {
            model: { ...model, authAction: "email", authError: null },
            commands: [SendEmailLink.make({ origin: connection.origin, generation, email: email.trim() })],
          }
        : { model },
    FinishedEmailLink: (reply) => ({
      model: reply.generation === generation
        ? { ...model, authAction: null, authError: reply.error, emailSent: reply.error === null }
        : model,
    }),
    FinishedEmailVerify: (reply) =>
      reply.generation === generation ? finishVerify(model, reply.token, reply.error) : { model },
    RequestedSignOut: () =>
      model.authAction === null && Redacted.value(connection.token) !== "" &&
      (model.authConfig?.email === true || model.authConfig?.apple === true)
        ? {
            model: { ...model, authAction: "logout", authError: null },
            commands: [LogoutClient.make({ generation, connection })],
          }
        : { model },
    FinishedSignOut: (reply) => reply.generation === generation ? finishSignOut(model, reply.error) : { model },
  }
}

/** M2 uses /auth?token=. Also accept loginToken when a link points at the app's root. */
export const loginLink = (href: string): { token: ApiToken; cleanPath: string } | null => {
  const url = new URL(href)
  const isAuthPath = url.pathname === "/auth" || url.pathname === "/auth/"
  const fragment = new URLSearchParams(url.hash.slice(1))
  const token = (isAuthPath ? url.searchParams.get("token") : null) ??
    url.searchParams.get("loginToken") ?? fragment.get("loginToken")
  if (token === null) return null
  if (isAuthPath) url.searchParams.delete("token")
  url.searchParams.delete("loginToken")
  if (fragment.has("loginToken")) {
    fragment.delete("loginToken")
    url.hash = fragment.toString()
  }
  return { token: apiToken(token), cleanPath: (isAuthPath ? "/" : url.pathname) + url.search + url.hash }
}
