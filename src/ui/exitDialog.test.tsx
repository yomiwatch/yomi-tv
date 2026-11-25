import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { onKey } from "../platform";
import { ExitDialog } from "./ExitDialog";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const focused = (label: string) => screen.getByText(t(label)).classList.contains("btn--focused");

afterEach(cleanup);

function mount() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(() => <ExitDialog onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel };
}

describe("ExitDialog", () => {
  it("asks the question with Cancel focused; OK there cancels", () => {
    const { onConfirm, onCancel } = mount();
    expect(screen.getByText(t("exit.question"))).toBeTruthy();
    expect(focused("exit.cancel")).toBe(true);
    expect(focused("exit.confirm")).toBe(false);
    press("Enter");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Right then OK exits; Left goes back to Cancel", () => {
    const { onConfirm } = mount();
    press("ArrowRight");
    expect(focused("exit.confirm")).toBe(true);
    press("ArrowLeft");
    expect(focused("exit.cancel")).toBe(true);
    press("ArrowRight");
    press("Enter");
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("Back cancels", () => {
    const { onCancel, onConfirm } = mount();
    press("Escape");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the keys from the screen below while open, and releases them when closed", () => {
    const below = vi.fn();
    const off = onKey(below);
    mount();
    press("Escape");
    press("ArrowDown");
    press("Enter");
    expect(below).not.toHaveBeenCalled();
    cleanup();
    press("Enter");
    expect(below).toHaveBeenCalledTimes(1);
    off();
  });
});
