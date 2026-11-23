import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot } from "../nav/solid";
import { Block } from "./Block";
import { MenuRail } from "./MenuRail";
import { Row, rowsWindow, type BlockData } from "./Row";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

const data = (n: number): BlockData[] =>
  Array.from({ length: n }, (_, i) => ({
    key: String(i),
    title: `Title ${i}`,
    line1: `Line ${i}`,
    line2: "Sub",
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
  it("returns [start, end) with 3 ahead and 5 behind", () => {
    expect(rowsWindow(50, 10)).toEqual([5, 14]);
    expect(rowsWindow(50, 0)).toEqual([0, 4]);
    expect(rowsWindow(10, 9)).toEqual([4, 10]);
    expect(rowsWindow(0, 0)).toEqual([0, 0]);
  });
});

describe("Row", () => {
  it("widens the focused block and slides the track", () => {
    const { container } = mountRow(10);
    expect(container.querySelector(".block")!.classList.contains("block--wide")).toBe(true);
    for (let i = 0; i < 4; i++) press("ArrowRight");
    const wide = container.querySelectorAll(".block--wide");
    expect(wide).toHaveLength(1);
    expect(wide[0].getAttribute("data-key")).toBe("4");
    expect((container.querySelector(".row__track") as HTMLElement).style.transform).toBe("translateX(-1552px)");
    expect(container.querySelector('[data-key="3"]')!.classList.contains("block--past")).toBe(true);
  });

  it("holding right 20x ends at the last item", () => {
    const { container } = mountRow(10);
    for (let i = 0; i < 20; i++) press("ArrowRight");
    expect(container.querySelector(".block--wide")!.getAttribute("data-key")).toBe("9");
  });

  it("renders only the window", () => {
    const { container } = mountRow(50);
    expect(container.querySelectorAll(".block")).toHaveLength(4);
    for (let i = 0; i < 10; i++) press("ArrowRight");
    const keys = [...container.querySelectorAll(".block")].map((b) => b.getAttribute("data-key"));
    expect(keys[0]).toBe("5");
    expect(keys[keys.length - 1]).toBe("13");
    expect(keys).toHaveLength(9);
  });

  it("reports focus and ok", () => {
    const onOk = vi.fn();
    const onFocusItem = vi.fn();
    mountRow(5, { onOk, onFocusItem });
    press("ArrowRight");
    press("Enter");
    expect(onFocusItem).toHaveBeenLastCalledWith(1);
    expect(onOk).toHaveBeenCalledWith(1);
  });

  it("never reads layout on the key path", () => {
    mountRow(30);
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect");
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

  it("renders the logo image when there is one", () => {
    const { container } = render(() => <Block data={{ ...data(1)[0], logo: "http://x/l.png" }} focused />);
    expect(container.querySelector("img.block__logo")).not.toBeNull();
    expect(container.querySelector(".block__title")).toBeNull();
  });
});

describe("MenuRail", () => {
  it("expands while it holds focus and collapses when focus leaves", () => {
    const { container } = render(() => (
      <FocusRoot>
        <FocusNode id="root" kind="row" index={0}>
          <MenuRail active="home" onProfile={() => {}} onHome={() => {}} />
          <FocusNode id="content" kind="column" index={1}>
            <FocusNode id="content/a" kind="leaf" index={0} />
          </FocusNode>
        </FocusNode>
      </FocusRoot>
    ));
    const rail = () => container.querySelector(".menu")!;
    expect(rail().classList.contains("menu--open")).toBe(true);
    press("ArrowRight");
    expect(rail().classList.contains("menu--open")).toBe(false);
    press("ArrowLeft");
    expect(rail().classList.contains("menu--open")).toBe(true);
  });
});
