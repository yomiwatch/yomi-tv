import { cleanup, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot, useFocusTree } from "../nav/solid";
import type { PosterData } from "./Poster";
import { PosterGrid } from "./PosterGrid";

const flush = () => Promise.resolve();
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

const poster = (i: number): PosterData => ({ key: String(i), title: `Title ${i}`, sub: ["2026"], poster: `http://x/p${i}.jpg?w=248`, watched: false });

let current: () => string | null = () => null;
let focusId: (id: string) => void = () => {};
function Probe() {
  const tree = useFocusTree();
  current = tree.current;
  focusId = (id) => tree.focus(id);
  return null;
}

function mount(total: number, over: Partial<Parameters<typeof PosterGrid>[0]> = {}) {
  const onFocusIndex = vi.fn();
  const onOk = vi.fn();
  const r = render(() => (
    <FocusRoot>
      <Probe />
      <FocusNode id="root" kind="column" index={0} entry={() => 1}>
        <FocusNode id="top" kind="leaf" index={0} />
        <PosterGrid
          id="grid"
          index={1}
          columns={6}
          total={total}
          data={(i) => (i < total ? poster(i) : undefined)}
          startIndex={0}
          onFocusIndex={onFocusIndex}
          onOk={onOk}
          {...over}
        />
      </FocusNode>
    </FocusRoot>
  ));
  return { ...r, onFocusIndex, onOk };
}

const posters = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".poster-grid__cell")];
const cell = (c: HTMLElement, i: number) => c.querySelector<HTMLElement>(`.poster-grid__cell[data-index="${i}"]`)!;
const byIndex = (c: HTMLElement, i: number) => cell(c, i).querySelector<HTMLElement>(".poster")!;

