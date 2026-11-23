import { cleanup, render, screen } from "@solidjs/testing-library";
import { createSignal, Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FocusTree } from "./engine";
import { FocusNode, FocusRoot, useFocused, useFocusTree } from "./solid";

function Leaf(props: { id: string; index: number; onOk?: () => void }) {
  return (
    <FocusNode id={props.id} kind="leaf" index={props.index} onOk={props.onOk}>
      <LeafView id={props.id} />
    </FocusNode>
  );
}

function LeafView(props: { id: string }) {
  const focused = useFocused(props.id);
  return <div data-testid={props.id} data-focused={focused() ? "yes" : "no"} />;
}

function RowState() {
  const focused = useFocused("r");
  return <div data-testid="row-state" data-focused={focused() ? "yes" : "no"} />;
}

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const state = (id: string) => screen.getByTestId(id).dataset.focused;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Solid focus binding", () => {
  it("moves focus on arrow keys and reports it through useFocused", async () => {
    const okB = vi.fn();
    render(() => (
      <FocusRoot>
        <FocusNode id="r" kind="row" index={0}>
          <Leaf id="r/a" index={0} />
          <Leaf id="r/b" index={1} onOk={okB} />
          <Leaf id="r/c" index={2} />
          <RowState />
        </FocusNode>
      </FocusRoot>
    ));
    await Promise.resolve();
    expect(state("r/a")).toBe("yes");
    expect(state("row-state")).toBe("yes");

    press("ArrowRight");
    expect(state("r/a")).toBe("no");
    expect(state("r/b")).toBe("yes");
    expect(state("r/c")).toBe("no");
    expect(state("row-state")).toBe("yes");

    press("Enter");
    expect(okB).toHaveBeenCalledTimes(1);
  });

  it("removes a leaf from the tree when it unmounts", () => {
    const [showC, setShowC] = createSignal(true);
    let tree!: FocusTree;
    function Probe() {
      tree = useFocusTree();
      return null;
    }
    render(() => (
      <FocusRoot>
        <Probe />
        <FocusNode id="r" kind="row" index={0}>
          <Leaf id="r/a" index={0} />
          <Leaf id="r/b" index={1} />
          <Show when={showC()}>
            <Leaf id="r/c" index={2} />
          </Show>
        </FocusNode>
      </FocusRoot>
    ));
    tree.focus("r/c");
    expect(state("r/c")).toBe("yes");

    setShowC(false);
    expect(tree.current()).toBe("r/b");
    expect(state("r/b")).toBe("yes");
    expect(tree.move("right")).toBe(false);
  });

  it("in production ignores a duplicate id; unmounting the duplicate keeps the original", () => {
    vi.stubEnv("DEV", false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [showDup, setShowDup] = createSignal(true);
    const okOriginal = vi.fn();
    const okDup = vi.fn();
    let tree!: FocusTree;
    function Probe() {
      tree = useFocusTree();
      return null;
    }
    render(() => (
      <FocusRoot>
        <Probe />
        <FocusNode id="r" kind="row" index={0}>
          <Leaf id="r/a" index={0} />
          <Leaf id="r/b" index={1} onOk={okOriginal} />
          <Show when={showDup()}>
            <FocusNode id="r/b" kind="leaf" index={2} onOk={okDup}>
              <FocusNode id="r/b/inner" kind="leaf" index={0} />
            </FocusNode>
          </Show>
        </FocusNode>
      </FocusRoot>
    ));
    expect(warn).toHaveBeenCalledTimes(1);

    tree.focus("r/a");
    expect(tree.move("right")).toBe(true);
    expect(tree.current()).toBe("r/b");
    expect(tree.move("right")).toBe(false);

    setShowDup(false);
    expect(tree.current()).toBe("r/b");
    expect(state("r/b")).toBe("yes");
    press("Enter");
    expect(okOriginal).toHaveBeenCalledTimes(1);
    expect(okDup).not.toHaveBeenCalled();
  });
});
