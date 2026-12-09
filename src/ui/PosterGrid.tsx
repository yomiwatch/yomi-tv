import { createMemo, createSignal, For, type JSX } from "solid-js";
import { FocusNode, useFocused } from "../nav/solid";
import { gridWindow, posterXY } from "./gridLayout";
import { Poster, type PosterData } from "./Poster";
import "./PosterGrid.css";

export interface PosterGridProps {
  id: string;
  index: number;
  columns: number;
  total: number;
  /** Poster data for item `i`; undefined while its page is not loaded (an empty frame, still focusable). */
  data: (i: number) => PosterData | undefined;
  /** Item the grid is entered at the first time; afterwards it is entered at the last focused item. */
  startIndex: number;
  onFocusIndex: (i: number) => void;
  onOk: (i: number) => void;
  onTop?: () => void;
}

function GridPoster(props: { leafId: string; i: number; columns: number; focusRow: () => number; data: PosterData | undefined }): JSX.Element {
  const focused = useFocused(props.leafId);
  // The focused row and the one below it are lit: the two rows fully on screen; the rest is dimmed.
  const rowActive = () => {
    const d = Math.floor(props.i / props.columns) - props.focusRow();
    return d === 0 || d === 1;
  };
  return <Poster data={props.data} focused={focused()} rowActive={rowActive()} />;
}

/**
 * Windowed poster grid: only rows focusRow-1 … focusRow+2 are mounted, each poster placed with a
 * transform. Leaf ids are `${id}/${i}`. The grid's vertical offset is the screen's job.
 */
export function PosterGrid(props: PosterGridProps): JSX.Element {
  const clamp = (i: number) => Math.min(Math.max(0, i), Math.max(0, props.total - 1));
  // Index the window is centred on; follows the focus engine through the leaves' onFocus.
  const [rawIndex, setRawIndex] = createSignal(props.startIndex);
  const focusedIndex = () => clamp(rawIndex());
  const focusRow = () => Math.floor(focusedIndex() / props.columns);
  const win = createMemo(() => gridWindow(props.total, focusedIndex(), props.columns));

  // One stable object per index so <For> keeps the DOM of posters that stay in the window.
  const cache = new Map<number, { i: number }>();
  const visible = createMemo(() => {
    const [start, end] = win();
    for (const i of cache.keys()) if (i < start || i >= end) cache.delete(i);
    const list: { i: number }[] = [];
    for (let i = start; i < end; i++) {
      let entry = cache.get(i);
      if (!entry) cache.set(i, (entry = { i }));
      list.push(entry);
    }
    return list;
  });

  // The engine counts only mounted leaves, so translate the focused index to a window position. Always, not only
  // the first time: the engine's memory is lost when the remembered poster unmounts (e.g. the list shrank).
  const entry = () => focusedIndex() - win()[0];

  return (
    <FocusNode id={props.id} kind="grid" columns={props.columns} index={props.index} entry={entry}>
      <div class="poster-grid">
        <For each={visible()}>
          {(cell) => {
            const leafId = `${props.id}/${cell.i}`;
            const xy = posterXY(cell.i, props.columns);
            // Once per cell and change: Poster reads its data in several bindings.
            const data = createMemo(() => props.data(cell.i));
            return (
              <FocusNode
                id={leafId}
                kind="leaf"
                index={cell.i}
                onFocus={() => {
                  setRawIndex(cell.i);
                  props.onFocusIndex(cell.i);
                }}
                onOk={() => props.onOk(cell.i)}
              >
                <div class="poster-grid__cell" data-index={cell.i} style={{ transform: `translate(${xy.x}px, ${xy.y}px)` }}>
                  <GridPoster leafId={leafId} i={cell.i} columns={props.columns} focusRow={focusRow} data={data()} />
                </div>
              </FocusNode>
            );
          }}
        </For>
      </div>
    </FocusNode>
  );
}
