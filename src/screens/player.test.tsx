import { cleanup, render, screen } from "@solidjs/testing-library";
import { awake } from "../state/awake";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import type { Decision, Detail, Item, Segment } from "@yomiwatch/sdk/api/types";
import { errorText, t } from "../i18n";
import { FocusRoot, useFocusTree } from "../nav/solid";
import { platform } from "../platform";
import type { Playback, PlaybackApi, PlaybackState } from "@yomiwatch/sdk/player/session";
import { AppContext, type AppState, type Screen } from "../state/app";
import { Player, type PlayerProps } from "./Player";
import { TOAST_MS } from "../ui/Toast";

const press = (key: string, repeat = false) => window.dispatchEvent(new KeyboardEvent("keydown", { key, repeat }));
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

const images = { poster: "", backdrop: "", logo: "", still: "" };

const next: Item = {
  id: 8,
  kind: "episode",
  title: "Half Loop",
  season: 1,
  episode: 4,
  seriesId: 5,
  seriesTitle: "Severance",
  addedAt: 0,
  images: { ...images, still: "/images/still8" },
  favorite: false,
};

const episode: Detail = {
  id: 7,
  kind: "episode",
  title: "In Perpetuity",
  season: 1,
  episode: 3,
  seriesId: 5,
  seriesTitle: "Severance",
  addedAt: 0,
  images: { ...images, logo: "/images/logo5" },
  favorite: false,
  durationS: 3000,
  audio: [
    { index: 1, codec: "eac3", language: "eng", channels: 6, default: true },
    { index: 2, codec: "aac", language: "nld", channels: 2, default: false },
  ],
  subtitles: [
    { index: 3, codec: "subrip", language: "nld", image: false, default: false, forced: false },
    { index: 4, codec: "hdmv_pgs_subtitle", language: "eng", image: true, default: false, forced: false },
  ],
  nextEpisode: next,
};

const movie: Detail = { ...episode, id: 9, kind: "movie", title: "Arrival", season: undefined, episode: undefined, seriesTitle: undefined, nextEpisode: undefined };

const remux: Decision = {
  method: "remux",
  videoCodec: "copy",
  audioCodec: "copy",
  audioIndex: 1,
  audioChannels: 6,
  subtitle: "vtt",
  subtitleIndex: 3,
  warnings: [],
};

function fakePlayback(init: PlaybackState = { kind: "playing" }, dec: Decision | null = remux) {
  const [state, setState] = createSignal<PlaybackState>(init);
  const [decision, setDecision] = createSignal<Decision | null>(dec);
  const clock = { pos: 100, dur: 3000, startSkip: null as Segment | null };
  const playback = {
    state,
    decision,
    start: vi.fn(async (_id: number, _s: number, _o?: { skipRecap?: boolean }) => {}),
    seekTo: vi.fn(async (_s: number) => {}),
    togglePause: vi.fn(() => setState((s): PlaybackState => (s.kind === "playing" ? { kind: "paused" } : { kind: "playing" }))),
    changeTracks: vi.fn(async (_a: number | null, _s: number | null) => {}),
    position: () => clock.pos,
    duration: () => clock.dur,
    startSkip: () => clock.startSkip,
    stop: vi.fn(async () => {}),
  } satisfies Playback;
  return { playback, setState, setDecision, clock };
}

function fakeApp(detail: Detail = episode, hideSpoilers = false) {
  const item = vi.fn(async (_id: number) => detail);
  const trackChoice = vi.fn(async (_id: number, _c: { audioLanguage: string; subtitleLanguage: string }) => {});
  const clearTrackChoice = vi.fn(async (_id: number) => {});
  const app = {
    api: () => ({ item, trackChoice, clearTrackChoice, absolute: (p: string) => `http://srv${p}` }),
    profile: () => ({ id: 1, name: "Jesse", color: "amber", hasPin: false, hideSpoilers }),
    back: vi.fn(),
    go: vi.fn<(s: Screen) => void>(),
    replace: vi.fn<(s: Screen) => void>(),
    handleError: vi.fn(),
    invalidate: vi.fn(),
    markStale: vi.fn(),
  } as unknown as AppState;
  return { app, item, trackChoice, clearTrackChoice };
}

let focusTree: ReturnType<typeof useFocusTree> | null = null;
function Probe() {
  focusTree = useFocusTree();
  return null;
}

async function mount(
  opts: { detail?: Detail; pb?: ReturnType<typeof fakePlayback>; props?: Partial<PlayerProps>; hideSpoilers?: boolean } = {},
) {
  const pb = opts.pb ?? fakePlayback();
  const f = fakeApp(opts.detail ?? episode, opts.hideSpoilers);
  const makePlayback = vi.fn((_deps: { api: PlaybackApi; video: HTMLVideoElement; profileId: number }) => pb.playback);
  render(() => (
    <AppContext.Provider value={f.app}>
      <FocusRoot>
        <Probe />
        <Player itemId={(opts.detail ?? episode).id} startSeconds={100} makePlayback={makePlayback} {...opts.props} />
      </FocusRoot>
    </AppContext.Provider>
  ));
  await tick(0);
  return { ...pb, ...f, makePlayback };
}

const chrome = () => document.querySelector(".player__chrome")!;
const hidden = () => chrome().classList.contains("player__chrome--hidden");
const focused = () => focusTree!.current();
// The button's label shows twice while it fills (the dark copy on the fill is aria-hidden): find it by role.
const nextButton = () => screen.getByRole("button", { name: t("player.next.button") });
const queryNextButton = () => screen.queryByRole("button", { name: t("player.next.button") });
const fill = () => document.querySelector<HTMLElement>(".player__nextFill");

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  focusTree = null;
});

