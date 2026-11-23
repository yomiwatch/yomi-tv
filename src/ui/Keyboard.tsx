import { For, type JSX } from "solid-js";
import { FocusNode, useFocused } from "../nav/solid";
import "./Keyboard.css";

export interface KeyboardProps {
  /** Rows of key values; a row is a focus row. Rows lay out on a 10-column grid. */
  layout: string[][];
  onKey: (k: string) => void;
  /** Columns a key spans (default 1). */
  spans?: Record<string, number>;
  /** What a key shows instead of its value. */
  labels?: Record<string, JSX.Element>;
  /** Accessible names for keys that show an icon. */
  names?: Record<string, string>;
  /** Font size of a key's label (default 28 px). */
  fontSizes?: Record<string, number>;
  /** Focus id prefix; the keyboard is a column of rows of keys. Default "kbd". */
  id?: string;
  columns?: number;
  /** Focus index of the keyboard among its siblings. */
  index?: number;
}

/** A grid of 72×72 keys (gap 10); the focused key is white with dark text. Up/down keeps the column. */
export function Keyboard(props: KeyboardProps): JSX.Element {
  const id = props.id ?? "kbd";
  const columns = props.columns ?? 10;
  const span = (k: string) => props.spans?.[k] ?? 1;
  /** Grid column of the last focused key, so moving between rows keeps the column. */
  let col = 0;
  /** First grid column of every key, per row. */
  const starts = props.layout.map((row) => {
    let c = 0;
    return row.map((k) => {
      const s = c;
      c += span(k);
      return s;
    });
  });
  const entry = (r: number) => () => {
    const row = starts[r]!;
    let hit = 0;
    for (let i = 0; i < row.length; i++) if (row[i]! <= col) hit = i;
    return hit;
  };

  return (
    <FocusNode id={id} kind="column" index={props.index ?? 0}>
      <div class="kbd" style={{ "grid-template-columns": `repeat(${columns}, 72px)` }}>
        <For each={props.layout}>
          {(row, r) => (
            <FocusNode id={`${id}/${r()}`} kind="row" index={r()} entry={entry(r())} remember={false}>
              <For each={row}>
                {(k, i) => (
                  <Key
                    id={`${id}/${r()}/${i()}`}
                    index={i()}
                    value={k}
                    span={span(k)}
                    label={props.labels?.[k] ?? k}
                    name={props.names?.[k]}
                    fontSize={props.fontSizes?.[k] ?? 28}
                    onFocus={() => (col = starts[r()]![i()]!)}
                    onKey={props.onKey}
                  />
                )}
              </For>
            </FocusNode>
          )}
        </For>
      </div>
    </FocusNode>
  );
}

function Key(props: {
  id: string;
  index: number;
  value: string;
  span: number;
  label: JSX.Element;
  name?: string;
  fontSize: number;
  onFocus: () => void;
  onKey: (k: string) => void;
}): JSX.Element {
  return (
    <FocusNode id={props.id} kind="leaf" index={props.index} onFocus={props.onFocus} onOk={() => props.onKey(props.value)}>
      <KeyView {...props} />
    </FocusNode>
  );
}

function KeyView(props: { id: string; value: string; span: number; label: JSX.Element; name?: string; fontSize: number; onKey: (k: string) => void }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid={`key-${props.value}`}
      aria-label={props.name}
      class="kbd__key"
      classList={{ "kbd__key--focused": focused() }}
      style={{ "grid-column": `span ${props.span}`, "font-size": `${props.fontSize}px` }}
      onClick={() => props.onKey(props.value)}
    >
      {props.label}
    </button>
  );
}
