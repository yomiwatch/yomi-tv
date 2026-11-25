import { request } from "./http";
import type { PairPoll, PairStart } from "./types";

export function createConnectApi(baseUrl: string) {
  return {
    /** `secretHash` binds the code to this TV; the server checks the secret on exchange. */
    startPairing: (secretHash: string) =>
      request<PairStart>(baseUrl, "/v1/pair", { method: "POST", body: { secretHash } }),
    /** An empty serverURL means the code has not been claimed yet. */
    pollPairing: (pollToken: string) =>
      request<PairPoll>(baseUrl, `/v1/pair/${encodeURIComponent(pollToken)}`),
  };
}

export type ConnectApi = ReturnType<typeof createConnectApi>;
