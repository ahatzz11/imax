# 15/70 MN

A citizen campaign site supporting the return of true 15/70 IMAX film to Minnesota, with the former Minnesota Zoo theater as its north star.

## Development

```sh
bun install
bun run dev
```

## Validation and deployment

```sh
bun run lint
bun run check:html
bun run build
bun run cf:types-check
bun run deploy:dry
bun run deploy
```

The Cloudflare Worker serves Vite's static output at `imaxmn.com`. Development and deployment use the `cf` CLI; `cloudflare.config.ts` and `wrangler.config.ts` were added by `cf migrate`, while `wrangler.jsonc` retains the Worker binding and asset-routing settings. The Cloudflare Vite plugin creates the asset directory and build output. Wrangler remains installed for the current generated-type check. Requests that explicitly include `Accept: text/markdown` receive the canonical agent-readable Markdown representation from `/llms-full.txt`; normal browser requests receive HTML. `robots.txt` is managed at the Cloudflare edge.

## Photo credit

“Minnesota Zoo - IMAX Theater” by jpellgen (@1105_jp), [CC BY-NC-ND 2.0](https://flic.kr/p/2bWjro). The image is redistributed unchanged.

IMAX is a trademark of IMAX Corporation. This site is not affiliated with the Minnesota Zoo, Marcus Theatres, IMAX Corporation, or Change.org.
