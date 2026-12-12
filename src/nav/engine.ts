import { createSignal } from "solid-js";

export type Dir = "up" | "down" | "left" | "right";
export type NodeKind = "row" | "column" | "grid" | "leaf";

export interface NodeOptions {
  kind: NodeKind;
  columns?: number;
  /** Default true: re-entering the container lands on its last focused child. */
  remember?: boolean;
  /** Child index to enter at; overrides memory. */
  entry?: () => number;
  /** Called when focus lands on this leaf or enters this container. */
  onFocus?: () => void;
  onOk?: () => void;
  /** Holding OK on this leaf (see FocusRoot); a leaf with it acts on OK's release instead of its press. */
  onLongOk?: () => void;
}

export interface FocusTree {
  /**
   * Register a node. `parentId` null = the root (one root). An invalid registration (duplicate id,
   * second root, unknown or leaf parent) throws in dev; in production it is ignored with a warning
   * and `false` is returned, so one bad item never blanks a screen.
   */
  add(id: string, parentId: string | null, index: number, opts: NodeOptions): boolean;
  /** Unregister a node and its subtree. If it held focus, focus moves to the nearest sibling, else the parent's entry. */
  remove(id: string): void;
  /** Focus a leaf, or a container's entry leaf. Unknown ids stay pending until they are added; a later move/focus cancels. */
  focus(id: string): void;
  /** Move one step; false = nothing in that direction (focus unchanged). */
  move(dir: Dir): boolean;
  /** Call the focused leaf's onOk. */
  ok(): void;
  /** Call the focused leaf's onLongOk. */
  longOk(): void;
  /** True when the focused leaf has an onLongOk. */
  hasLongOk(): boolean;
  /** Id of the focused leaf (Solid signal accessor). */
  current: () => string | null;
  /** Index of the child on the focus path, else the child the container would be entered at. */
  childIndexOf(containerId: string): number;
  /** The id a focus() call is still waiting for (not added yet), else null. */
  pending(): string | null;
}

interface Node {
  id: string;
  index: number;
  opts: NodeOptions;
  parent: Node | null;
  /** Ordered by `index`. Positions in this array are the "child index" used by moves, entry() and childIndexOf. */
  children: Node[];
  /** Last child on the focus path (memory). Always a current child or null. */
  last: Node | null;
  /** True while this node is the focused leaf or one of its ancestors. */
  inPath: boolean;
}

/** Test hook: the number of child entries positionOf has looked at (complexity checks without a clock). */
export const engineProbes = { count: 0 };

