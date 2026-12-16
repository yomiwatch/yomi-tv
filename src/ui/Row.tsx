import { createComputed, createEffect, createMemo, createSignal, For, on, type Accessor, type JSX, type Setter } from "solid-js";
import { FocusNode, useFocused, useFocusTree } from "../nav/solid";
import { Block, type BlockData } from "./Block";
import "./ui.css";

export type { BlockData } from "./Block";

const STEP = 388; // 360 block + 28 gap
const WIDE_EXTRA = 600; // 960 - 360

/**
 * [start, end) of the block indices that render for the focused index: `ahead` after it (in a row without
 * focus the fifth narrow block shows half at the right edge), `behind` before it (the slid-left blocks still
 * visible under the menu).
 */
export function rowsWindow(count: number, focused: number, ahead = 4, behind = 5): [number, number] {
  const end = Math.min(count, focused + ahead + 1);
  const start = Math.min(Math.max(0, focused - behind), end);
  return [start, end];
}

export interface RowProps {
  id: string;
  title: string;
  items: BlockData[];
  index: number;
  entry?: () => number;
  onOk: (i: number) => void;
  /** Holding OK on block `i` (see FocusRoot); with it, a short OK runs onOk on release. */
  onLongOk?: (i: number) => void;
  onFocusItem: (i: number) => void;
  /**
   * False: the row keeps its title and height but draws no blocks (no images to load and decode), for a row
   * well out of view. The screen keeps the rows in and next to view drawn, so focus always moves into a drawn row.
   */
  rendered?: boolean;
}

/** Rows drawn with their blocks: the one in view and its neighbours (`pos` is the focused or entered row). */
export function rowNear(ri: number, pos: number): boolean {
  return Math.abs(ri - pos) <= 1;
}

/** One block of the row: its position and its data, which a refresh may replace in place. */
interface RowEntry {
  i: number;
  key: string;
  data: Accessor<BlockData>;
  setData: Setter<BlockData>;
}

function RowBlock(props: {
  leafId: string;
  data: BlockData;
  i: number;
  focusedIndex: () => number;
  rowFocused: () => boolean;
}): JSX.Element {
  const focused = useFocused(props.leafId);
  // The wide focused block is 600 px wider than the narrow ones, so blocks after it shift right by that much.
  // Without focus in the row no block is wide, so there is nothing to make room for.
  const x = () => props.i * STEP + (props.rowFocused() && props.i > props.focusedIndex() ? WIDE_EXTRA : 0);
  return <Block data={props.data} focused={focused()} past={props.i < props.focusedIndex()} x={x()} />;
}

/** Leaf ids are `${row id}/${block key}`; block keys must be unique within the row. */
export function Row(props: RowProps): JSX.Element {
  // Index the track is slid to; follows the focus engine through the leaves' onFocus.
  const [rawIndex, setRawIndex] = createSignal(Math.max(0, props.entry?.() ?? 0));
  const last = () => Math.max(0, props.items.length - 1);
  const focusedIndex = () => Math.min(rawIndex(), last());
  const rowFocused = useFocused(props.id);
  // While the row is not focused, keep the window centred on where it will be entered.
  createComputed(() => {
    if (!rowFocused() && props.entry) setRawIndex(Math.max(0, props.entry()));
  });
  // When the items change under focus (refresh), land on the clamped item instead of wherever the engine fell back to.
  const tree = useFocusTree();
  createEffect(
    on(
      () => props.items,
      () => {
        if (!rowFocused()) return;
        const item = props.items[focusedIndex()];
        if (item) tree.focus(`${props.id}/${item.key}`);
      },
      { defer: true },
    ),
  );
  const win = createMemo(() => rowsWindow(props.items.length, focusedIndex()));
  // One stable entry per position and key, so <For> keeps the DOM of blocks that stay in the window, also across a
  // refresh (new item objects): a block whose item stays in place gets the new data in place, its picture untouched.
  // An item that moved gets a new block (a focus leaf's index is fixed when it registers).
  let entries = new Map<string, RowEntry>();
  const indexed = createMemo(() => {
    const next = new Map<string, RowEntry>();
    const list = props.items.map((data, i) => {
      const id = `${i}/${data.key}`;
      let e = entries.get(id);
      if (e) e.setData(() => data);
      else {
        const [get, set] = createSignal(data);
        e = { i, key: data.key, data: get, setData: set };
      }
      next.set(id, e);
      return e;
    });
    entries = next;
    return list;
  });
  const visible = createMemo(() => (props.rendered === false ? [] : indexed().slice(win()[0], win()[1])));
  // The engine counts only registered (windowed) leaves, so translate the item index to a window position.
  const enterAt = () => (props.entry ? Math.min(Math.max(0, props.entry()), last()) : focusedIndex()) - win()[0];

  return (
    <FocusNode id={props.id} kind="row" index={props.index} entry={enterAt}>
      <section class="row">
        <h2 class="row__title">{props.title}</h2>
        <div class="row__clip">
          <div class="row__track" style={{ transform: `translateX(-${focusedIndex() * STEP}px)` }}>
            <div class="row__blocks">
              <For each={visible()}>
                {(entry) => {
                  const leafId = `${props.id}/${entry.key}`;
                  return (
                    <FocusNode
                      id={leafId}
                      kind="leaf"
                      index={entry.i}
                      onFocus={() => {
                        setRawIndex(entry.i);
                        props.onFocusItem(entry.i);
                      }}
                      onOk={() => props.onOk(entry.i)}
                      onLongOk={props.onLongOk ? () => props.onLongOk?.(entry.i) : undefined}
                    >
                      <RowBlock leafId={leafId} data={entry.data()} i={entry.i} focusedIndex={focusedIndex} rowFocused={rowFocused} />
                    </FocusNode>
                  );
                }}
              </For>
            </div>
          </div>
        </div>
      </section>
    </FocusNode>
  );
}
