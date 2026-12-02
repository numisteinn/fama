import { DevTools } from "@effect/ui-devtools"
import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { App } from "~/App"
import { loginLink } from "~/authUpdate"
import { AudioPlayer } from "~/core/audio"
import { flags } from "~/core/flags"
import { FamaApi, FamaConnection } from "~/core/services"
import "~/index.css"

const callback = loginLink(window.location.href)
if (callback !== null) window.history.replaceState(window.history.state, "", callback.cleanPath)
const initialFlags = { ...Effect.runSync(flags), ...(callback === null ? {} : { loginToken: callback.token }) }
const initialConnection = { origin: initialFlags.origin, token: initialFlags.token }

const appServices = Layer.mergeAll(
  FamaApi.layer.pipe(
    Layer.provideMerge(FamaConnection.layer(initialConnection)),
    Layer.provideMerge(FetchHttpClient.layer),
  ),
  AudioPlayer.layer,
)

const root = document.getElementById("root")
if (root === null) throw new Error("Missing app root")

const Main = BrowserHost.mount(App, initialFlags, root).pipe(
  Layer.provide(appServices),
  Layer.provide(
    import.meta.env.DEV
      ? DevTools.layer({ position: "BottomRight", exclude: ["UpdatedAudioTime"] })
      : Layer.empty,
  ),
)

Effect.runFork(Layer.launch(Main))
