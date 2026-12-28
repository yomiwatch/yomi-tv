import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Collection as CollectionData, Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import { FocusRoot, useFocusTree } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import { Collection } from "./Collection";

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

function item(id: number, title: string): Item {
  return {
    id,
    kind: "movie",
    title,
    year: 2000 + id,
    seasonCount: 0,
    overview: "",
    addedAt: 0,
    images: { poster: `/p${id}`, backdrop: "", logo: "", still: "" },
    favorite: false,
  };
}

const DATA: CollectionData = {
  id: 7,
  name: "Saga",
  overview: "Three films about a saga.",
  images: { poster: "/cp", backdrop: "/cb" },
  items: [item(1, "One"), item(2, "Two"), item(3, "Three")],
};

function fakeApp(load: () => Promise<CollectionData> = async () => DATA, restored: string | null = null) {
  const collection = vi.fn(load);
  const api = { collection, absolute: (p: string) => `http://s${p}` };
  const app = {
    go: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    api: () => api as unknown as TvApi,
    handleError: vi.fn(),
    handleLoadError: vi.fn(),
    restoreFocus: vi.fn(() => restored),
    openSection: vi.fn(),
    profile: () => ({ id: 1, name: "Anna", color: "amber" }),
    locked: () => false,
  };
  return { app, collection };
}

let current: () => string | null = () => null;
function Probe() {
  current = useFocusTree().current;
  return null;
}
function mount(f: ReturnType<typeof fakeApp>) {
  return render(() => (
    <FocusRoot>
      <Probe />
      <AppContext.Provider value={f.app as unknown as AppState}>
        <Collection id={7} />
      </AppContext.Provider>
    </FocusRoot>
  ));
}

describe("Collection", () => {
  it("shows name, overview and one poster per item, focus on the first", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    expect(f.collection).toHaveBeenCalledWith(7, expect.any(AbortSignal));
    expect(container.querySelector(".collection__name")!.textContent).toBe("Saga");
    expect(container.querySelector(".collection__overview")!.textContent).toBe("Three films about a saga.");
    expect(container.querySelectorAll(".poster-grid__cell").length).toBe(3);
    expect(current()).toBe("grid/0");
  });

  it("OK on a poster opens its detail page", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("Enter");
    expect(f.app.go).toHaveBeenCalledWith({ name: "detail", itemId: 1 });
    press("ArrowRight");
    press("Enter");
    expect(f.app.go).toHaveBeenLastCalledWith({ name: "detail", itemId: 2 });
  });

  it("Back goes back", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("Escape");
    expect(f.app.back).toHaveBeenCalledTimes(1);
  });

  it("has the menu rail with Home active: Left opens it, Back closes it onto the poster", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    expect(container.querySelector(".menu__item--active")!.textContent).toBe(t("menu.home"));
    press("ArrowLeft");
    expect(current()).toBe("menu/home");
    press("Escape");
    expect(current()).toBe("grid/0");
    expect(f.app.back).not.toHaveBeenCalled();
    press("ArrowLeft");
    press("ArrowDown");
    press("Enter");
    expect(f.app.openSection).toHaveBeenCalledWith("movies");
  });

  it("restores focus onto the poster it was left on", async () => {
    const f = fakeApp(async () => DATA, "grid/2");
    mount(f);
    await flush();
    expect(current()).toBe("grid/2");
  });

  it("shows no backdrop without one", async () => {
    const f = fakeApp(async () => ({ ...DATA, images: { poster: "/cp", backdrop: "" } }));
    const { container } = mount(f);
    await flush();
    expect(container.querySelector(".collection__bg")).toBeNull();
    cleanup();
    const g = fakeApp();
    const second = mount(g);
    await flush();
    expect(second.container.querySelector("img.collection__bg")).not.toBeNull();
  });

  it("an unavailable collection says so, and Back still works", async () => {
    for (const code of ["item_not_found", "not_found"]) {
      const f = fakeApp(async () => {
        throw new ApiError(404, code);
      });
      mount(f);
      await flush();
      expect(screen.getByText(t("collection.unavailable"))).toBeTruthy();
      expect(t("collection.unavailable")).toBe("This collection isn't available");
      expect(f.app.handleLoadError).not.toHaveBeenCalled();
      press("Escape");
      expect(f.app.back).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it("another error goes to handleLoadError with a retry that reopens the collection", async () => {
    const err = new Error("x");
    const f = fakeApp(async () => {
      throw err;
    });
    mount(f);
    await flush();
    expect(f.app.handleLoadError).toHaveBeenCalledTimes(1);
    expect(f.app.handleLoadError.mock.calls[0][0]).toBe(err);
    (f.app.handleLoadError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(f.app.replace).toHaveBeenCalledWith({ name: "collection", id: 7 });
  });
});
