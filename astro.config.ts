import cloudflare from "@astrojs/cloudflare";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://imaxmn.com",
  // The Worker in worker/index.ts handles every request, so the adapter must build it.
  // The page itself is prerendered (see src/pages/index.astro).
  output: "server",
  adapter: cloudflare({ imageService: "passthrough" }),
  session: false,
  // Keep the markup byte for byte as written; whitespace between inline elements is part of the layout.
  compressHTML: false,
  build: {
    // The site's Content-Security-Policy allows only same-origin styles and scripts.
    inlineStylesheets: "never",
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      target: "es2022",
      cssTarget: "es2022",
      assetsInlineLimit: 0,
      cssMinify: "lightningcss",
    },
  },
});
