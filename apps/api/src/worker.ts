import { env, waitUntil } from "cloudflare:workers"
import { Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { Bindings } from "./bindings.ts"
import { routes } from "./http.ts"
import { repoLayers } from "./services.ts"
import * as Wake from "./wake.ts"

// Route handlers read these services per request, so the app layer must expose them.
const services = Layer.mergeAll(
  repoLayers,
  Wake.layer({ waitUntil }),
).pipe(
  Layer.provideMerge(Layer.succeed(Bindings, env)),
)

const app = HttpRouter.toWebHandler(
  routes.pipe(Layer.provideMerge(services), Layer.provide(HttpServer.layerServices)),
  { disableLogger: true },
)

export default {
  fetch: (request) => app.handler(request),
} satisfies ExportedHandler<Env>
