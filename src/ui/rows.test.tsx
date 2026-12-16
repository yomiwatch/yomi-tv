import { cleanup, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot } from "../nav/solid";
import { Block } from "./Block";
import { MenuRail } from "./MenuRail";
import { Row, rowsWindow, type BlockData } from "./Row";
import { readFileSync } from "node:fs";

const flush = () => Promise.resolve();
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

const data = (n: number): BlockData[] =>
  Array.from({ length: n }, (_, i) => ({
    key: String(i),
    title: `Title ${i}`,
    line1: `Line ${i}`,
    line2: ["Sub"],
    backdrop: `http://x/b${i}.jpg?w=960`,
    logo: null,
  }));

function mountRow(n: number, props: Partial<Parameters<typeof Row>[0]> = {}) {
  return render(() => (
    <FocusRoot>
      <FocusNode id="root" kind="column" index={0}>
        <Row id="row-recent" title="Recent" items={data(n)} index={0} onOk={() => {}} onFocusItem={() => {}} {...props} />
      </FocusNode>
    </FocusRoot>
  ));
}

describe("rowsWindow", () => {
  it("returns [start, end) with 4 ahead and 5 behind", () => {
    expect(rowsWindow(50, 10)).toEqual([5, 15]);
    expect(rowsWindow(50, 0)).toEqual([0, 5]);
    expect(rowsWindow(10, 9)).toEqual([4, 10]);
    expect(rowsWindow(0, 0)).toEqual([0, 0]);
  });
});

