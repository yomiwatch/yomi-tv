import { afterEach, describe, expect, it, vi } from "vitest";
import { createFocusTree, engineProbes, type FocusTree, type NodeOptions } from "./engine";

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

/** Lets the engine settle a batch of synchronous adds (it resolves in a microtask). */
const settled = () => Promise.resolve();

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("focus tree", () => {
  it("focuses the root's entry leaf once the first mount batch is in", async () => {
    const tree = build();
    await settled();
    expect(tree.current()).toBe("menu/0");
  });

  it("auto-focus honours an ancestor's entry when its leaves mount in one batch", async () => {
    const tree = createFocusTree();
    tree.add("r", null, 0, { kind: "row", entry: () => 2 });
    leaves(tree, "r", 3);
    await settled();
    expect(tree.current()).toBe("r/2");
  });

  it("falls back to memory when entry() is not a finite number", () => {
    const tree = build({ b: { entry: () => NaN } });
    tree.focus("B/1");
    tree.focus("A/0");
    tree.move("down");
    expect(tree.current()).toBe("B/1");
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

    it("is deferred for the fallback after a removal and skipped if focus moved on", async () => {
      const tree = createFocusTree();
      const onB = vi.fn();
      const onC = vi.fn();
      tree.add("r", null, 0, { kind: "row" });
      tree.add("a", "r", 0, { kind: "leaf" });
      tree.add("b", "r", 1, { kind: "leaf", onFocus: onB });
      tree.add("c", "r", 2, { kind: "leaf", onFocus: onC });
      tree.focus("a");
      tree.remove("a");
      expect(tree.current()).toBe("b");
      expect(onB).not.toHaveBeenCalled();
      tree.focus("c");
      expect(onC).toHaveBeenCalledTimes(1);
      await settled();
      expect(onB).not.toHaveBeenCalled();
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

    it("waits for a leaf when the container exists but is still empty", async () => {
      const tree = withoutB();
      tree.focus("A/1");
      tree.add("B", "content", 1, { kind: "row" });
      tree.focus("B");
      expect(tree.current()).toBe("A/1");
      leaves(tree, "B", 3);
      await settled();
      expect(tree.current()).toBe("B/0");
    });

    it("pending() is the id waiting to be focused, null once resolved or cancelled", () => {
      const tree = withoutB();
      tree.focus("A/1");
      expect(tree.pending()).toBeNull();
      tree.focus("B/2");
      expect(tree.pending()).toBe("B/2");
      tree.move("right");
      expect(tree.pending()).toBeNull();
      tree.focus("B/2");
      tree.add("B", "content", 1, { kind: "row" });
      leaves(tree, "B", 3);
      expect(tree.pending()).toBeNull();
    });

    it("resolves a pending container at its entry once its leaves are in", async () => {
      const tree = withoutB();
      tree.focus("A/1");
      tree.focus("B");
      tree.add("B", "content", 1, { kind: "row", entry: () => 2 });
      leaves(tree, "B", 3);
      await settled();
      expect(tree.current()).toBe("B/2");
    });
  });

  describe("invalid registrations", () => {
    it("throw in dev", () => {
      const tree = build();
      expect(() => tree.add("A/1", "A", 9, { kind: "leaf" })).toThrow(/duplicate id "A\/1"/);
      expect(() => tree.add("root2", null, 0, { kind: "row" })).toThrow(/second root/);
    });

    it("are ignored with a warning in production; the original keeps working", () => {
      vi.stubEnv("DEV", false);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const tree = build();
      const okDup = vi.fn();
      expect(tree.add("A/1", "B", 9, { kind: "leaf", onOk: okDup })).toBe(false);
      expect(tree.add("root2", null, 0, { kind: "row" })).toBe(false);
      expect(tree.add("x", "nope", 0, { kind: "leaf" })).toBe(false);
      expect(tree.add("y", "A/0", 0, { kind: "leaf" })).toBe(false);
      expect(warn).toHaveBeenCalledTimes(4);

      tree.focus("A/0");
      tree.move("right");
      expect(tree.current()).toBe("A/1");
      tree.ok();
      expect(okDup).not.toHaveBeenCalled();
      tree.focus("B/2");
      expect(tree.move("right")).toBe(false);
    });
  });

  it("a move looks at O(log n) children, not the whole row", () => {
    // Counts the child entries the engine inspects (a test hook), not wall-clock time, so load can't make it flaky.
    function probesPerMove(n: number): number {
      const tree = createFocusTree();
      tree.add("r", null, 0, { kind: "row" });
      leaves(tree, "r", n);
      tree.focus("r/0");
      const before = engineProbes.count;
      for (let i = 0; i < n - 1; i++) tree.move("right");
      expect(tree.current()).toBe(`r/${n - 1}`);
      return (engineProbes.count - before) / (n - 1);
    }
    const small = probesPerMove(16);
    const large = probesPerMove(1024);
    // log2 grows 4 → 10 (2.5×) while n grows 64×; linear work would be hundreds of probes per move.
    expect(large).toBeLessThan(2 * Math.log2(1024) + 4);
    expect(large / small).toBeLessThan(4);
  });
});
