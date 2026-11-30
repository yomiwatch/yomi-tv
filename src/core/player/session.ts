// One title's playback against the Yomi server: the play session, progress
// reports, keepalive while paused, seeking (inside the session or with a new
// one), track changes and the safety net. The engine, the clock and the API
// are injected, so all of this runs in tests without a <video>.
import { createSignal } from "solid-js";
import { ApiError, NetworkError } from "../api/errors";
import type { TvApi } from "../api/tv";
import type { Decision, Detail, PlayRequest, PlayResponse } from "../api/types";
import { storage, type KeyValueStore } from "../storage";
import { createRecovery, LONG_STALL_MS, type Recovery, type Stage } from "./recovery";
import { rememberBandwidth, rememberedBandwidth } from "./throughput";
import { seekPlan, titleTime } from "./timeline";
import { chooseTracks, rememberedTracks } from "./tracks";

export interface MediaEngine {
  /** startAt: stream seconds to start at (the session's first keyframe can lie before the asked time). */
  load(url: string, startAt: number): void;
  play(): void;
  pause(): void;
  seek(mediaTime: number): void;
  mediaTime(): number;
  /** Start of the first fragment, in media time. */
  mediaStart(): number;
  /** Media time the playlist currently reaches. */
  playlistEnd(): number;
  ended(): boolean;
  paused(): boolean;
  setRate(r: number): void;
  /** Shows one WebVTT subtitle with its cues shifted by -offset, or none. */
  setSubtitle(url: string | null, offset: number): void;
  on(ev: "fatal", fn: (e: { kind: "media" | "network"; stage?: Stage }) => void): void;
  /** stall = the element's "waiting"; seeked = a seek has finished (no "playing" follows one inside the buffer). */
  on(ev: "stall" | "playing" | "ended" | "seeked", fn: () => void): void;
  /** Measured download throughput in kbit/s, null when not known yet. */
  bandwidth(): number | null;
  destroy(): void;
}

export type PlaybackState =
  | { kind: "loading" }
  | { kind: "playing" }
  | { kind: "paused" }
  | { kind: "retrying"; attempt: number }
  | { kind: "ended" }
  | { kind: "failed"; code: string };

export type PlaybackApi = Pick<
  TvApi,
  "play" | "playFailed" | "keepalive" | "putProgress" | "stopPlay" | "item" | "absolute"
>;

export interface PlaybackDeps {
  api: PlaybackApi;
  engine: MediaEngine;
  /** Builds the safety net for one title start; `report` posts /failed for the current session. */
  recovery?: (report: (stage?: Stage) => Promise<void>) => Recovery;
  /** Milliseconds. */
  now: () => number;
  /** One-shot timer; returns a cancel function. */
  setTimer: (fn: () => void, ms: number) => () => void;
  profileId: number;
  /** Where remembered tracks and bandwidth live; defaults to the shared storage. */
  store?: KeyValueStore;
}

export interface Playback {
  /** Reactive (a Solid signal). */
  state(): PlaybackState;
  /** Loads the item, picks the remembered tracks and starts playing at `startSeconds`. */
  start(itemId: number, startSeconds: number): Promise<void>;
  seekTo(titleSeconds: number): Promise<void>;
  togglePause(): void;
  /** Restarts with these tracks; null subtitle = off. Remembering them is the caller's job. */
  changeTracks(audioIndex: number | null, subtitleIndex: number | null): Promise<void>;
  /** Title seconds. */
  position(): number;
  duration(): number;
  /** Reactive (a Solid signal). */
  decision(): Decision | null;
  /** Saves progress, stops the server session and destroys the engine. The playback is done after this. */
  stop(): Promise<void>;
}

export const PROGRESS_INTERVAL_MS = 10_000;
export const KEEPALIVE_INTERVAL_MS = 30_000;

const noop = () => {};

function errorCode(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  if (e instanceof NetworkError) return "network";
  return "cannot_play";
}