describe("PosterGrid", () => {
  it("mounts only the rows around focus while holding down (1000 titles)", async () => {
    const { container } = mount(1000);
    await flush();
    expect(current()).toBe("grid/0");
    expect(posters(container)).toHaveLength(18);
    for (let i = 0; i < 10; i++) {
      press("ArrowDown");
      expect(posters(container).length).toBeLessThanOrEqual(24);
      // focus never lands on an unmounted poster
      expect(cell(container, Number(current()!.split("/")[1]))).not.toBeNull();
    }
    expect(current()).toBe("grid/60");
    const idx = posters(container).map((p) => Number(p.dataset.index));
    expect(Math.min(...idx)).toBe(54);
    expect(Math.max(...idx)).toBe(77);
  });

  it("reads a cell's data once per mount, not once per binding or key press", async () => {
    const data = vi.fn((i: number) => poster(i));
    const { container } = mount(1000, { data });
    await flush();
    expect(posters(container)).toHaveLength(18);
    expect(data).toHaveBeenCalledTimes(18);
    press("ArrowRight"); // same window: nothing read again
    press("ArrowRight");
    expect(data).toHaveBeenCalledTimes(18);
    press("ArrowDown"); // the window grows by one row: only those cells are read
    expect(posters(container)).toHaveLength(24);
    expect(data).toHaveBeenCalledTimes(24);
  });

  it("places poster i with a transform from posterXY", async () => {
    const { container } = mount(1000);
    await flush();
    expect(cell(container, 7).style.transform).toBe("translate(283px, 481px)");
  });

  it("ArrowRight on the last column does nothing inside the grid", async () => {
    mount(1000);
    await flush();
    for (let i = 0; i < 5; i++) press("ArrowRight");
    expect(current()).toBe("grid/5");
    press("ArrowRight");
    expect(current()).toBe("grid/5");
  });

  it("ArrowUp on row 0 bubbles to the parent", async () => {
    mount(1000);
    await flush();
    press("ArrowRight");
    expect(current()).toBe("grid/1");
    press("ArrowUp");
    expect(current()).toBe("top");
  });

  it("reports each focused index and ok", async () => {
    const { onFocusIndex, onOk } = mount(1000);
    await flush();
    press("ArrowRight");
    press("ArrowDown");
    expect(onFocusIndex.mock.calls.map((c) => c[0])).toEqual([0, 1, 7]);
    press("Enter");
    expect(onOk).toHaveBeenCalledWith(7);
  });

  it("dims rows other than the focused one and the one below it, and rings the focused poster", async () => {
    const { container } = mount(1000);
    await flush();
    press("ArrowDown");
    expect(byIndex(container, 6).classList.contains("poster--focused")).toBe(true);
    expect(byIndex(container, 6).classList.contains("poster--dim")).toBe(false);
    expect(byIndex(container, 7).classList.contains("poster--focused")).toBe(false);
    expect(byIndex(container, 7).classList.contains("poster--dim")).toBe(false);
    expect(byIndex(container, 0).classList.contains("poster--dim")).toBe(true);
    expect(byIndex(container, 12).classList.contains("poster--dim")).toBe(false);
    expect(byIndex(container, 18).classList.contains("poster--dim")).toBe(true);
    expect(container.querySelectorAll(".poster--focused")).toHaveLength(1);
  });

  it("ArrowDown into a shorter last row lands on the last poster", async () => {
    mount(10, { startIndex: 5 });
    await flush();
    expect(current()).toBe("grid/5");
    press("ArrowDown");
    expect(current()).toBe("grid/9");
  });

  it("enters at startIndex deep in the list", async () => {
    const { container, onFocusIndex } = mount(1000, { startIndex: 500 });
    await flush();
    expect(current()).toBe("grid/500");
    expect(onFocusIndex).toHaveBeenCalledWith(500);
    const idx = posters(container).map((p) => Number(p.dataset.index));
    expect(Math.min(...idx)).toBe(492);
    expect(Math.max(...idx)).toBe(515);
  });

  it("re-enters at the focused index after the list shrank and the engine's memory was cleared", async () => {
    const [total, setTotal] = createSignal(1000);
    render(() => (
      <FocusRoot>
        <Probe />
        <FocusNode id="root" kind="column" index={0} entry={() => 1}>
          <FocusNode id="top" kind="leaf" index={0} />
          <PosterGrid id="grid" index={1} columns={6} total={total()} data={poster} startIndex={13} onFocusIndex={() => {}} onOk={() => {}} />
        </FocusNode>
      </FocusRoot>
    ));
    await flush();
    expect(current()).toBe("grid/13");
    focusId("top");
    setTotal(10); // grid/13 unmounts: the grid's memory of it is gone
    press("ArrowDown");
    expect(current()).toBe("grid/9");
  });

  it("renders an empty, focusable frame for missing data", async () => {
    const { container } = mount(1000, { data: (i) => (i === 1 ? undefined : poster(i)) });
    await flush();
    expect(byIndex(container, 1).classList.contains("poster--empty")).toBe(true);
    expect(byIndex(container, 1).querySelector("img")).toBeNull();
    press("ArrowRight");
    expect(current()).toBe("grid/1");
  });
});

describe("Poster", () => {
  it("shows the checkmark (the image not dimmed) when watched, a progress bar when in progress", async () => {
    const { container } = mount(1000, {
      data: (i) => (i === 0 ? { ...poster(0), watched: true } : i === 1 ? { ...poster(1), progress: 0.25 } : poster(i)),
    });
    await flush();
    expect(byIndex(container, 0).querySelector(".poster__watched")).not.toBeNull();
    expect(byIndex(container, 0).querySelector(".poster__image")!.getAttribute("class")).toBe("poster__image");
    expect(byIndex(container, 1).querySelector(".poster__watched")).toBeNull();
    expect(byIndex(container, 1).querySelector<HTMLElement>(".poster__progress > div")!.style.width).toBe("25%");
    expect(byIndex(container, 0).querySelector(".poster__title")!.textContent).toBe("Title 0");
    expect(byIndex(container, 0).querySelector(".poster__sub")!.textContent).toBe("2026");
  });
});
