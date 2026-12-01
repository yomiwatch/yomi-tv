import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError, isUnauthorized } from "./errors";
import { request } from "./http";
import { createTvApi } from "./tv";
import { createConnectApi } from "./connect";
import { imageUrl } from "./images";

type Call = { url: string; init: RequestInit };
let calls: Call[];
let respond: (url: string, init: RequestInit) => Promise<Response>;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

beforeEach(() => {
  calls = [];
  respond = async () => json({});
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return respond(url, init);
  });
});
afterEach(() => vi.unstubAllGlobals());

const BASE = "https://abc.yomi.direct:8443";
const tokens = { device: () => "DEV", session: () => "SES" };
const rejected = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as ApiError) as Promise<ApiError>;
const header = (c: Call, name: string) => new Headers(c.init.headers).get(name);

describe("request", () => {
  it("maps an error body to ApiError", async () => {
    respond = async () => json({ error: "x", code: "wrong_pin" }, 403);
    const e = await rejected(request(BASE, "/a", {}));
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe("wrong_pin");
    expect(e.status).toBe(403);
    expect(isUnauthorized(e)).toBe(false);
  });

  it("falls back to internal_error and flags 401", async () => {
    respond = async () => new Response("oops", { status: 401 });
    const e = await rejected(request(BASE, "/a", {}));
    expect(e.code).toBe("internal_error");
    expect(isUnauthorized(e)).toBe(true);
  });

  it("parses Retry-After", async () => {
    respond = async () => json({ error: "x", code: "rate_limited" }, 429, { "Retry-After": "30" });
    const e = await rejected(request(BASE, "/a", {}));
    expect(e.retryAfterS).toBe(30);
  });

  it("returns undefined for 204", async () => {
    respond = async () => new Response(null, { status: 204 });
    expect(await request(BASE, "/a", { method: "DELETE" })).toBeUndefined();
  });

  it("sends bearer token and JSON body", async () => {
    await request(BASE, "/a", { method: "POST", body: { x: 1 }, token: "T" });
    expect(header(calls[0], "Authorization")).toBe("Bearer T");
    expect(header(calls[0], "Content-Type")).toBe("application/json");
    expect(calls[0].init.body).toBe('{"x":1}');
  });

  it("sends JSON content type and same-origin credentials on every non-GET request", async () => {
    await request(BASE, "/api/v1/favorites/3", { method: "DELETE" });
    await request(BASE, "/api/v1/play/keepalive", { method: "POST" });
    for (const c of calls) {
      expect(header(c, "Content-Type")).toBe("application/json");
      expect(c.init.credentials).toBe("same-origin");
    }
    expect(calls[0].init.body).toBeUndefined();
  });

  it("sends no content type on GET", async () => {
    await request(BASE, "/a");
    expect(header(calls[0], "Content-Type")).toBeNull();
    expect(calls[0].init.credentials).toBe("same-origin");
  });

  it("turns a fetch rejection into NetworkError", async () => {
    respond = async () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(request(BASE, "/a", {})).rejects.toBeInstanceOf(NetworkError);
  });

  it("turns a timeout into NetworkError", async () => {
    respond = (_u, init) =>
      new Promise((_res, rej) => {
        init.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      });
    const e = await rejected(request(BASE, "/a", { timeoutMs: 20 }));
    expect(e).toBeInstanceOf(NetworkError);
    expect((e as unknown as NetworkError).aborted).toBe(false);
  });

  it("marks a caller abort as aborted", async () => {
    // like real fetch: an already-aborted signal rejects at once
    respond = (_u, init) =>
      new Promise((_res, rej) => {
        const abort = () => rej(new DOMException("aborted", "AbortError"));
        if (init.signal!.aborted) abort();
        else init.signal!.addEventListener("abort", abort);
      });
    const ctrl = new AbortController();
    const p = rejected(request(BASE, "/a", { signal: ctrl.signal }));
    ctrl.abort();
    const e = (await p) as unknown as NetworkError;
    expect(e).toBeInstanceOf(NetworkError);
    expect(e.aborted).toBe(true);

    const pre = new AbortController();
    pre.abort();
    const e2 = (await rejected(request(BASE, "/a", { signal: pre.signal }))) as unknown as NetworkError;
    expect(e2.aborted).toBe(true);
  });

  it("a plain network failure is not aborted", async () => {
    respond = async () => {
      throw new TypeError("Failed to fetch");
    };
    const e = (await rejected(request(BASE, "/a", {}))) as unknown as NetworkError;
    expect(e.aborted).toBe(false);
  });
});

