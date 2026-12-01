import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorText, t } from "../i18n";
import { FocusRoot } from "../nav/solid";
import { ErrorScreen } from "./ErrorScreen";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));

afterEach(cleanup);

function mount() {
  const onRetry = vi.fn();
  const onBack = vi.fn();
  render(() => (
    <FocusRoot>
      <ErrorScreen code="network" onRetry={onRetry} onBack={onBack} />
    </FocusRoot>
  ));
  return { onRetry, onBack };
}

describe("ErrorScreen", () => {
  it("shows the translated error and focuses Try again", () => {
    const { onRetry } = mount();
    expect(screen.getByText(errorText("network"))).toBeTruthy();
    const retry = screen.getByText(t("common.tryAgain"));
    expect(retry.classList.contains("btn--focused")).toBe(true);
    expect(screen.getByText(t("common.back")).classList.contains("btn--focused")).toBe(false);
    press("Enter");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("a network error retries when the connection is back, once per event", () => {
    const { onRetry } = mount();
    window.dispatchEvent(new Event("online"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    cleanup();
    window.dispatchEvent(new Event("online"));
    expect(onRetry).toHaveBeenCalledTimes(1); // unmounted: no listener left
  });

  it("other errors do not retry on online", () => {
    const onRetry = vi.fn();
    render(() => (
      <FocusRoot>
        <ErrorScreen code="server_error" onRetry={onRetry} onBack={() => {}} />
      </FocusRoot>
    ));
    window.dispatchEvent(new Event("online"));
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("shows the detail line only when given", () => {
    render(() => (
      <FocusRoot>
        <ErrorScreen code="network" detail="https://media.example.nl" onRetry={() => {}} onBack={() => {}} />
      </FocusRoot>
    ));
    expect(screen.getByText("https://media.example.nl")).toBeTruthy();
    cleanup();
    mount();
    expect(screen.queryByTestId("error-detail")).toBeNull();
  });

  it("goes back with the Back button and the back key", () => {
    const { onRetry, onBack } = mount();
    press("ArrowRight");
    expect(screen.getByText(t("common.back")).classList.contains("btn--focused")).toBe(true);
    press("Enter");
    expect(onBack).toHaveBeenCalledTimes(1);
    press("Escape");
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("without onRetry shows only Back, focused", () => {
    const onBack = vi.fn();
    render(() => (
      <FocusRoot>
        <ErrorScreen code="item_not_found" onBack={onBack} />
      </FocusRoot>
    ));
    expect(screen.getByText(errorText("item_not_found"))).toBeTruthy();
    expect(screen.queryByText(t("common.tryAgain"))).toBeNull();
    expect(screen.getByText(t("common.back")).classList.contains("btn--focused")).toBe(true);
    press("Enter");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
