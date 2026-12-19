// Astro builds the site from astro.config.ts. Vite+ reads this file only for
// `vp lint`, `vp fmt`, `vp check` and `vp test`.
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import cloudflareLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".jpg": "image/jpeg",
};

// Stands in for the Workers Assets binding in tests: test/fixtures/site first,
// then public/, then the page itself, as `notFoundHandling: "single-page-application"` does.
const serveFixtureAsset = async (request: Request): Promise<Response> => {
  const { pathname } = new URL(request.url);
  const file = pathname === "/" ? "/index.html" : pathname;
  for (const root of ["test/fixtures/site", "public"]) {
    const body = await readFile(join(import.meta.dirname, root, file)).catch(() => undefined);
    if (body) {
      return new Response(request.method === "HEAD" ? null : body, {
        headers: { "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream" },
      });
    }
  }
  const page = await readFile(join(import.meta.dirname, "test/fixtures/site/index.html"));
  return new Response(request.method === "HEAD" ? null : page, {
    headers: { "Content-Type": CONTENT_TYPES[".html"] ?? "text/html" },
  });
};

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./worker/index.ts",
      miniflare: { serviceBindings: { ASSETS: serveFixtureAsset } },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
  lint: {
    extends: [cloudflareLint],
    env: cloudflareLint.env,
    ignorePatterns: [...cloudflareLint.ignorePatterns, ".astro/**"],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: {
    // Oxfmt reflows whitespace inside inline elements in .astro markup, which changes the page.
    ignorePatterns: ["test/fixtures/**", "src/**/*.astro"],
  },
});
