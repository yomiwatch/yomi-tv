import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { FocusNode, useFocused } from "../nav/solid";
import "./ui.css";

export interface MenuRailProps {
  active: "home";
  onProfile: () => void;
  onHome: () => void;
  /** Initial shown in the profile circle. */
  profileName?: string;
  /** CSS colour of the profile circle. */
  profileColor?: string;
}

function ProfileItem(props: MenuRailProps & { open: () => boolean }): JSX.Element {
  const focused = useFocused("menu/profile");
  return (
    <div class="menu__item menu__profile" classList={{ "menu__item--focused": focused() }}>
      <span class="menu__avatar" style={{ background: props.profileColor ?? "var(--amber)" }}>
        {(props.profileName ?? "").charAt(0).toUpperCase()}
      </span>
      <Show when={props.open()}>
        <span class="menu__profile-text">
          <span class="menu__profile-name">{props.profileName ?? ""}</span>
          <span class="menu__profile-sub">{t("menu.switchProfile")}</span>
        </span>
      </Show>
    </div>
  );
}

function HomeItem(props: MenuRailProps & { open: () => boolean }): JSX.Element {
  const focused = useFocused("menu/home");
  return (
    <div
      class="menu__item"
      classList={{ "menu__item--focused": focused(), "menu__item--active": props.active === "home" }}
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke-width="2" aria-hidden="true">
        <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
      </svg>
      <Show when={props.open()}>
        <span>{t("menu.home")}</span>
      </Show>
    </div>
  );
}

/** Left rail: collapsed (140 px) until it holds focus, then 420 px with labels and the rest of the screen dimmed. */
export function MenuRail(props: MenuRailProps): JSX.Element {
  const open = useFocused("menu");
  return (
    <FocusNode id="menu" kind="column" index={0}>
      <div class="menu__dim" classList={{ "menu__dim--on": open() }} />
      <nav class="menu" classList={{ "menu--open": open() }} aria-label={t("menu.label")}>
        <FocusNode id="menu/profile" kind="leaf" index={0} onOk={() => props.onProfile()}>
          <ProfileItem {...props} open={open} />
        </FocusNode>
        <div class="menu__middle">
          <FocusNode id="menu/home" kind="leaf" index={1} onOk={() => props.onHome()}>
            <HomeItem {...props} open={open} />
          </FocusNode>
        </div>
      </nav>
    </FocusNode>
  );
}
