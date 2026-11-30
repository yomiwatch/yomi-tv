import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/errors";
import type { Decision, Detail, PlayRequest, PlayResponse } from "../api/types";
import type { KeyValueStore } from "../storage";
import { createRecovery, MAX_STALL_RESTARTS } from "./recovery";
import { createPlayback, type MediaEngine, type PlaybackApi } from "./session";

// ---------- fakes ----------

function flush() {
  return new Promise<void>((r) => setTimeout(r, 0));
}

function fakeClock() {
  let t = 0;
  let timers: { at: number; fn: () => void; live: boolean }[] = [];
  return {
    now: () => t,
    setTimer(fn: () => void, ms: number) {
      const timer = { at: t + ms, fn, live: true };
      timers.push(timer);
      return () => {
        timer.live = false;
      };
    },
    /** Moves time forward, firing due timers in order and letting promises settle after each. */
    async advance(ms: number) {
      const end = t + ms;
      for (;;) {
        timers = timers.filter((x) => x.live);
        const due = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        t = due.at;
        due.live = false;
        due.fn();
        await flush();
      }
      t = end;
      await flush();
    },
  };
}

type Handler = (arg?: unknown) => void;

function fakeEngine() {
  const handlers: Record<string, Handler[]> = {};
  const e = {
    t: 0,
    start: 0,
    end: 80,
    isPaused: false,
    isEnded: false,
    bw: null as number | null,
    calls: [] as string[],
    load: vi.fn((url: string, startAt = 0) => {
      e.calls.push(`load ${url}`);
      e.t = e.start + startAt;
      e.isEnded = false;
    }),
    play: vi.fn(() => {
      e.isPaused = false;
    }),
    pause: vi.fn(() => {
      e.isPaused = true;
    }),
    seek: vi.fn((m: number) => {
      e.t = m;
    }),
    mediaTime: () => e.t,
    mediaStart: () => e.start,
    playlistEnd: () => e.end,
    ended: () => e.isEnded,
    paused: () => e.isPaused,
    setRate: vi.fn(),
    setSubtitle: vi.fn(),
    on(ev: string, fn: Handler) {
      (handlers[ev] ??= []).push(fn);
    },
    emit(ev: string, arg?: unknown) {
      for (const fn of handlers[ev] ?? []) fn(arg);
    },
    bandwidth: () => e.bw,
    destroy: vi.fn(() => e.calls.push("destroy")),
  };
  return e;
}

const decision: Decision = {
  method: "remux",
  videoCodec: "copy",
  audioCodec: "copy",
  audioIndex: 1,
  audioChannels: 2,
  subtitle: "",
  subtitleIndex: -1,
  warnings: [],
};

function detail(over: Partial<Detail> = {}): Detail {
  return {
    id: 42,
    kind: "movie",
    title: "T",
    addedAt: 0,
    images: { poster: "", backdrop: "", logo: "", still: "" },
    favorite: false,
    durationS: 5400,
    audio: [
      { index: 1, codec: "eac3", language: "eng", channels: 6, default: true },
      { index: 2, codec: "aac", language: "nld", channels: 2, default: false },
    ],
    subtitles: [
      { index: 3, codec: "subrip", language: "nld", image: false, default: false, forced: false },
      { index: 4, codec: "subrip", language: "eng", image: false, default: false, forced: false },
    ],
    ...over,
  };
}

type PlayResult = Partial<PlayResponse> | Error;

function fakeApi(results: PlayResult[] = [], d: Detail = detail()) {
  const log: string[] = [];
  let n = 0;
  const api = {
    log,
    item: vi.fn(async (_id: number) => d),
    play: vi.fn(async (req: PlayRequest): Promise<PlayResponse> => {
      n++;
      log.push(`play ${req.startSeconds}`);
      const r = results.length ? results.shift()! : {};
      if (r instanceof Error) throw r;
      return {
        sessionId: `s${n}`,
        playlistUrl: `/stream/tok/s${n}/index.m3u8`,
        startSeconds: req.startSeconds,
        durationS: 5400,
        decision,
        subtitles: [],
        ...r,
      };
    }),
    playFailed: vi.fn(async (id: string, stage?: "video" | "audio") => {
      log.push(stage ? `failed ${id} ${stage}` : `failed ${id}`);
    }),
    keepalive: vi.fn(async (id: string) => {
      log.push(`keepalive ${id}`);
    }),
    putProgress: vi.fn(async (itemId: number, pos: number, dur: number, id?: string) => {
      log.push(`progress ${itemId} ${pos} ${dur} ${id}`);
    }),
    stopPlay: vi.fn(async (id: string) => {
      log.push(`stop ${id}`);
    }),
    absolute: (p: string) => `http://srv${p}`,
  };
  return api;
}

