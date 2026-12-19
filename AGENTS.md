# AGENTS.md

## Project

This is the 15/70 MN campaign site at `imaxmn.com`: one Astro page, prerendered, served by a small Cloudflare Worker written with Effect.

## Tooling

- Use pnpm for dependencies and scripts. Vite+ (`vp`) runs lint, format, type-check and tests. Its config is `vite.config.ts`; Astro builds from `astro.config.ts`.
- Use `cf` for all Cloudflare work. Never run Wrangler. `cloudflare.config.ts` is the only Worker config: bindings, assets, domain and observability live there. `alchemy.run.ts` reads it to deploy, so add a new binding to both.
- `pnpm run types` runs `astro sync` and `cf workers types`, which writes the `Env` types to `.cloudflare/types/index.d.ts`. `pnpm run check` runs it first.

## Development

- Page markup and metadata are in `src/pages/index.astro`, styles in `src/style.css`, browser code in `src/main.ts`, and request handling in `worker/`.
- Oxfmt doesn't format `.astro` files: it reflows whitespace inside inline elements, which changes the page. `compressHTML` is off for the same reason.
- The site's Content-Security-Policy allows only same-origin scripts and styles, so Astro must not inline them (`inlineStylesheets: "never"`, `assetsInlineLimit: 0`).
- Preserve accessibility, responsive behavior, reduced-motion support, and the existing photo attribution and trademark disclaimer.
- Keep canonical, Open Graph, sitemap, and Markdown resource URLs synchronized with the production domain. `robots.txt` is managed by Cloudflare; do not add a competing origin copy.
- The Worker serves the canonical `public/llms-full.txt` when a browser or agent explicitly requests `Accept: text/markdown`; ordinary browser requests continue to receive HTML.
- Worker code uses Effect services and tagged errors. Parse anything from Change.org or the cache with the Schema in `worker/signature-count.ts`.
- Do not commit generated output or local state: `dist/`, `.astro/`, `.cloudflare/` or `node_modules/`.

## Validation

Before committing a change, run:

```sh
pnpm run check
pnpm run test
pnpm run build
```

`pnpm run build` also runs html-validate on the built page. Tests run in workerd through `@cloudflare/vitest-plugin`; `test/fixtures/petition/` holds trimmed copies of the Change.org page. When Change.org changes its page, save a new fixture and update the parser.

CI deploys after a merge to `main`. Check a deploy with `pnpm run build && pnpm run plan`, then verify `https://imaxmn.com/` and its canonical metadata after the real deploy.

## Shipping

- This repo is public. Keep secrets, private names and household details out of code, commits and pull requests.
- Branch, open a PR and merge once CI is green. Don't deploy by hand after a merge.
- CI runs on Jog (usejog.com). Keep `runs-on: jog`: never switch a failing job to `ubuntu-latest` to make it pass. If a tool is missing, add a step that installs it.
- Keep the stack name `Imax`, the resource ID `Site`, the stage and the Worker name in `alchemy.run.ts`. Alchemy finds the live Worker by them.
