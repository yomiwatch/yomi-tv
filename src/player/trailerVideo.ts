// A title page's trailer in a <video>: hls.js on MSE (the TVs), native HLS where hls.js cannot run. Kept light,
// as it plays behind a page: a short buffer, no back buffer, capped to the size it is shown at. hls.js is loaded
// on first use (the same chunk the player uses). Not unit-tested (needs real MSE); the title page mocks it.
import type Hls from "hls.js";

export interface TrailerVideoEvents {
  /** The first frame plays: fade it in. */
  onPlaying: () => void;
  /** It ended, failed or cannot play here: fade back to the backdrop. */
  onEnd: () => void;
}

/** Plays `url` in `video` (muted or not as the caller set it); returns detach: stops loading and empties the video. */
export function playTrailerVideo(video: HTMLVideoElement, url: string, ev: TrailerVideoEvents): () => void {
  let dead = false;
  let hls: Hls | null = null;
  const end = () => {
    if (!dead) ev.onEnd();
  };
  const onPlaying = () => {
    if (!dead) ev.onPlaying();
  };
  video.addEventListener("playing", onPlaying);
  video.addEventListener("ended", end);
  video.addEventListener("error", end);
  const play = () => {
    video.play().catch((e: unknown) => {
      if (dead) return;
      // Sound refused without a fresh key press: play it muted rather than not at all.
      if (!video.muted && e instanceof DOMException && e.name === "NotAllowedError") {
        video.muted = true;
        video.play().catch(end);
        return;
      }
      if (!(e instanceof DOMException && e.name === "AbortError")) end();
    });
  };
  import("hls.js").then(
    ({ default: HlsCtor }) => {
      if (dead) return;
      if (HlsCtor.isSupported()) {
        const h = new HlsCtor({
          maxBufferLength: 8,
          maxMaxBufferLength: 16,
          maxBufferSize: 20 * 1000 * 1000,
          backBufferLength: 0,
          capLevelToPlayerSize: true,
          enableWorker: true,
          // A local trailer is an EVENT playlist while ffmpeg runs, which hls.js treats as live: start at 0.
          startPosition: 0,
        });
        h.on(HlsCtor.Events.ERROR, (_e, data) => {
          if (data.fatal) end();
        });
        h.attachMedia(video);
        h.loadSource(url);
        hls = h;
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url;
      } else {
        end();
        return;
      }
      play();
    },
    () => end(),
  );
  return () => {
    if (dead) return;
    dead = true;
    video.removeEventListener("playing", onPlaying);
    video.removeEventListener("ended", end);
    video.removeEventListener("error", end);
    hls?.destroy();
    hls = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}
