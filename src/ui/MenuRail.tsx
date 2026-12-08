import { For, Show, type JSX } from "solid-js";
import type { Section } from "../state/app";
import { t } from "../i18n";
import { FocusNode, useFocused } from "../nav/solid";
import { Logo, LogoMark } from "./Logo";
import "./ui.css";

export interface MenuRailProps {
  active: Section;
  onSelect: (s: Section) => void;
  /** Absent on a TV locked to a profile: the circle is then not focusable. */
  onProfile?: () => void;
  /** Initial shown in the profile circle. */
  profileName?: string;
  /** CSS colour of the profile circle. */
  profileColor?: string;
}

function ProfileItem(props: MenuRailProps & { open: () => boolean; locked?: boolean }): JSX.Element {
  const focused = useFocused("menu/profile");
  return (
    <div class="menu__item menu__profile" classList={{ "menu__item--focused": focused() }}>
      <span class="menu__avatar" style={{ background: props.profileColor ?? "var(--amber)" }}>
        {(props.profileName ?? "").charAt(0).toUpperCase()}
      </span>
      <span class="menu__profile-text menu__label" aria-hidden={props.open() ? undefined : "true"}>
        <span class="menu__profile-name">{props.profileName ?? ""}</span>
        {!props.locked && <span class="menu__profile-sub">{t("menu.switchProfile")}</span>}
      </span>
    </div>
  );
}

const ICONS: Record<Section, () => JSX.Element> = {
  search: () => (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
  home: () => <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  movies: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
    </>
  ),
  series: () => (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M8 2l4 4 4-4" />
    </>
  ),
  favorites: () => <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
};

const SECTIONS: Section[] = ["search", "home", "movies", "series", "favorites"];

function SectionItem(props: MenuRailProps & { section: Section; open: () => boolean }): JSX.Element {
  const focused = useFocused(`menu/${props.section}`);
  return (
    <div
      class="menu__item"
      classList={{ "menu__item--focused": focused(), "menu__item--active": props.active === props.section }}
    >
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke-width="2" aria-hidden="true">
        {ICONS[props.section]()}
      </svg>
      <span class="menu__label" aria-hidden={props.open() ? undefined : "true"}>
        {t(`menu.${props.section}`)}
      </span>
    </div>
  );
}

/**
 * Left rail: collapsed (a 140 px translucent strip) until it holds focus, then a 420 px panel with labels and
 * the rest of the screen dimmed. The rail is always 420 px wide; opening slides the panel layer in and fades
 * the labels in (transform/opacity only), so nothing mounts or changes size. The icons stay put.
 */
export function MenuRail(props: MenuRailProps): JSX.Element {
  const open = useFocused("menu");
  return (
    // Entered at the active section (the profile is above it), so an accidental OK does not open the picker.
    <FocusNode id="menu" kind="column" index={0} entry={() => SECTIONS.indexOf(props.active) + (props.onProfile ? 1 : 0)}>
      <div class="menu__dim" classList={{ "menu__dim--on": open() }} />
      <nav class="menu" classList={{ "menu--open": open() }} aria-label={t("menu.label")}>
        <div class="menu__rail" aria-hidden="true" />
        <div class="menu__panel" aria-hidden="true" />
        <Show
          when={props.onProfile}
          fallback={<ProfileItem {...props} open={open} locked />}
        >
          {(onProfile) => (
            <FocusNode id="menu/profile" kind="leaf" index={0} onOk={() => onProfile()()}>
              <ProfileItem {...props} open={open} />
            </FocusNode>
          )}
        </Show>
        <div class="menu__middle">
          <For each={SECTIONS}>
            {(section, i) => (
              <FocusNode id={`menu/${section}`} kind="leaf" index={i() + 1} onOk={() => props.onSelect(section)}>
                <SectionItem {...props} section={section} open={open} />
              </FocusNode>
            )}
          </For>
        </div>
        <div class="menu__app" aria-hidden="true">
          <LogoMark size={56} />
          <div class="menu__wordmark">
            <Logo height={63.37} /> {/* 83.74 units × 56/74 */}
          </div>
        </div>
      </nav>
    </FocusNode>
  );
}
