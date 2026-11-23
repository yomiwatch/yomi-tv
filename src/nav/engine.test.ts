import { describe, expect, it, vi } from "vitest";
import { createFocusTree, type FocusTree, type NodeOptions } from "./engine";

function leaves(tree: FocusTree, parentId: string, count: number, opts: Partial<NodeOptions> = {}) {
  for (let i = 0; i < count; i++) tree.add(`${parentId}/${i}`, parentId, i, { kind: "leaf", ...opts });
}

/** root row [menu column (3 leaves), content column [row A (5 leaves), row B (3 leaves)]] */
function build(opts: { a?: Partial<NodeOptions>; b?: Partial<NodeOptions> } = {}): FocusTree {
  const tree = createFocusTree();
  tree.add("root", null, 0, { kind: "row" });
  tree.add("menu", "root", 0, { kind: "column" });
  leaves(tree, "menu", 3);
  tree.add("content", "root", 1, { kind: "column" });
  tree.add("A", "content", 0, { kind: "row", ...opts.a });
  leaves(tree, "A", 5);
  tree.add("B", "content", 1, { kind: "row", ...opts.b });
  leaves(tree, "B", 3);
  return tree;
}

describe("focus tree", () => {
  it("focuses the first leaf that is added", () => {
    expect(build().current()).toBe("menu/0");
  });

  it("moves right within a row and stops at the row end", () => {
    const tree = build();
    tree.focus("A/0");
    expect(tree.move("right")).toBe(true);
    expect(tree.current()).toBe("A/1");
    tree.focus("A/4");
    // held key at the row end: every repeat returns false and focus stays
    expect(tree.move("right")).toBe(false);
    expect(tree.move("right")).toBe(false);
    expect(tree.current()).toBe("A/4");
  });

  it("moves left from a row start into the menu (first leaf, then the remembered one)", () => {
    const tree = build();
    tree.focus("A/0");
    expect(tree.move("left")).toBe(true);
    expect(tree.current()).toBe("menu/0");

    tree.focus("menu/2");
    tree.focus("A/0");
    tree.move("left");
    expect(tree.current()).toBe("menu/2");
  });

  it("enters a row at 0 on first visit and returns to the remembered child", () => {
    const tree = build();
    tree.focus("A/3");
    expect(tree.move("down")).toBe(true);
    expect(tree.current()).toBe("B/0");
    expect(tree.move("up")).toBe(true);
    expect(tree.current()).toBe("A/3");
  });

  it("enters at 0 when the container does not remember", () => {
    const tree = build({ a: { remember: false } });
    tree.focus("A/3");
    tree.move("down");
    tree.move("up");
    expect(tree.current()).toBe("A/0");
  });

  it("lets entry() override the remembered child", () => {
    const tree = build({ b: { entry: () => 2 } });
    tree.focus("B/1");
    tree.focus("A/0");
    tree.move("down");
    expect(tree.current()).toBe("B/2");
  });

  it("focuses a container's entry leaf", () => {
    const tree = build();
    tree.focus("A/2");
    tree.focus("menu/1");
    tree.focus("A");
    expect(tree.current()).toBe("A/2");
    tree.focus("content");
    expect(tree.current()).toBe("A/2");
  });

  it("reports the child index on the focus path, or the remembered/entry child", () => {
    const tree = build({ b: { entry: () => 1 } });
    tree.focus("A/3");
    expect(tree.childIndexOf("A")).toBe(3);
    expect(tree.childIndexOf("content")).toBe(0);
    expect(tree.childIndexOf("B")).toBe(1);
    tree.move("down");
    expect(tree.childIndexOf("A")).toBe(3);
    expect(tree.childIndexOf("content")).toBe(1);
    expect(tree.childIndexOf("root")).toBe(1);
  });

  describe("grid", () => {
    function grid(): FocusTree {
      const tree = createFocusTree();
      tree.add("g", null, 0, { kind: "grid", columns: 6 });
      leaves(tree, "g", 8);
      return tree;
    }

    it("moves down by a full row, into a shorter last row onto the last child", () => {
      const tree = grid();
      tree.focus("g/1");
      expect(tree.move("down")).toBe(true);
      expect(tree.current()).toBe("g/7");
      tree.focus("g/5");
      expect(tree.move("down")).toBe(true);
      expect(tree.current()).toBe("g/7");
      expect(tree.move("down")).toBe(false);
      expect(tree.move("up")).toBe(true);
      expect(tree.current()).toBe("g/1");
    });

    it("does not move left/right across a row boundary", () => {
      const tree = grid();
      tree.focus("g/6");
      expect(tree.move("left")).toBe(false);
      expect(tree.current()).toBe("g/6");
      tree.focus("g/5");
      expect(tree.move("right")).toBe(false);
      expect(tree.current()).toBe("g/5");
      tree.focus("g/7");
      expect(tree.move("right")).toBe(false);
    });

    it("bubbles a left move at a row start to the parent", () => {
      const tree = createFocusTree();
      tree.add("root", null, 0, { kind: "row" });
      tree.add("side", "root", 0, { kind: "leaf" });
      tree.add("g", "root", 1, { kind: "grid", columns: 6 });
      leaves(tree, "g", 8);
      tree.focus("g/6");
      expect(tree.move("left")).toBe(true);
      expect(tree.current()).toBe("side");
    });
  });

  describe("remove", () => {
    it("moves focus to the next sibling of a removed focused leaf", () => {
      const tree = build();
      tree.focus("A/2");
      tree.remove("A/2");
      expect(tree.current()).toBe("A/3");
    });

    it("moves focus to the previous sibling when the removed leaf was last", () => {
      const tree = build();
      tree.focus("A/4");
      tree.remove("A/4");
      expect(tree.current()).toBe("A/3");
      expect(tree.move("right")).toBe(false);
    });

    it("keeps focus when an unfocused node is removed", () => {
      const tree = build();
      tree.focus("A/2");
      tree.remove("B");
      expect(tree.current()).toBe("A/2");
      expect(tree.move("down")).toBe(false);
    });

    it("falls back to the parent's entry when the removed container held focus", () => {
      const tree = build();
      tree.focus("menu/1");
      tree.focus("B/1");
      tree.remove("content");
      expect(tree.current()).toBe("menu/1");
    });

    it("clears focus when the last node goes", () => {
      const tree = build();
      tree.remove("root");
      expect(tree.current()).toBeNull();
    });
  });

  it("ok() calls only the focused leaf's onOk", () => {
    const tree = createFocusTree();
    const okA = vi.fn();
    const okB = vi.fn();
    const okRow = vi.fn();
    tree.add("r", null, 0, { kind: "row", onOk: okRow });
    tree.add("a", "r", 0, { kind: "leaf", onOk: okA });
    tree.add("b", "r", 1, { kind: "leaf", onOk: okB });
    tree.focus("b");
    tree.ok();
    expect(okB).toHaveBeenCalledTimes(1);
    expect(okA).not.toHaveBeenCalled();
    expect(okRow).not.toHaveBeenCalled();
  });

  describe("onFocus", () => {
    it("is called for the leaf and the containers focus enters", () => {
      const tree = build();
      const calls: string[] = [];
      tree.add("C", "content", 2, { kind: "row", onFocus: () => calls.push("C") });
      tree.add("C/0", "C", 0, { kind: "leaf", onFocus: () => calls.push("C/0") });
      tree.add("C/1", "C", 1, { kind: "leaf", onFocus: () => calls.push("C/1") });
      tree.focus("B/0");
      tree.move("down");
      expect(calls).toEqual(["C/0", "C"]);
      tree.move("right");
      expect(calls).toEqual(["C/0", "C", "C/1"]);
    });

    it("is deferred for implicit focus and skipped if focus moved on", async () => {
      const tree = createFocusTree();
      const onA = vi.fn();
      const onB = vi.fn();
      tree.add("r", null, 0, { kind: "row" });
      tree.add("a", "r", 0, { kind: "leaf", onFocus: onA });
      tree.add("b", "r", 1, { kind: "leaf", onFocus: onB });
      expect(tree.current()).toBe("a");
      expect(onA).not.toHaveBeenCalled();
      tree.focus("b");
      expect(onB).toHaveBeenCalledTimes(1);
      await Promise.resolve();
      expect(onA).not.toHaveBeenCalled();
    });
  });

  describe("pending focus", () => {
    function withoutB(): FocusTree {
      const tree = createFocusTree();
      tree.add("root", null, 0, { kind: "row" });
      tree.add("menu", "root", 0, { kind: "column" });
      leaves(tree, "menu", 3);
      tree.add("content", "root", 1, { kind: "column" });
      tree.add("A", "content", 0, { kind: "row" });
      leaves(tree, "A", 5);
      return tree;
    }

    it("focuses an id as soon as it is added", () => {
      const tree = withoutB();
      tree.focus("A/1");
      tree.focus("B/2");
      expect(tree.current()).toBe("A/1");
      tree.add("B", "content", 1, { kind: "row" });
      leaves(tree, "B", 3);
      expect(tree.current()).toBe("B/2");
    });

    it("is cancelled by a move in between", () => {
      const tree = withoutB();
      tree.focus("A/1");
      tree.focus("B/2");
      tree.move("right");
      tree.add("B", "content", 1, { kind: "row" });
      leaves(tree, "B", 3);
      expect(tree.current()).toBe("A/2");
    });

    it("is replaced by a later focus", () => {
      const tree = withoutB();
      tree.focus("B/2");
      tree.focus("A/3");
      tree.add("B", "content", 1, { kind: "row" });
      leaves(tree, "B", 3);
      expect(tree.current()).toBe("A/3");
    });

    it("waits for a leaf when the container exists but is still empty", () => {
      const tree = withoutB();
      tree.focus("A/1");
      tree.add("B", "content", 1, { kind: "row" });
      tree.focus("B");
      expect(tree.current()).toBe("A/1");
      leaves(tree, "B", 3);
      expect(tree.current()).toBe("B/0");
    });
  });

  it("1000 moves right on a 1000-leaf row take < 50 ms", () => {
    const tree = createFocusTree();
    tree.add("r", null, 0, { kind: "row" });
    leaves(tree, "r", 1000);
    const start = performance.now();
    for (let i = 0; i < 1000; i++) tree.move("right");
    const elapsed = performance.now() - start;
    expect(tree.current()).toBe("r/999");
    expect(elapsed).toBeLessThan(50);
  });
});
