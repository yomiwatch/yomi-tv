// The MediaEngine on a <video> element with hls.js. Deliberately thin: it only
// translates; every decision lives in session.ts / recovery.ts, which are
// tested with a fake engine. Not unit-tested (needs real MSE).
import Hls, { ErrorTypes, Events, type ErrorData, type FragLoadedData } from "hls.js";
import type { Stage } from "./recovery";
import type { MediaEngine } from "./session";
import { countsAsSample, createThroughput } from "./throughput";

type FatalInfo = { kind: "media" | "network"; stage?: Stage };
type Listener = (arg?: unknown) => void;

export function createHlsEngine(video: HTMLVideoElement): MediaEngine {
  const listeners: Record<string, Listener[]> = {};
  const emit = (ev: string, arg?: unknown) => {
    for (const fn of listeners[ev] ?? []) fn(arg);
  };

  let hls: Hls | null = null;
  // One per load(): a new stream starts unmeasured (the session then uses the remembered value).
  let throughput = createThroughput();
  let track: HTMLTrackElement | null = null;

  // Subtitles come from the server's origin; a cross-origin <track> needs CORS mode.
  video.crossOrigin = "anonymous";

  const onWaiting = () => emit("stall");
  const onPlaying = () => emit("playing");
  const onSeeked = () => emit("seeked");
  const onEnded = () => emit("ended");
  const onError = () => {
    if (video.error?.code === MediaError.MEDIA_ERR_DECODE) emit("fatal", { kind: "media" } satisfies FatalInfo);
  };
  video.addEventListener("waiting", onWaiting);
  video.addEventListener("playing", onPlaying);
  video.addEventListener("seeked", onSeeked);
  video.addEventListener("ended", onEnded);
  video.addEventListener("error", onError);

  function onHlsError(_: unknown, data: ErrorData) {
    if (!data.fatal) return; // hls.js retries these itself
    if (data.type === ErrorTypes.NETWORK_ERROR) {
      emit("fatal", { kind: "network" } satisfies FatalInfo);
      return;
    }
    // MEDIA_ERROR (buffer append, codec, fragment parsing) and anything else fatal.
    const sb = data.sourceBufferName;
    const stage = sb === "audio" || sb === "video" ? sb : undefined;
    emit("fatal", { kind: "media", stage } satisfies FatalInfo);
  }

  function onFragLoaded(_: unknown, data: FragLoadedData) {
    if (data.frag.type !== "main") return;
    const { loaded, loading } = data.frag.stats;
    const ms = loading.end - loading.start;
    if (countsAsSample(data.frag.sn, ms)) throughput.sample(loaded, ms);
  }

  function dropHls() {
    hls?.destroy();
    hls = null;
  }

  function removeTrack() {
    track?.remove();
    track = null;
  }

  const details = () => hls?.latestLevelDetails ?? null;

  return {
    load(url, startAt) {
      dropHls();
      hls = new Hls({
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        backBufferLength: 30,
        enableWorker: true,
        // The server's playlists are EVENT playlists while ffmpeg runs, which
        // hls.js treats as live; start at startAt (0 or past the keyframe
        // the session begins at), not at the live edge.
        startPosition: startAt,
      });
      throughput = createThroughput();
      hls.on(Events.ERROR, onHlsError);
      hls.on(Events.FRAG_LOADED, onFragLoaded);
      hls.attachMedia(video);
      hls.loadSource(url);
    },
    play() {
      video.play().catch(() => {
        /* a rejected play() (interrupted by load/pause) is not an error */
      });
    },
    pause: () => video.pause(),
    seek(mediaTime) {
      video.currentTime = mediaTime;
    },
    mediaTime: () => video.currentTime,
    mediaStart: () => details()?.fragments[0]?.start ?? 0,
    playlistEnd: () => details()?.edge ?? 0,
    bandwidth: () => throughput.kbps(),
    ended: () => video.ended,
    paused: () => video.paused,
    setRate(r) {
      video.playbackRate = r;
    },
    setSubtitle(url, offset) {
      removeTrack();
      if (!url) return;
      const el = document.createElement("track");
      el.kind = "subtitles";
      el.default = true;
      el.src = url;
      el.addEventListener("load", () => {
        const cues = el.track.cues;
        if (!cues) return;
        for (let i = 0; i < cues.length; i++) {
          const cue = cues[i];
          cue.startTime -= offset;
          cue.endTime -= offset;
        }
      });
      video.appendChild(el);
      el.track.mode = "showing";
      track = el;
    },
    on(ev: string, fn: Listener) {
      (listeners[ev] ??= []).push(fn);
    },
    destroy() {
      dropHls();
      removeTrack();
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
      for (const k of Object.keys(listeners)) delete listeners[k];
    },
  } as MediaEngine;
}
