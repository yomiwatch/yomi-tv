import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot } from "../nav/solid";
import { Button } from "./Button";
import { Loading } from "./Loading";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Loading", () => {
  it("shows nothing for 300 ms, then the spinner", () => {
    vi.useFakeTimers();
    const { container } = render(() => <Loading />);
    expect(container.querySelector(".loading__spinner")).toBeNull();
    vi.advanceTimersByTime(299);
    expect(container.querySelector(".loading__spinner")).toBeNull();
    vi.advanceTimersByTime(1);
    expect(container.querySelector(".loading__spinner")).not.toBeNull();
  });
});

describe("Button", () => {
  it("marks only the focused button (white fill, no ring) and calls onOk", async () => {
    const ok = vi.fn();
    render(() => (
      <FocusRoot>
        <FocusNode id="r" kind="row" index={0}>
          <Button id="a" index={0} onOk={ok}>
            Play
          </Button>
          <Button id="b" index={1}>
            More info
          </Button>
        </FocusNode>
      </FocusRoot>
    ));
    // the first focus settles in a microtask after the mount (focus engine)
    await Promise.resolve();
    const a = screen.getByText("Play");
    const b = screen.getByText("More info");
    expect(a.classList.contains("btn--focused")).toBe(true);
    expect(b.classList.contains("btn--focused")).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
