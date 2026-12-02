import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import type { Profile, ServerInfo } from "@yomiwatch/sdk/api/types";
import { errorText, t } from "../i18n";
import { FocusRoot } from "../nav/solid";
import { AppContext, type AppState, type Screen } from "../state/app";
import { Pin } from "./Pin";
import { initial, profileColor, Profiles } from "./Profiles";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

const jesse: Profile = { id: 1, name: "Jesse", color: "amber", hasPin: false };
const daan: Profile = { id: 3, name: "Daan", color: "blue", hasPin: true };
const sanne: Profile = { id: 2, name: "Sanne", color: "green", hasPin: false };

function fakeApp(
  selectProfile: (id: number, pin?: string) => Promise<{ sessionToken: string }> = async () => ({ sessionToken: "s" }),
  notice: ServerInfo["notice"] = null,
) {
  const select = vi.fn(selectProfile);
  const go = vi.fn<(s: Screen) => void>();
  const back = vi.fn();
  const setSession = vi.fn();
  const handleError = vi.fn();
  const app = {
    api: () => ({ selectProfile: select }),
    server: () => ({ name: "Living room", version: "1", profiles: [jesse, sanne, daan], notice }),
    go,
    back,
    replace: vi.fn(),
    setSession,
    handleError,
  } as unknown as AppState;
  return { app, selectProfile: select, go, back, setSession, handleError };
}

