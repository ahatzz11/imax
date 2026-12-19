import { providers, Worker } from "@alchemy.run/cloudflare";
import { RemovalPolicy, Stack } from "alchemy";
import { makeHttpStateStore, State } from "alchemy/State";
import { Config, Effect, Layer, Redacted } from "effect";
import type { HttpClient } from "effect/http";
import config from "./cloudflare.config.ts";

const { worker } = config;
const output = "./.cloudflare/output/v1/workers/default";

// Cloudflare.state() would look this token up in Secrets Store on every CI run, and the CI
// token can't read Secrets Store.
const state = Layer.effect(
  State,
  Effect.gen(function* () {
    const context = yield* Effect.context<HttpClient.HttpClient>();
    const authToken = yield* Config.Redacted("ALCHEMY_STATE_TOKEN");
    return yield* Effect.cached(
      makeHttpStateStore({
        id: "cloudflare-http",
        url: "https://alchemy-state-store.hatz.workers.dev",
        authToken: Redacted.value(authToken),
      }).pipe(Effect.provideContext(context)),
    );
  }),
).pipe(Layer.orDie);

export default Stack(
  "Imax",
  { providers: providers(), state },
  Effect.gen(function* () {
    const site = yield* Worker("Site", {
      name: worker.name,
      main: `${output}/bundle/entry.mjs`,
      bundle: false,
      // The default rules leave out source maps, which make stack traces in the logs readable.
      rules: [{ globs: ["**/*.mjs", "**/*.map"] }],
      compatibility: { date: worker.compatibilityDate, flags: worker.compatibilityFlags },
      domain: worker.domains[0],
      workersDev: worker.workersDev,
      assets: { directory: `${output}/assets`, ...worker.assets },
      observability: worker.observability,
    }).pipe(RemovalPolicy.protect());
    return { url: site.url };
  }),
);
