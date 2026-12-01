import { joinUrl, request as rawRequest, type RequestOptions } from "./http";
import type {
  Capabilities,
  Detail,
  Home,
  Item,
  ListQuery,
  ListResult,
  PlayRequest,
  PlayResponse,
  ServerInfo,
} from "./types";

/** The app's version, injected from package.json by Vite `define` (vite.config.ts); "dev" where it is not defined. */
declare const __APP_VERSION__: string;
const CLIENT = `tv/${typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev"}`;

/** Every request of the TV client says which app version sends it; the web client never does. */
function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  return rawRequest<T>(base, path, { ...opts, headers: { ...opts.headers, "X-Yomi-Client": CLIENT } });
}

export interface TokenSource {
  device: () => string | null;
  session: () => string | null;
}

export function createTvApi(baseUrl: string, tokens: TokenSource) {
  const base = baseUrl.replace(/\/+$/, "");
  const asDevice = () => tokens.device();
  const asSession = () => tokens.session();

  return {
    /** `secretHash` binds the code to this TV; see pairing/secret.ts. */
    requestCode: (deviceName: string, secretHash: string) =>
      request<{ code: string; expiresAt: string }>(base, "/api/v1/devices/request", {
        method: "POST",
        body: { deviceName, secretHash },
      }),
    /** `secret` is the value whose hash was sent with the code request. */
    exchange: (code: string, deviceName: string, secret: string, timeoutMs?: number) =>
      request<{ deviceToken: string }>(base, "/api/v1/devices/exchange", {
        method: "POST",
        body: { code, deviceName, secret },
        timeoutMs,
      }),
    server: (timeoutMs?: number) => request<ServerInfo>(base, "/api/v1/server", { token: asDevice(), timeoutMs }),
    selectProfile: (id: number, pin?: string) =>
      request<{ sessionToken: string }>(base, `/api/v1/profiles/${id}/select`, {
        method: "POST",
        body: pin === undefined ? {} : { pin },
        token: asDevice(),
      }),
    putCapabilities: (caps: Capabilities) =>
      request<void>(base, "/api/v1/capabilities", { method: "PUT", body: caps, token: asDevice() }),
    home: () => request<Home>(base, "/api/v1/home", { token: asSession() }),
    item: (id: number) => request<Detail>(base, `/api/v1/items/${id}`, { token: asSession() }),
    items: (q: ListQuery, signal?: AbortSignal) => {
      const params = new URLSearchParams({
        kind: q.kind,
        filter: q.filter,
        sort: q.sort,
        offset: String(q.offset),
        limit: String(q.limit),
      });
      return request<ListResult>(base, `/api/v1/items?${params}`, { token: asSession(), signal });
    },
    // encodeURIComponent, not URLSearchParams: a space must be %20, not "+"
    search: (q: string, signal?: AbortSignal) =>
      request<{ items: Item[] }>(base, `/api/v1/search?q=${encodeURIComponent(q)}`, {
        token: asSession(),
        signal,
      }),
    favorites: () => request<{ items: Item[] }>(base, "/api/v1/favorites", { token: asSession() }),
    addFavorite: (id: number) =>
      request<void>(base, `/api/v1/favorites/${id}`, { method: "PUT", token: asSession() }),
    removeFavorite: (id: number) =>
      request<void>(base, `/api/v1/favorites/${id}`, { method: "DELETE", token: asSession() }),
    putProgress: (itemId: number, positionS: number, durationS: number, sessionId?: string) =>
      request<void>(base, `/api/v1/progress/${itemId}`, {
        method: "PUT",
        body: sessionId ? { positionS, durationS, sessionId } : { positionS, durationS },
        token: asSession(),
      }),
    play: (req: PlayRequest) =>
      request<PlayResponse>(base, "/api/v1/play", { method: "POST", body: req, token: asSession() }),
    playFailed: (sessionId: string, stage?: "video" | "audio") =>
      request<unknown>(base, `/api/v1/play/${encodeURIComponent(sessionId)}/failed`, {
        method: "POST",
        body: stage ? { stage } : {},
        token: asSession(),
      }),
    keepalive: (sessionId: string) =>
      request<void>(base, `/api/v1/play/${encodeURIComponent(sessionId)}/keepalive`, {
        method: "POST",
        token: asSession(),
      }),
    stopPlay: (sessionId: string) =>
      request<void>(base, `/api/v1/play/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        token: asSession(),
      }),
    /** Prefix a server-relative URL (playlistUrl, images, subtitles) with the server base. */
    absolute: (path: string) => joinUrl(base, path),
  };
}

export type TvApi = ReturnType<typeof createTvApi>;
