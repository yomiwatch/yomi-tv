// The full-screen player: the <video>, the controls overlay, the Audio & subtitles and Settings
// panels, the warnings toast, the retrying/failed states and the next-episode card. All playback
// decisions live in player/session.ts; this screen maps keys and state to the UI.
import { createEffect, createMemo, createSignal, on, onCleanup, onMount, Show, type JSX } from "solid-js";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import { imageUrl } from "@yomiwatch/sdk/api/images";
import { hidesSpoilers, spoilerHidden } from "@yomiwatch/sdk/api/items";
import type { Detail } from "@yomiwatch/sdk/api/types";
import { errorText, hasKey, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { platform, type Key } from "../platform";
import { awake } from "../state/awake";
import { createHlsEngine } from "@yomiwatch/sdk/player/hlsAdapter";
import { createPlayback, type Playback, type PlaybackApi } from "@yomiwatch/sdk/player/session";
import { createCountdown } from "@yomiwatch/sdk/player/countdown";
import { createAutoSkip, nextCard, skippable } from "@yomiwatch/sdk/player/segments";
import { seekStep } from "@yomiwatch/sdk/player/timeline";
import { AudioPanel, audioOptionId, AUDIO_PANEL } from "../player/ui/AudioPanel";
import { Controls } from "../player/ui/Controls";
import { playerTitle } from "../player/ui/format";
import { NextEpisode, NEXT_ID, type NextFill } from "../player/ui/NextEpisode";
import { SkipButton, SKIP_ID } from "../player/ui/SkipButton";
import { trackChoice } from "../player/trackChoice";
import { SettingsPanel } from "../player/ui/SettingsPanel";
import { AUTOPLAY_COUNTDOWN_S, readPlayerSettings, savePlayerSetting, type SubtitleBackground, type SubtitleSize } from "@yomiwatch/sdk/player/settings";
import { readTrailerAutoplay, saveTrailerAutoplay } from "@yomiwatch/sdk/player/trailer";
import "../player/ui/player.css";
import { useApp } from "../state/app";
import { Button } from "../ui/Button";
import { Loading } from "../ui/Loading";
import { createToast, Toast } from "../ui/Toast";

export const HIDE_CONTROLS_MS = 5000;
export const SEEK_COMMIT_MS = 800;
const TICK_MS = 500;


export interface PlaybackFactoryDeps {
  /** The API, with item() shared with the screen (one fetch per title). */
  api: PlaybackApi;
  video: HTMLVideoElement;
  profileId: number;
}

export interface PlayerProps {
  itemId: number;
  startSeconds: number;
  /** Test seam: builds the playback. Default: createPlayback on hls.js. */
  makePlayback?: (deps: PlaybackFactoryDeps) => Playback;
}

function defaultPlayback(deps: PlaybackFactoryDeps): Playback {
  return createPlayback({
    api: deps.api,
    engine: createHlsEngine(deps.video),
    now: Date.now,
    setTimer: (fn, ms) => {
      const h = setTimeout(fn, ms);
      return () => clearTimeout(h);
    },
    profileId: deps.profileId,
  });
}

/** Like onKey, but ahead of the focus engine: a handler returning true consumes the key. */
function onKeyFirst(handler: (k: Key, e: KeyboardEvent) => boolean): () => void {
  const listener = (e: KeyboardEvent) => {
    const k = platform.mapKey(e);
    if (k === null) return;
    if (handler(k, e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  window.addEventListener("keydown", listener, true);
  return () => window.removeEventListener("keydown", listener, true);
}

type Panel = "audio" | "settings" | null;

export function Player(props: PlayerProps): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = app.api();
  if (!api) {
    // No session: nothing to play.
    queueMicrotask(() => app.back());
    return null;
  }
  const tv = api;
  const itemId = props.itemId;
  const profileId = app.profile()?.id ?? 0;
  const hideSpoilers = hidesSpoilers(app.profile());
  const store = platform.storage;

  // ---- the item: one request, shared with the session's start() ----
  const [detail, setDetail] = createSignal<Detail | null>(null);
  let itemReq: Promise<Detail> | null = null;
  function loadItem(id: number): Promise<Detail> {
    if (id !== itemId) return tv.item(id);
    if (!itemReq) {
      const req = tv.item(id);
      itemReq = req;
      req.then(setDetail, () => {
        if (itemReq === req) itemReq = null; // a retry fetches again
      });
    }
    return itemReq;
  }

  // ---- settings ----
  const saved = readPlayerSettings(store);
  const [autoplay, setAutoplay] = createSignal(saved.autoplay);
  const [subtitleSize, setSubtitleSize] = createSignal<SubtitleSize>(saved.subtitleSize);
  const [subtitleBackground, setSubtitleBackground] = createSignal<SubtitleBackground>(saved.subtitleBackground);
  const [speed, setSpeed] = createSignal(1);
  const [trailerAutoplay, setTrailerAutoplay] = createSignal(readTrailerAutoplay(store));

  const video = (
    <video
      class="player__video"
      classList={{
        "player__video--sub-small": subtitleSize() === "small",
        "player__video--sub-large": subtitleSize() === "large",
        "player__video--sub-box": subtitleBackground() === "box",
      }}
    />
  ) as HTMLVideoElement;

  const playback = (props.makePlayback ?? defaultPlayback)({ api: { ...api, item: loadItem }, video, profileId });
  const kind = () => playback.state().kind;
  /** The in-player error; unauthorized goes to the app's session-loss handling instead. */
  const errorCode = () => {
    const s = playback.state();
    return s.kind === "failed" && s.code !== "unauthorized" ? s.code : null;
  };
  const sessionLost = () => {
    const s = playback.state();
    return s.kind === "failed" && s.code === "unauthorized";
  };

  let stopped = false;
  function stopOnce(): void {
    if (stopped) return;
    stopped = true;
    // Home's rows (Continue watching) change with this playback: not from the cache. Once more after the
    // final progress PUT, so a Home loaded while it was still on its way is not kept either.
    // The browse grids (memory) are marked stale at the same two points.
    const done = () => {
      app.invalidate("home");
      app.markStale();
    };
    done();
    void playback.stop().then(done, done);
  }
  onCleanup(stopOnce);

  /** Leave the player: silence it, then back. */
  function finish(): void {
    stopOnce();
    app.back();
  }

  void loadItem(itemId).catch(() => {
    /* the session reports it as failed */
  });
  void playback.start(itemId, props.startSeconds);

  // ---- position clock (the engine's time is not reactive) ----
  const [pos, setPos] = createSignal(playback.position());
  const [dur, setDur] = createSignal(playback.duration());
  const [buffered, setBuffered] = createSignal(0);
  function bufferedAhead(): number {
    try {
      const b = video.buffered;
      const at = video.currentTime;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= at + 0.5 && b.end(i) >= at) return b.end(i) - at;
    } catch {
      /* no media */
    }
    return 0;
  }
  const autoSkip = createAutoSkip();
  function sample(): void {
    const p = playback.position();
    setPos(p);
    setDur(playback.duration() || detail()?.durationS || 0);
    // A recap reached later (a seek back to the start). Only while playing: the session ignores a
    // seek while it loads, and the recap would count as skipped.
    const to = kind() === "playing" ? autoSkip.check(detail()?.segments, p, dur()) : undefined;
    if (to !== undefined) {
      setPos(to);
      void playback.seekTo(to);
      toast.show([t("player.skipped.recap")]);
    }
    setBuffered(p + bufferedAhead());
  }
  const ticker = setInterval(sample, TICK_MS);
  onCleanup(() => clearInterval(ticker));

  // ---- controls visibility ----
  const [visible, setVisible] = createSignal(true);
  const [panel, setPanel] = createSignal<Panel>(null);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  function armHide(): void {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (kind() === "playing" && !panel() && preview() === null) {
        setVisible(false);
        // The controls come back on play/pause; the next-episode card keeps its focus (OK works hidden).
        if (tree.current() !== NEXT_ID && tree.current() !== SKIP_ID) tree.focus("player/playPause");
      }
    }, HIDE_CONTROLS_MS);
  }
  function showControls(): void {
    setVisible(true);
    armHide();
  }
  onCleanup(() => clearTimeout(hideTimer));
  createEffect(
    on(kind, (k) => {
      if (k !== "playing") setVisible(true);
      armHide();
    }),
  );

  // ---- seeking on the timeline ----
  const [preview, setPreview] = createSignal<number | null>(null);
  let commitTimer: ReturnType<typeof setTimeout> | undefined;
  let heldSince = 0;
  onCleanup(() => clearTimeout(commitTimer));
  function stepPreview(dir: -1 | 1, repeat: boolean): void {
    const now = Date.now();
    if (!repeat) heldSince = now;
    const d = playback.duration();
    const base = preview() ?? playback.position();
    const to = base + dir * seekStep(now - heldSince);
    setPreview(Math.max(0, d > 0 ? Math.min(to, d) : to));
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commitPreview, SEEK_COMMIT_MS);
  }
  function commitPreview(): void {
    clearTimeout(commitTimer);
    const to = preview();
    if (to === null) return;
    setPreview(null);
    setPos(to); // no flash back to the old position before the next tick
    void playback.seekTo(to);
    armHide();
  }
  const shownPos = () => preview() ?? pos();

  // ---- tracks ----
  const [pending, setPending] = createSignal<{ audio: number | null; sub: number | null } | null>(null);
  createEffect(on(playback.decision, () => setPending(null), { defer: true }));
  const currentAudio = (): number | null => {
    const p = pending();
    if (p) return p.audio;
    const d = playback.decision();
    return d && d.audioIndex >= 0 ? d.audioIndex : null;
  };
  const currentSub = (): number | null => {
    const p = pending();
    if (p) return p.sub;
    const d = playback.decision();
    return d && d.subtitle ? d.subtitleIndex : null;
  };
  // Whether the title has a choice of its own on the server (what "Use profile default" undoes).
  const [ownChoice, setOwnChoice] = createSignal<boolean | null>(null);
  const hasOwnChoice = () => ownChoice() ?? detail()?.tracks?.source === "title";
  function chooseTracks(audio: number | null, sub: number | null): void {
    const k = kind();
    if (k !== "playing" && k !== "paused" && k !== "ended") return; // the session ignores it then
    if (audio === currentAudio() && sub === currentSub()) return;
    setPending({ audio, sub });
    void playback.changeTracks(audio, sub);
    // The server remembers the choice per title as languages; an untagged subtitle is not stored
    // (the switch above still happens). Best effort: playback goes on.
    const choice = trackChoice(detail(), audio, sub);
    if (choice) {
      setOwnChoice(true);
      tv.trackChoice(itemId, choice).catch(() => toast.show([t("player.trackChoiceFailed")]));
    }
  }
  let resetting = false;
  async function resetTracks(): Promise<void> {
    if (resetting) return;
    resetting = true;
    try {
      await tv.clearTrackChoice(itemId);
    } catch {
      toast.show([t("player.trackChoiceFailed")]);
      resetting = false;
      return;
    }
    setOwnChoice(false); // the server no longer has a choice for the title
    try {
      const d = await tv.item(itemId);
      setDetail(d);
      const tr = d.tracks;
      const k = kind();
      if (tr && (k === "playing" || k === "paused" || k === "ended")) {
        if (tr.audioIndex !== currentAudio() || tr.subtitleIndex !== currentSub()) {
          setPending({ audio: tr.audioIndex, sub: tr.subtitleIndex });
          void playback.changeTracks(tr.audioIndex, tr.subtitleIndex);
        }
      }
      if (panel() === "audio") tree.focus(tr && detail()?.audio?.some((x) => x.index === tr.audioIndex) ? audioOptionId(tr.audioIndex) : AUDIO_PANEL);
    } catch {
      toast.show([t("player.trackChoiceFailed")]);
      if (panel() === "audio") tree.focus(AUDIO_PANEL);
    } finally {
      resetting = false;
    }
  }

  // ---- panels ----
  function openPanel(p: "audio" | "settings"): void {
    clearTimeout(commitTimer);
    setPreview(null);
    setPanel(p);
    if (p === "audio") {
      const a = currentAudio();
      tree.focus(a !== null && detail()?.audio?.some((x) => x.index === a) ? audioOptionId(a) : AUDIO_PANEL);
    } else {
      tree.focus("player/settings/subtitleSize");
    }
  }
  function closePanel(): void {
    const was = panel();
    setPanel(null);
    tree.focus(was === "audio" ? "player/audio" : "player/settings");
    showControls();
  }

  // ---- warnings toast ----
  const toast = createToast();
  const warned = new Set<string>();
  createEffect(() => {
    const d = playback.decision();
    if (!d) return;
    const lines: string[] = [];
    for (const w of d.warnings) {
      if (warned.has(w.code)) continue;
      warned.add(w.code);
      const key = `warnings.${w.code}`;
      if (hasKey(key)) lines.push(t(key)); // an unknown code is skipped: never the server's own message
    }
    if (lines.length > 0) toast.show(lines);
  });

  // A start inside a certain recap opens right after it: it counts as skipped (going back into
  // it plays it), and the toast says so once the episode plays.
  let recapStartShown = false;
  createEffect(
    on(kind, (k) => {
      const s = k === "playing" ? playback.startSkip() : null;
      if (!s) return;
      autoSkip.mark(s);
      if (recapStartShown) return;
      recapStartShown = true;
      toast.show([t("player.skipped.recap")]);
    }),
  );

  // ---- failed / ended ----
  const nextItem = () => {
    const d = detail();
    return d?.kind === "episode" ? (d.nextEpisode ?? null) : null;
  };
  createEffect(
    on(playback.state, (s) => {
      if (s.kind === "failed") {
        if (s.code === "unauthorized") {
          // The session is gone: the app's session-loss handling, not the in-player error.
          stopOnce();
          const at = playback.position();
          app.handleError(new ApiError(401, "unauthorized"), () => app.replace({ name: "player", itemId, startSeconds: at }));
          return;
        }
        setPanel(null);
        tree.focus("player/error/retry");
      } else if (s.kind === "ended" && !nextItem()) {
        finish();
      }
    }),
  );
  function retry(): void {
    const at = playback.position();
    tree.focus("player/playPause");
    void playback.start(itemId, at, { skipRecap: false });
  }
  // Failed on the network: start again by itself when the TV reports the connection is back.
  const onOnline = () => {
    const code = errorCode();
    if (code === "network" || code === "playback_stalled") retry();
  };
  window.addEventListener("online", onOnline);
  onCleanup(() => window.removeEventListener("online", onOnline));

  // ---- next episode ----
  // A memo: pos() changes every tick, the effects below must run only when this flips.
  const showNext = createMemo(() => {
    const k = kind();
    return !!nextItem() && dur() > 0 && pos() >= nextCard(detail()?.segments, dur()).showAt && (k === "playing" || k === "paused" || k === "ended");
  });
  // A certain recap is skipped by itself; when the viewer goes back into it, it plays (no button).
  const skip = createMemo(() => {
    const s = skippable(detail()?.segments, pos(), dur());
    return s?.kind === "recap" && s.auto ? undefined : s;
  });
  const skipKind = createMemo(() => (skip()?.kind === "recap" ? "recap" : skip() ? "intro" : null));
  // Past countdownAt, whatever the state: loading or retrying there freezes the fill, it does not reset it.
  const pastCountdownAt = createMemo(() => !!nextItem() && dur() > 0 && pos() >= nextCard(detail()?.segments, dur()).countdownAt);
  const countdownOn = createMemo(() => showNext() && pastCountdownAt());
  createEffect(
    on(showNext, (shown) => {
      if (shown && !panel()) tree.focus(NEXT_ID);
    }),
  );
  createEffect(
    on(skipKind, (k) => {
      if (k && !panel()) tree.focus(SKIP_ID);
      else if (!k && tree.current() === SKIP_ID) tree.focus("player/playPause");
    }),
  );
  // Autoplay: the Next button fills (a CSS animation) while this countdown runs; full = the next episode.
  const countdown = createCountdown({ durationMs: AUTOPLAY_COUNTDOWN_S * 1000, onDone: () => playNext() });
  onCleanup(() => countdown.reset());
  const [fill, setFill] = createSignal<NextFill | null>(null);
  createEffect(() => {
    // Seeking back before countdownAt, or autoplay off: back to empty, no fill.
    if (!pastCountdownAt() || !autoplay()) {
      countdown.reset();
      setFill(null);
      return;
    }
    // It runs only while playing or ended and no panel is open (the card is hidden then); paused, loading
    // or retrying freeze it where it is, and it resumes from there.
    const k = kind();
    if ((k === "playing" || k === "ended") && !panel()) countdown.run();
    else countdown.pause();
    setFill({ progress: countdown.progress(), running: countdown.running() });
  });
  let leaving = false;
  function playNext(): void {
    const n = nextItem();
    if (!n || leaving) return;
    leaving = true;
    stopOnce();
    app.replace({ name: "player", itemId: n.id, startSeconds: 0 });
  }

  // ---- screensaver and background ----
  // The TV's screensaver stays off while video plays or is about to (Samsung requires this).
  createEffect(on(kind, (k) => awake.hold("playback", k === "playing" || k === "loading" || k === "retrying")));
  onCleanup(() => awake.hold("playback", false));
  // Sent to the background (another app, the TV's home): pause, and play on when the app is back.
  let pausedInBackground = false;
  const onVisibility = () => {
    if (document.hidden) {
      if (kind() === "playing") {
        playback.togglePause();
        pausedInBackground = true;
      }
      return;
    }
    if (!pausedInBackground) return;
    pausedInBackground = false;
    if (kind() === "paused") playback.togglePause();
    showControls();
  };
  document.addEventListener("visibilitychange", onVisibility);
  onCleanup(() => document.removeEventListener("visibilitychange", onVisibility));

  // ---- keys ----
  onCleanup(
    onKeyFirst((k, e) => {
      const s = kind();
      if (k === "back") {
        if (panel()) closePanel();
        else finish();
        return true;
      }
      if (k === "stop") {
        finish();
        return true;
      }
      if (s === "failed") return false; // the error buttons
      if (k === "fastForward" || k === "rewind") {
        if (panel()) return true; // no seeking behind a panel
        showControls();
        // Repeated presses build on the pending preview and speed up like a held arrow.
        stepPreview(k === "rewind" ? -1 : 1, e.repeat || preview() !== null);
        return true;
      }
      if (k === "playPause" || k === "play" || k === "pause") {
        if (k === "playPause" || (k === "play" && s === "paused") || (k === "pause" && s === "playing")) playback.togglePause();
        showControls();
        return true;
      }
      if (panel()) return false; // the panel's own focus column
      if (!visible()) {
        showControls();
        // OK on the next-episode card works with the controls hidden; any other OK pauses at once
        // (focus is then on play/pause, see armHide). Other keys only show the controls.
        if (k !== "ok") return true;
        if (tree.current() === NEXT_ID || tree.current() === SKIP_ID) return false;
        tree.focus("player/playPause");
        playback.togglePause();
        return true;
      }
      showControls();
      if (tree.current() === "player/timeline" && (k === "left" || k === "right")) {
        stepPreview(k === "left" ? -1 : 1, e.repeat);
        return true;
      }
      return false;
    }),
  );

  onMount(() => tree.focus("player/playPause"));

  const title = () => {
    const d = detail();
    return d ? playerTitle(d) : [];
  };
  const logoUrl = () => {
    const d = detail();
    return d ? imageUrl(api, d.images.logo, 300) : null;
  };

  return (
    <div class="player" data-testid="screen-player">
      {video}
      <FocusNode id="player" kind="column" index={0}>
        {/* also while the app re-checks a lost session (failed: unauthorized): never a black screen */}
        <Show when={kind() === "loading" || sessionLost()}>
          <Loading />
        </Show>
        <Show when={kind() === "retrying"}>
          <div class="player__status">{t("player.retrying")}</div>
        </Show>

        <Show when={!panel() && kind() !== "failed"}>
          <Controls
            visible={visible()}
            title={title()}
            logoUrl={logoUrl()}
            position={shownPos()}
            buffered={preview() === null ? buffered() : shownPos()}
            duration={dur()}
            playing={kind() === "playing" || kind() === "loading"}
            onPlayPause={() => playback.togglePause()}
            onTimelineOk={commitPreview}
            onAudio={() => openPanel("audio")}
            onSettings={() => openPanel("settings")}
          />
        </Show>

        <Show when={skipKind() && !showNext() && !panel()}>
          <SkipButton
            kind={skipKind() === "recap" ? "recap" : "intro"}
            index={3}
            onSkip={() => {
              const s = skip();
              if (!s) return;
              const to = s.endS ?? dur();
              setPos(to);
              void playback.seekTo(to);
            }}
          />
        </Show>

        <Show when={showNext() && !panel() && nextItem()}>
          {(n) => (
            <NextEpisode
              item={n()}
              index={1}
              stillUrl={imageUrl(api, n().images.still, spoilerHidden(n(), hideSpoilers) ? 248 : 960)}
              spoiler={spoilerHidden(n(), hideSpoilers)}
              fill={autoplay() && countdownOn() ? fill() : null}
              onPlay={playNext}
            />
          )}
        </Show>

        <Show when={errorCode()}>
          {(code) => (
            <div class="player__error">
              <p class="player__errorText">{errorText(code())}</p>
              <div class="player__errorButtons">
                <FocusNode id="player/error" kind="row" index={2}>
                  <Button id="player/error/retry" index={0} onOk={retry}>
                    {t("common.tryAgain")}
                  </Button>
                  <Button id="player/error/back" index={1} onOk={finish}>
                    {t("common.back")}
                  </Button>
                </FocusNode>
              </div>
            </div>
          )}
        </Show>

        {/* below the panels: an open panel covers it */}
        <Toast lines={toast.lines()} />

        <Show when={panel()}>
          <div class="player__dim" />
        </Show>
        <Show when={panel() === "audio"}>
          <AudioPanel
            audio={detail()?.audio ?? []}
            subtitles={detail()?.subtitles ?? []}
            audioIndex={currentAudio()}
            subtitleIndex={currentSub()}
            onAudio={(a) => chooseTracks(a, currentSub())}
            onSubtitle={(s) => chooseTracks(currentAudio(), s)}
            onReset={hasOwnChoice() ? () => void resetTracks() : undefined}
          />
        </Show>
        <Show when={panel() === "settings"}>
          <SettingsPanel
            decision={playback.decision()}
            subtitleSize={subtitleSize()}
            subtitleBackground={subtitleBackground()}
            speed={speed()}
            autoplay={autoplay()}
            trailerAutoplay={trailerAutoplay()}
            onSubtitleSize={(v) => {
              setSubtitleSize(v);
              savePlayerSetting(store, "subtitleSize", v);
            }}
            onSubtitleBackground={(v) => {
              setSubtitleBackground(v);
              savePlayerSetting(store, "subtitleBackground", v);
            }}
            onSpeed={(r) => {
              setSpeed(r);
              video.defaultPlaybackRate = r; // survives the reload of a new session
              video.playbackRate = r;
            }}
            onAutoplay={(v) => {
              setAutoplay(v);
              savePlayerSetting(store, "autoplay", v);
            }}
            onTrailerAutoplay={(v) => {
              setTrailerAutoplay(v);
              saveTrailerAutoplay(store, v);
            }}
          />
        </Show>
      </FocusNode>
    </div>
  );
}
