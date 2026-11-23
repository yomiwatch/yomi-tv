import { For, type JSX } from "solid-js";

const LENGTH = 6;

/** The pairing code as six boxes (112×144, amber 80 px); a longer gap after the third. Shorter codes leave empty boxes. */
export function CodeBoxes(props: { code: string }): JSX.Element {
  const chars = () => Array.from({ length: LENGTH }, (_, i) => props.code[i] ?? "");
  return (
    <div data-testid="code-boxes" style={{ display: "flex", "align-items": "center", gap: "16px" }}>
      <For each={chars()}>
        {(c, i) => (
          <div
            data-testid="code-box"
            style={{
              width: "112px",
              height: "144px",
              "border-radius": "16px",
              background: "#171A20",
              display: "flex",
              "align-items": "center",
              "justify-content": "center",
              "font-size": "80px",
              "font-weight": 700,
              color: "#F2B544",
              "margin-right": i() === 2 ? "40px" : "0px",
            }}
          >
            {c}
          </div>
        )}
      </For>
    </div>
  );
}
