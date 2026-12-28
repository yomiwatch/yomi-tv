import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onKey } from "../platform";
import { ContinueMenu } from "./ContinueMenu";

const press = (key: string, repeat = false) => window.dispatchEvent(new KeyboardEvent("keydown", { key, repeat }));
const release = (key: string) => window.dispatchEvent(new KeyboardEvent("keyup", { key }));

afterEach(cleanup);

function mount(heading = ["MobLand", "S1 · E5"]) {
  const props = { heading, onRemove: vi.fn(), onClose: vi.fn() };
  render(() => <ContinueMenu {...props} />);
  return props;
}

describe("ContinueMenu", () => {
  it("shows the heading and the one action, focused", () => {
    mount();
    expect(document.querySelector(".epmenu__title")!.textContent).toBe("MobLand, S1 · E5");
    const btn = screen.getByText("Remove from Continue watching").closest("button")!;
    expect(btn.classList.contains("btn--focused")).toBe(true);
    expect(document.querySelectorAll(".epmenu__buttons .btn")).toHaveLength(1);
  });

  it("a film: its title alone", () => {
    mount(["Dune"]);
    expect(document.querySelector(".epmenu__title")!.textContent).toBe("Dune");
  });

  it("ignores OK held from the opening press; after the release OK removes", () => {
    const p = mount();
    press("Enter", true);
    press("Enter");
    expect(p.onRemove).not.toHaveBeenCalled();
    release("Enter");
    press("Enter");
    expect(p.onRemove).toHaveBeenCalledTimes(1);
  });

  it("Back closes it", () => {
    const p = mount();
    press("Escape");
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onRemove).not.toHaveBeenCalled();
  });

  it("keys do not reach the screen below", () => {
    const below = vi.fn();
    const stop = onKey(below);
    mount();
    release("Enter");
    press("ArrowDown");
    press("Enter");
    expect(below).not.toHaveBeenCalled();
    stop();
  });
});