describe("Row", () => {
  it("a refresh with new item objects keeps the blocks (and pictures) of items that stay in place, updated", () => {
    const [items, setItems] = createSignal(data(6));
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <Row id="row-recent" title="Recent" items={items()} index={0} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    const block = (key: string) => container.querySelector(`.block[data-key="${key}"]`);
    const before = { b1: block("1"), img1: block("1")!.querySelector("img"), b2: block("2") };
    // The same items as fresh objects (a refresh); item 1 is now half watched.
    setItems(data(6).map((d) => (d.key === "1" ? { ...d, progress: 0.5 } : d)));
    expect(block("1")).toBe(before.b1);
    expect(block("1")!.querySelector("img")).toBe(before.img1);
    expect(block("1")!.querySelector(".block__progress")).not.toBeNull();
    expect(block("2")).toBe(before.b2);
    // Item 2 moves to the front: it gets a new block there; item 1, now at 2, too.
    const [d0, d1, d2, ...rest] = data(6);
    setItems([d2, d0, d1, ...rest]);
    expect(block("2")).not.toBe(before.b2);
    expect(block("1")).not.toBe(before.b1);
    expect([...container.querySelectorAll(".block")].map((b) => b.getAttribute("data-key"))).toEqual(["2", "0", "1", "3", "4"]);
  });

  it("after items moved, focus follows the new order", async () => {
    const [items, setItems] = createSignal(data(6));
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <Row id="row-recent" title="Recent" items={items()} index={0} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    const [d0, d1, d2, ...rest] = data(6);
    setItems([d2, d0, d1, ...rest]);
    await flush();
    const order: (string | null | undefined)[] = [container.querySelector(".block--wide")?.getAttribute("data-key")];
    for (let i = 0; i < 3; i++) {
      press("ArrowRight");
      order.push(container.querySelector(".block--wide")?.getAttribute("data-key"));
    }
    // Focus stays at the first place (now item 2) and moves right in the new order.
    expect(order).toEqual(["2", "0", "1", "3"]);
  });

  it("rendered={false} keeps the title but draws no blocks; true draws them again", () => {
    const [on, setOn] = createSignal(false);
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <Row id="row-recent" title="Recent" items={data(10)} index={0} rendered={on()} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    expect(container.querySelector(".row__title")!.textContent).toBe("Recent");
    expect(container.querySelectorAll(".block")).toHaveLength(0);
    setOn(true);
    expect(container.querySelectorAll(".block")).toHaveLength(5);
  });

  it("widens the focused block and slides the track", async () => {
    const { container } = mountRow(10);
    await flush();
    expect(container.querySelector(".block")!.classList.contains("block--wide")).toBe(true);
    for (let i = 0; i < 4; i++) press("ArrowRight");
    const wide = container.querySelectorAll(".block--wide");
    expect(wide).toHaveLength(1);
    expect(wide[0].getAttribute("data-key")).toBe("4");
    expect((container.querySelector(".row__track") as HTMLElement).style.transform).toBe("translateX(-1552px)");
    expect(container.querySelector('[data-key="3"]')!.classList.contains("block--past")).toBe(true);
  });

  it("holding right 20x ends at the last item", async () => {
    const { container } = mountRow(10);
    await flush();
    for (let i = 0; i < 20; i++) press("ArrowRight");
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("9");
  });

  it("renders only the window", async () => {
    const { container } = mountRow(50);
    expect(container.querySelectorAll(".block")).toHaveLength(5);
    await flush();
    for (let i = 0; i < 10; i++) press("ArrowRight");
    const keys = [...container.querySelectorAll(".block")].map((b) => b.getAttribute("data-key"));
    expect(keys[0]).toBe("5");
    expect(keys[keys.length - 1]).toBe("14");
    expect(keys).toHaveLength(10);
  });

  it("enters at entry() inside a long row", async () => {
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <FocusNode id="other" kind="leaf" index={0} />
          <Row id="r" title="R" items={data(50)} index={1} entry={() => 30} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    press("ArrowDown");
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("30");
  });

  it("enters at entry() when the row is the first leaf in the tree", async () => {
    const { container } = mountRow(50, { entry: () => 30 });
    await flush();
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("30");
  });

  it("follows a changed entry() while the row is not focused", async () => {
    const [entry, setEntry] = createSignal(0);
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <FocusNode id="other" kind="leaf" index={0} />
          <Row id="r" title="R" items={data(50)} index={1} entry={entry} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    setEntry(20);
    await flush();
    press("ArrowDown");
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("20");
  });

  it("clamps when items shrink while focused", async () => {
    const [items, setItems] = createSignal(data(10));
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <Row id="r" title="R" items={items()} index={0} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    for (let i = 0; i < 8; i++) press("ArrowRight");
    setItems(data(3));
    await flush();
    expect(container.querySelectorAll(".block").length).toBe(3);
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("2");
    expect((container.querySelector(".row__track") as HTMLElement).style.transform).toBe("translateX(-776px)");
  });

  it("positions blocks by transform only", async () => {
    const { container } = mountRow(10);
    await flush();
    press("ArrowRight");
    const tx = (k: string) => (container.querySelector(`[data-key="${k}"]`) as HTMLElement).style.transform;
    expect(tx("0")).toBe("translateX(0px)");
    expect(tx("1")).toBe("translateX(388px)");
    expect(tx("2")).toBe("translateX(1376px)");
    expect((container.querySelector(".row__blocks") as HTMLElement).style.marginLeft).toBe("");
  });

  it("leaves no gap for a wide block while the row does not hold focus", async () => {
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="column" index={0}>
          <FocusNode id="other" kind="leaf" index={0} />
          <Row id="r" title="R" items={data(5)} index={1} onOk={() => {}} onFocusItem={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    const tx = (k: string) => (container.querySelector(`[data-key="${k}"]`) as HTMLElement).style.transform;
    expect(container.querySelector(".block--wide")).toBeNull();
    expect(tx("1")).toBe("translateX(388px)");
    press("ArrowDown");
    expect(tx("1")).toBe("translateX(988px)");
  });

  it("reports focus and ok", async () => {
    const onOk = vi.fn();
    const onFocusItem = vi.fn();
    mountRow(5, { onOk, onFocusItem });
    await flush();
    press("ArrowRight");
    press("Enter");
    expect(onFocusItem).toHaveBeenLastCalledWith(1);
    expect(onOk).toHaveBeenCalledWith(1);
  });

  it("never reads layout on the key path", async () => {
    mountRow(30);
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect");
    await flush();
    for (let i = 0; i < 10; i++) press("ArrowRight");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("Block", () => {
  it("shows the title as text without a logo", () => {
    const { container } = render(() => <Block data={data(1)[0]} focused={false} />);
    expect(container.querySelector(".block__title")!.textContent).toBe("Title 0");
  });

  it("uses a plain box without a backdrop and no img", () => {
    const { container } = render(() => <Block data={{ ...data(1)[0], backdrop: null }} focused />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".block__image")!.classList.contains("block__image--empty")).toBe(true);
  });

  it("renders logo, progress, watched and episode number", () => {
    const { container } = render(() => (
      <Block data={{ ...data(1)[0], logo: "http://x/l.png", progress: 0.4, watched: true, episodeNumber: 3 }} focused />
    ));
    expect(container.querySelector("img.block__logo")).toBeNull();
    expect((container.querySelector(".block__progress > div") as HTMLElement).style.width).toBe("40%");
    expect(container.querySelector(".block__watched")).not.toBeNull();
    expect(container.querySelector(".block__episode")!.textContent).toBe("3");
  });

  // Read from disk: Vitest blanks CSS imports (even `?raw`), and jsdom applies no stylesheet anyway.
  const uiCss = readFileSync(`${__dirname}/ui.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** The declarations of the rule whose selector list is exactly `selector`. */
  const rule = (selector: string): string => {
    const m = [...uiCss.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((r) => r[1].trim() === selector);
    expect(m, `a rule for ${selector}`).toBeDefined();
    return m![2];
  };

  it("narrow blocks keep the centre crop: the backdrop is shifted 300 px left until the block is wide", () => {
    const narrow = render(() => <Block data={data(1)[0]} focused={false} />).container;
    expect(narrow.querySelector(".block")!.classList.contains("block--wide")).toBe(false);
    expect(narrow.querySelector(".block__clip .block__pane > img.block__backdrop")).not.toBeNull();
    cleanup();
    const wide = render(() => <Block data={data(1)[0]} focused />).container;
    expect(wide.querySelector(".block")!.classList.contains("block--wide")).toBe(true);
    expect(wide.querySelector(".block__clip .block__pane > img.block__backdrop")).not.toBeNull();
    // 960 px image, visible 0..360 when narrow: translateX(-300px) shows image x 300..660, the centre slice.
    expect(rule(".block__backdrop")).toMatch(/transform:\s*translateX\(-300px\)/);
    expect(rule(".block__backdrop")).toMatch(/transition:\s*transform var\(--dur-row\) var\(--ease-row\)/);
    expect(rule(".block--wide .block__backdrop")).toMatch(/transform:\s*none/);
    // The overlays stay left-anchored: only the image moves.
    for (const sel of [".block__logo", ".block__title", ".block__episode"]) expect(rule(sel)).not.toMatch(/transform/);
  });

  it("the window, its content and the focus ring move with one timing, transforms only (no clip-path)", () => {
    // They slide in opposite directions; a different duration or curve would let the picture or the ring drift.
    const timed = [".block__window", ".block__pane", ".block__backdrop", ".block__ring-body"];
    for (const sel of timed) expect(rule(sel)).toMatch(/transition:\s*transform var\(--dur-row\) var\(--ease-row\)/);
    expect(rule(".block__ring-win,\n.block__ring-cap")).toMatch(/transition:\s*transform var\(--dur-row\) var\(--ease-row\)/);
    expect(uiCss).not.toMatch(/clip-path/);
    // Narrow, the window and the ring's moving parts sit 600 px left and their content 600 px back.
    expect(rule(".block__window")).toMatch(/translateX\(-600px\)/);
    expect(rule(".block__pane")).toMatch(/translateX\(600px\)/);
    expect(rule(".block__ring-body")).toMatch(/translateX\(600px\)/);
  });

  it("the focus ring shows only on the wide block", () => {
    const { container } = render(() => <Block data={data(1)[0]} focused />);
    expect(container.querySelector(".block--wide .block__ring .block__ring-cap")).not.toBeNull();
    expect(rule(".block__ring")).toMatch(/opacity:\s*0/);
    expect(rule(".block--wide .block__ring")).toMatch(/opacity:\s*1/);
  });

  it("renders the logo image when there is one", () => {
    const { container } = render(() => <Block data={{ ...data(1)[0], logo: "http://x/l.png" }} focused />);
    expect(container.querySelector("img.block__logo")).not.toBeNull();
    expect(container.querySelector(".block__title")).toBeNull();
  });
});

describe("MenuRail", () => {
  it("expands while it holds focus and collapses when focus leaves", async () => {
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="row" index={0}>
          <MenuRail active="home" onProfile={() => {}} onSelect={() => {}} />
          <FocusNode id="content" kind="column" index={1}>
            <FocusNode id="content/a" kind="leaf" index={0} />
          </FocusNode>
        </FocusNode>
      </FocusRoot>
    ));
    const rail = () => container.querySelector(".menu")!;
    await flush();
    expect(rail().classList.contains("menu--open")).toBe(true);
    await flush();
    press("ArrowRight");
    expect(rail().classList.contains("menu--open")).toBe(false);
    press("ArrowLeft");
    expect(rail().classList.contains("menu--open")).toBe(true);
  });

  function mountMenu(active: "home" | "series" = "home", onSelect: (s: string) => void = () => {}) {
    return render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="row" index={0}>
          <MenuRail active={active} onProfile={() => {}} onSelect={onSelect} />
          <FocusNode id="content" kind="column" index={1}>
            <FocusNode id="content/a" kind="leaf" index={0} />
          </FocusNode>
        </FocusNode>
      </FocusRoot>
    ));
  }

  it("lists search, home, movies, series, favorites; the active one is marked", async () => {
    const { container } = mountMenu("series");
    await flush();
    const items = [...container.querySelectorAll(".menu__middle .menu__item")];
    expect(items.map((el) => el.textContent)).toEqual(["Search", "Home", "Movies", "Series", "Favorites"]);
    expect(items.map((el) => el.classList.contains("menu__item--active"))).toEqual([false, false, false, true, false]);
  });

  it("is entered at the active section, every time; the profile is above the sections", async () => {
    const { container } = mountMenu("series");
    await flush();
    await flush();
    press("ArrowRight");
    press("ArrowLeft");
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Series");
    press("ArrowUp");
    press("ArrowRight");
    press("ArrowLeft"); // not where it was left: back on the active section
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Series");
    for (let i = 0; i < 4; i++) press("ArrowUp");
    expect(container.querySelector(".menu__item--focused")!.classList.contains("menu__profile")).toBe(true);
  });

  it("the profile circle is not focusable without onProfile", async () => {
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="row" index={0}>
          <MenuRail active="series" onSelect={() => {}} />
          <FocusNode id="content" kind="column" index={1}>
            <FocusNode id="content/a" kind="leaf" index={0} />
          </FocusNode>
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    await flush();
    press("ArrowRight");
    press("ArrowLeft");
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Series");
    for (let i = 0; i < 6; i++) press("ArrowUp");
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Search");
    expect(container.querySelector(".menu__profile.menu__item--focused")).toBeNull();
  });

  it("goes down from the profile to search and selects with OK", async () => {
    const onSelect = vi.fn();
    const { container } = mountMenu("home", onSelect);
    await flush();
    await flush();
    press("ArrowLeft"); // into the menu, on the active section (Home)
    press("ArrowUp");
    press("ArrowUp");
    expect(container.querySelector(".menu__item--focused")!.classList.contains("menu__profile")).toBe(true);
    press("ArrowDown");
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Search");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    expect(container.querySelector(".menu__item--focused")!.textContent).toBe("Series");
    press("Enter");
    expect(onSelect).toHaveBeenCalledWith("series");
  });

  it("keeps the labels mounted; they are shown only while the menu has focus", async () => {
    const { container } = mountMenu();
    await flush();
    await flush();
    const labels = () => [...container.querySelectorAll(".menu__label")];
    expect(labels().length).toBe(6); // profile + 5 sections
    expect(labels().every((l) => l.getAttribute("aria-hidden") === null)).toBe(true);
    const before = labels();
    press("ArrowRight");
    expect(labels()).toEqual(before); // nothing mounts or unmounts on open/close
    expect(container.querySelector(".menu")!.classList.contains("menu--open")).toBe(false);
    expect(labels().every((l) => l.getAttribute("aria-hidden") === "true")).toBe(true);
  });
});
