import { cleanup, render, screen } from "@solidjs/testing-library";
import type { Item } from "@yomiwatch/sdk/api/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Screensaver, SLIDE_MS, type ScreensaverProps } from "./Screensaver";

const api = { absolute: (p: string) => `http://srv${p}` };

function item(id: number, over: Partial<Item> = {}): Item {
  return {
    id,
    kind: "movie",
    title: `Title ${id}`,
    year: 2026,
    addedAt: 0,
    images: { poster: "", backdrop: `/b${id}`, logo: `/l${id}`, still: "" },
    favorite: false,
    ...over,
  };
}

function mount(over: Partial<ScreensaverProps> = {}) {
  const props: ScreensaverProps = {
    items: [item(1), item(2)],
    api,
    more: vi.fn(async () => null),
    onClose: vi.fn(),
    ...over,
  };
  const { container } = render(() => <Screensaver {...props} />);
  const info = () => container.querySelector(".ss__info")!;
  return { props, container, info };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Screensaver", () => {
  it("shows the first title's logo and line, after 15 s the second", async () => {
    const s = mount({ items: [item(1), item(2, { kind: "series", year: 2024 })] });
    expect(SLIDE_MS).toBe(15_000);
    const logo = screen.getByAltText("Title 1") as HTMLImageElement;
    expect(logo.getAttribute("src")).toBe("http://srv/l1?w=640");
    expect(s.info().textContent).toContain("Movie · 2026");
    expect(s.container.querySelector('img[src="http://srv/b1?w=1920"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(SLIDE_MS - 1);
    expect(screen.queryByAltText("Title 2")).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByAltText("Title 2")).toBeTruthy();
    expect(s.info().textContent).toContain("Series · 2024");
    expect(s.container.querySelector('img[src="http://srv/b2?w=1920"]')).not.toBeNull();
  });

  it("an item without a logo shows the title as text; without a year only the kind", () => {
    const s = mount({ items: [item(1, { images: { poster: "", backdrop: "/b1", logo: "", still: "" }, year: undefined })] });
    expect(screen.queryByAltText("Title 1")).toBeNull();
    expect(screen.getByText("Title 1")).toBeTruthy();
    expect(s.container.querySelector(".ss__line")!.textContent).toBe("Movie");
  });

  it("after the last title calls more() and shows its list next", async () => {
    const more = vi.fn(async () => [item(3), item(4)]);
    mount({ more });
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(more).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(more).toHaveBeenCalledTimes(1);
    expect(screen.getByAltText("Title 3")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(screen.getByAltText("Title 4")).toBeTruthy();
  });

  it("more() resolving null starts the same list again", async () => {
    const more = vi.fn(async () => null);
    mount({ more });
    await vi.advanceTimersByTimeAsync(2 * SLIDE_MS);
    expect(more).toHaveBeenCalledTimes(1);
    expect(screen.getByAltText("Title 1")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(screen.getByAltText("Title 2")).toBeTruthy();
  });

  it("a one-item list keeps working", async () => {
    const more = vi.fn(async () => null);
    mount({ items: [item(1)], more });
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(more).toHaveBeenCalledTimes(1);
    expect(screen.getByAltText("Title 1")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(more).toHaveBeenCalledTimes(2);
    expect(screen.getByAltText("Title 1")).toBeTruthy();
  });

  it("the info block alternates sides", async () => {
    const s = mount({ items: [item(1), item(2), item(3)] });
    expect(s.info().classList.contains("ss__info--right")).toBe(false);
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(s.info().classList.contains("ss__info--right")).toBe(true);
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(s.info().classList.contains("ss__info--right")).toBe(false);
  });

  it.each(["ArrowDown", "F13"])("key %s closes it and reaches nobody else, nor does its keyup", (key) => {
    const down = vi.fn();
    const up = vi.fn();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    const s = mount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    expect(s.props.onClose).toHaveBeenCalledTimes(1);
    expect(down).not.toHaveBeenCalled();
    cleanup(); // the app removes it on close
    window.dispatchEvent(new KeyboardEvent("keyup", { key }));
    expect(up).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent("keyup", { key }));
    expect(up).toHaveBeenCalledTimes(1); // only the one keyup is swallowed
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
  });

  it("swallows the repeats of the closing key until its keyup, also after it is removed", () => {
    const down = vi.fn();
    window.addEventListener("keydown", down);
    mount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    cleanup();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp" }));
    expect(down).toHaveBeenCalledTimes(1); // only the other key
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", repeat: true }));
    expect(down).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", down);
  });

  it("a new press of that key (its keyup never came) is no longer swallowed", () => {
    const down = vi.fn();
    window.addEventListener("keydown", down);
    mount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    cleanup();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(down).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
    window.removeEventListener("keydown", down);
  });

  it("keys the platform does not name (Unidentified) are told apart by keyCode", () => {
    const down = vi.fn();
    window.addEventListener("keydown", down);
    mount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified", keyCode: 10009 })); // closes
    cleanup();
    // another unidentified key: its repeat and keyup are not swallowed
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified", keyCode: 403, repeat: true }));
    expect(down).toHaveBeenCalledTimes(1);
    const up = vi.fn();
    window.addEventListener("keyup", up);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Unidentified", keyCode: 403 }));
    expect(up).toHaveBeenCalledTimes(1);
    // the closing key's repeat still is
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified", keyCode: 10009, repeat: true }));
    expect(down).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Unidentified", keyCode: 10009 }));
    expect(up).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
  });

  it("preloads the next title's backdrop and logo", async () => {
    const srcs: string[] = [];
    const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
    vi.spyOn(window, "Image").mockImplementation(function () {
      const img = document.createElement("img");
      Object.defineProperty(img, "src", {
        set(v: string) {
          srcs.push(v);
          desc.set!.call(img, v);
        },
        get: () => desc.get!.call(img),
      });
      return img;
    } as unknown as () => HTMLImageElement);
    mount({ items: [item(1), item(2), item(3)] });
    expect(srcs).toContain("http://srv/b2?w=1920");
    expect(srcs).toContain("http://srv/l2?w=640");
    await vi.advanceTimersByTimeAsync(SLIDE_MS);
    expect(srcs).toContain("http://srv/b3?w=1920");
    expect(srcs).toContain("http://srv/l3?w=640");
  });

  it("stops its timers and key listener when removed", async () => {
    const more = vi.fn(async () => null);
    const down = vi.fn();
    window.addEventListener("keydown", down);
    const s = mount({ more });
    cleanup();
    await vi.advanceTimersByTimeAsync(3 * SLIDE_MS);
    expect(more).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    expect(down).toHaveBeenCalledTimes(1);
    expect(s.props.onClose).not.toHaveBeenCalled();
    window.removeEventListener("keydown", down);
  });
});
