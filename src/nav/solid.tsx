import { createComputed, createContext, createSignal, onCleanup, useContext, type Accessor, type JSX, type Setter } from "solid-js";
import { onKey } from "../platform";
import { createFocusTree, type FocusTree, type NodeKind } from "./engine";

interface Flag {
  get: Accessor<boolean>;
  set: Setter<boolean>;
  users: number;
}

interface Shared {
  tree: FocusTree;
  /** id → parent id of every mounted FocusNode, to derive the focus path. */
  parents: Map<string, string | null>;
  /** Per-id focus flags for useFocused; only the ids whose state changes are updated on a move. */
  flags: Map<string, Flag>;
  /** Ids on the focus path: the focused leaf and its ancestors. */
  path: Set<string>;
}

interface Ctx {
  shared: Shared;
  parent: string | null;
  /** Inside a FocusNode whose registration was rejected: descendants do not register either. */
  ignored?: boolean;
}

const FocusCtx = createContext<Ctx>();

function useCtx(): Ctx {
  const ctx = useContext(FocusCtx);
  if (!ctx) throw new Error("focus: used outside <FocusRoot>");
  return ctx;
}

/** Creates the focus tree and wires the arrow keys and ok. Other keys are left to the screens. */
export function FocusRoot(props: { children?: JSX.Element }): JSX.Element {
  const shared: Shared = { tree: createFocusTree(), parents: new Map(), flags: new Map(), path: new Set() };
  const { tree } = shared;

  createComputed(() => {
    const next = new Set<string>();
    for (let id: string | null | undefined = tree.current(); id != null; id = shared.parents.get(id)) next.add(id);
    for (const id of shared.path) if (!next.has(id)) shared.flags.get(id)?.set(false);
    for (const id of next) if (!shared.path.has(id)) shared.flags.get(id)?.set(true);
    shared.path = next;
  });

  onCleanup(
    onKey((k) => {
      if (k === "up" || k === "down" || k === "left" || k === "right") tree.move(k);
      else if (k === "ok") tree.ok();
    }),
  );

  return <FocusCtx.Provider value={{ shared, parent: null }}>{props.children}</FocusCtx.Provider>;
}

export interface FocusNodeProps {
  id: string;
  kind: NodeKind;
  index: number;
  columns?: number;
  remember?: boolean;
  entry?: () => number;
  onFocus?: () => void;
  onOk?: () => void;
  children?: JSX.Element;
}

/** Registers with the nearest parent FocusNode (or as the root). Renders only its children. id, kind and index are read once. */
export function FocusNode(props: FocusNodeProps): JSX.Element {
  const { shared, parent, ignored } = useCtx();
  const id = props.id;
  if (ignored) return props.children;
  // set before add: add may focus this node right away, and the path walk needs its parent
  const had = shared.parents.has(id);
  if (!had) shared.parents.set(id, parent);
  let added = false;
  try {
    added = shared.tree.add(id, parent, props.index, {
      kind: props.kind,
      get columns() {
        return props.columns;
      },
      get remember() {
        return props.remember;
      },
      get entry() {
        return props.entry;
      },
      onFocus: () => props.onFocus?.(),
      onOk: () => props.onOk?.(),
    });
  } finally {
    // a rejected add (dev throw or production ignore) leaves no trace
    if (!added && !had) shared.parents.delete(id);
  }
  if (!added) {
    // ignored (e.g. a duplicate item): render it, but keep it and its subtree out of the tree
    return <FocusCtx.Provider value={{ shared, parent, ignored: true }}>{props.children}</FocusCtx.Provider>;
  }
  onCleanup(() => {
    shared.tree.remove(id);
    shared.parents.delete(id);
  });
  return <FocusCtx.Provider value={{ shared, parent: id }}>{props.children}</FocusCtx.Provider>;
}

/** True while `id` is the focused leaf or a container on the focus path. */
export function useFocused(id: string): () => boolean {
  const { shared } = useCtx();
  let flag = shared.flags.get(id);
  if (!flag) {
    const [get, set] = createSignal(shared.path.has(id));
    flag = { get, set, users: 0 };
    shared.flags.set(id, flag);
  }
  const own = flag;
  own.users++;
  onCleanup(() => {
    if (--own.users === 0 && shared.flags.get(id) === own) shared.flags.delete(id);
  });
  return own.get;
}

export function useFocusTree(): FocusTree {
  return useCtx().shared.tree;
}
