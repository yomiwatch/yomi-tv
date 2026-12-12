import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, describe, expect, it } from "vitest";
import { Badge } from "./Badge";
import { Block } from "./Block";
import { Meta } from "./Meta";

afterEach(cleanup);

describe("Meta", () => {
  it("joins the parts without a glyph, a hidden comma between them, the first part as lead", () => {
    const { container } = render(() => <Meta parts={["Movie", "", "2026", false, "2 h 14 min"]} />);
    const parts = [...container.querySelectorAll(".meta__part")];
    expect(parts.map((p) => p.textContent)).toEqual(["Movie", "2026", "2 h 14 min"]);
    expect(parts.map((p) => p.classList.contains("meta__part--lead"))).toEqual([true, false, false]);
    expect(container.querySelectorAll(".sr-only").length).toBe(2);
    expect(container.textContent).toBe("Movie, 2026, 2 h 14 min");
    expect(container.textContent).not.toContain("·");
  });

  it("lead last or none", () => {
    const last = render(() => <Meta lead="last" parts={["S1 · E3", "Pilot"]} />).container;
    expect([...last.querySelectorAll(".meta__part--lead")].map((p) => p.textContent)).toEqual(["Pilot"]);
    const none = render(() => <Meta lead="none" parts={["5.1", "AAC"]} />).container;
    expect(none.querySelector(".meta__part--lead")).toBeNull();
  });
});

describe("Badge", () => {
  it("outlined by default, accent when asked", () => {
    const { container } = render(() => (
      <>
        <Badge>Forced</Badge>
        <Badge variant="accent">New</Badge>
      </>
    ));
    const [forced, fresh] = [...container.querySelectorAll(".badge")];
    expect(forced.classList.contains("badge--outline")).toBe(true);
    expect(fresh.classList.contains("badge--accent")).toBe(true);
    expect(fresh.textContent).toBe("New");
  });

  it("a block shows its badge after line 2", () => {
    const data = { key: "1", title: "T", line1: "Pilot", line2: ["S2 · E5"], badge: "New", backdrop: null, logo: null };
    const { container } = render(() => <Block data={data} focused={false} />);
    const line2 = container.querySelector(".block__line2")!;
    expect(line2.textContent).toBe("S2 · E5, New");
    expect(line2.querySelector(".badge--accent")!.textContent).toBe("New");
  });
});