export function createPlayback(deps: PlaybackDeps): Playback {
  const { api, engine } = deps;
  const store = deps.store ?? storage;
  const makeRecovery = deps.recovery ?? ((report) => createRecovery({ report }));
  const [state, setState] = createSignal<PlaybackState>({ kind: "loading" });
  const [decision, setDecision] = createSignal<Decision | null>(null);

  // Bumped by every start, restart and stop: an async step that finds `gen`
  // changed was superseded and drops its result (a late play answer is stopped).
  let gen = 0;
  // Engine events count only while the current stream is attached.
  let attached = false;
  // From load until "playing", from a seek until "seeked" or "playing": waiting is expected, not a stall.
  let settling = false;
  // The subtitle is set on the first "playing", when mediaStart is known.
  let subtitlePending = false;
  // The server reaped the session while paused: resuming needs a new one.
  let sessionGone = false;

  let itemId = 0;
  let detail: Detail | null = null;
  let recovery: Recovery | null = null;
  let audioIndex: number | null = null;
  let subtitleIndex: number | null = null;
  let subtitlesOff = false;
  let session: PlayResponse | null = null;
  // A session was opened since start(): only then is there a position worth saving.
  let opened = false;
  let sessionStart = 0;
  let durationS = 0;
  // The position while no stream is attached (loading, retrying, failed).
  let target = 0;
  let cancelTimer: (() => void) | null = null;
  // Runs from a stall until "playing", "seeked", a pause or detach: firing means one long stall.
  let cancelStallTimer: (() => void) | null = null;

  const duration = () => durationS || detail?.durationS || 0;

  function clamp(t: number): number {
    const d = duration();
    return Math.max(0, d > 0 ? Math.min(t, d) : t);
  }

  function position(): number {
    if (!attached || !session) return clamp(target);
    return clamp(titleTime(sessionStart, engine.mediaTime(), engine.mediaStart()));
  }

  function clearTimer() {
    cancelTimer?.();
    cancelTimer = null;
  }

  function clearStallTimer() {
    cancelStallTimer?.();
    cancelStallTimer = null;
  }

  function every(ms: number, fn: () => void) {
    clearTimer();
    const tick = () => {
      cancelTimer = deps.setTimer(tick, ms);
      fn();
    };
    cancelTimer = deps.setTimer(tick, ms);
  }

  function sendProgress(at = position()) {
    if (!session || duration() <= 0) return Promise.resolve();
    return api.putProgress(itemId, at, duration(), session.sessionId).catch(noop);
  }

  function sendKeepalive() {
    if (!session) return;
    api.keepalive(session.sessionId).catch((e) => {
      if (e instanceof ApiError && e.status === 404) sessionGone = true;
    });
  }

  const report = (stage?: Stage): Promise<void> =>
    session ? api.playFailed(session.sessionId, stage).then(noop) : Promise.resolve();

  /** Stops listening to the current stream; returns where it was. */
  function detach(): number {
    const at = position();
    attached = false;
    clearTimer();
    clearStallTimer();
    target = at;
    return at;
  }

  /** Keeps the engine's estimate for the next session; call before the engine is paused, reloaded or destroyed. */
  function keepBandwidth() {
    const kbps = engine.bandwidth();
    if (kbps !== null) rememberBandwidth(store, kbps, deps.now());
  }

  function fail(code: string) {
    detach();
    keepBandwidth();
    const old = session;
    session = null;
    if (old) {
      engine.pause();
      api.stopPlay(old.sessionId).catch(noop);
    }
    setState({ kind: "failed", code });
  }

  /** POST /play (one retry on stream_not_ready) and load the stream. */
  async function open(my: number, startSeconds: number) {
    let res: PlayResponse | undefined;
    const kbps = Math.round(engine.bandwidth() ?? rememberedBandwidth(store, deps.now()) ?? NaN);
    const req: PlayRequest = { itemId, startSeconds, audioIndex, subtitleIndex };
    if (Number.isFinite(kbps)) req.bandwidthKbps = kbps;
    for (let retried = false; !res; retried = true) {
      try {
        res = await api.play(req);
      } catch (e) {
        if (my !== gen) return; // cancelled meanwhile: not a failure
        if (!retried && e instanceof ApiError && e.code === "stream_not_ready") continue;
        fail(errorCode(e));
        return;
      }
    }
    if (my !== gen) {
      api.stopPlay(res.sessionId).catch(noop);
      return;
    }
    session = res;
    opened = true;
    sessionStart = res.actualStartSeconds ?? res.startSeconds;
    if (res.durationS > 0) durationS = res.durationS;
    sessionGone = false;
    setDecision(res.decision);
    settling = true;
    subtitlePending = true;
    attached = true;
    // A copied video starts at the keyframe before startSeconds: start that
    // far into the stream, so playback begins at the time asked for.
    engine.load(api.absolute(res.playlistUrl), Math.max(0, startSeconds - sessionStart));
    engine.play();
  }

  /** stopPlay(old), then a new session at `startSeconds` with the current tracks. */
  async function restart(startSeconds: number, during: PlaybackState) {
    const my = ++gen;
    detach();
    target = clamp(startSeconds);
    setState(during);
    keepBandwidth();
    engine.pause();
    engine.setSubtitle(null, 0);
    const old = session;
    session = null;
    if (old) await api.stopPlay(old.sessionId).catch(noop);
    if (my !== gen) return;
    await open(my, target);
  }

  async function mediaFailure(stage?: Stage) {
    if (!recovery) return;
    const at = detach();
    keepBandwidth();
    engine.pause();
    // Show it now: the report can take up to the request timeout.
    setState({ kind: "retrying", attempt: recovery.attempts() + 1 });
    const my = gen;
    const verdict = await recovery.onFatal(stage);
    if (my !== gen) return; // stopped meanwhile
    if (verdict === "giveUp") {
      fail("cannot_play");
      return;
    }
    await restart(at, { kind: "retrying", attempt: recovery.attempts() });
  }

  function applySubtitle() {
    const d = decision();
    const sub =
      !subtitlesOff && session && d?.subtitle === "vtt"
        ? session.subtitles.find((s) => s.index === d.subtitleIndex)
        : undefined;
    if (sub) engine.setSubtitle(api.absolute(sub.url), sessionStart - engine.mediaStart());
    else engine.setSubtitle(null, 0);
  }

  function startPlayingTimers() {
    every(PROGRESS_INTERVAL_MS, () => void sendProgress());
  }

  engine.on("playing", () => {
    if (!attached) return;
    settling = false;
    clearStallTimer();
    if (subtitlePending) {
      subtitlePending = false;
      applySubtitle();
    }
    const k = state().kind;
    if (k === "loading" || k === "retrying") {
      setState({ kind: "playing" });
      startPlayingTimers();
    }
  });

  engine.on("seeked", () => {
    if (!attached) return;
    settling = false;
    clearStallTimer();
  });

  engine.on("ended", () => {
    if (!attached || state().kind === "ended") return;
    clearTimer();
    setState({ kind: "ended" });
    void sendProgress(duration() || position());
  });

  /** Not reported: a stall is mostly the network, not the media (see recovery.ts). */
  function stallFailure(r: Recovery) {
    if (r.onStallFailure() === "giveUp") fail("playback_stalled");
    else void restart(position(), { kind: "retrying", attempt: r.attempts() });
  }

  engine.on("stall", () => {
    if (!attached || settling || state().kind !== "playing" || !recovery) return;
    const r = recovery;
    if (r.onStall(deps.now())) {
      stallFailure(r);
      return;
    }
    // A restart sends the measured bandwidth, so the server picks a lighter step.
    cancelStallTimer ??= deps.setTimer(() => {
      cancelStallTimer = null;
      if (attached && !settling && state().kind === "playing") stallFailure(r);
    }, LONG_STALL_MS);
  });

  engine.on("fatal", (e) => {
    if (!attached) return;
    if (e.kind === "network") fail("network");
    else void mediaFailure(e.stage);
  });

  /** Seeking and track changes need a live stream in a settled state. */
  function canControl(): boolean {
    const k = state().kind;
    return attached && !!session && (k === "playing" || k === "paused" || k === "ended");
  }

  return {
    state,
    decision,
    position,
    duration,

    async start(id, startSeconds) {
      const my = ++gen;
      detach();
      const old = session;
      session = null;
      itemId = id;
      opened = false;
      target = Math.max(0, startSeconds);
      setState({ kind: "loading" });
      setDecision(null);
      if (old) {
        engine.pause();
        await api.stopPlay(old.sessionId).catch(noop);
        if (my !== gen) return;
      }
      let d: Detail;
      try {
        d = await api.item(id);
      } catch (e) {
        if (my === gen) fail(errorCode(e));
        return;
      }
      if (my !== gen) return;
      detail = d;
      durationS = d.durationS ?? 0;
      target = clamp(target);
      const remembered = rememberedTracks(deps.profileId, store);
      ({ audioIndex, subtitleIndex } = chooseTracks(d, remembered));
      subtitlesOff = remembered.subtitleLang === "off";
      recovery = makeRecovery(report);
      await open(my, target);
    },

    async seekTo(titleSeconds) {
      if (!canControl()) return;
      const k = state().kind;
      // A new session at exactly the end has nothing to stream: stop 1 s short.
      const d = duration();
      const to = Math.max(0, d > 0 ? Math.min(titleSeconds, d - 1) : titleSeconds);
      const plan = seekPlan(to, {
        sessionStart,
        mediaStart: engine.mediaStart(),
        playlistEnd: engine.playlistEnd(),
      });
      if (plan.kind === "restart" || sessionGone) {
        await restart(to, { kind: "loading" });
        return;
      }
      settling = true;
      clearStallTimer();
      engine.seek(plan.mediaTime);
      if (k === "ended") {
        engine.play();
        setState({ kind: "playing" });
        startPlayingTimers();
      }
    },

    togglePause() {
      if (!attached || !session) return;
      const k = state().kind;
      if (k === "playing") {
        engine.pause();
        clearStallTimer();
        setState({ kind: "paused" });
        void sendProgress();
        every(KEEPALIVE_INTERVAL_MS, sendKeepalive);
      } else if (k === "paused") {
        if (sessionGone) {
          void restart(position(), { kind: "loading" });
          return;
        }
        engine.play();
        setState({ kind: "playing" });
        startPlayingTimers();
      }
    },

    async changeTracks(a, s) {
      if (!canControl()) return;
      audioIndex = a;
      subtitleIndex = s;
      subtitlesOff = s === null;
      await restart(position(), { kind: "loading" });
    },

    async stop() {
      ++gen;
      const at = detach();
      // Silence the picture and hls.js now; the network calls below may take
      // up to their timeout when the server is unreachable.
      keepBandwidth();
      engine.destroy();
      const old = session;
      session = null;
      if (old) {
        if (duration() > 0) await api.putProgress(itemId, at, duration(), old.sessionId).catch(noop);
        await api.stopPlay(old.sessionId).catch(noop);
      } else if (opened && duration() > 0) {
        // Between sessions (restart pending, or failed): save where the viewer was.
        await api.putProgress(itemId, at, duration()).catch(noop);
      }
    },
  };
}
