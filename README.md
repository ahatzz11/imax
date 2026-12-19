# 15/70 MN

A citizen campaign site supporting the return of true 15/70 IMAX film to Minnesota, with the former Minnesota Zoo theater as the goal. It runs at https://imaxmn.com.

## Development

```sh
pnpm install
pnpm run dev
```

## Checks and deployment

```sh
pnpm run check   # Astro and Cloudflare types, tsc (covers .astro files), then Oxfmt and Oxlint through vp check
pnpm run test    # Vitest in workerd: petition parsing and Worker requests
pnpm run build   # astro build, then html-validate on the built page
pnpm run plan    # what a deploy of the last build would change
pnpm run deploy  # build, then deploy with Alchemy
```

CI deploys after a merge to `main`. [Alchemy](https://alchemy.run) uploads the build: `alchemy.run.ts` reads the Worker's settings from `cloudflare.config.ts`, so change them there. `plan` and `deploy` need `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `ALCHEMY_STATE_TOKEN` in the environment.

To go back to `cf`, run `pnpm run build && pnpm exec cf deploy --prebuilt --profile personal --force`, then make `pnpm run build && cf deploy --prebuilt` the `deploy` script again.

## How it works

- Astro prerenders the single page in `src/pages/index.astro`. Tailwind v4 builds `src/style.css`, and `src/main.ts` runs in the browser.
- `cloudflare.config.ts` holds the Worker's name, domain, bindings, asset routing and observability. `@astrojs/cloudflare` builds the Worker from `worker/index.ts`, which runs before the static assets on every request.
- The Worker routes with Hono; the route list is at the bottom of `worker/index.ts`. The build scripts call `astro build` because `cf build` stops with "multiple frameworks were found" when a project has Astro, Vite and Hono.
- The handlers use Effect. `worker/petition.ts` fetches the Change.org petition, reads at most 1 MB of it, and parses the signature count with the Schema in `worker/signature-count.ts`. The Workers Cache API keeps the result for 5 minutes, and the Worker writes the cached count into the page's HTML.
- A request with `Accept: text/markdown` gets `public/llms-full.txt` as `text/markdown`. Browsers get HTML. Cloudflare manages `robots.txt` at the edge.

## Photo credit

“Minnesota Zoo - IMAX Theater” by jpellgen (@1105_jp), [CC BY-NC-ND 2.0](https://flic.kr/p/2bWjro). The image is redistributed unchanged.

IMAX is a trademark of IMAX Corporation. This site is not affiliated with the Minnesota Zoo, Marcus Theatres, IMAX Corporation, or Change.org.
