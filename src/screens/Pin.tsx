import { createSignal, onCleanup, Show, type JSX } from "solid-js";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import type { Profile } from "@yomiwatch/sdk/api/types";
import { errorText, t } from "../i18n";
import { FocusNode, useFocused } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import "./Pin.css";

const PIN_LENGTH = 4;
const LOCK_MS = 60_000;
const SHAKE_MS = 300;

interface PadKey {
  id: string;
  label: () => string;
  small?: boolean;
  act: () => void;
}

/** PIN entry for a protected profile: 4 dots, a 3×4 pad, and the remote's digit keys. */
export function Pin(props: { profile: Profile }): JSX.Element {
  const app = useApp();
  const profile = props.profile;
  const [digits, setDigits] = createSignal("");
  const [message, setMessage] = createSignal<string | null>(null);
  const [shake, setShake] = createSignal(false);
  const [locked, setLocked] = createSignal(false);
  let busy = false;
  let alive = true;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const controller = new AbortController();
  onCleanup(() => {
    alive = false;
    controller.abort();
    timers.forEach(clearTimeout);
  });

  function type(d: string): void {
    if (locked() || busy || digits().length >= PIN_LENGTH) return;
    setMessage(null);
    const next = digits() + d;
    setDigits(next);
    if (next.length === PIN_LENGTH) void submit(next);
  }

  function erase(): void {
    if (locked() || busy) return;
    setDigits(digits().slice(0, -1));
  }

  async function submit(pin: string): Promise<void> {
    const api = app.api();
    if (!api) return;
    busy = true;
    try {
      const { sessionToken } = await api.selectProfile(profile.id, pin);
      if (!alive) return;
      app.setSession(profile, sessionToken);
      app.go({ name: "home" }); // resets the stack to [home]
    } catch (e) {
      if (!alive) return;
      if (e instanceof ApiError && e.code === "wrong_pin") {
        setDigits("");
        setMessage(errorText("wrong_pin"));
        setShake(true);
        timers.push(setTimeout(() => setShake(false), SHAKE_MS));
      } else if (e instanceof ApiError && e.code === "too_many_pin_attempts") {
        setDigits("");
        setMessage(errorText("too_many_pin_attempts"));
        setLocked(true);
        timers.push(
          setTimeout(() => {
            setLocked(false);
            setMessage(null);
          }, LOCK_MS),
        );
      } else {
        app.handleError(e, () => app.replace({ name: "pin", profile }), controller.signal);
      }
    } finally {
      busy = false;
    }
  }

  onCleanup(
    onKey((k) => {
      if (k === "back") app.back();
      else if (k.startsWith("digit")) type(k.slice(5));
    }),
  );

  const keys: PadKey[] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n): PadKey => ({ id: `pin/${n}`, label: () => String(n), act: () => type(String(n)) })),
    { id: "pin/delete", label: () => t("pin.delete"), small: true, act: erase },
    { id: "pin/0", label: () => "0", act: () => type("0") },
    { id: "pin/back", label: () => t("common.back"), small: true, act: () => app.back() },
  ];

  return (
    <div class="pin" data-testid="screen-pin">
      <h1 class="pin__title">{t("pin.title", { name: profile.name })}</h1>
      <div class="pin__dots" classList={{ "pin__dots--shake": shake() }}>
        {[0, 1, 2, 3].map((i) => (
          <span class="pin__dot" classList={{ "pin__dot--filled": digits().length > i }} />
        ))}
      </div>
      <div class="pin__msg" role="alert">
        <Show when={message()}>{(m) => m()}</Show>
      </div>
      <FocusNode id="pin" kind="grid" columns={3} index={0}>
        <div class="pin__pad" classList={{ "pin__pad--disabled": locked() }}>
          {keys.map((key, i) => (
            <FocusNode id={key.id} kind="leaf" index={i} onOk={key.act}>
              <KeyView id={key.id} label={key.label()} small={key.small} onOk={key.act} />
            </FocusNode>
          ))}
        </div>
      </FocusNode>
    </div>
  );
}

function KeyView(props: { id: string; label: string; small?: boolean; onOk: () => void }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <div class="pin__key" classList={{ "pin__key--small": props.small, "pin__key--focused": focused() }} onClick={() => props.onOk()}>
      {props.label}
    </div>
  );
}
