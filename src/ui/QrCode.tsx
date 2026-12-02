import { Show, type JSX } from "solid-js";
import { qrMatrix, qrPath } from "@yomiwatch/sdk/qr";

const QUIET = 4;

/** A QR code of `text` as one SVG: dark modules #0B0D10 on white with a 4-module quiet zone. Nothing for empty text. */
export function QrCode(props: { text: string; size: number; label: string }): JSX.Element {
  const qr = () => {
    if (!props.text) return null;
    const m = qrMatrix(props.text);
    return { d: qrPath(m, QUIET), n: m.length + QUIET * 2 };
  };
  return (
    <Show when={qr()}>
      {(q) => (
        <svg
          role="img"
          aria-label={props.label}
          data-text={props.text}
          width={props.size}
          height={props.size}
          viewBox={`0 0 ${q().n} ${q().n}`}
          shape-rendering="crispEdges"
          style={{ display: "block", background: "#FFFFFF", "border-radius": "24px" }}
        >
          <rect width={q().n} height={q().n} fill="#FFFFFF" />
          <path d={q().d} fill="#0B0D10" />
        </svg>
      )}
    </Show>
  );
}
