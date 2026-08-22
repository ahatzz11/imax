# AGENTS.md

## Project

This is the 15/70 MN campaign site, a static Vite application deployed as Cloudflare Worker assets at `imaxmn.com`.

## Tooling

- Use Bun for dependencies and scripts.
- Keep Wrangler installed as a project-local development dependency and invoke it through the package scripts or `bunx wrangler`.
- Treat `wrangler.jsonc` as the deployment source of truth.

## Development

- Keep the site framework-light. The browser entry point is `src/main.ts`, styles are in `src/style.css`, and page markup and metadata are in `index.html`.
- Preserve accessibility, responsive behavior, reduced-motion support, and the existing photo attribution and trademark disclaimer.
- Keep canonical, Open Graph, sitemap, and robots URLs synchronized with the production domain.
- Do not commit generated output or local state: `dist/`, `.wrangler/`, `node_modules/`, or `worker-configuration.d.ts`.

## Validation

Before committing a change, run:

```sh
bun run lint
bun run check:html
bun run build
bun run cf:types-check
```

Before deployment, also run `bun run deploy:dry`. Deploy production with `bun run deploy`, then verify `https://imaxmn.com/` and its canonical metadata.
