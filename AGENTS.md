# AGENTS.md

## Project

This is the 15/70 MN campaign site, a Vite application with a small Cloudflare Worker that serves static assets at `imaxmn.com`.

## Tooling

- Use Bun for dependencies and scripts.
- Use `cf` for all Cloudflare work. Never run Wrangler. `cloudflare.config.ts` is the only Worker config: bindings, assets, domain and observability live there.
- `bun run cf:types` (`cf workers types`) writes the `Env` types to `.cloudflare/types/index.d.ts`. `bun run build` regenerates them first.

## Development

- Keep the site framework-light. The browser entry point is `src/main.ts`, styles are in `src/style.css`, page markup and metadata are in `index.html`, and request negotiation lives in `worker/index.ts`.
- Preserve accessibility, responsive behavior, reduced-motion support, and the existing photo attribution and trademark disclaimer.
- Keep canonical, Open Graph, sitemap, and Markdown resource URLs synchronized with the production domain. `robots.txt` is managed by Cloudflare; do not add a competing origin copy.
- The Worker serves the canonical `public/llms-full.txt` when a browser or agent explicitly requests `Accept: text/markdown`; ordinary browser requests continue to receive HTML.
- Do not commit generated output or local state: `dist/`, `.cloudflare/` or `node_modules/`.

## Validation

Before committing a change, run:

```sh
bun run lint
bun run check:html
bun run build
```

Before deployment, also run `bun run deploy:dry`. Deploy production with `bun run deploy`, then verify `https://imaxmn.com/` and its canonical metadata.
