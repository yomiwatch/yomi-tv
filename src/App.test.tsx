import { cleanup, render, screen } from "@solidjs/testing-library";
import { createSignal, Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot } from "./nav/solid";
import { NetworkError } from "./api/errors";
import type { TvApi } from "./api/tv";
import { App } from "./App";
import { errorText, t } from "./i18n";
import type { KeyValueStore, Platform } from "./platform";

function deps(stored: Record<string, string>, server: () => Promise<unknown>) {
  const data = new Map(Object.entries(stored));
  const storage: KeyValueStore = {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
  const platform: Platform = { name: "desktop", mapKey: () => null, exit: vi.fn(), deviceName: () => "Browser", storage };
  const api = { server: vi.fn(server), putCapabilities: vi.fn(async () => undefined) };
  return {
    platform,
    api,
    makeApi: () => api as unknown as TvApi,
    detectCaps: async () => ({ video: [], audio: [], hdr10: false, hlg: false, dolbyVision: false, maxWidth: 1920 }),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(cleanup);

describe("App", () => {
  it("shows the pairing placeholder without a stored pairing", async () => {
    // the real Pairing screen asks Connect for a code; keep that request pending, off the network
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const d = deps({}, async () => ({}));
    render(() => <App deps={d} />);
    await flush();
    expect(screen.getByTestId("screen-pairing")).toBeTruthy();
  });

  it("unmounts the old screen before mounting the next one (same focus ids do not collide)", () => {
    const [s, setS] = createSignal({ n: 1 });
    render(() => (
      <FocusRoot>
        <FocusNode id="app" kind="column" index={0}>
          <Show when={s()} keyed>
            {(v) => (
              <FocusNode id="error/retry" kind="leaf" index={0}>
                <span>{`screen ${v.n}`}</span>
              </FocusNode>
            )}
          </Show>
        </FocusNode>
      </FocusRoot>
    ));
    expect(() => setS({ n: 2 })).not.toThrow();
    expect(screen.getByText("screen 2")).toBeTruthy();
  });

  it("shows the error screen when the server is unreachable and retries", async () => {
    const d = deps({ serverUrl: "https://s.example.nl", deviceToken: "t" }, async () => {
      throw new NetworkError();
    });
    render(() => <App deps={d} />);
    await flush();
    expect(screen.getByText(errorText("network"))).toBeTruthy();
    d.api.server.mockResolvedValueOnce({ name: "S", version: "1", profiles: [] });
    screen.getByText(t("common.tryAgain"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();
    expect(d.api.server).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("screen-profiles")).toBeTruthy();
  });
});
