import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onKey } from "../platform";
import { EpisodeMenu, type EpisodeMenuProps } from "./EpisodeMenu";

const press = (key: string, repeat = false) => window.dispatchEvent(new KeyboardEvent("keydown", { key, repeat }));
const release = (key: string) => window.dispatchEvent(new KeyboardEvent("keyup", { key }));
const button = (text: string) => screen.getByText(text).closest("button")!;

afterEach(cleanup);

function mount(over: Partial<EpisodeMenuProps> = {}) {
  const props = {
    heading: ["MobLand", "S1 · E5"],
    title: "Aflevering 5",
    episodeWatched: false,
    season: 1,
    seasonWatched: false,
    onEpisode: vi.fn(),
    onSeason: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  render(() => <EpisodeMenu {...props} />);
  release("Enter"); // the OK that opened it is let go
  return props;
}

describe("EpisodeMenu", () => {
  it("shows the heading, the title and both actions, the episode one focused", () => {
    mount();
    expect(document.querySelector(".epmenu__heading")!.textContent).toBe("MobLand, S1 · E5");
    expect(screen.getByText("Aflevering 5")).toBeTruthy();
    expect(button("Mark episode as watched").classList.contains("btn--focused")).toBe(true);
    expect(button("Mark season 1 as watched").classList.contains("btn--focused")).toBe(false);
  });

  it("labels follow the watched state", () => {
    mount({ episodeWatched: true, seasonWatched: true });
    expect(screen.getByText("Mark episode as not watched")).toBeTruthy();
    expect(screen.getByText("Mark season 1 as not watched")).toBeTruthy();
  });

  it("OK runs the episode action; Down then OK the season action", () => {
    const p = mount();
    press("Enter");
    expect(p.onEpisode).toHaveBeenCalledTimes(1);
    press("ArrowDown");
    expect(button("Mark season 1 as watched").classList.contains("btn--focused")).toBe(true);
    press("Enter");
    expect(p.onSeason).toHaveBeenCalledTimes(1);
    press("ArrowUp");
    expect(button("Mark episode as watched").classList.contains("btn--focused")).toBe(true);
  });

  it("Back closes it", () => {
    const p = mount();
    press("Escape");
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores OK until the OK that opened it is released", () => {
    const onEpisode = vi.fn();
    render(() => (
      <EpisodeMenu heading={["h"]} title="t" episodeWatched={false} season={1} seasonWatched={false} onEpisode={onEpisode} onSeason={vi.fn()} onClose={vi.fn()} />
    ));
    press("Enter", true);
    press("Enter");
    expect(onEpisode).not.toHaveBeenCalled();
    release("Enter");
    press("Enter");
    expect(onEpisode).toHaveBeenCalledTimes(1);
  });

  it("without a season number there is no season action", () => {
    mount({ season: undefined });
    expect(screen.queryByText(/season/i)).toBeNull();
  });

  it("keys do not reach the screen below", () => {
    const below = vi.fn();
    const stop = onKey(below);
    mount();
    press("ArrowDown");
    press("Enter");
    expect(below).not.toHaveBeenCalled();
    stop();
  });
});
