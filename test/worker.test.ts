import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { Schema } from "effect";
import type { MockInstance } from "vite-plus/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import llmsFull from "../public/llms-full.txt?raw";
import worker from "../worker/index.ts";
import { PETITION_URL } from "../worker/petition.ts";
import changedPage from "./fixtures/petition/changed.html?raw";
import currentPage from "./fixtures/petition/current.html?raw";

const ORIGIN = "https://imaxmn.com";
const BROWSER_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

const request = async (path: string, init: RequestInit = {}) => {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
};

const mockPetition = (respond: () => Response) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const { url } = new Request(input);
    if (url !== PETITION_URL) {
      throw new Error(`Unexpected fetch to ${url}`);
    }
    return respond();
  });

const LogLine = Schema.fromJsonString(
  Schema.Struct({
    level: Schema.String,
    message: Schema.String,
    annotations: Schema.Record(Schema.String, Schema.String),
  }),
);

const loggedFailure = (spy: MockInstance<typeof console.error>): typeof LogLine.Type => {
  expect(spy).toHaveBeenCalledOnce();
  const [line] = spy.mock.calls[0] ?? [];
  return Schema.decodeUnknownSync(LogLine)(line);
};

beforeEach(async () => {
  const cache = await caches.open("petition-signatures");
  await cache.delete(new Request(`${ORIGIN}/api/signatures`));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Markdown negotiation", () => {
  it("serves llms-full.txt for Accept: text/markdown", async () => {
    const response = await request("/", { headers: { Accept: "text/markdown" } });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("Content-Location")).toBe(`${ORIGIN}/llms-full.txt`);
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(await response.text()).toBe(llmsFull);
  });

  it("answers HEAD with Markdown headers and no body", async () => {
    const response = await request("/", { method: "HEAD", headers: { Accept: "text/markdown" } });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("Content-Location")).toBe(`${ORIGIN}/llms-full.txt`);
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(await response.text()).toBe("");
  });

  it.each([
    ["a browser", BROWSER_ACCEPT],
    ["HTML preferred over Markdown", "text/markdown;q=0.5, text/html"],
    ["Markdown refused", "text/markdown;q=0, */*"],
  ])("serves HTML to %s", async (_, accept) => {
    const response = await request("/", { headers: { Accept: accept } });

    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(response.headers.get("Vary")).toBe("Accept");
    expect(await response.text()).toContain("data-signature-count");
  });

  it("serves HTML to a POST even when it asks for Markdown", async () => {
    const response = await request("/", { method: "POST", headers: { Accept: "text/markdown" } });

    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
  });
});

describe("/api/signatures", () => {
  it("fetches the petition, caches the count and fills it into the page", async () => {
    const fetchSpy = mockPetition(() => new Response(currentPage, { status: 200 }));

    const first = await request("/api/signatures");
    expect(first.status).toBe(200);
    expect(first.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(await first.json()).toEqual({ count: 348, goal: 500 });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(headers.get("Accept")).toBe("text/html");
    expect(headers.get("User-Agent")).toBe("15/70 MN petition counter (+https://imaxmn.com)");

    const second = await request("/api/signatures");
    expect(await second.json()).toEqual({ count: 348, goal: 500 });
    expect(second.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchSpy).toHaveBeenCalledOnce();

    const page = await request("/", { headers: { Accept: BROWSER_ACCEPT } });
    const html = await page.text();
    expect(html).toContain('data-signature-count aria-live="polite" data-visible="true"');
    expect(html).toContain('<span class="signature-total" data-signature-total>348</span>');
    expect(html).toContain("<b data-signature-goal>500</b>");
  });

  it("answers HEAD with JSON headers and no body", async () => {
    mockPetition(() => new Response(currentPage, { status: 200 }));

    const response = await request("/api/signatures", { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).toBe("");
  });

  it("returns 502 and logs when the petition page changed", async () => {
    mockPetition(() => new Response(changedPage, { status: 200 }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await request("/api/signatures");
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "Signature count unavailable" });
    expect(loggedFailure(errorSpy)).toMatchObject({
      level: "ERROR",
      message: "Petition signature fetch failed",
      annotations: {
        event: "petition_signature_fetch_failed",
        error: "SignatureCountMissing",
        message: "Signature count was not present in the petition page",
      },
    });

    const page = await request("/", { headers: { Accept: BROWSER_ACCEPT } });
    expect(await page.text()).not.toContain("data-visible");
  });

  it("returns 502 when Change.org fails", async () => {
    mockPetition(() => new Response("Service Unavailable", { status: 503 }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await request("/api/signatures");
    expect(response.status).toBe(502);
    expect(loggedFailure(errorSpy)).toMatchObject({
      annotations: { error: "PetitionUpstreamError", message: "Change.org returned 503" },
    });
  });

  it("rejects other methods with 405", async () => {
    const response = await request("/api/signatures", { method: "POST" });

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
    expect(await response.json()).toEqual({ error: "Method not allowed" });
  });

  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])("rejects %s without fetching", async (method) => {
    const fetchSpy = mockPetition(() => new Response(currentPage, { status: 200 }));
    const response = await request("/api/signatures", { method });

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(await response.json()).toEqual({ error: "Method not allowed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(["/api/signatures/", "/api/%73ignatures", "/api/signatures%2F", "/API/signatures"])(
    "serves the page for %s",
    async (path) => {
      const response = await request(path);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
      expect(response.headers.get("Vary")).toBe("Accept");
    },
  );
});

describe("other routes", () => {
  it("leaves robots.txt to Cloudflare", async () => {
    const response = await request("/robots.txt");
    expect(response.status).toBe(404);
  });

  it("answers robots.txt with an empty 404 on any method", async () => {
    for (const method of ["GET", "HEAD", "POST", "DELETE"]) {
      const response = await request("/robots.txt", {
        method,
        headers: { Accept: "text/markdown" },
      });
      expect(response.status, method).toBe(404);
      expect(response.headers.get("Content-Type"), method).toBeNull();
      expect(await response.text(), method).toBe("");
    }
  });

  it("answers HEAD for the page and images without a body", async () => {
    const page = await request("/", { method: "HEAD" });
    expect(page.headers.get("Vary")).toBe("Accept");
    expect(await page.text()).toBe("");
    const image = await request("/images/minnesota-zoo-imax.jpg", { method: "HEAD" });
    expect(image.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(await image.text()).toBe("");
  });

  it("marks images immutable", async () => {
    const response = await request("/images/minnesota-zoo-imax.jpg");
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  });
});
