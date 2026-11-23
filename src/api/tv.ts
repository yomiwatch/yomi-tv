import { joinUrl, request } from "./http";
import type { Capabilities, Detail, Home, PlayRequest, PlayResponse, ServerInfo } from "./types";

export interface TokenSource {
  device: () => string | null;
  session: () => string | null;
}

export function createTvApi(baseUrl: string, tokens: TokenSource) {
  const base = baseUrl.replace(/\/+$/, "");
  const asDevice = () => tokens.device();
  const asSession = () => tokens.session();

  return {
    requestCode: (deviceName: string) =>
      request<{ code: string; expiresAt: string }>(base, "/api/v1/devices/request", {
        method: "POST",
        body: { deviceName },
      }),
    exchange: (code: string, deviceName: string) =>
      request<{ deviceToken: string }>(base, "/api/v1/devices/exchange", {
        method: "POST",
        body: { code, deviceName },
      }),
    server: () => request<ServerInfo>(base, "/api/v1/server", { token: asDevice() }),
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
