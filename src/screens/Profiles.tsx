import { createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import type { Profile } from "@yomiwatch/sdk/api/types";
import { lang, t } from "../i18n";
import { FocusNode, useFocused } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import { LogoMark } from "../ui/Logo";
import "./Profiles.css";

const COLORS: Record<string, string> = {
  amber: "#F2B544",
  green: "#7CC8B8",
  blue: "#8FB3F0",
  purple: "#C3A8F0",
  pink: "#F0A8C0",
  coral: "#F29B7E",
  lime: "#B9D77E",
  sand: "#D8C8A4",
};

/** Hex colour for a server colour key; unknown keys fall back to amber. */
export function profileColor(key: string): string {
  return COLORS[key] ?? COLORS.amber;
}

type SegmenterCtor = new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> };

/** First grapheme of `name`, upper-cased. */
export function initial(name: string): string {
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  let first: string | undefined;
  if (Segmenter) {
    for (const s of new Segmenter(undefined, { granularity: "grapheme" }).segment(name)) {
      first = s.segment;
      break;
    }
  } else {
    first = Array.from(name)[0];
  }
  return (first ?? "").toLocaleUpperCase();
}

/** "2027-01-15" in the UI language; anything unparsable is shown as the server sent it. */
function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang(), { dateStyle: "long", timeZone: "UTC" }).format(d);
}

/** "Who's watching?": the server's profiles in one row. */
export function Profiles(): JSX.Element {
  const app = useApp();
  const [busy, setBusy] = createSignal(false);
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  onCleanup(
    onKey((k) => {
      if (k === "back") app.back();
    }),
  );

  async function choose(p: Profile): Promise<void> {
    if (p.hasPin) {
      app.go({ name: "pin", profile: p });
      return;
    }
    const api = app.api();
    if (!api || busy()) return;
    setBusy(true);
    const { signal } = controller;
    try {
      const { sessionToken } = await api.selectProfile(p.id);
      if (signal.aborted) return;
      app.setSession(p, sessionToken);
      // go(home) resets the stack to [home]: home stays the bottom of the session
      app.go({ name: "home" });
    } catch (e) {
      // go, not replace: the error may sit over this entry (the bottom), and go pops back to it.
      app.handleError(e, () => app.go({ name: "profiles" }), signal);
    } finally {
      setBusy(false);
    }
  }

  const profiles = () => app.server()?.profiles ?? [];

  return (
    <div class="profiles" data-testid="screen-profiles">
      <div class="profiles__mark">
        <LogoMark size={56} />
      </div>
      <h1 class="profiles__title">{t("profiles.title")}</h1>
      <FocusNode id="profiles" kind="row" index={0}>
        <div class="profiles__row">
          <For each={profiles()}>{(p, i) => <ProfileTile profile={p} index={i()} onOk={() => void choose(p)} />}</For>
        </div>
      </FocusNode>
      <Show when={app.server()?.notice}>
        {(n) => (
          <p class="profiles__notice" data-testid="update-notice">
            {t("profiles.updateNotice", { date: formatDate(n().date) })}
          </p>
        )}
      </Show>
      <div class="profiles__foot">
        <div class="profiles__server">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#A3A8B3" stroke-width="2" aria-hidden="true">
            <rect x="3" y="4" width="18" height="7" rx="1.5" />
            <rect x="3" y="13" width="18" height="7" rx="1.5" />
            <path d="M7 7.5h.01M7 16.5h.01" />
          </svg>
          <span>{t("profiles.connected", { server: app.server()?.name ?? "" })}</span>
        </div>
        <div class="profiles__tmdb">{t("tmdb.attribution")}</div>
      </div>
    </div>
  );
}

function ProfileTile(props: { profile: Profile; index: number; onOk: () => void }): JSX.Element {
  const id = `profiles/${props.profile.id}`;
  return (
    <FocusNode id={id} kind="leaf" index={props.index} onOk={props.onOk}>
      <TileView id={id} profile={props.profile} onOk={props.onOk} />
    </FocusNode>
  );
}

function TileView(props: { id: string; profile: Profile; onOk: () => void }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <div class="profile" classList={{ "profile--focused": focused() }} onClick={() => props.onOk()}>
      <div class="profile__circle" style={{ background: profileColor(props.profile.color) }}>
        {initial(props.profile.name)}
        <Show when={props.profile.hasPin}>
          <div class="profile__lock">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#C9CDD5" stroke-width="2" aria-hidden="true">
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          </div>
        </Show>
      </div>
      <div class="profile__name">{props.profile.name}</div>
    </div>
  );
}