function mount(ui: () => unknown, app: AppState) {
  render(() => (
    <AppContext.Provider value={app}>
      <FocusRoot>{ui() as never}</FocusRoot>
    </AppContext.Provider>
  ));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("helpers", () => {
  it("initial takes the first grapheme upper-cased", () => {
    expect(initial("élise")).toBe("É");
    expect(initial("daan")).toBe("D");
  });
  it("profileColor maps keys and falls back to amber", () => {
    expect(profileColor("green")).toBe("#7CC8B8");
    expect(profileColor("sand")).toBe("#D8C8A4");
    expect(profileColor("nope")).toBe("#F2B544");
  });
});

describe("Profiles", () => {
  it("shows the mark alone top left, named Yomi", () => {
    mount(() => <Profiles />, fakeApp().app);
    const mark = screen.getByRole("img", { name: "Yomi" }) as HTMLImageElement;
    expect(mark.getAttribute("src")).toMatch(/yomi-mark\.svg/);
    expect(mark.style.width).toBe("56px");
    expect(screen.queryByText("Yomi")).toBeNull();
  });

  it("shows the profiles, the server line and the TMDB line, no Add tile", async () => {
    const { app } = fakeApp();
    mount(() => <Profiles />, app);
    await flush();
    for (const n of ["Jesse", "Sanne", "Daan"]) expect(screen.getByText(n)).toBeTruthy();
    expect(screen.queryByText(/add/i)).toBeNull();
    expect(screen.getByText(t("profiles.connected", { server: "Living room" }))).toBeTruthy();
    expect(screen.getByText(t("tmdb.attribution"))).toBeTruthy();
  });

  it("OK on a profile without PIN selects it and goes home", async () => {
    const f = fakeApp();
    mount(() => <Profiles />, f.app);
    await flush();
    press("Enter");
    await flush();
    expect(f.selectProfile).toHaveBeenCalledWith(1);
    expect(f.setSession).toHaveBeenCalledWith(jesse, "s");
    expect(f.go).toHaveBeenCalledWith({ name: "home" });
  });

  it("OK on a PIN profile opens the pin screen", async () => {
    const f = fakeApp();
    mount(() => <Profiles />, f.app);
    await flush();
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    expect(f.go).toHaveBeenCalledWith({ name: "pin", profile: daan });
    expect(f.selectProfile).not.toHaveBeenCalled();
  });

  it("routes a failed select to handleError", async () => {
    const err = new ApiError(500, "internal_error");
    const f = fakeApp(async () => Promise.reject(err));
    mount(() => <Profiles />, f.app);
    await flush();
    press("Enter");
    await flush();
    expect(f.handleError).toHaveBeenCalled();
    expect(f.handleError.mock.calls[0][0]).toBe(err);
  });

  it("retries a failed select by going back to the existing profiles entry, not stacking a second one", async () => {
    const f = fakeApp(async () => Promise.reject(new ApiError(500, "internal_error")));
    mount(() => <Profiles />, f.app);
    await flush();
    press("Enter");
    await flush();
    (f.handleError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(f.go).toHaveBeenCalledWith({ name: "profiles" });
    expect(f.app.replace).not.toHaveBeenCalled();
  });
});

describe("Pin", () => {
  const type = (...d: string[]) => d.forEach(press);
  const filled = () => document.querySelectorAll(".pin__dot--filled").length;

  it("submits the 4th digit to selectProfile(id, pin) and goes home", async () => {
    const f = fakeApp();
    mount(() => <Pin profile={daan} />, f.app);
    await flush();
    expect(screen.getByText(t("pin.title", { name: "Daan" }))).toBeTruthy();
    type("1", "2", "3");
    expect(filled()).toBe(3);
    expect(f.selectProfile).not.toHaveBeenCalled();
    type("4");
    await flush();
    expect(f.selectProfile).toHaveBeenCalledWith(3, "1234");
    expect(f.setSession).toHaveBeenCalledWith(daan, "s");
    expect(f.go).toHaveBeenCalledWith({ name: "home" });
  });

  it("types with the on-screen pad too", async () => {
    const f = fakeApp();
    mount(() => <Pin profile={daan} />, f.app);
    await flush();
    press("Enter"); // focus starts on 1
    expect(filled()).toBe(1);
    press("ArrowRight");
    press("Enter");
    expect(filled()).toBe(2);
  });

  it("wrong_pin clears the dots and shows the message", async () => {
    const f = fakeApp(async () => Promise.reject(new ApiError(403, "wrong_pin")));
    mount(() => <Pin profile={daan} />, f.app);
    await flush();
    type("0", "0", "0", "0");
    await flush();
    expect(filled()).toBe(0);
    expect(screen.getByText(errorText("wrong_pin"))).toBeTruthy();
    expect(document.querySelector(".pin__dots--shake")).not.toBeNull();
    expect(f.handleError).not.toHaveBeenCalled();
  });

  it("too_many_pin_attempts locks input for 60 s", async () => {
    vi.useFakeTimers();
    const f = fakeApp(async () => Promise.reject(new ApiError(429, "too_many_pin_attempts")));
    mount(() => <Pin profile={daan} />, f.app);
    await vi.advanceTimersByTimeAsync(0);
    type("1", "1", "1", "1");
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText(errorText("too_many_pin_attempts"))).toBeTruthy();
    type("1", "2");
    expect(filled()).toBe(0);
    await vi.advanceTimersByTimeAsync(59_000);
    type("1");
    expect(filled()).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(screen.queryByText(errorText("too_many_pin_attempts"))).toBeNull();
    type("1");
    expect(filled()).toBe(1);
  });

  it("back key goes back", async () => {
    const f = fakeApp();
    mount(() => <Pin profile={daan} />, f.app);
    await flush();
    press("Escape");
    expect(f.back).toHaveBeenCalled();
  });
});

describe("update notice", () => {
  it("shows the update notice on the profile screen", () => {
    const { app } = fakeApp(undefined, { kind: "server_too_old_soon", date: "2027-01-15" });
    mount(() => <Profiles />, app);
    const el = screen.getByTestId("update-notice");
    expect(el.textContent).toMatch(/^Yomi needs an update before .*2027.*\. Ask the owner\.$/);
  });

  it("shows nothing without a notice", () => {
    const { app } = fakeApp();
    mount(() => <Profiles />, app);
    expect(screen.queryByTestId("update-notice")).toBeNull();
  });
});
