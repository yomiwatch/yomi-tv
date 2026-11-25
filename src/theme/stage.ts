// The app is designed and laid out at 1920×1080 CSS px. TV browsers report different viewports
// (1920×1080 on most, 1280×720 on some older or HD models, other aspect ratios rarely), so the whole
// stage is scaled once to fit the viewport and centred, with dark bars when the aspect ratio differs.
// Only a resize changes the transform: navigation never touches it.

export const STAGE_W = 1920;
export const STAGE_H = 1080;

export interface StageFit {
  scale: number;
  /** Left offset of the scaled stage in viewport px (bars left and right). */
  x: number;
  /** Top offset of the scaled stage in viewport px (bars top and bottom). */
  y: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Scale and offset that fit the 1920×1080 stage into a `vw`×`vh` viewport. */
export function stageFit(vw: number, vh: number): StageFit {
  if (!(vw > 0) || !(vh > 0)) return { scale: 1, x: 0, y: 0 };
  const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
  return { scale, x: round2((vw - STAGE_W * scale) / 2), y: round2((vh - STAGE_H * scale) / 2) };
}

interface StageWindow {
  innerWidth: number;
  innerHeight: number;
  addEventListener(type: "resize", fn: () => void): void;
  removeEventListener(type: "resize", fn: () => void): void;
}

/** Keeps `el` (the 1920×1080 stage, transform-origin 0 0) fitted to the window. Returns a stop function. */
export function applyStage(el: HTMLElement, win: StageWindow): () => void {
  const fit = () => {
    const f = stageFit(win.innerWidth, win.innerHeight);
    el.style.transform = `translate(${f.x}px, ${f.y}px) scale(${f.scale})`;
  };
  fit();
  win.addEventListener("resize", fit);
  return () => win.removeEventListener("resize", fit);
}
