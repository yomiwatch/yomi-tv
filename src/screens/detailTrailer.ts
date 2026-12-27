// The trailer of a title page: started by itself (muted, after TRAILER_DELAY_MS) or with the Trailer button
// (with sound), played in a <video> over the page's backdrop. One trailer at a time; every start or stop ends the
// one before (stop() ends a local trailer's server session).
import { createEffect, createSignal, onCleanup, untrack, type Accessor } from "solid-js";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import { startTrailer, TRAILER_DELAY_MS, type StartedTrailer } from "@yomiwatch/sdk/player/trailer";
import { playTrailerVideo } from "../player/trailerVideo";
import { awake } from "../state/awake";

/** How long the video fades out before it is emptied (--dur-long at motion scale 1). */
export const TRAILER_FADE_MS = 300;

export type TrailerPhase = "off" | "starting" | "playing";

export interface DetailTrailer {
  phase: Accessor<TrailerPhase>;
  /** Plays with sound (else muted). */
  sound: Accessor<boolean>;
  /** The Trailer button: with sound from the start; a trailer already playing is unmuted and restarted. */
  play: () => void;
  /** The sound button: sound on or off without restarting. */
  toggleSound: () => void;
  /** Fades back to the backdrop; it does not start by itself again on this page. */
  stop: () => void;
  /** The <video> the trailer plays in. */
  setVideo: (v: HTMLVideoElement | undefined) => void;
}

export function createDetailTrailer(opts: {
  api: TvApi;
  itemId: number;
  /** The title has a trailer (Detail.trailer). */
  available: Accessor<boolean>;
  /** It may start by itself (trailerAutoplay on this TV). */
  autoplay: boolean;
  /** The server lets it start by itself (Detail.trailer.autoplay; absent: yes). */
  serverAutoplay?: Accessor<boolean>;
  /** The page is in view: not covered, not in the background. Hidden stops the trailer. */
  shown: Accessor<boolean>;
  /** Called before the trailer goes (e.g. to move focus off its sound button). */
  beforeOff?: () => void;
  /** A start with the button failed (e.g. trailer_unavailable). */
  onFailed?: (e: unknown) => void;
}): DetailTrailer {
  const [phase, setPhase] = createSignal<TrailerPhase>("off");
  const [sound, setSound] = createSignal(false);
  let video: HTMLVideoElement | undefined;
  let run = 0;
  let started: StartedTrailer | null = null;
  let detach: (() => void) | null = null;
  /** A faded-out video still to empty. */
  let fading: { timer: ReturnType<typeof setTimeout>; detach: () => void } | null = null;
  /** Played to its end, failed or stopped by the viewer: not again by itself on this page. */
  let done = false;
  let unmounted = false;

  const holdAwake = (on: boolean) => awake.hold("trailer", on);

  /** Empties a video still fading out now. */
  function flushFade(): void {
    if (!fading) return;
    clearTimeout(fading.timer);
    const d = fading.detach;
    fading = null;
    d();
  }

  function end(fade: boolean): void {
    run++;
    flushFade();
    if (!unmounted && untrack(phase) !== "off") opts.beforeOff?.();
    started?.stop();
    started = null;
    const d = detach;
    detach = null;
    // Fading: the video keeps its last frames until it is transparent, then it is emptied.
    if (d && fade) {
      const timer = setTimeout(() => {
        fading = null;
        d();
      }, TRAILER_FADE_MS);
      fading = { timer, detach: d };
    } else d?.();
    setPhase("off");
    setSound(false);
    holdAwake(false);
  }

  async function start(withSound: boolean): Promise<void> {
    end(false);
    const mine = run;
    setPhase("starting");
    setSound(withSound);
    let s: StartedTrailer;
    try {
      s = await startTrailer(opts.api, opts.itemId);
    } catch (e) {
      if (mine !== run) return;
      done = true;
      end(false);
      if (withSound) opts.onFailed?.(e);
      return;
    }
    if (mine !== run || !video) {
      s.stop();
      return;
    }
    started = s;
    const v = video;
    v.muted = !withSound;
    detach = playTrailerVideo(v, s.url, {
      onPlaying: () => {
        if (mine !== run) return;
        setPhase("playing");
        setSound(!v.muted); // sound may have been refused
        holdAwake(!v.muted);
      },
      onEnd: () => {
        if (mine !== run) return;
        done = true;
        end(true);
      },
    });
  }

  // By itself: once the page has been in view for TRAILER_DELAY_MS; out of view stops it (any trailer).
  createEffect(() => {
    if (!opts.shown()) {
      if (untrack(phase) !== "off") end(true);
      return;
    }
    if (!opts.autoplay || !opts.available() || opts.serverAutoplay?.() === false || done) return;
    const timer = setTimeout(() => {
      if (untrack(phase) === "off") void start(false);
    }, TRAILER_DELAY_MS);
    onCleanup(() => clearTimeout(timer));
  });

  onCleanup(() => {
    unmounted = true;
    end(false);
  });

  return {
    phase,
    sound,
    play: () => {
      if (phase() === "playing" && video) {
        video.muted = false;
        video.currentTime = 0;
        setSound(true);
        holdAwake(true);
        video.play().catch(() => undefined);
        return;
      }
      void start(true);
    },
    toggleSound: () => {
      if (phase() !== "playing" || !video) return;
      const on = !sound();
      video.muted = !on;
      setSound(on);
      holdAwake(on);
    },
    stop: () => {
      done = true;
      end(true);
    },
    setVideo: (v) => (video = v),
  };
}
