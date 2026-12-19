import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "imax-mn",
    compatibilityDate: "2026-08-22",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "./worker/index.ts",
    workersDev: false,
    observability: {
      enabled: true,
      issues: { enabled: true },
      headSamplingRate: 1,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
        invocationLogs: true,
      },
      traces: {
        enabled: true,
        persist: true,
        headSamplingRate: 0.1,
      },
    },
    assets: {
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "single-page-application",
      runWorkerFirst: true,
    },
    domains: ["imaxmn.com"],
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
