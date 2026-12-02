import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import { t } from "../i18n";
import { FocusNode, FocusRoot } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import { CodeBoxes } from "../ui/CodeBoxes";
import { Pairing } from "./Pairing";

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

function mount(opts: { start?: () => Promise<{ code: string; pollToken: string; expiresAt: string }>; poll?: () => Promise<{ serverURL: string }>; exchange?: () => Promise<{ deviceToken: string }>; notice?: string }) {
  const app = {
    savePairing: vi.fn(),
    start: vi.fn(async () => undefined),
    go: vi.fn(),
    back: vi.fn(),
    notice: () => opts.notice ?? null,
  } as unknown as AppState;
  const connect = {
    startPairing: vi.fn(opts.start ?? (async () => ({ code: "K7P4QX", pollToken: "p", expiresAt: new Date(Date.now() + 540_000).toISOString() }))),
    pollPairing: vi.fn(opts.poll ?? (async () => ({ serverURL: "" }))),
  };
  const exchange = vi.fn(opts.exchange ?? (async () => ({ deviceToken: "tok" })));
  render(() => (
    <FocusRoot>
      <AppContext.Provider value={app}>
        <FocusNode id="app" kind="column" index={0}>
          <Pairing connect={connect} makeTvApi={() => ({ exchange }) as never} />
        </FocusNode>
      </AppContext.Provider>
    </FocusRoot>
  ));
  return { app, connect, exchange };
}

describe("CodeBoxes", () => {
  it("renders six boxes with the code and the extra gap after the third", () => {
    render(() => <CodeBoxes code="K7P4QX" />);
    const boxes = screen.getAllByTestId("code-box");
    expect(boxes.map((b) => b.textContent).join("")).toBe("K7P4QX");
    expect(boxes[2]!.style.marginRight).toBe("40px");
    expect(boxes[0]!.style.marginRight).toBe("0px");
  });
});

describe("Pairing screen", () => {
  it("shows the code, minutes left and the notice", async () => {
    vi.useFakeTimers();
    mount({ notice: "Unpaired" });
    await vi.advanceTimersByTimeAsync(10);
    expect(screen.getAllByTestId("code-box").map((b) => b.textContent).join("")).toBe("K7P4QX");
    expect(screen.getByTestId("pairing-status").textContent).toContain(t("pairing.validFor", { count: 9 }));
    expect(screen.getByTestId("pairing-notice").textContent).toBe("Unpaired");
    expect(screen.getByText(t("pairing.newCode")).classList.contains("btn--focused")).toBe(true);
  });

  it("shows the brand logo as an image named Yomi", () => {
    mount({});
    const logo = screen.getByRole("img", { name: "Yomi" }) as HTMLImageElement;
    expect(logo.getAttribute("src")).toMatch(/yomi-logo\.svg/);
    expect(logo.style.height).toBe("56px");
  });

  it("saves the pairing and starts the app once paired", async () => {
    vi.useFakeTimers();
    const { app } = mount({ poll: async () => ({ serverURL: "http://nas:8080" }) });
    await vi.advanceTimersByTimeAsync(2100);
    expect(app.savePairing).toHaveBeenCalledWith("http://nas:8080", "tok", undefined);
    expect(app.start).toHaveBeenCalled();
  });

  it("explains the router problem when the exchange cannot connect", async () => {
    vi.useFakeTimers();
    mount({
      poll: async () => ({ serverURL: "http://nas:8080" }),
      exchange: async () => {
        throw new NetworkError();
      },
    });
    await vi.advanceTimersByTimeAsync(2100);
    expect(screen.getByTestId("pairing-status").textContent).toBe(t("pairing.routerBlocked"));
    expect(screen.getByText(t("common.tryAgain"))).toBeTruthy();
    expect(screen.getByText(t("pairing.manual"))).toBeTruthy();
  });

  it("Try again on the router warning retries the exchange with the same code", async () => {
    vi.useFakeTimers();
    let fail = true;
    const { app, connect, exchange } = mount({
      poll: async () => ({ serverURL: "http://nas:8080" }),
      exchange: async () => {
        if (fail) throw new NetworkError();
        return { deviceToken: "tok" };
      },
    });
    await vi.advanceTimersByTimeAsync(2100);
    expect(screen.getByTestId("pairing-status").textContent).toBe(t("pairing.routerBlocked"));
    fail = false;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await vi.advanceTimersByTimeAsync(10);
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    expect(exchange).toHaveBeenCalledTimes(2);
    expect(exchange).toHaveBeenLastCalledWith("K7P4QX", expect.any(String), (exchange.mock.calls[0] as unknown[])[2], 15000);
    expect(app.savePairing).toHaveBeenCalledWith("http://nas:8080", "tok", undefined);
  });

  it("shows a QR code with the Connect URL while waiting", async () => {
    vi.useFakeTimers();
    mount({});
    await vi.advanceTimersByTimeAsync(10);
    expect(screen.getByRole("img", { name: t("pairing.qrLabel") }).getAttribute("data-text")).toBe("https://connect.yomi.watch/p/K7P4QX");
    expect(screen.getByRole("img", { name: t("pairing.qrLabel") }).getAttribute("aria-label")).toBe(t("pairing.qrLabel"));
    expect(screen.getByText(t("pairing.scanTitle"))).toBeTruthy();
    expect(screen.getByText(t("pairing.scanSub"))).toBeTruthy();
  });

  it("redraws the QR for a new code", async () => {
    vi.useFakeTimers();
    const { connect } = mount({});
    await vi.advanceTimersByTimeAsync(10);
    connect.startPairing.mockResolvedValueOnce({ code: "ABCD23", pollToken: "p", expiresAt: new Date(Date.now() + 540_000).toISOString() });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await vi.advanceTimersByTimeAsync(10);
    expect(screen.getByRole("img", { name: t("pairing.qrLabel") }).getAttribute("data-text")).toBe("https://connect.yomi.watch/p/ABCD23");
  });

  it("hides the QR when pairing fails", async () => {
    vi.useFakeTimers();
    mount({
      start: async () => {
        throw new NetworkError();
      },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(screen.queryByRole("img", { name: t("pairing.qrLabel") })).toBeNull();
    expect(screen.queryByText(t("pairing.scanTitle"))).toBeNull();
  });
});
