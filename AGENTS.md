# AGENTS.md

## Project

This is the 15/70 MN campaign site, a Vite application with a small Cloudflare Worker that serves static assets at `imaxmn.com`.

## Tooling

- Use Bun for dependencies and scripts.
- Use `cf` for Worker deployment. `cf migrate` adds `cloudflare.config.ts` and `wrangler.config.ts`; keep `wrangler.jsonc` synchronized for the existing Worker bindings and asset settings.
- Keep Wrangler installed as a project-local dependency for `wrangler types` and `wrangler types --check`; the current `cf workers types` output does not provide the same checked type-file path.

## Development

- Keep the site framework-light. The browser entry point is `src/main.ts`, styles are in `src/style.css`, page markup and metadata are in `index.html`, and request negotiation lives in `worker/index.ts`.
- Preserve accessibility, responsive behavior, reduced-motion support, and the existing photo attribution and trademark disclaimer.
- Keep canonical, Open Graph, sitemap, and Markdown resource URLs synchronized with the production domain. `robots.txt` is managed by Cloudflare; do not add a competing origin copy.
- The Worker serves the canonical `public/llms-full.txt` when a browser or agent explicitly requests `Accept: text/markdown`; ordinary browser requests continue to receive HTML.
- Do not commit generated output or local state: `dist/`, `.cloudflare/`, `.wrangler/`, `node_modules/`, or `worker-configuration.d.ts`.

## Validation

Before committing a change, run:

```sh
bun run lint
bun run check:html
bun run build
bun run cf:types-check
```

Before deployment, also run `bun run deploy:dry`. Deploy production with `bun run deploy`, then verify `https://imaxmn.com/` and its canonical metadata.
