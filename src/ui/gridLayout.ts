/** Poster grid maths: 248px posters with a 35px gap; rows are 481px apart. */
export const ROW_STEP = 481;
export const COL_STEP = 283;

/** Item range `[start, end)` to render: rows `focusRow - 1 … focusRow + 2`, clamped; start is a multiple of `columns`. */
export function gridWindow(total: number, focusIndex: number, columns: number): [number, number] {
  const row = Math.floor(focusIndex / columns);
  const start = Math.max(0, row - 1) * columns;
  const end = Math.min(total, (row + 3) * columns);
  return [Math.min(start, end), end];
}

/** Vertical shift of the grid track so the focused row sits at `focusTop` (row 0 stays put). */
export function gridOffset(row: number, firstTop: number, focusTop: number): number {
  return row === 0 ? 0 : focusTop - (firstTop + row * ROW_STEP);
}

export function posterXY(i: number, columns: number): { x: number; y: number } {
  return { x: (i % columns) * COL_STEP, y: Math.floor(i / columns) * ROW_STEP };
}
