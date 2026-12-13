import { describe, expect, it } from "vitest";
import { applyStage, stageFit } from "./stage";

describe("stageFit", () => {
  it("is the identity at 1920×1080", () => {
    expect(stageFit(1920, 1080)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("scales a 1280×720 viewport down to two thirds", () => {
    const f = stageFit(1280, 720);
    expect(f.scale).toBeCloseTo(2 / 3, 6);
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.y).toBeCloseTo(0, 6);
  });

  it("scales a 3840×2160 viewport up to 2", () => {
    expect(stageFit(3840, 2160)).toEqual({ scale: 2, x: 0, y: 0 });
  });

  it("letterboxes a wider viewport, centred horizontally", () => {
    // 2560×1080 (21:9): height limits, scale 1, 320 px bars left and right
    expect(stageFit(2560, 1080)).toEqual({ scale: 1, x: 320, y: 0 });
  });

  it("letterboxes a taller viewport, centred vertically", () => {
    // 1920×1200 (16:10): width limits, scale 1, 60 px bars top and bottom
    expect(stageFit(1920, 1200)).toEqual({ scale: 1, x: 0, y: 60 });
  });

  it("falls back to the identity for a zero or missing size", () => {
    expect(stageFit(0, 0)).toEqual({ scale: 1, x: 0, y: 0 });
    expect(stageFit(Number.NaN, 720)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

describe("applyStage", () => {
  function fakeWindow(w: number, h: number) {
    const listeners = new Set<() => void>();
    return {
      innerWidth: w,
      innerHeight: h,
      addEventListener: (_: "resize", fn: () => void) => listeners.add(fn),
      removeEventListener: (_: "resize", fn: () => void) => listeners.delete(fn),
      resize(nw: number, nh: number) {
        this.innerWidth = nw;
        this.innerHeight = nh;
        for (const fn of listeners) fn();
      },
      listeners,
    };
  }

  // As the DOM serializes a transform (newer jsdom shortens "translate(0px, 0px)" and rounds the scale).
  const css = (transform: string): string => {
    const probe = document.createElement("div");
    probe.style.transform = transform;
    return probe.style.transform;
  };

  it("sets the transform at once and follows resizes", () => {
    const el = document.createElement("div");
    const win = fakeWindow(1280, 720);
    const stop = applyStage(el, win);
    expect(el.style.transform).toBe(css("translate(0px, 0px) scale(0.6666666666666666)"));
    win.resize(1920, 1080);
    expect(el.style.transform).toBe(css("translate(0px, 0px) scale(1)"));
    stop();
    expect(win.listeners.size).toBe(0);
  });
});
