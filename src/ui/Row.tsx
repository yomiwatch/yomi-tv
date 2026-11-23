import { createMemo, createSignal, For, type JSX } from "solid-js";
import { FocusNode, useFocused } from "../nav/solid";
import { Block, type BlockData } from "./Block";
import "./ui.css";

export type { BlockData } from "./Block";

const STEP = 388; // 360 block + 28 gap

/**
 * [start, end) of the block indices that render for the focused index: `radius` ahead,
 * `radius + 2` behind (the slid-left blocks still visible under the menu).
 */
export function rowsWindow(count: number, focused: number, radius = 3): [number, number] {
  const end = Math.min(count, focused + radius + 1);
  const start = Math.min(Math.max(0, focused - radius - 2), end);
  return [start, end];
}

export interface RowProps {
  id: string;
  title: string;
  items: BlockData[];
  index: number;
  entry?: () => number;
  onOk: (i: number) => void;
  onFocusItem: (i: number) => void;
}

function RowBlock(props: { leafId: string; data: BlockData; i: number; focusedIndex: () => number }): JSX.Element {
  const focused = useFocused(props.leafId);
  return <Block data={props.data} focused={focused()} past={props.i < props.focusedIndex()} />;
}

/** Leaf ids are `${row id}/${block key}`; block keys must be unique within the row. */
export function Row(props: RowProps): JSX.Element {
  // Index the track is slid to; follows the focus engine through the leaves' onFocus.
  const [focusedIndex, setFocusedIndex] = createSignal(Math.max(0, props.entry?.() ?? 0));
  const win = createMemo(() => rowsWindow(props.items.length, focusedIndex()));
  // One stable object per item so <For> keeps the DOM of blocks that stay in the window.
  const indexed = createMemo(() => props.items.map((data, i) => ({ data, i })));
  const visible = createMemo(() => indexed().slice(win()[0], win()[1]));

  return (
    <FocusNode id={props.id} kind="row" index={props.index} entry={props.entry}>
      <section class="row">
        <h2 class="row__title">{props.title}</h2>
        <div class="row__clip">
          <div class="row__track" style={{ transform: `translateX(-${focusedIndex() * STEP}px)` }}>
            <div class="row__blocks" style={{ "margin-left": `${win()[0] * STEP}px` }}>
              <For each={visible()}>
                {(entry) => {
                  const leafId = `${props.id}/${entry.data.key}`;
                  return (
                    <FocusNode
                      id={leafId}
                      kind="leaf"
                      index={entry.i}
                      onFocus={() => {
                        setFocusedIndex(entry.i);
                        props.onFocusItem(entry.i);
                      }}
                      onOk={() => props.onOk(entry.i)}
                    >
                      <RowBlock leafId={leafId} data={entry.data} i={entry.i} focusedIndex={focusedIndex} />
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
