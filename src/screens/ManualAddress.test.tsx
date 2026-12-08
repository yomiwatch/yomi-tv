import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "@yomiwatch/sdk/api/errors";
import { t } from "../i18n";
import { FocusNode, FocusRoot } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import { ManualAddress } from "./ManualAddress";

// crypto.subtle resolves outside the microtask queue, which fake timers do not wait for; hash in plain TS here.
vi.mock("@yomiwatch/sdk/pairing/secret", async (importOriginal) => {
  const m = await importOriginal<typeof import("@yomiwatch/sdk/pairing/secret")>();
  return {
    ...m,
    newPairingSecret: async () => {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const secret = m.base64url(bytes);
      return { secret, secretHash: m.base64url(m.sha256(new TextEncoder().encode(secret))) };
    },
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mount(opts: { requestCode?: () => Promise<{ code: string; expiresAt: string }>; exchange?: () => Promise<{ deviceToken: string }> } = {}) {
  const app = {
    savePairing: vi.fn(),
    start: vi.fn(async () => undefined),
    go: vi.fn(),
    back: vi.fn(),
  } as unknown as AppState;
  const tv = {
    requestCode: vi.fn(opts.requestCode ?? (async () => ({ code: "ABC123", expiresAt: new Date(Date.now() + 600_000).toISOString() }))),
    exchange: vi.fn(opts.exchange ?? (async () => ({ deviceToken: "tok" }))),
  };
  const makeTvApi = vi.fn((_url: string) => tv as never);
  render(() => (
    <FocusRoot>
      <AppContext.Provider value={app}>
        <FocusNode id="app" kind="column" index={0}>
          <ManualAddress makeTvApi={makeTvApi} />
        </FocusNode>
      </AppContext.Provider>
    </FocusRoot>
  ));
  return { app, tv, makeTvApi };
}

const press = (...keys: string[]) => keys.forEach((k) => fireEvent.click(screen.getByTestId(`key-${k}`)));
const field = () => screen.getByTestId("manual-field").textContent;
const status = () => screen.getByTestId("manual-status").textContent;
const clickButton = (name: string) => fireEvent.click(screen.getByText(name));

describe("ManualAddress", () => {
  it("types into the field, with multi-character keys and delete", () => {
    mount();
    press("https://", "m", "x", ".com");
    expect(field()).toBe("https://mx.com");
    press("⌫");
    expect(field()).toBe("https://mx.co");
    press(".nl");
    expect(field()).toBe("https://mx.co.nl");
  });

  it("moves the cursor with the arrow keys: typing and delete work at the cursor", () => {
    mount();
    press("m", "x", ".nl");
    press("←", "←", "←"); // m x | . n l
    press("y");
    expect(field()).toBe("mxy.nl");
    press("⌫", "⌫");
    expect(field()).toBe("m.nl");
    press("⌫", "⌫"); // at the start: nothing more to delete
    expect(field()).toBe(".nl");
    press("←"); // stays at the start
    press("a");
    expect(field()).toBe("a.nl");
    press("→", "→", "→", "→"); // stops at the end
    press("x");
    expect(field()).toBe("a.nlx");
  });

  it("shows a red message for an invalid address and does not connect", () => {
    const { makeTvApi } = mount();
    press("m", "x");
    clickButton(t("manual.connect"));
    expect(status()).toBe(t("manual.invalid"));
    expect(screen.getByTestId("manual-status").style.color).toBe("rgb(240, 138, 138)");
    expect(makeTvApi).not.toHaveBeenCalled();
  });

  it("connects, shows the code boxes and the instruction", async () => {
    vi.useFakeTimers();
    const { makeTvApi, tv } = mount();
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    expect(status()).toBe(t("manual.connecting", { address: "https://mx.nl" }));
    await vi.advanceTimersByTimeAsync(10);
    expect(makeTvApi).toHaveBeenCalledWith("https://mx.nl");
    expect(tv.requestCode).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("code-box").map((b) => b.textContent).join("")).toBe("ABC123");
    expect(status()).toBe(t("manual.enterCode"));
    expect(screen.queryByTestId("manual-field")).toBeNull();
  });

  it("stores the pairing once approved", async () => {
    vi.useFakeTimers();
    const { app } = mount();
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    await vi.advanceTimersByTimeAsync(7100);
    expect(app.savePairing).toHaveBeenCalledWith("https://mx.nl", "tok");
    expect(app.start).toHaveBeenCalled();
  });

  it("says the address is unreachable on a network error", async () => {
    vi.useFakeTimers();
    mount({ requestCode: async () => Promise.reject(new NetworkError()) });
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    await vi.advanceTimersByTimeAsync(10);
    expect(status()).toBe(t("manual.unreachable", { address: "https://mx.nl" }));
    expect(screen.getByTestId("manual-status").style.color).toBe("rgb(240, 138, 138)");
  });

  it("shows the server's error code text for other failures", async () => {
    vi.useFakeTimers();
    mount({ requestCode: async () => Promise.reject(new ApiError(500, "internal_error", "x")) });
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    await vi.advanceTimersByTimeAsync(10);
    expect(status()).toBe(t("errors.internal_error"));
  });

  it("Back returns to pairing and stops polling", async () => {
    vi.useFakeTimers();
    const { app, tv } = mount();
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    await vi.advanceTimersByTimeAsync(10);
    clickButton(t("common.back"));
    expect(app.back).toHaveBeenCalled();
    cleanup();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(tv.exchange).not.toHaveBeenCalled();
  });

  it("keeps the column when moving down the keyboard", async () => {
    mount();
    await Promise.resolve();
    await Promise.resolve();
    const focused = () => document.querySelector(".kbd__key--focused")?.getAttribute("data-testid");
    expect(focused()).toBe("key-a");
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(focused()).toBe("key-k");
  });
});

describe("ManualAddress while waiting", () => {
  const focusedBtn = () => document.querySelector(".btn--focused")?.textContent;
  async function toWaiting() {
    vi.useFakeTimers();
    const m = mount();
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    await vi.advanceTimersByTimeAsync(10);
    return m;
  }

  it("moves focus to Back, hides Connect, and arrows/ok work", async () => {
    const { app, tv } = await toWaiting();
    expect(screen.queryByText(t("manual.connect"))).toBeNull();
    expect(focusedBtn()).toBe(t("common.back"));
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(focusedBtn()).toBe(t("common.back"));
    fireEvent.keyDown(window, { key: "Enter" });
    expect(app.back).toHaveBeenCalled();
    expect(tv.requestCode).toHaveBeenCalledTimes(1);
  });

  it("ignores typing while connecting", async () => {
    vi.useFakeTimers();
    let resolve!: (v: { code: string; expiresAt: string }) => void;
    mount({ requestCode: () => new Promise((r) => (resolve = r)) });
    press("https://", "m", "x", ".nl");
    clickButton(t("manual.connect"));
    press("a");
    expect(field()).toBe("https://mx.nl");
    expect(status()).toBe(t("manual.connecting", { address: "https://mx.nl" }));
    await vi.advanceTimersByTimeAsync(0); // the pairing secret is made before the code is requested
    resolve({ code: "ABC123", expiresAt: new Date(Date.now() + 600_000).toISOString() });
    await vi.advanceTimersByTimeAsync(10);
    expect(status()).toBe(t("manual.enterCode"));
  });
});