describe("Player", () => {
  it("starts the playback at the given position and fetches the item once", async () => {
    const pb = fakePlayback();
    // the real session loads the item itself in start(): the Player must share that request
    pb.playback.start.mockImplementation(async (id: number) => {
      await deps!.api.item(id);
    });
    let deps: { api: PlaybackApi } | null = null;
    const f = fakeApp();
    const makePlayback = vi.fn((d: { api: PlaybackApi; video: HTMLVideoElement; profileId: number }) => {
      deps = d;
      return pb.playback;
    });
    render(() => (
      <AppContext.Provider value={f.app}>
        <FocusRoot>
          <Player itemId={7} startSeconds={100} makePlayback={makePlayback} />
        </FocusRoot>
      </AppContext.Provider>
    ));
    await tick(0);
    expect(makePlayback.mock.calls[0][0].profileId).toBe(1);
    expect(makePlayback.mock.calls[0][0].video).toBeInstanceOf(HTMLVideoElement);
    expect(pb.playback.start).toHaveBeenCalledWith(7, 100);
    expect(f.item).toHaveBeenCalledTimes(1);
  });

  it("shows the series title line and focuses play/pause", async () => {
    await mount();
    expect(document.querySelector(".player__title")!.textContent).toBe("Severance, S1 · E3, In Perpetuity");
    expect(focused()).toBe("player/playPause");
  });

  it("shows focus on a player button by its fill, not by a ring", async () => {
    await mount();
    const pp = screen.getByRole("button", { name: "Pause" });
    expect(pp.classList.contains("player__btn--focused")).toBe(true);
    expect(document.querySelector(".player__ring--focused")).toBeNull();
    press("ArrowRight");
    expect(pp.classList.contains("player__btn--focused")).toBe(false);
    expect(document.querySelectorAll(".player__btn--focused").length).toBe(1);
  });

  it("shows the controls on mount and hides them after 5 s while playing", async () => {
    await mount();
    expect(hidden()).toBe(false);
    await tick(4900);
    expect(hidden()).toBe(false);
    await tick(200);
    expect(hidden()).toBe(true);
  });

  it("an arrow shows the hidden controls and does nothing else", async () => {
    const { playback } = await mount();
    await tick(5000);
    expect(hidden()).toBe(true);
    press("ArrowUp");
    expect(hidden()).toBe(false);
    expect(focused()).toBe("player/playPause");
    expect(playback.togglePause).not.toHaveBeenCalled();
    press("ArrowUp");
    expect(focused()).toBe("player/timeline");
  });

  it("OK with the controls hidden pauses at once and shows the controls", async () => {
    const { playback } = await mount();
    press("ArrowRight"); // focus away from play/pause before the controls hide
    await tick(5000);
    expect(hidden()).toBe(true);
    press("Enter");
    expect(playback.togglePause).toHaveBeenCalledTimes(1);
    expect(hidden()).toBe(false);
    expect(focused()).toBe("player/playPause");
  });

  it("the controls come back on play/pause after they hid, wherever focus was", async () => {
    const { playback } = await mount();
    press("ArrowRight");
    expect(focused()).toBe("player/audio");
    await tick(5000);
    expect(hidden()).toBe(true);
    press("ArrowUp");
    expect(hidden()).toBe(false);
    expect(focused()).toBe("player/playPause");
    await tick(5000);
    press(" "); // pause on the remote
    expect(playback.togglePause).toHaveBeenCalledTimes(1);
    expect(focused()).toBe("player/playPause");
  });

  it("keeps the controls while paused", async () => {
    await mount({ pb: fakePlayback({ kind: "paused" }) });
    await tick(6000);
    expect(hidden()).toBe(false);
  });

  it("playPause toggles, also when the controls are hidden", async () => {
    const { playback } = await mount();
    press(" ");
    expect(playback.togglePause).toHaveBeenCalledTimes(1);
    await tick(5000); // paused now: the controls stay
    press(" ");
    expect(playback.togglePause).toHaveBeenCalledTimes(2);
    await tick(5000);
    expect(hidden()).toBe(true);
    press(" ");
    expect(playback.togglePause).toHaveBeenCalledTimes(3);
  });

  it("OK on play/pause toggles", async () => {
    const { playback } = await mount();
    press("Enter");
    expect(playback.togglePause).toHaveBeenCalledTimes(1);
  });

  it("right twice on the timeline, then 800 ms, seeks 20 s ahead", async () => {
    const { playback } = await mount();
    press("ArrowUp");
    press("ArrowRight");
    press("ArrowRight");
    await tick(700);
    expect(playback.seekTo).not.toHaveBeenCalled();
    expect(screen.getByText("2:00")).toBeTruthy(); // preview at 100 + 20
    await tick(100);
    expect(playback.seekTo).toHaveBeenCalledTimes(1);
    expect(playback.seekTo).toHaveBeenCalledWith(120);
    expect(focused()).toBe("player/timeline");
  });

  it("OK on the timeline commits the preview at once; a held key grows the step", async () => {
    const { playback } = await mount();
    press("ArrowUp");
    press("ArrowLeft"); // -10
    press("Enter");
    expect(playback.seekTo).toHaveBeenCalledWith(90);
    press("ArrowRight"); // +10, held from here
    vi.setSystemTime(Date.now() + 1500); // the clock only: the 800 ms commit does not fire
    press("ArrowRight", true); // held 1.5 s: +30
    press("Enter");
    expect(playback.seekTo).toHaveBeenLastCalledWith(140);
  });

  it("fast-forward and rewind seek in steps, also with the controls hidden; repeated presses add up", async () => {
    const { playback, clock } = await mount();
    await tick(5000);
    expect(hidden()).toBe(true);
    press("MediaFastForward");
    expect(hidden()).toBe(false);
    press("MediaFastForward");
    await tick(800);
    expect(playback.seekTo).toHaveBeenLastCalledWith(120);
    clock.pos = 120;
    press("MediaRewind");
    await tick(800);
    expect(playback.seekTo).toHaveBeenLastCalledWith(110);
  });

  it("fast-forward does nothing behind an open panel", async () => {
    const { playback } = await mount();
    press("ArrowRight");
    press("Enter"); // Audio & subtitles
    await tick(0);
    press("MediaFastForward");
    await tick(800);
    expect(playback.seekTo).not.toHaveBeenCalled();
  });

  it("stop leaves the player, also from the error state", async () => {
    const a = await mount();
    press("MediaStop");
    expect(a.playback.stop).toHaveBeenCalledOnce();
    expect(a.app.back).toHaveBeenCalledOnce();
    cleanup();
    const b = await mount({ pb: fakePlayback({ kind: "failed", code: "network" }) });
    press("MediaStop");
    expect(b.app.back).toHaveBeenCalledOnce();
  });

  it("pauses in the background and plays on when the app is back", async () => {
    let isHidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
    try {
      const { playback, setState } = await mount();
      isHidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      expect(playback.togglePause).toHaveBeenCalledTimes(1);
      expect(playback.state().kind).toBe("paused");
      isHidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      expect(playback.togglePause).toHaveBeenCalledTimes(2);
      expect(playback.state().kind).toBe("playing");

      // Paused by the user: the app stays paused when it comes back.
      setState({ kind: "paused" });
      isHidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
      isHidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
      expect(playback.togglePause).toHaveBeenCalledTimes(2);
    } finally {
      delete (document as { hidden?: boolean }).hidden; // back to Document.prototype's getter
    }
  });

  it("keeps the screensaver off while playing, and allows it when paused or gone", async () => {
    const keepAwake = vi.spyOn(platform, "keepAwake");
    try {
      const { setState } = await mount();
      expect(keepAwake).toHaveBeenLastCalledWith(true);
      setState({ kind: "paused" });
      expect(keepAwake).toHaveBeenLastCalledWith(false);
      setState({ kind: "playing" });
      expect(keepAwake).toHaveBeenLastCalledWith(true);
      cleanup();
      expect(keepAwake).toHaveBeenLastCalledWith(false);
    } finally {
      keepAwake.mockRestore();
    }
  });

  it("a paused player does not release the TV's screensaver while ours is held", async () => {
    const keepAwake = vi.spyOn(platform, "keepAwake");
    try {
      awake.hold("screensaver", true);
      const { setState } = await mount();
      setState({ kind: "paused" });
      expect(keepAwake).not.toHaveBeenCalledWith(false);
      cleanup();
      expect(keepAwake).not.toHaveBeenCalledWith(false);
      awake.hold("screensaver", false);
      expect(keepAwake).toHaveBeenLastCalledWith(false);
    } finally {
      awake.hold("screensaver", false);
      keepAwake.mockRestore();
    }
  });

  it("does not seek before 0", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 5;
    const { playback } = await mount({ pb });
    press("ArrowUp");
    press("ArrowLeft");
    press("Enter");
    expect(playback.seekTo).toHaveBeenCalledWith(0);
  });

  it("Audio & subtitles: choosing the second audio track restarts with it and saves the languages on the server", async () => {
    const { playback, trackChoice } = await mount();
    press("ArrowRight");
    expect(focused()).toBe("player/audio");
    press("Enter");
    await tick(0);
    expect(screen.getByText("AUDIO")).toBeTruthy();
    expect(screen.getByText(t("player.imageSubtitle"))).toBeTruthy();
    expect(focused()).toBe("player/audioPanel/a1");
    press("ArrowDown");
    press("Enter");
    expect(playback.changeTracks).toHaveBeenCalledWith(2, 3);
    expect(trackChoice).toHaveBeenCalledWith(7, { audioLanguage: "nld", subtitleLanguage: "nld" });
    expect(localStorage.getItem("yomi.tracks.1")).toBeNull();
    expect(screen.getByText("AUDIO")).toBeTruthy(); // stays open
  });

  it("Audio & subtitles: Off turns subtitles off and saves an empty subtitle language", async () => {
    const { playback, trackChoice } = await mount();
    press("ArrowRight");
    press("Enter");
    await tick(0);
    press("ArrowDown");
    press("ArrowDown"); // Off
    press("Enter");
    expect(playback.changeTracks).toHaveBeenCalledWith(1, null);
    expect(trackChoice).toHaveBeenCalledWith(7, { audioLanguage: "eng", subtitleLanguage: "" });
  });

  it("Audio & subtitles: an untagged subtitle switches but is not saved; untagged audio is saved as Original", async () => {
    const detail = {
      ...episode,
      audio: [episode.audio![0], { ...episode.audio![1], language: "MUL" }],
      subtitles: [{ ...episode.subtitles![0], language: "und" }],
    };
    const m = await mount({ detail });
    press("ArrowRight");
    press("Enter");
    await tick(0);
    press("ArrowDown"); // a2
    press("ArrowDown"); // Off
    press("Enter");
    expect(m.trackChoice).toHaveBeenCalledTimes(1);
    press("ArrowDown"); // s3 (und)
    press("Enter");
    expect(m.playback.changeTracks).toHaveBeenLastCalledWith(1, 3);
    expect(m.trackChoice).toHaveBeenCalledTimes(1);
    press("ArrowUp"); // Off
    press("Enter");
    press("ArrowUp"); // a2 (mul)
    press("Enter");
    expect(m.playback.changeTracks).toHaveBeenLastCalledWith(2, null);
    expect(m.trackChoice).toHaveBeenLastCalledWith(7, { audioLanguage: "", subtitleLanguage: "" });
  });

  it("saves the choice against the item being played (the server maps an episode to its series)", async () => {
    const m = await mount({ detail: movie });
    press("ArrowRight");
    press("Enter");
    await tick(0);
    press("ArrowDown");
    press("Enter");
    expect(m.trackChoice.mock.calls[0][0]).toBe(9);
  });

  it("shows a short notice when saving the choice fails, and playback is unaffected", async () => {
    const m = await mount();
    m.trackChoice.mockRejectedValueOnce(new Error("down"));
    press("ArrowRight");
    press("Enter");
    await tick(0);
    press("ArrowDown");
    press("Enter");
    await tick(0);
    expect(m.playback.changeTracks).toHaveBeenCalledWith(2, 3);
    expect(screen.getByText(t("player.trackChoiceFailed"))).toBeTruthy();
  });

  describe("Use profile default", () => {
    const own = { ...episode, tracks: { audioIndex: 2, subtitleIndex: 3, source: "title" as const } };
    const profile = { ...episode, tracks: { audioIndex: 2, subtitleIndex: null, source: "profile" as const } };
    const label = () => screen.queryByText(t("player.tracksProfileDefault"));
    async function openPanel(m: Awaited<ReturnType<typeof mount>>) {
      press("ArrowRight");
      press("Enter");
      await tick(0);
      return m;
    }

    it("is offered when the title has its own choice", async () => {
      await openPanel(await mount({ detail: own }));
      expect(label()).toBeTruthy();
    });

    it("is not offered when the tracks come from the profile", async () => {
      await openPanel(await mount({ detail: profile }));
      expect(label()).toBeNull();
    });

    it("is offered after picking a track in the panel", async () => {
      const m = await openPanel(await mount({ detail: profile }));
      press("ArrowDown");
      press("Enter");
      await tick(0);
      expect(label()).toBeTruthy();
      expect(m.trackChoice).toHaveBeenCalled();
    });

    it("clears the choice, reloads the item and switches to the profile's tracks", async () => {
      const m = await mount({ detail: own });
      m.item.mockResolvedValueOnce(profile);
      await openPanel(m);
      for (let i = 0; i < 5; i++) press("ArrowDown"); // a1 a2 off s3 s4 -> reset
      expect(focused()).toBe("player/audioPanel/reset");
      press("Enter");
      await tick(0);
      expect(m.clearTrackChoice).toHaveBeenCalledWith(7);
      expect(m.item).toHaveBeenCalledTimes(2);
      expect(m.item.mock.invocationCallOrder[1]).toBeGreaterThan(m.clearTrackChoice.mock.invocationCallOrder[0]);
      expect(m.playback.changeTracks).toHaveBeenCalledWith(2, null);
      expect(m.trackChoice).not.toHaveBeenCalled();
      expect(label()).toBeNull();
      expect(focused()).toBe("player/audioPanel/a2");
    });

    it("a failed reset shows the notice, keeps the tracks and still offers the option", async () => {
      const m = await mount({ detail: own });
      m.clearTrackChoice.mockRejectedValueOnce(new Error("down"));
      await openPanel(m);
      for (let i = 0; i < 5; i++) press("ArrowDown");
      press("Enter");
      await tick(0);
      expect(screen.getByText(t("player.trackChoiceFailed"))).toBeTruthy();
      expect(m.playback.changeTracks).not.toHaveBeenCalled();
      expect(m.item).toHaveBeenCalledTimes(1);
      expect(label()).toBeTruthy();
    });

    it("a failed reload after the clear shows the notice and hides the option", async () => {
      const m = await mount({ detail: own });
      await openPanel(m);
      m.item.mockRejectedValueOnce(new Error("down"));
      for (let i = 0; i < 5; i++) press("ArrowDown");
      press("Enter");
      await tick(0);
      expect(m.clearTrackChoice).toHaveBeenCalled();
      expect(screen.getByText(t("player.trackChoiceFailed"))).toBeTruthy();
      expect(m.playback.changeTracks).not.toHaveBeenCalled();
      expect(label()).toBeNull();
    });
  });

  it("Back closes a panel first, then stops before going back", async () => {
    const { playback, app } = await mount();
    press("ArrowRight");
    press("Enter");
    await tick(0);
    press("Escape");
    await tick(0);
    expect(screen.queryByText("AUDIO")).toBeNull();
    expect(playback.stop).not.toHaveBeenCalled();
    expect(app.back).not.toHaveBeenCalled();
    expect(focused()).toBe("player/audio");
    press("Escape");
    expect(playback.stop).toHaveBeenCalledTimes(1);
    expect(app.back).toHaveBeenCalledTimes(1);
    const back = app.back as unknown as ReturnType<typeof vi.fn>;
    expect(playback.stop.mock.invocationCallOrder[0]).toBeLessThan(back.mock.invocationCallOrder[0]);
  });

  it("stopping invalidates the Home cache, again once the progress is saved", async () => {
    const pb = fakePlayback();
    let saved!: () => void;
    pb.playback.stop.mockImplementationOnce(() => new Promise<void>((r) => (saved = r)));
    const { app } = await mount({ pb });
    const invalidate = app.invalidate as unknown as ReturnType<typeof vi.fn>;
    expect(invalidate).not.toHaveBeenCalled();
    press("Escape");
    // at once, so the Home that mounts now does not come from the cache
    expect(invalidate).toHaveBeenCalledWith("home");
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan((app.back as unknown as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]);
    expect(invalidate).toHaveBeenCalledTimes(1);
    const markStale = app.markStale as unknown as ReturnType<typeof vi.fn>;
    expect(markStale).toHaveBeenCalledTimes(1);
    // and after the final progress PUT, so a Home loaded during it is not kept
    saved();
    await tick(0);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenLastCalledWith("home");
    expect(markStale).toHaveBeenCalledTimes(2);
  });

  it("shows a lowered quality in the settings", async () => {
    const open = async (quality: Decision["quality"]) => {
      await mount({ pb: fakePlayback({ kind: "playing" }, { ...remux, quality }) });
      press("ArrowRight");
      press("ArrowRight");
      press("Enter");
      await tick(0);
      return screen.getByText(t("player.quality")).closest(".player__setting")!.querySelector(".player__settingValue")!.textContent;
    };
    expect(await open({ height: 720, kbps: 4192 })).toBe(t("player.quality.limited", { height: 720 }));
    expect(t("player.quality.limited", { height: 720 })).toBe("720p, matched to the connection");
    cleanup();
    expect(await open(null)).toBe(t("player.quality.original"));
  });

  it("Settings: playback info, speed and autoplay", async () => {
    await mount({ pb: fakePlayback({ kind: "playing" }, { ...remux, method: "video", videoCodec: "hevc", audioCodec: "eac3", audioChannels: 6 }) });
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await tick(0);
    expect(screen.getByText("PLAYBACK INFO")).toBeTruthy();
    expect(screen.getByText(t("player.method.video"))).toBeTruthy();
    const values = [...document.querySelectorAll(".player__infoGrid .meta")].map((m) => m.textContent);
    expect(values).toEqual(["HEVC, Transcoded", "E-AC-3, 5.1"]);
    expect(screen.getByText(t("player.info.subText"))).toBeTruthy();
    // Quality is read-only: shown, without a chevron, and not focusable
    const quality = screen.getByText(t("player.quality")).closest(".player__setting")!;
    expect(quality.querySelector(".player__chevron")).toBeNull();
    expect(focused()).toBe("player/settings/subtitleSize");
    press("ArrowUp");
    expect(focused()).toBe("player/settings/subtitleSize");
    const video = document.querySelector("video")!;
    press("Enter"); // Normal → Large
    expect(video.classList.contains("player__video--sub-large")).toBe(true);
    press("ArrowDown"); // subtitle background
    expect(focused()).toBe("player/settings/subtitleBackground");
    press("ArrowDown"); // speed
    press("Enter"); // 1 → 1.25
    expect(video.playbackRate).toBe(1.25);
    expect(video.defaultPlaybackRate).toBe(1.25);
    press("ArrowDown"); // autoplay
    press("Enter");
    expect(localStorage.getItem("yomi.autoplay")).toBe("off");
  });

  it("Settings: Play trailers automatically is on by default and is stored when switched", async () => {
    localStorage.removeItem("yomi.trailerAutoplay");
    await mount({ pb: fakePlayback({ kind: "playing" }) });
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await tick(0);
    const row = () => screen.getByText(t("player.trailerAutoplay")).closest(".player__setting")!;
    expect(t("player.trailerAutoplay")).toBe("Play trailers automatically");
    expect(row().querySelector(".player__switch--on")).toBeTruthy();
    for (let i = 0; i < 4; i++) press("ArrowDown");
    expect(focused()).toBe("player/settings/trailerAutoplay");
    press("Enter");
    expect(localStorage.getItem("yomi.trailerAutoplay")).toBe("off");
    expect(row().querySelector(".player__switch--on")).toBeNull();
    press("Enter");
    expect(localStorage.getItem("yomi.trailerAutoplay")).toBe("on");
  });

  it("Settings: subtitle background cycles None/Box, is stored, and styles the video", async () => {
    await mount({ pb: fakePlayback({ kind: "playing" }) });
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await tick(0);
    const video = document.querySelector("video")!;
    const row = () => screen.getByText(t("player.subtitleBackground")).closest(".player__setting")!;
    expect(row().textContent).toContain(t("player.subtitleBackground.none"));
    expect(video.classList.contains("player__video--sub-box")).toBe(false);
    press("ArrowDown");
    press("Enter");
    expect(row().textContent).toContain(t("player.subtitleBackground.box"));
    expect(localStorage.getItem("yomi.subtitleBackground")).toBe("box");
    expect(video.classList.contains("player__video--sub-box")).toBe(true);
    press("Enter");
    expect(row().textContent).toContain(t("player.subtitleBackground.none"));
    expect(localStorage.getItem("yomi.subtitleBackground")).toBe("none");
    expect(video.classList.contains("player__video--sub-box")).toBe(false);
  });

  it("a stored subtitle background survives; an unknown stored value reads as none", async () => {
    localStorage.setItem("yomi.subtitleBackground", "box");
    await mount({ pb: fakePlayback({ kind: "playing" }) });
    expect(document.querySelector("video")!.classList.contains("player__video--sub-box")).toBe(true);
    cleanup();
    localStorage.setItem("yomi.subtitleBackground", "glitter");
    await mount({ pb: fakePlayback({ kind: "playing" }) });
    expect(document.querySelector("video")!.classList.contains("player__video--sub-box")).toBe(false);
  });

  it("shows warnings in a toast for 6 s", async () => {
    await mount({ pb: fakePlayback({ kind: "playing" }, { ...remux, warnings: [{ code: "dolby_vision_without_hdr10", message: "x" }] }) });
    expect(screen.getByText(t("warnings.dolby_vision_without_hdr10"))).toBeTruthy();
    await tick(6100);
    expect(screen.queryByText(t("warnings.dolby_vision_without_hdr10"))).toBeNull();
  });

  it("skips an unknown warning code without a missing-key warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await mount({ pb: fakePlayback({ kind: "playing" }, { ...remux, warnings: [{ code: "brand_new_code", message: "server text" }] }) });
    expect(screen.queryByText("server text")).toBeNull();
    expect(screen.queryByText("warnings.brand_new_code")).toBeNull();
    expect(document.querySelector(".toast")).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("retrying shows the retry text", async () => {
    await mount({ pb: fakePlayback({ kind: "retrying", attempt: 2 }) });
    expect(screen.getByText(t("player.retrying"))).toBeTruthy();
  });

  it("failed shows the error with Try again (restarts at the position) and Back", async () => {
    const pb = fakePlayback({ kind: "failed", code: "transcoder_busy" });
    pb.clock.pos = 321;
    const { playback, app } = await mount({ pb });
    expect(screen.getByText(errorText("transcoder_busy"))).toBeTruthy();
    expect(focused()).toBe("player/error/retry");
    press("Enter");
    expect(playback.start).toHaveBeenLastCalledWith(7, 321, { skipRecap: false });
    press("ArrowRight");
    press("Enter");
    expect(app.back).toHaveBeenCalled();
    expect(playback.stop).toHaveBeenCalled();
  });

  it("failed on the network: retries at the position when the connection is back", async () => {
    const { playback, setState } = await mount({ pb: fakePlayback({ kind: "failed", code: "network" }) });
    window.dispatchEvent(new Event("online"));
    expect(playback.start).toHaveBeenLastCalledWith(7, 100, { skipRecap: false });
    const calls = playback.start.mock.calls.length;
    setState({ kind: "failed", code: "cannot_play" });
    window.dispatchEvent(new Event("online"));
    expect(playback.start).toHaveBeenCalledTimes(calls); // not a network failure: only Try again
  });

  it("failed: unauthorized goes to the session-loss handling", async () => {
    const { app } = await mount({ pb: fakePlayback({ kind: "failed", code: "unauthorized" }) });
    const handleError = app.handleError as unknown as ReturnType<typeof vi.fn>;
    expect(handleError).toHaveBeenCalledTimes(1);
    const e = handleError.mock.calls[0][0] as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(401);
    expect(screen.queryByText(t("common.tryAgain"))).toBeNull(); // no in-player error meanwhile
    await tick(400); // Loading shows its spinner after 300 ms
    expect(document.querySelector(".loading__spinner")).not.toBeNull(); // not a black screen while the app re-checks
  });

  it("next episode: the card appears 30 s before the end and autoplay counts down to replace", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2960;
    const { app, playback } = await mount({ pb });
    await tick(1000);
    expect(queryNextButton()).toBeNull();
    pb.clock.pos = 2970;
    await tick(1000);
    expect(nextButton()).toBeTruthy();
    expect(screen.getByText("Half Loop")).toBeTruthy();
    expect(focused()).toBe("player/next");
    await tick(8000);
    expect(app.replace).not.toHaveBeenCalled();
    await tick(2500);
    expect(playback.stop).toHaveBeenCalled();
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  describe("segments", () => {
    const withSegs = (segments: NonNullable<Detail["segments"]>, base: Detail = episode): Detail => ({ ...base, segments });
    const skipText = (k: "intro" | "recap") => t(`player.skip.${k}`);

    it("shows Skip intro inside the intro and skips to its end", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 20;
      const { playback } = await mount({ pb, detail: withSegs([{ kind: "intro", startS: 10, endS: 60, auto: false }]) });
      await tick(1000);
      expect(screen.getByText(skipText("intro"))).toBeTruthy();
      expect(focused()).toBe("player/skip");
      press("Enter");
      expect(playback.seekTo).toHaveBeenCalledWith(60);
      pb.clock.pos = 60;
      await tick(1000);
      expect(screen.queryByText(skipText("intro"))).toBeNull();
    });

    it("skips a certain recap once", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 0;
      const { playback } = await mount({ pb, detail: withSegs([{ kind: "recap", startS: 0, endS: 90, auto: true }]) });
      await tick(1000);
      expect(playback.seekTo).toHaveBeenCalledWith(90);
      expect(playback.seekTo).toHaveBeenCalledTimes(1);
      expect(screen.getByText(t("player.skipped.recap"))).toBeTruthy();
      pb.clock.pos = 10;
      await tick(1000);
      expect(playback.seekTo).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(skipText("recap"))).toBeNull(); // the viewer went back: the recap plays
    });

    it("skips a certain recap only once playback runs, not while loading", async () => {
      const pb = fakePlayback({ kind: "loading" });
      pb.clock.pos = 0;
      const { playback } = await mount({ pb, detail: withSegs([{ kind: "recap", startS: 0, endS: 90, auto: true }]) });
      await tick(1000);
      expect(playback.seekTo).not.toHaveBeenCalled();
      expect(screen.queryByText(t("player.skipped.recap"))).toBeNull();
      pb.setState({ kind: "playing" });
      await tick(1000);
      expect(playback.seekTo).toHaveBeenCalledWith(90);
      expect(screen.getByText(t("player.skipped.recap"))).toBeTruthy();
    });

    it("started right after a certain recap: says so once and does not seek", async () => {
      const recap: Segment = { kind: "recap", startS: 0, endS: 90, auto: true };
      const pb = fakePlayback({ kind: "loading" });
      pb.clock.pos = 90;
      pb.clock.startSkip = recap;
      const { playback } = await mount({ pb, detail: withSegs([recap]) });
      await tick(1000);
      expect(screen.queryByText(t("player.skipped.recap"))).toBeNull(); // not while loading
      pb.setState({ kind: "playing" });
      await tick(100);
      expect(screen.getByText(t("player.skipped.recap"))).toBeTruthy();
      await tick(TOAST_MS);
      expect(screen.queryByText(t("player.skipped.recap"))).toBeNull();
      pb.setState({ kind: "paused" });
      pb.setState({ kind: "playing" });
      await tick(1000);
      expect(screen.queryByText(t("player.skipped.recap"))).toBeNull(); // once, not on every play
      expect(playback.seekTo).not.toHaveBeenCalled();
    });

    it("started right after a certain recap: going back into it plays it", async () => {
      const recap: Segment = { kind: "recap", startS: 0, endS: 90, auto: true };
      const pb = fakePlayback();
      pb.clock.pos = 90;
      pb.clock.startSkip = recap;
      const { playback } = await mount({ pb, detail: withSegs([recap]) });
      await tick(1000);
      pb.clock.pos = 0;
      await tick(1000);
      pb.clock.pos = 10;
      await tick(1000);
      expect(playback.seekTo).not.toHaveBeenCalled();
    });

    it("a retry after going back into a recap keeps the position and does not skip it again", async () => {
      const recap: Segment = { kind: "recap", startS: 0, endS: 90, auto: true };
      const pb = fakePlayback();
      pb.clock.pos = 90;
      pb.clock.startSkip = recap;
      const { playback } = await mount({ pb, detail: withSegs([recap]) });
      expect(playback.start).toHaveBeenCalledWith(7, 100); // the first start: default skipping
      pb.clock.pos = 30;
      await tick(1000);
      pb.setState({ kind: "failed", code: "transcoder_busy" });
      await tick(0);
      press("Enter");
      expect(playback.start).toHaveBeenLastCalledWith(7, 30, { skipRecap: false });
    });

    it("starting past the recap does nothing", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 300;
      const { playback } = await mount({ pb, detail: withSegs([{ kind: "recap", startS: 0, endS: 90, auto: true }]) });
      await tick(1000);
      expect(playback.seekTo).not.toHaveBeenCalled();
      expect(screen.queryByText(t("player.skipped.recap"))).toBeNull();
    });

    it("uncertain recap: button, no automatic skip", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 5;
      const { playback } = await mount({ pb, detail: withSegs([{ kind: "recap", startS: 0, endS: 90, auto: false }]) });
      await tick(1000);
      expect(playback.seekTo).not.toHaveBeenCalled();
      expect(screen.getByText(skipText("recap"))).toBeTruthy();
    });

    it("movie: the skip button works, no Next card", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 20;
      await mount({ pb, detail: withSegs([{ kind: "intro", startS: 10, endS: 60, auto: false }], movie) });
      await tick(1000);
      expect(screen.getByText(skipText("intro"))).toBeTruthy();
      expect(queryNextButton()).toBeNull();
    });

    it("certain credits: card and countdown at the credits start", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 2500;
      const { app } = await mount({ pb, detail: withSegs([{ kind: "credits", startS: 2600, endS: null, auto: true }]) });
      await tick(1000);
      expect(queryNextButton()).toBeNull();
      pb.clock.pos = 2600;
      await tick(1000);
      expect(nextButton()).toBeTruthy();
      await tick(11000);
      expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
    });

    it("uncertain credits: card without countdown until 30 s before the end", async () => {
      const pb = fakePlayback();
      pb.clock.pos = 2600;
      const { app } = await mount({ pb, detail: withSegs([{ kind: "credits", startS: 2600, endS: null, auto: false }]) });
      await tick(1000);
      expect(nextButton()).toBeTruthy();
      expect(fill()).toBeNull();
      await tick(15000);
      expect(app.replace).not.toHaveBeenCalled();
      expect(fill()).toBeNull();
      pb.clock.pos = 2975;
      await tick(1000);
      expect(fill()!.style.animationPlayState).toBe("running");
      await tick(11000);
      expect(app.replace).toHaveBeenCalled();
    });
  });

  it("next episode: the card shows its still, blurred and small with hide spoilers on", async () => {
    for (const hideSpoilers of [false, true]) {
      const pb = fakePlayback();
      pb.clock.pos = 2970;
      await mount({ pb, hideSpoilers });
      await tick(1000);
      const img = document.querySelector(".player__nextStill > img");
      expect(img!.getAttribute("src")).toBe(`http://srv/images/still8?w=${hideSpoilers ? 248 : 960}`);
      expect(document.querySelector(".player__nextStill")!.classList.contains("player__nextStill--spoiler")).toBe(hideSpoilers);
      expect(screen.getByText("Half Loop")).toBeTruthy();
      cleanup();
    }
  });

  it("next episode: with a moving position the countdown still runs and focus can leave the card", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2971;
    const { app } = await mount({ pb });
    const timer = setInterval(() => (pb.clock.pos += 0.5), 500); // playing: the clock moves every tick
    await tick(600);
    expect(focused()).toBe("player/next");
    press("ArrowUp"); // shows the controls (they may still be visible) or moves up
    press("ArrowUp");
    expect(focused()).not.toBe("player/next");
    await tick(2000);
    expect(focused()).not.toBe("player/next");
    await tick(9000);
    clearInterval(timer);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: the countdown pauses while a panel is open and resumes when it closes", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2975;
    const { app } = await mount({ pb });
    await tick(600);
    expect(focused()).toBe("player/next");
    press("ArrowUp"); // to the controls (play/pause)
    press("ArrowRight");
    expect(focused()).toBe("player/audio");
    press("Enter");
    await tick(0);
    expect(screen.getByText("AUDIO")).toBeTruthy();
    await tick(15000);
    expect(app.replace).not.toHaveBeenCalled();
    press("Escape"); // close the panel
    await tick(0);
    expect(screen.queryByText("AUDIO")).toBeNull();
    await tick(11000);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: the fill runs only while playing or ended; paused at 9.9 s it resumes and ends 0.1 s later", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2975;
    const { app } = await mount({ pb });
    expect(fill()!.style.animationPlayState).toBe("running");
    await tick(9900);
    pb.setState({ kind: "paused" });
    await tick(0);
    expect(fill()!.style.animationPlayState).toBe("paused");
    expect(fill()!.style.animationDelay).toBe("-9.9s");
    await tick(20000);
    expect(app.replace).not.toHaveBeenCalled();
    pb.setState({ kind: "loading" });
    await tick(20000);
    pb.setState({ kind: "retrying", attempt: 1 });
    await tick(20000);
    expect(app.replace).not.toHaveBeenCalled();
    pb.setState({ kind: "playing" });
    await tick(0);
    expect(fill()!.style.animationPlayState).toBe("running");
    await tick(99);
    expect(app.replace).not.toHaveBeenCalled();
    await tick(2);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: at the end of the video the fill finishes", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2975;
    const { app } = await mount({ pb });
    await tick(4000);
    pb.setState({ kind: "ended" });
    await tick(5900);
    expect(app.replace).not.toHaveBeenCalled();
    await tick(200);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: seeking back before the countdown resets the fill; forward again it starts from empty", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2975;
    const { app } = await mount({ pb });
    await tick(6000);
    pb.clock.pos = 2900;
    await tick(1000);
    expect(queryNextButton()).toBeNull();
    pb.clock.pos = 2975;
    await tick(500);
    expect(fill()!.style.animationDelay).toBe("0s");
    expect(fill()!.style.animationPlayState).toBe("running");
    await tick(9900);
    expect(app.replace).not.toHaveBeenCalled();
    await tick(200);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: autoplay switched off while the fill runs removes it and nothing starts; on again starts from empty", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2975;
    const { app } = await mount({ pb });
    await tick(5000);
    const toggleAutoplay = async () => {
      press("ArrowUp"); // shows the controls or moves up to them
      focusTree!.focus("player/settings");
      press("Enter");
      await tick(0);
      focusTree!.focus("player/settings/autoplay");
      press("Enter");
      press("Escape");
      await tick(0);
      expect(screen.queryByTestId("player-settings-panel")).toBeNull();
    };
    await toggleAutoplay();
    expect(localStorage.getItem("yomi.autoplay")).toBe("off");
    expect(nextButton()).toBeTruthy();
    expect(fill()).toBeNull();
    await tick(20000);
    expect(app.replace).not.toHaveBeenCalled();
    await toggleAutoplay();
    expect(localStorage.getItem("yomi.autoplay")).toBe("on");
    expect(fill()!.style.animationDelay).toBe("0s");
    await tick(9900);
    expect(app.replace).not.toHaveBeenCalled();
    await tick(200);
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("next episode: with autoplay off only the card; OK plays it", async () => {
    localStorage.setItem("yomi.autoplay", "off");
    const pb = fakePlayback();
    pb.clock.pos = 2980;
    const { app } = await mount({ pb });
    await tick(1000);
    expect(nextButton()).toBeTruthy();
    await tick(20000);
    expect(app.replace).not.toHaveBeenCalled();
    press("Enter");
    expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 8, startSeconds: 0 });
  });

  it("a movie has no next-episode card and goes back when it ends", async () => {
    const pb = fakePlayback();
    pb.clock.pos = 2990;
    const { app, playback } = await mount({ detail: movie, pb });
    await tick(1000);
    expect(queryNextButton()).toBeNull();
    expect(screen.getByText("Arrival")).toBeTruthy();
    pb.setState({ kind: "ended" });
    await tick(0);
    expect(playback.stop).toHaveBeenCalled();
    expect(app.back).toHaveBeenCalled();
  });
});
