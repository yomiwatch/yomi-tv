import { cleanup, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Backdrop } from "./Backdrop";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLImageElement.prototype as { decode?: unknown }).decode;
});

function mount(initial: string | null) {
  const [src, setSrc] = createSignal<string | null>(initial);
  const { container } = render(() => <Backdrop src={src()} class="bg" />);
  const layers = () => [...container.querySelectorAll<HTMLImageElement>("img.bg")];
  const shown = () => layers().filter((img) => img.classList.contains("backdrop__layer--shown")).map((img) => img.getAttribute("src"));
  /** The layer that holds `url` fires its load event (jsdom loads no images itself). */
  const load = (url: string) => {
    const img = layers().find((i) => i.getAttribute("src") === url);
    expect(img, `a layer with ${url}`).toBeDefined();
    img!.dispatchEvent(new Event("load"));
  };
  return { setSrc, layers, shown, load };
}

describe("Backdrop", () => {
  it("renders two stacked layers with the given class", () => {
    const b = mount(null);
    expect(b.layers().length).toBe(2);
    expect(b.shown()).toEqual([]);
  });

  it("shows the first image once it has loaded (onload when decode is missing)", () => {
    const b = mount("http://x/a");
    expect(b.shown()).toEqual([]);
    b.load("http://x/a");
    expect(b.shown()).toEqual(["http://x/a"]);
  });

  it("keeps the old image visible until the new one has loaded, then swaps the visible layer", () => {
    const b = mount("http://x/a");
    b.load("http://x/a");
    b.setSrc("http://x/b");
    expect(b.shown()).toEqual(["http://x/a"]);
    expect(b.layers().map((i) => i.getAttribute("src"))).toContain("http://x/b");
    b.load("http://x/b");
    expect(b.shown()).toEqual(["http://x/b"]);
  });

  it("a second change before the first loaded drops the first: only the last is shown", () => {
    const b = mount("http://x/a");
    b.load("http://x/a");
    b.setSrc("http://x/b");
    b.setSrc("http://x/c");
    expect(b.layers().map((i) => i.getAttribute("src"))).not.toContain("http://x/b");
    expect(b.shown()).toEqual(["http://x/a"]);
    b.load("http://x/c");
    expect(b.shown()).toEqual(["http://x/c"]);
  });

  it("a late load of a dropped image does not show it", () => {
    const b = mount("http://x/a");
    b.load("http://x/a");
    b.setSrc("http://x/b");
    const pending = b.layers().find((i) => i.getAttribute("src") === "http://x/b")!;
    b.setSrc("http://x/a"); // back to the visible one before b loaded
    expect(b.shown()).toEqual(["http://x/a"]);
    pending.dispatchEvent(new Event("load"));
    expect(b.shown()).toEqual(["http://x/a"]);
  });

  it("null fades both out", () => {
    const b = mount("http://x/a");
    b.load("http://x/a");
    b.setSrc(null);
    expect(b.shown()).toEqual([]);
  });

  it("uses decode() when the browser has it", async () => {
    let resolve!: () => void;
    const decode = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    (HTMLImageElement.prototype as { decode?: unknown }).decode = decode;
    const b = mount("http://x/a");
    expect(decode).toHaveBeenCalledTimes(1);
    expect(b.shown()).toEqual([]);
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(b.shown()).toEqual(["http://x/a"]);
  });

  it("a failed load keeps the old image", () => {
    const b = mount("http://x/a");
    b.load("http://x/a");
    b.setSrc("http://x/broken");
    b.layers()
      .find((i) => i.getAttribute("src") === "http://x/broken")!
      .dispatchEvent(new Event("error"));
    expect(b.shown()).toEqual(["http://x/a"]);
  });
});
