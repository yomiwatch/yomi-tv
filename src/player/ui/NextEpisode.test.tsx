import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";
import { FocusRoot, useFocusTree } from "../../nav/solid";
import { NextEpisode, NEXT_ID, type NextEpisodeProps } from "./NextEpisode";

const item: Item = {
  id: 8,
  kind: "episode",
  title: "Half Loop",
  season: 1,
  episode: 4,
  seriesId: 5,
  seriesTitle: "Severance",
  addedAt: 0,
  images: { poster: "", backdrop: "", logo: "", still: "" },
  favorite: false,
};

afterEach(cleanup);

function mount(fill: NextEpisodeProps["fill"]) {
  let tree: ReturnType<typeof useFocusTree> | null = null;
  function Probe() {
    tree = useFocusTree();
    return null;
  }
  render(() => (
    <FocusRoot>
      <Probe />
      <NextEpisode item={item} stillUrl={null} fill={fill} index={0} onPlay={vi.fn()} />
    </FocusRoot>
  ));
  tree!.focus(NEXT_ID);
  return screen.getByRole("button", { name: t("player.next.button") });
}

const fillEl = () => document.querySelector<HTMLElement>(".player__nextFill");

describe("NextEpisode", () => {
  it("a paused fill renders its progress through the animation delay", () => {
    mount({ progress: 0.4, running: false });
    const f = fillEl()!;
    expect(f).not.toBeNull();
    expect(f.style.animationDuration).toBe("10s");
    expect(f.style.animationDelay).toBe("-4s");
    expect(f.style.animationPlayState).toBe("paused");
  });

  it("a running fill is the focus indication: the button is not all white", () => {
    const btn = mount({ progress: 0, running: true });
    expect(fillEl()!.style.animationPlayState).toBe("running");
    expect(fillEl()!.style.animationDelay).toBe("0s");
    expect(btn.classList.contains("player__btn--focused")).toBe(false);
    expect(btn.classList.contains("player__nextButton--focusFill")).toBe(true);
  });

  it("shows no countdown text", () => {
    mount({ progress: 0.4, running: true });
    expect(screen.queryByText(/Starts in/)).toBeNull();
    expect(document.querySelector(".player__nextCountdown")).toBeNull();
    expect(screen.getByRole("button").textContent).not.toMatch(/\d/);
  });

  it("without a fill: no fill element and focus is the all-white button", () => {
    const btn = mount(null);
    expect(fillEl()).toBeNull();
    expect(btn.classList.contains("player__btn--focused")).toBe(true);
  });

  it("a paused fill does not hide focus: the button is all white", () => {
    const btn = mount({ progress: 0.4, running: false });
    expect(btn.classList.contains("player__btn--focused")).toBe(true);
  });
});