function memStore(init: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(init));
  return {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

function setup(results: PlayResult[] = [], opts: { detail?: Detail; store?: KeyValueStore } = {}) {
  const api = fakeApi(results, opts.detail);
  const engine = fakeEngine();
  const clock = fakeClock();
  const pb = createPlayback({
    api: api as PlaybackApi,
    engine: engine as MediaEngine,
    recovery: (report) => createRecovery({ report }),
    now: clock.now,
    setTimer: clock.setTimer,
    profileId: 7,
    store: opts.store ?? memStore(),
  });
  return { api, engine, clock, pb };
}

async function started(results: PlayResult[] = [], startS = 600, opts = {}) {
  const s = setup(results, opts);
  await s.pb.start(42, startS);
  s.engine.emit("playing");
  await flush();
  return s;
}

const progressCalls = (api: ReturnType<typeof fakeApi>) => api.log.filter((l) => l.startsWith("progress"));

// ---------- tests ----------

describe("session: start and position", () => {
  it("is loading until the engine plays", async () => {
    const { pb, engine } = setup();
    const p = pb.start(42, 600);
    expect(pb.state()).toEqual({ kind: "loading" });
    await p;
    expect(engine.load).toHaveBeenCalledWith("http://srv/stream/tok/s1/index.m3u8", 0);
    expect(engine.play).toHaveBeenCalled();
    expect(pb.state()).toEqual({ kind: "loading" });
    engine.emit("playing");
    expect(pb.state()).toEqual({ kind: "playing" });
    expect(pb.decision()).toEqual(decision);
    expect(pb.duration()).toBe(5400);
  });

  it("counts the position from actualStartSeconds", async () => {
    const { pb, engine } = await started([{ startSeconds: 600, actualStartSeconds: 596 }]);
    engine.t = 4;
    expect(pb.position()).toBe(600);
  });

  // A copied video starts at the keyframe before the asked time: the
  // player starts that far into the stream, so playback begins at the time
  // asked for and not a few seconds earlier (or at 0 near the start).
  it("starts the stream at the asked time when the session starts at an earlier keyframe", async () => {
    const { pb, engine } = await started([{ startSeconds: 600, actualStartSeconds: 589.6 }]);
    expect(engine.load).toHaveBeenLastCalledWith(expect.any(String), expect.closeTo(10.4, 9));
    expect(pb.position()).toBeCloseTo(600, 9);
  });

  it("starts the stream at 0 when the session starts at the asked time", async () => {
    const { engine } = await started([{ startSeconds: 600, actualStartSeconds: 600 }]);
    expect(engine.load).toHaveBeenLastCalledWith(expect.any(String), 0);
  });

  it("counts the position from startSeconds without actualStartSeconds", async () => {
    const { pb, engine } = await started([], 600);
    engine.start = 0.2;
    engine.t = 3.2;
    expect(pb.position()).toBeCloseTo(603, 9);
  });

  it("shows the requested start while loading", async () => {
    const { pb } = setup();
    void pb.start(42, 600);
    expect(pb.position()).toBe(600);
  });

  it("plays with the remembered tracks", async () => {
    const store = memStore({ "tracks.7": JSON.stringify({ audioLang: "nld", subtitleLang: "eng" }) });
    const { api } = await started([], 0, { store });
    expect(api.play).toHaveBeenCalledWith({ itemId: 42, startSeconds: 0, audioIndex: 2, subtitleIndex: 4 });
  });
});

describe("session: progress and keepalive", () => {
  it("puts progress every 10 s while playing and none while paused", async () => {
    const { pb, engine, clock, api } = await started([], 600);
    engine.t = 10;
    await clock.advance(10_000);
    expect(progressCalls(api)).toEqual(["progress 42 610 5400 s1"]);
    engine.t = 20;
    await clock.advance(10_000);
    expect(progressCalls(api)).toEqual(["progress 42 610 5400 s1", "progress 42 620 5400 s1"]);

    pb.togglePause();
    expect(pb.state()).toEqual({ kind: "paused" });
    expect(engine.pause).toHaveBeenCalled();
    expect(progressCalls(api)).toHaveLength(3); // the one on pause
    await clock.advance(60_000);
    expect(progressCalls(api)).toHaveLength(3);
  });

  it("sends keepalive every 30 s while paused, and stops when playing again", async () => {
    const { pb, clock, api, engine } = await started();
    pb.togglePause();
    await clock.advance(29_999);
    expect(api.keepalive).not.toHaveBeenCalled();
    await clock.advance(1);
    expect(api.keepalive).toHaveBeenCalledTimes(1);
    await clock.advance(30_000);
    expect(api.keepalive).toHaveBeenCalledTimes(2);
    expect(api.keepalive).toHaveBeenCalledWith("s1");

    pb.togglePause();
    expect(pb.state()).toEqual({ kind: "playing" });
    expect(engine.play).toHaveBeenCalledTimes(2);
    await clock.advance(60_000);
    expect(api.keepalive).toHaveBeenCalledTimes(2);
    expect(progressCalls(api).length).toBe(1 + 6);
  });

  it("restarts at the position when resuming after the server stopped the session", async () => {
    const { pb, clock, api, engine } = await started([], 600);
    engine.t = 30;
    api.keepalive.mockRejectedValueOnce(new ApiError(404, "session_stopped"));
    pb.togglePause();
    await clock.advance(30_000);
    pb.togglePause();
    await flush();
    expect(api.play).toHaveBeenCalledTimes(2);
    expect(api.play).toHaveBeenLastCalledWith(expect.objectContaining({ startSeconds: 630 }));
    expect(pb.state()).toEqual({ kind: "loading" });
  });

  it("keeps playing when a progress PUT fails", async () => {
    const { pb, clock, api } = await started();
    api.putProgress.mockRejectedValue(new NetworkError());
    await clock.advance(20_000);
    expect(api.putProgress).toHaveBeenCalledTimes(2);
    expect(pb.state()).toEqual({ kind: "playing" });
  });
});

describe("session: stop", () => {
  it("sends progress, then DELETE, and destroys the engine", async () => {
    const { pb, engine, api, clock } = await started([], 600);
    engine.t = 12;
    await pb.stop();
    expect(api.log.slice(-2)).toEqual(["progress 42 612 5400 s1", "stop s1"]);
    expect(engine.destroy).toHaveBeenCalled();
    await clock.advance(120_000);
    expect(progressCalls(api)).toHaveLength(1);
    expect(api.keepalive).not.toHaveBeenCalled();
  });

  it("ignores errors from progress and DELETE", async () => {
    const { pb, engine, api } = await started();
    api.putProgress.mockRejectedValue(new NetworkError());
    api.stopPlay.mockRejectedValue(new NetworkError());
    await expect(pb.stop()).resolves.toBeUndefined();
    expect(api.stopPlay).toHaveBeenCalledWith("s1");
    expect(engine.destroy).toHaveBeenCalled();
    expect(pb.state().kind).not.toBe("failed");
  });

  it("stops a session whose play answer arrives after stop, without failing", async () => {
    const { pb, engine, api } = setup();
    let resolve!: (r: PlayResponse) => void;
    api.play.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const p = pb.start(42, 600);
    await flush();
    await pb.stop();
    resolve({
      sessionId: "late",
      playlistUrl: "/x.m3u8",
      startSeconds: 600,
      durationS: 5400,
      decision,
      subtitles: [],
    });
    await p;
    expect(api.stopPlay).toHaveBeenCalledWith("late");
    expect(engine.load).not.toHaveBeenCalled();
    expect(pb.state().kind).not.toBe("failed");
  });

  it("does not fail when a play request it no longer waits for errors out", async () => {
    const { pb, api } = setup();
    let reject!: (e: unknown) => void;
    api.play.mockImplementationOnce(() => new Promise((_, r) => (reject = r)));
    const p = pb.start(42, 600);
    await flush();
    await pb.stop();
    reject(new NetworkError("aborted"));
    await p;
    expect(pb.state().kind).not.toBe("failed");
  });

  it("silences the engine at once, before the network calls finish", async () => {
    const { pb, engine, api } = await started([], 600);
    engine.t = 12;
    let resolveProgress!: () => void;
    api.putProgress.mockImplementationOnce(() => new Promise<void>((r) => (resolveProgress = r)));
    const p = pb.stop();
    expect(engine.destroy).toHaveBeenCalled();
    expect(api.stopPlay).not.toHaveBeenCalled();
    expect(api.putProgress).toHaveBeenLastCalledWith(42, 612, 5400, "s1");
    resolveProgress();
    await p;
    expect(api.stopPlay).toHaveBeenCalledWith("s1");
  });

  it("saves the position when stopped while a restart is pending", async () => {
    const { pb, api } = await started([], 600);
    api.play.mockImplementationOnce(() => new Promise(() => {}));
    void pb.seekTo(1000);
    await flush();
    await pb.stop();
    expect(api.putProgress).toHaveBeenLastCalledWith(42, 1000, 5400);
  });

  it("saves no progress when no session was ever opened", async () => {
    const { pb, api } = setup([new ApiError(403, "age_restricted")]);
    await pb.start(42, 600);
    await pb.stop();
    expect(api.putProgress).not.toHaveBeenCalled();
  });

  it("ignores engine events after stop", async () => {
    const { pb, engine, api } = await started();
    await pb.stop();
    engine.emit("fatal", { kind: "network" });
    engine.emit("fatal", { kind: "media" });
    await flush();
    expect(pb.state().kind).not.toBe("failed");
    expect(api.playFailed).not.toHaveBeenCalled();
  });
});

describe("session: server errors", () => {
  it("retries stream_not_ready once and plays", async () => {
    const { pb, engine, api } = setup([new ApiError(502, "stream_not_ready")]);
    await pb.start(42, 600);
    engine.emit("playing");
    expect(api.play).toHaveBeenCalledTimes(2);
    expect(pb.state()).toEqual({ kind: "playing" });
  });

  it("fails after stream_not_ready twice", async () => {
    const { pb, api, engine } = setup([new ApiError(502, "stream_not_ready"), new ApiError(502, "stream_not_ready")]);
    await pb.start(42, 600);
    expect(api.play).toHaveBeenCalledTimes(2);
    expect(engine.load).not.toHaveBeenCalled();
    expect(pb.state()).toEqual({ kind: "failed", code: "stream_not_ready" });
  });

  it.each(["transcoder_busy", "ffmpeg_failed", "transcode_dir_full", "age_restricted", "file_unreadable"])(
    "fails with %s",
    async (code) => {
      const { pb, api } = setup([new ApiError(502, code)]);
      await pb.start(42, 600);
      expect(api.play).toHaveBeenCalledTimes(1);
      expect(pb.state()).toEqual({ kind: "failed", code });
    },
  );

  it("fails with network when the server cannot be reached", async () => {
    const { pb } = setup([new NetworkError()]);
    await pb.start(42, 600);
    expect(pb.state()).toEqual({ kind: "failed", code: "network" });
  });

  it("fails with the code when the item cannot be loaded", async () => {
    const { pb, api } = setup();
    api.item.mockRejectedValueOnce(new ApiError(404, "item_not_found"));
    await pb.start(42, 600);
    expect(api.play).not.toHaveBeenCalled();
    expect(pb.state()).toEqual({ kind: "failed", code: "item_not_found" });
  });

  it("can start again after a failure", async () => {
    const { pb, engine } = setup([new ApiError(503, "transcoder_busy")]);
    await pb.start(42, 600);
    expect(pb.state().kind).toBe("failed");
    await pb.start(42, 600);
    engine.emit("playing");
    expect(pb.state()).toEqual({ kind: "playing" });
  });
});

describe("session: playback safety net", () => {
  it("fails with network on a fatal network error, without reporting /failed", async () => {
    const { pb, engine, api } = await started();
    engine.emit("fatal", { kind: "network" });
    await flush();
    expect(pb.state()).toEqual({ kind: "failed", code: "network" });
    expect(api.playFailed).not.toHaveBeenCalled();
    expect(api.play).toHaveBeenCalledTimes(1);
  });

  it("reports a media fatal and restarts at the current position", async () => {
    const { pb, engine, api } = await started([], 600);
    engine.t = 25;
    engine.emit("fatal", { kind: "media", stage: "video" });
    await flush();
    expect(api.log).toEqual(["play 600", "failed s1 video", "stop s1", "play 625"]);
    expect(pb.state()).toEqual({ kind: "retrying", attempt: 2 });
    expect(engine.load).toHaveBeenLastCalledWith("http://srv/stream/tok/s2/index.m3u8", 0);
    engine.emit("playing");
    expect(pb.state()).toEqual({ kind: "playing" });
  });

  it("shows retrying while the failure report is still pending", async () => {
    const { pb, engine, api } = await started([], 600);
    let resolveReport!: () => void;
    api.playFailed.mockImplementationOnce(() => new Promise<void>((r) => (resolveReport = r)));
    engine.emit("fatal", { kind: "media" });
    expect(pb.state()).toEqual({ kind: "retrying", attempt: 2 });
    expect(engine.pause).toHaveBeenCalled();
    await flush();
    expect(api.play).toHaveBeenCalledTimes(1);
    resolveReport();
    await flush();
    expect(api.play).toHaveBeenCalledTimes(2);
    expect(pb.state()).toEqual({ kind: "retrying", attempt: 2 });
  });

  it("restarts with the same track indexes", async () => {
    const store = memStore({ "tracks.7": JSON.stringify({ audioLang: "nld" }) });
    const { engine, api } = await started([], 600, { store });
    engine.emit("fatal", { kind: "media" });
    await flush();
    expect(api.play).toHaveBeenLastCalledWith({ itemId: 42, startSeconds: 600, audioIndex: 2, subtitleIndex: null });
  });

  it("gives up with cannot_play after the fourth start", async () => {
    const { pb, engine, api } = await started();
    for (let i = 0; i < 4; i++) {
      engine.emit("fatal", { kind: "media" });
      await flush();
      if (i < 3) engine.emit("playing");
    }
    expect(api.play).toHaveBeenCalledTimes(4);
    expect(api.playFailed).toHaveBeenCalledTimes(3);
    expect(api.playFailed.mock.calls.map((c) => c[0])).toEqual(["s1", "s2", "s3"]);
    expect(pb.state()).toEqual({ kind: "failed", code: "cannot_play" });
    expect(api.stopPlay).toHaveBeenLastCalledWith("s4");
  });

  it("gives up when the server has no heavier step", async () => {
    const { pb, engine, api } = await started();
    api.playFailed.mockRejectedValue(new ApiError(409, "no_heavier_step"));
    engine.emit("fatal", { kind: "media" });
    await flush();
    expect(pb.state()).toEqual({ kind: "failed", code: "cannot_play" });
    expect(api.play).toHaveBeenCalledTimes(1);
  });

  it("handles a burst of fatals as one failure", async () => {
    const { engine, api } = await started();
    engine.emit("fatal", { kind: "media", stage: "audio" });
    engine.emit("fatal", { kind: "media" });
    engine.emit("stall");
    await flush();
    expect(api.playFailed).toHaveBeenCalledTimes(1);
    expect(api.play).toHaveBeenCalledTimes(2);
  });

  /** Three stalls within 60 s while playing. */
  async function stallOut(s: Awaited<ReturnType<typeof started>>) {
    for (let i = 0; i < 3; i++) {
      s.engine.emit("stall");
      s.engine.emit("playing");
      await s.clock.advance(20_000);
    }
  }

  it("restarts at the current position after 3 stalls within 60 s, without reporting /failed", async () => {
    const s = await started([], 600);
    s.engine.t = 30;
    await stallOut(s);
    expect(s.api.playFailed).not.toHaveBeenCalled();
    expect(s.api.play).toHaveBeenCalledTimes(2);
    expect(s.api.play).toHaveBeenLastCalledWith(expect.objectContaining({ startSeconds: 630 }));
  });

  it("does not count a stall restart as a play attempt", async () => {
    const s = await started();
    await stallOut(s);
    s.engine.emit("playing");
    await flush();
    for (let i = 0; i < 3; i++) {
      s.engine.emit("fatal", { kind: "media" });
      await flush();
      s.engine.emit("playing");
    }
    // 1 start + 1 stall restart + 3 fatal restarts: the fatal budget is untouched.
    expect(s.api.play).toHaveBeenCalledTimes(5);
    expect(s.api.playFailed).toHaveBeenCalledTimes(3);
    expect(s.pb.state()).toEqual({ kind: "playing" });
  });

  it("fails with playback_stalled after MAX_STALL_RESTARTS stall restarts", async () => {
    const s = await started();
    for (let i = 0; i < MAX_STALL_RESTARTS; i++) {
      await stallOut(s);
      s.engine.emit("playing");
      await flush();
    }
    expect(s.api.play).toHaveBeenCalledTimes(1 + MAX_STALL_RESTARTS);
    await stallOut(s);
    expect(s.pb.state()).toEqual({ kind: "failed", code: "playback_stalled" });
    expect(s.api.play).toHaveBeenCalledTimes(1 + MAX_STALL_RESTARTS);
    expect(s.api.playFailed).not.toHaveBeenCalled();
    expect(s.api.stopPlay).toHaveBeenLastCalledWith(`s${1 + MAX_STALL_RESTARTS}`);
  });

  it("does not count stalls spread over more than 60 s", async () => {
    const { engine, api, clock } = await started();
    for (let i = 0; i < 3; i++) {
      engine.emit("stall");
      engine.emit("playing");
      await clock.advance(30_500);
    }
    expect(api.playFailed).not.toHaveBeenCalled();
  });

  it("does not count waiting while seeking or paused", async () => {
    const { pb, engine, api } = await started([], 600);
    for (let i = 0; i < 3; i++) {
      await pb.seekTo(610 + i);
      engine.emit("stall");
    }
    pb.togglePause();
    engine.emit("stall");
    engine.emit("stall");
    await flush();
    expect(api.playFailed).not.toHaveBeenCalled();
  });
});

describe("session: one long stall", () => {
  it("restarts with the measured bandwidth after one stall of over 15 s, without reporting /failed", async () => {
    const s = await started([], 600);
    s.engine.bw = 900;
    s.engine.t = 30;
    s.engine.emit("stall");
    await s.clock.advance(16_000);
    expect(s.api.play).toHaveBeenCalledTimes(2);
    expect(s.api.play.mock.calls[1][0]).toEqual(expect.objectContaining({ startSeconds: 630, bandwidthKbps: 900 }));
    expect(s.api.playFailed).not.toHaveBeenCalled();
  });

  it("does not restart for a stall of 10 s that ends in playing", async () => {
    const s = await started();
    s.engine.emit("stall");
    await s.clock.advance(10_000);
    s.engine.emit("playing");
    await s.clock.advance(60_000);
    expect(s.api.play).toHaveBeenCalledTimes(1);
  });

  it("counts a long stall against MAX_STALL_RESTARTS", async () => {
    const s = await started();
    for (let i = 0; i < MAX_STALL_RESTARTS; i++) {
      s.engine.emit("stall");
      await s.clock.advance(16_000);
      s.engine.emit("playing");
      await flush();
    }
    expect(s.api.play).toHaveBeenCalledTimes(1 + MAX_STALL_RESTARTS);
    s.engine.emit("stall");
    await s.clock.advance(16_000);
    expect(s.pb.state()).toEqual({ kind: "failed", code: "playback_stalled" });
  });

  it("does not fire after stop", async () => {
    const s = await started();
    s.engine.emit("stall");
    await s.clock.advance(5_000);
    await s.pb.stop();
    await s.clock.advance(60_000);
    expect(s.api.play).toHaveBeenCalledTimes(1);
  });

  it("does not fire after a pause during the stall", async () => {
    const s = await started();
    s.engine.emit("stall");
    s.pb.togglePause();
    await s.clock.advance(20_000);
    expect(s.api.play).toHaveBeenCalledTimes(1);
  });
});

describe("session: stall detection after an in-buffer seek", () => {
  it("counts stalls again once the seek is done, also without a playing event", async () => {
    const { pb, engine, api, clock } = await started([], 600);
    await pb.seekTo(650);
    engine.emit("stall"); // while seeking: expected
    engine.emit("seeked"); // in the buffer: no "playing" follows
    for (let i = 0; i < 3; i++) {
      engine.emit("stall");
      await clock.advance(10_000);
    }
    expect(api.play).toHaveBeenCalledTimes(2);
    expect(pb.state()).toEqual({ kind: "retrying", attempt: 1 });
  });

  it("ignores a seeked event of a stream that is no longer attached", async () => {
    const { pb, engine, api, clock } = await started([], 600);
    await pb.stop();
    engine.emit("seeked");
    for (let i = 0; i < 3; i++) {
      engine.emit("stall");
      await clock.advance(10_000);
    }
    expect(api.play).toHaveBeenCalledTimes(1);
  });
});

describe("session: bandwidth", () => {
  /** Three stalls within 60 s while playing. */
  async function stallOut(s: Awaited<ReturnType<typeof started>>) {
    for (let i = 0; i < 3; i++) {
      s.engine.emit("stall");
      s.engine.emit("playing");
      await s.clock.advance(20_000);
    }
  }

  it("sends no bandwidth on a first start", async () => {
    const { api } = await started();
    expect(api.play.mock.calls[0][0]).not.toHaveProperty("bandwidthKbps");
  });

  it("sends the measured bandwidth on a stall restart", async () => {
    const s = await started();
    s.engine.bw = 2500;
    await stallOut(s);
    expect(s.api.play).toHaveBeenCalledTimes(2);
    expect(s.api.play.mock.calls[0][0]).not.toHaveProperty("bandwidthKbps");
    expect(s.api.play.mock.calls[1][0]).toEqual(expect.objectContaining({ bandwidthKbps: 2500 }));
  });

  it("uses a remembered bandwidth only when fresh", async () => {
    const fresh = memStore({ bandwidth: JSON.stringify({ kbps: 1800, at: -10 * 60_000 }) });
    const a = await started([], 600, { store: fresh });
    expect(a.api.play.mock.calls[0][0]).toEqual(expect.objectContaining({ bandwidthKbps: 1800 }));
    const stale = memStore({ bandwidth: JSON.stringify({ kbps: 1800, at: -40 * 60_000 }) });
    const b = await started([], 600, { store: stale });
    expect(b.api.play.mock.calls[0][0]).not.toHaveProperty("bandwidthKbps");
  });

  it("prefers the live measurement over the remembered one", async () => {
    const store = memStore({ bandwidth: JSON.stringify({ kbps: 1800, at: 0 }) });
    const s = setup([], { store });
    s.engine.bw = 3333.4;
    await s.pb.start(42, 0);
    expect(s.api.play.mock.calls[0][0]).toEqual(expect.objectContaining({ bandwidthKbps: 3333 }));
  });

  it("remembers the bandwidth when stopping", async () => {
    const inner = memStore();
    const s = setup([], {
      store: {
        ...inner,
        set: (k, v) => {
          s.engine.calls.push(`set ${k}`);
          inner.set(k, v);
        },
      },
    });
    await s.pb.start(42, 600);
    s.engine.emit("playing");
    s.engine.bw = 4100;
    await s.pb.stop();
    expect(JSON.parse(inner.get("bandwidth")!).kbps).toBe(4100);
    expect(s.engine.calls.slice(-2)).toEqual(["set bandwidth", "destroy"]);
  });

  it("remembers the bandwidth when playback fails", async () => {
    const store = memStore();
    const s = await started([], 600, { store });
    s.engine.bw = 1500;
    s.engine.emit("fatal", { kind: "network" });
    expect(s.pb.state()).toEqual({ kind: "failed", code: "network" });
    expect(JSON.parse(store.get("bandwidth")!).kbps).toBe(1500);
  });

  it("remembers the bandwidth before a restart", async () => {
    const store = memStore();
    const s = await started([], 600, { store });
    s.engine.bw = 2200;
    await s.pb.seekTo(4000);
    expect(JSON.parse(store.get("bandwidth")!).kbps).toBe(2200);
  });
});

describe("session: seeking and tracks", () => {
  it("seeks inside the made part without a new session", async () => {
    const { pb, engine, api } = await started([], 600);
    await pb.seekTo(650);
    expect(engine.seek).toHaveBeenCalledWith(50);
    expect(api.play).toHaveBeenCalledTimes(1);
    expect(pb.position()).toBe(650);
  });

  it("restarts the session for a seek beyond the made part", async () => {
    const store = memStore({ "tracks.7": JSON.stringify({ audioLang: "nld", subtitleLang: "eng" }) });
    const { pb, engine, api } = await started([], 600, { store });
    await pb.seekTo(700);
    expect(api.log).toEqual(["play 600", "stop s1", "play 700"]);
    expect(api.play).toHaveBeenLastCalledWith({ itemId: 42, startSeconds: 700, audioIndex: 2, subtitleIndex: 4 });
    expect(pb.state()).toEqual({ kind: "loading" });
    expect(pb.position()).toBe(700);
    engine.emit("playing");
    expect(pb.state()).toEqual({ kind: "playing" });
  });

  it("clamps a seek to the title", async () => {
    const { pb, api } = await started([], 600);
    await pb.seekTo(-50);
    expect(api.play).toHaveBeenLastCalledWith(expect.objectContaining({ startSeconds: 0 }));
  });

  it("restarts a seek past the end one second before the end", async () => {
    const { pb, api } = await started([], 600);
    await pb.seekTo(99_999);
    expect(api.play).toHaveBeenLastCalledWith(expect.objectContaining({ startSeconds: 5399 }));
  });

  it("restarts with the new tracks at the current position", async () => {
    const { pb, engine, api } = await started([], 600);
    engine.t = 10;
    await pb.changeTracks(2, 3);
    expect(api.log).toEqual(["play 600", "stop s1", "play 610"]);
    expect(api.play).toHaveBeenLastCalledWith({ itemId: 42, startSeconds: 610, audioIndex: 2, subtitleIndex: 3 });
  });

  it("loads the text subtitle the server chose, shifted to media time", async () => {
    const vtt: Decision = { ...decision, subtitle: "vtt", subtitleIndex: 4 };
    const { engine } = await started([
      {
        startSeconds: 600,
        actualStartSeconds: 596,
        decision: vtt,
        subtitles: [{ index: 4, language: "eng", url: "/subtitles/9/4.vtt" }],
      },
    ]);
    expect(engine.setSubtitle).toHaveBeenLastCalledWith("http://srv/subtitles/9/4.vtt", 596);
  });

  it("shows no subtitle when remembered off, even if the server sends one", async () => {
    const store = memStore({ "tracks.7": JSON.stringify({ subtitleLang: "off" }) });
    const vtt: Decision = { ...decision, subtitle: "vtt", subtitleIndex: 4 };
    const { engine, api } = await started(
      [{ decision: vtt, subtitles: [{ index: 4, language: "eng", url: "/subtitles/9/4.vtt" }] }],
      600,
      { store },
    );
    expect(api.play).toHaveBeenCalledWith(expect.objectContaining({ subtitleIndex: null }));
    expect(engine.setSubtitle).not.toHaveBeenCalledWith(expect.any(String), expect.anything());
  });

  it("turns subtitles off when changing to no subtitle", async () => {
    const vtt: Decision = { ...decision, subtitle: "vtt", subtitleIndex: 4 };
    const subs = [{ index: 4, language: "eng", url: "/subtitles/9/4.vtt" }];
    const { pb, engine } = await started([{ decision: vtt, subtitles: subs }, { decision: vtt, subtitles: subs }]);
    expect(engine.setSubtitle).toHaveBeenLastCalledWith("http://srv/subtitles/9/4.vtt", 600);
    await pb.changeTracks(null, null);
    engine.emit("playing");
    expect(engine.setSubtitle).toHaveBeenLastCalledWith(null, 0);
  });
});

describe("session: end", () => {
  it("ends, saves the position and stops reporting", async () => {
    const { pb, engine, api, clock } = await started([], 600);
    engine.t = 4800;
    engine.isEnded = true;
    engine.emit("ended");
    await flush();
    expect(pb.state()).toEqual({ kind: "ended" });
    expect(progressCalls(api)).toEqual(["progress 42 5400 5400 s1"]);
    await clock.advance(60_000);
    expect(progressCalls(api)).toHaveLength(1);
  });
});