describe("tv api", () => {
  it("selectProfile uses the device token and pin body", async () => {
    respond = async () => json({ sessionToken: "S" });
    const api = createTvApi(BASE + "/", tokens);
    expect(await api.selectProfile(3, "1234")).toEqual({ sessionToken: "S" });
    expect(calls[0].url).toBe(`${BASE}/api/v1/profiles/3/select`);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toBe('{"pin":"1234"}');
    expect(header(calls[0], "Authorization")).toBe("Bearer DEV");
  });

  it("sends the client version on the server-info call", async () => {
    const api = createTvApi(BASE, tokens, "tv/1.2.3");
    await api.server();
    await api.home();
    await api.selectProfile(1);
    expect(calls).toHaveLength(3);
    expect(calls[0].url).toBe(`${BASE}/api/v1/server?client=tv%2F1.2.3`);
    expect(calls[1].url).toBe(`${BASE}/api/v1/home`);
    for (const c of calls) expect(header(c, "X-Yomi-Client")).toBeNull();
  });

  it("sends no client query without a client (the web app)", async () => {
    await createTvApi(BASE, tokens).server();
    expect(calls[0].url).toBe(`${BASE}/api/v1/server`);
  });

  it("home uses the session token", async () => {
    const api = createTvApi(BASE, tokens);
    await api.home();
    expect(calls[0].url).toBe(`${BASE}/api/v1/home`);
    expect(header(calls[0], "Authorization")).toBe("Bearer SES");
  });

  it("items builds the list query with the session token", async () => {
    respond = async () => json({ total: 0, items: [] });
    const api = createTvApi(BASE, tokens);
    await api.items({ kind: "movie", filter: "unwatched", sort: "title", offset: 60, limit: 60 });
    expect(calls[0].url).toBe(`${BASE}/api/v1/items?kind=movie&filter=unwatched&sort=title&offset=60&limit=60`);
    expect(header(calls[0], "Authorization")).toBe("Bearer SES");
  });

  it("items rejects with an aborted NetworkError when the signal fires", async () => {
    respond = (_u, init) =>
      new Promise((_res, rej) => {
        init.signal!.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      });
    const api = createTvApi(BASE, tokens);
    const ctrl = new AbortController();
    const p = rejected(api.items({ kind: "series", filter: "all", sort: "recent", offset: 0, limit: 60 }, ctrl.signal));
    ctrl.abort();
    const e = (await p) as unknown as NetworkError;
    expect(e).toBeInstanceOf(NetworkError);
    expect(e.aborted).toBe(true);
  });

  it("search encodes the query", async () => {
    respond = async () => json({ items: [] });
    const api = createTvApi(BASE, tokens);
    await api.search("the odyssey");
    expect(calls[0].url).toBe(`${BASE}/api/v1/search?q=the%20odyssey`);
    expect(header(calls[0], "Authorization")).toBe("Bearer SES");
  });

  it("favorites lists, adds and removes", async () => {
    const api = createTvApi(BASE, tokens);
    respond = async () => json({ items: [] });
    expect(await api.favorites()).toEqual({ items: [] });
    expect(calls[0].url).toBe(`${BASE}/api/v1/favorites`);
    respond = async () => new Response(null, { status: 204 });
    await expect(api.addFavorite(7)).resolves.toBeUndefined();
    await expect(api.removeFavorite(7)).resolves.toBeUndefined();
    expect(calls[1].url).toBe(`${BASE}/api/v1/favorites/7`);
    expect(calls[1].init.method).toBe("PUT");
    expect(calls[2].url).toBe(`${BASE}/api/v1/favorites/7`);
    expect(calls[2].init.method).toBe("DELETE");
    expect(header(calls[2], "Authorization")).toBe("Bearer SES");
  });

  it("play sends null for automatic audio", async () => {
    const api = createTvApi(BASE, tokens);
    await api.play({ itemId: 7, startSeconds: 0, audioIndex: null, subtitleIndex: null });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      itemId: 7,
      startSeconds: 0,
      audioIndex: null,
      subtitleIndex: null,
    });
    expect(calls[0].url).toBe(`${BASE}/api/v1/play`);
  });

  it("session routes hit the right paths", async () => {
    const api = createTvApi(BASE, tokens);
    await api.putProgress(5, 12.5, 100, "s1");
    await api.playFailed("s1", "audio");
    await api.keepalive("s1");
    await api.stopPlay("s1");
    await api.item(9);
    expect(calls.map((c) => `${c.init.method ?? "GET"} ${c.url.slice(BASE.length)}`)).toEqual([
      "PUT /api/v1/progress/5",
      "POST /api/v1/play/s1/failed",
      "POST /api/v1/play/s1/keepalive",
      "DELETE /api/v1/play/s1",
      "GET /api/v1/items/9",
    ]);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ positionS: 12.5, durationS: 100, sessionId: "s1" });
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ stage: "audio" });
  });

  it("pairing routes need no token", async () => {
    const api = createTvApi(BASE, tokens);
    await api.requestCode("Living room", "h".repeat(43));
    await api.exchange("ABCDEF", "Living room", "s".repeat(43));
    expect(calls[0].url).toBe(`${BASE}/api/v1/devices/request`);
    expect(calls[1].url).toBe(`${BASE}/api/v1/devices/exchange`);
    expect(header(calls[0], "Authorization")).toBeNull();
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ deviceName: "Living room", secretHash: "h".repeat(43) });
    expect(JSON.parse(calls[1].init.body as string)).toEqual({
      code: "ABCDEF",
      deviceName: "Living room",
      secret: "s".repeat(43),
    });
  });

  it("absolute prefixes the base once", () => {
    const p = "/api/v1/stream/t/s/index.m3u8";
    expect(createTvApi(BASE, tokens).absolute(p)).toBe(BASE + p);
    expect(createTvApi(BASE + "/", tokens).absolute(p)).toBe(BASE + p);
  });
});

describe("imageUrl", () => {
  const api = createTvApi(BASE, tokens);
  it("adds the width", () => {
    expect(imageUrl(api, "/api/v1/images/k1", 960)).toBe(`${BASE}/api/v1/images/k1?w=960`);
  });
  it("returns null for an empty path", () => {
    expect(imageUrl(api, "", 960)).toBeNull();
  });
});

describe("connect api", () => {
  it("starts and polls pairing", async () => {
    respond = async (url) =>
      url.endsWith("/v1/pair")
        ? json({ code: "ABC123", pollToken: "pt", expiresAt: "2026-01-01T00:00:00Z" })
        : json({ serverURL: "" });
    const api = createConnectApi("https://connect.yomi.watch/");
    expect((await api.startPairing("h".repeat(43))).pollToken).toBe("pt");
    expect(calls[0].url).toBe("https://connect.yomi.watch/v1/pair");
    expect(calls[0].init.method).toBe("POST");
    expect(header(calls[0], "Content-Type")).toBe("application/json");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ secretHash: "h".repeat(43) });
    expect(await api.pollPairing("a b")).toEqual({ serverURL: "" });
    expect(calls[1].url).toBe("https://connect.yomi.watch/v1/pair/a%20b");
  });
});
