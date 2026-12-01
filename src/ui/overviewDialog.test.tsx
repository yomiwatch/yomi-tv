import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "../i18n";
import { onKey } from "../platform";
import { OverviewDialog, SCROLL_STEP } from "./OverviewDialog";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));

/** jsdom has no layout: give the text box a size. */
function size(scrollHeight: number, clientHeight: number) {
  const h = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(scrollHeight);
  const c = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(clientHeight);
  return () => {
    h.mockRestore();
    c.mockRestore();
  };
}

afterEach(cleanup);

function mount() {
  const onClose = vi.fn();
  render(() => <OverviewDialog title="Arrival" text="A long synopsis" onClose={onClose} />);
  return { onClose, text: screen.getByTestId("overview-text") };
}

describe("OverviewDialog", () => {
  it("shows the title, the full text and Close; OK and Back close it", () => {
    const { onClose } = mount();
    expect(screen.getByText("Arrival")).toBeTruthy();
    expect(screen.getByText("A long synopsis")).toBeTruthy();
    expect(screen.getByText(t("common.close"))).toBeTruthy();
    press("Enter");
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("text that fits has no scroll bar", () => {
    const restore = size(300, 580);
    try {
      mount();
      expect(screen.queryByTestId("overview-bar")).toBeNull();
    } finally {
      restore();
    }
  });

  it("long text scrolls with Up/Down within its bounds, and the bar follows", () => {
    const restore = size(1000, 500);
    try {
      const { text } = mount();
      const thumb = () => (screen.getByTestId("overview-bar").firstElementChild as HTMLElement).style;
      expect(thumb().height).toBe("50%");
      expect(thumb().top).toBe("0%");
      press("ArrowDown");
      expect(text.scrollTop).toBe(SCROLL_STEP);
      expect(thumb().top).toBe(`${(SCROLL_STEP / 1000) * 100}%`);
      for (let i = 0; i < 10; i++) press("ArrowDown");
      expect(text.scrollTop).toBe(500); // the end: 1000 - 500
      press("ArrowUp");
      expect(text.scrollTop).toBe(500 - SCROLL_STEP);
      for (let i = 0; i < 10; i++) press("ArrowUp");
      expect(text.scrollTop).toBe(0);
    } finally {
      restore();
    }
  });

  it("takes the keys: the screen below sees none while it is open", () => {
    const screenKeys = vi.fn();
    const off = onKey(screenKeys);
    mount();
    press("ArrowDown");
    press("Escape");
    expect(screenKeys).not.toHaveBeenCalled();
    off();
  });
});
