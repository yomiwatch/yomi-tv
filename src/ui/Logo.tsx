import type { JSX } from "solid-js";
// Vite asset URLs (assetsInlineLimit 0): the SVGs ship as separate files, not inside the JS bundle.
import logoUrl from "../../assets/brand/yomi-logo.svg";
import markUrl from "../../assets/brand/yomi-mark.svg";

/** The mark + "yomi" wordmark, for dark surfaces. Its alt text is the app name it shows. */
export function Logo(props: { height: number }): JSX.Element {
  return <img data-testid="yomi-logo" src={logoUrl} alt="Yomi" style={{ height: `${props.height}px`, width: "auto", display: "block" }} />;
}

/** The mark alone, decorative. */
export function LogoMark(props: { size: number }): JSX.Element {
  return (
    <img
      data-testid="yomi-mark"
      src={markUrl}
      alt=""
      style={{ width: `${props.size}px`, height: `${props.size}px`, "object-fit": "contain", display: "block" }}
    />
  );
}
