// The Fama stack program. `alchemy.run.ts` wraps it with providers and state.
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { RemovalPolicy, Stack } from "alchemy"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Redacted from "effect/Redacted"
import { isProd, resourceNames } from "./names.ts"
import {
  ASSETS,
  AUTH_VARS,
  COMPATIBILITY_DATE,
  D1_MIGRATIONS,
  MODULE_RULES,
  OBSERVABILITY,
  WORKER_MAIN,
} from "./worker-config.ts"

export const STACK_NAME = "Fama"

export const famaProgram = Effect.gen(function* () {
  const { stage } = yield* Stack
  const names = resourceNames(stage)
  const protect = RemovalPolicy.protect(isProd(stage))

  const db = yield* Cloudflare.D1.Database("DB", {
    name: names.database,
    migrations: D1_MIGRATIONS,
  }).pipe(protect)

  // `alchemy destroy` empties the bucket on any stage but prod, so teardown removes the media too.
  const media = yield* Cloudflare.R2.Bucket("Media", { name: names.bucket, forceDestroy: !isProd(stage) }).pipe(protect)

  // Generated once, kept in state. The Python worker sends it on /api/worker/*.
  const workerToken = yield* Alchemy.Random("WorkerToken")

  // Optional wake hook (D5). Read from the environment or infra/.env on every
  // deploy: a deploy without them removes them from the Worker.
  const wakeUrl = yield* Config.option(Config.String("WORKER_WAKE_URL"))
  const wakeSecret = yield* Config.option(Config.Redacted("WORKER_WAKE_SECRET"))
  if (Option.isSome(wakeUrl) !== Option.isSome(wakeSecret)) {
    return yield* Effect.die(new Error("Set both WORKER_WAKE_URL and WORKER_WAKE_SECRET, or neither."))
  }
  const wake =
    Option.isSome(wakeUrl) && Option.isSome(wakeSecret)
      ? { WORKER_WAKE_URL: Redacted.make(wakeUrl.value), WORKER_WAKE_SECRET: wakeSecret.value }
      : {}

  // Optional custom domain, for example `fama.example.com`, read from the environment or infra/.env
  // on every deploy. Its zone must be in the account. The workers.dev URL stays on, so feed links that
  // podcast apps already hold keep working. A deploy without it detaches the domain.
  const domain = yield* Config.option(Config.String("FAMA_DOMAIN"))

  const authVars = yield* Config.all({
    AUTH_EMAIL_MODE: Config.String("AUTH_EMAIL_MODE").pipe(Config.withDefault(AUTH_VARS.AUTH_EMAIL_MODE)),
    AUTH_EMAIL_FROM: Config.String("AUTH_EMAIL_FROM").pipe(Config.withDefault(AUTH_VARS.AUTH_EMAIL_FROM)),
    AUTH_EMAIL_API_URL: Config.String("AUTH_EMAIL_API_URL").pipe(Config.withDefault(AUTH_VARS.AUTH_EMAIL_API_URL)),
    APPLE_CLIENT_IDS: Config.String("APPLE_CLIENT_IDS").pipe(Config.withDefault(AUTH_VARS.APPLE_CLIENT_IDS)),
  })
  const authEmailKey = yield* Config.option(Config.Redacted("AUTH_EMAIL_API_KEY"))

  const worker = yield* Cloudflare.Worker("Api", {
    name: names.worker,
    main: WORKER_MAIN,
    // Keep the module registry wrangler uses, so the deployed Worker runs as it does under `wrangler dev`.
    compatibility: { date: COMPATIBILITY_DATE, flags: ["legacy_module_registry"] },
    observability: OBSERVABILITY,
    assets: {
      directory: ASSETS.directory,
      notFoundHandling: ASSETS.notFoundHandling,
      runWorkerFirst: [...ASSETS.runWorkerFirst],
    },
    rules: MODULE_RULES.map((rule) => ({ type: rule.type, globs: [...rule.globs] })),
    ...(Option.isSome(domain) ? { domain: domain.value } : {}),
    env: {
      DB: db,
      MEDIA: media,
      FAMA_WORKER_TOKEN: workerToken.text,
      ...wake,
      ...authVars,
      ...(Option.isSome(authEmailKey) ? { AUTH_EMAIL_API_KEY: authEmailKey.value } : {}),
    },
  }).pipe(protect)

  return {
    url: worker.url.as<string>(),
    accountId: db.accountId,
    databaseId: db.databaseId,
    workerToken: workerToken.text,
  }
})