/** First position whose index is >= `index` (or > `index` when `after`). */
function bound(list: Node[], index: number, after: boolean): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    engineProbes.count++;
    const mid = (lo + hi) >>> 1;
    const v = list[mid].index;
    if (v < index || (after && v === index)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function positionOf(node: Node): number {
  const list = node.parent!.children;
  for (let i = bound(list, node.index, false); i < list.length; i++) {
    engineProbes.count++;
    if (list[i] === node) return i;
  }
  return -1;
}

/** Child position a container is entered at, -1 when empty. */
function entryPos(c: Node): number {
  const n = c.children.length;
  if (n === 0) return -1;
  if (c.opts.entry) {
    const e = c.opts.entry();
    if (Number.isFinite(e)) return e >= 0 ? Math.min(Math.floor(e), n - 1) : 0;
  }
  if (c.opts.remember !== false && c.last) return positionOf(c.last);
  return 0;
}

/** The leaf a node is entered at; tries the other children if the preferred subtree has no leaf. */
function descend(node: Node): Node | null {
  if (node.opts.kind === "leaf") return node;
  const p = entryPos(node);
  if (p < 0) return null;
  const kids = node.children;
  const hit = descend(kids[p]);
  if (hit) return hit;
  for (let i = 0; i < kids.length; i++) {
    if (i === p) continue;
    const h = descend(kids[i]);
    if (h) return h;
  }
  return null;
}

/** Target child position inside container `c` when moving `dir` from position `pos`; -1 = none. */
function target(c: Node, pos: number, dir: Dir): number {
  const n = c.children.length;
  switch (c.opts.kind) {
    case "row":
      return dir === "left" ? pos - 1 : dir === "right" ? (pos + 1 < n ? pos + 1 : -1) : -1;
    case "column":
      return dir === "up" ? pos - 1 : dir === "down" ? (pos + 1 < n ? pos + 1 : -1) : -1;
    case "grid": {
      const cols = Math.max(1, c.opts.columns ?? 1);
      if (dir === "left") return pos % cols === 0 ? -1 : pos - 1;
      if (dir === "right") return (pos + 1) % cols === 0 || pos + 1 >= n ? -1 : pos + 1;
      if (dir === "up") return pos - cols;
      const down = pos + cols;
      if (down < n) return down;
      // shorter last row: land on the last child, if there is a row below at all
      return Math.floor(pos / cols) < Math.floor((n - 1) / cols) ? n - 1 : -1;
    }
    default:
      return -1;
  }
}

function fire(entered: Node[]): void {
  for (const node of entered) node.opts.onFocus?.();
}

export function createFocusTree(): FocusTree {
  const nodes = new Map<string, Node>();
  let root: Node | null = null;
  let focused: Node | null = null;
  let pending: string | null = null;
  const [current, setCurrent] = createSignal<string | null>(null);

  let settling = false;

  /**
   * Focus `leaf`. Implicit focus (the fallback after a removal) defers onFocus to a microtask and
   * skips it if focus moved on, so a subtree being torn down does not trigger side effects.
   */
  function setFocus(leaf: Node, implicit: boolean): void {
    if (leaf === focused) return;
    const entered: Node[] = [];
    let n: Node | null = leaf;
    while (n && !n.inPath) {
      entered.push(n);
      n = n.parent;
    }
    for (let o = focused; o && o !== n; o = o.parent) o.inPath = false;
    for (const e of entered) {
      e.inPath = true;
      if (e.parent) e.parent.last = e;
    }
    focused = leaf;
    setCurrent(leaf.id);
    if (!implicit) fire(entered);
    else
      queueMicrotask(() => {
        if (focused === leaf) fire(entered);
      });
  }

  function unregister(node: Node): void {
    nodes.delete(node.id);
    for (const child of node.children) unregister(child);
  }

  function reject(message: string): false {
    if (import.meta.env.DEV) throw new Error(message);
    console.warn(message);
    return false;
  }

  /**
   * Runs once after a batch of synchronous adds (one mount), so entry()/memory see all the
   * children that mounted together: resolves a pending container focus, else focuses the root's
   * entry leaf when nothing has focus yet.
   */
  function settle(): void {
    settling = false;
    if (pending !== null) {
      const p = nodes.get(pending);
      const leaf = p ? descend(p) : null;
      if (leaf) {
        pending = null;
        setFocus(leaf, false);
        return;
      }
    }
    if (!focused && root) {
      const leaf = descend(root);
      if (leaf) setFocus(leaf, false);
    }
  }

  return {
    add(id, parentId, index, opts) {
      if (nodes.has(id)) return reject(`focus: duplicate id "${id}"`);
      let parent: Node | null = null;
      if (parentId === null) {
        if (root) return reject(`focus: second root "${id}"`);
      } else {
        parent = nodes.get(parentId) ?? null;
        if (!parent) return reject(`focus: unknown parent "${parentId}" for "${id}"`);
        if (parent.opts.kind === "leaf") return reject(`focus: leaf "${parentId}" cannot have children`);
      }
      const node: Node = { id, index, opts, parent, children: [], last: null, inPath: false };
      nodes.set(id, node);
      if (parent) parent.children.splice(bound(parent.children, index, true), 0, node);
      else root = node;

      if (pending === id && opts.kind === "leaf") {
        // a pending leaf is exact: focus it right away
        pending = null;
        setFocus(node, false);
      } else if ((pending !== null || !focused) && !settling) {
        // a pending container, or the first focus, waits until this mount batch is complete
        settling = true;
        queueMicrotask(settle);
      }
      return true;
    },

    remove(id) {
      const node = nodes.get(id);
      if (!node) return;
      const held = node.inPath;
      const parent = node.parent;
      let pos = -1;
      if (parent) {
        pos = positionOf(node);
        parent.children.splice(pos, 1);
        if (parent.last === node) parent.last = null;
      } else {
        root = null;
      }
      unregister(node);
      if (!held) return;

      for (let n = focused; n; n = n.parent) n.inPath = false;
      focused = null;
      let next: Node | null = null;
      if (parent && parent.children.length > 0) {
        next = descend(parent.children[Math.min(pos, parent.children.length - 1)]);
      }
      for (let p = parent; !next && p; p = p.parent) next = descend(p);
      if (next) setFocus(next, true);
      else setCurrent(null);
    },

    focus(id) {
      const node = nodes.get(id);
      const leaf = node ? descend(node) : null;
      if (!leaf) {
        pending = id;
        return;
      }
      pending = null;
      setFocus(leaf, false);
    },

    move(dir) {
      pending = null;
      if (!focused) {
        const leaf = root ? descend(root) : null;
        if (!leaf) return false;
        setFocus(leaf, false);
        return true;
      }
      let child: Node = focused;
      for (let c = child.parent; c; child = c, c = c.parent) {
        const t = target(c, positionOf(child), dir);
        if (t < 0 || t >= c.children.length) continue;
        const leaf = descend(c.children[t]);
        if (leaf) {
          setFocus(leaf, false);
          return true;
        }
      }
      return false;
    },

    ok() {
      focused?.opts.onOk?.();
    },

    longOk() {
      focused?.opts.onLongOk?.();
    },

    hasLongOk() {
      return focused?.opts.onLongOk !== undefined;
    },

    current,

    childIndexOf(containerId) {
      current(); // track focus changes when read in a reactive scope
      const c = nodes.get(containerId);
      if (!c) return 0;
      if (c.inPath && c.last) return positionOf(c.last);
      return Math.max(0, entryPos(c));
    },

    pending: () => pending,
  };
}
