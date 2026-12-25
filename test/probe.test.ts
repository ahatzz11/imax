import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vite-plus/test";
import worker from "../worker/index.ts";

const ORIGIN = "https://imaxmn.com";

const noBindings: Env = {
  get ASSETS(): Env["ASSETS"] {
    throw new Error("A probe reached the assets binding");
  },
};

const request = async (path: string, bindings: Env, method = "GET") =>
  await worker.fetch(
    new Request(`${ORIGIN}${path}`, { method }),
    bindings,
    createExecutionContext(),
  );

describe("scanner probes", () => {
  it.each([
    "/.env",
    "/.env.local",
    "/sendgrid.env",
    "/.git/config",
    "/api-old/.git/HEAD",
    "/images/.env",
    "/wp-admin/setup-config.php",
    "/xmlrpc.php",
    "/backup.sql",
  ])("get a plain 404 for %s without a binding call", async (path) => {
    for (const method of ["GET", "HEAD", "POST"]) {
      const response = await request(path, noBindings, method);

      expect(response.status, method).toBe(404);
      expect(response.headers.get("Content-Type"), method).toBe("text/plain; charset=utf-8");
      expect(await response.text(), method).toBe(method === "HEAD" ? "" : "Not found\n");
    }
  });

  it.each(["/environment", "/.well-known/security.txt", "/php", "/wp-guide"])(
    "leave the missing page %s to the assets binding",
    async (path) => {
      const response = await request(path, env);

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    },
  );
});
