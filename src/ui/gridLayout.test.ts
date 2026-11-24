import { describe, expect, it } from "vitest";
import { gridOffset, gridWindow, posterXY } from "./gridLayout";

describe("gridLayout", () => {
  it("windows four rows around the focus row", () => {
    expect(gridWindow(1000, 0, 6)).toEqual([0, 18]);
    expect(gridWindow(1000, 40, 6)).toEqual([30, 54]);
    expect(gridWindow(10, 9, 6)).toEqual([0, 10]);
  });
  it("offsets the track so the focus row stays at focusTop", () => {
    expect(gridOffset(0, 250, 56)).toBe(0);
    expect(gridOffset(2, 250, 56)).toBe(56 - (250 + 962));
    expect(gridOffset(1, 256, 256)).toBe(-481);
  });
  it("places posters on the grid", () => {
    expect(posterXY(7, 6)).toEqual({ x: 283, y: 481 });
  });
});
