import { describe, expect, it } from "vitest";
import { seekPlan, seekStep, titleTime } from "./timeline";

describe("titleTime", () => {
  it("maps media time to title time from the session start", () => {
    expect(titleTime(600, 3.2, 0.2)).toBeCloseTo(603, 9);
  });
});

describe("seekPlan", () => {
  const s = { sessionStart: 600, mediaStart: 0, playlistEnd: 80 };

  it("seeks inside the made part of the session", () => {
    expect(seekPlan(650, s)).toEqual({ kind: "inSession", mediaTime: 50 });
  });

  it("restarts beyond the made part", () => {
    expect(seekPlan(700, s)).toEqual({ kind: "restart", startSeconds: 700 });
  });

  it("restarts before the session start", () => {
    expect(seekPlan(590, s)).toEqual({ kind: "restart", startSeconds: 590 });
  });

  it("keeps a 2 s margin before the playlist end", () => {
    expect(seekPlan(678, s)).toEqual({ kind: "inSession", mediaTime: 78 });
    expect(seekPlan(679, s)).toEqual({ kind: "restart", startSeconds: 679 });
  });

  it("adds the media start to the media time", () => {
    expect(seekPlan(650, { sessionStart: 600, mediaStart: 0.2, playlistEnd: 80.2 })).toEqual({
      kind: "inSession",
      mediaTime: 50.2,
    });
  });
});

describe("seekStep", () => {
  it("grows with how long the key is held", () => {
    expect(seekStep(0)).toBe(10);
    expect(seekStep(500)).toBe(10);
    expect(seekStep(2000)).toBe(30);
    expect(seekStep(4000)).toBe(60);
  });
});
