import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import type { Item, ListResult } from "@yomiwatch/sdk/api/types";
import { createPagedList } from "./pagedList";

const mk = (offset: number, n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `i${offset + i}` }) as unknown as Item);

interface Call { offset: number; limit: number; signal: AbortSignal; resolve: (r: ListResult) => void; reject: (e: unknown) => void }

function setup(initial?: Parameters<typeof createPagedList>[0]["initial"], stale?: boolean) {
  const calls: Call[] = [];
  const onError = vi.fn();
  const fetch = vi.fn(
    (offset: number, limit: number, signal: AbortSignal) =>
      new Promise<ListResult>((resolve, reject) => calls.push({ offset, limit, signal, resolve, reject })),
  );
  const list = createRoot(() => createPagedList({ fetch, columns: 6, onError, initial, stale }));
  return { calls, onError, fetch, list };
}

describe("createPagedList", () => {
  it("fetches the first page and sets total", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup();
    list.ensure(0);
    expect(calls).toHaveLength(1);
    expect([calls[0]!.offset, calls[0]!.limit]).toEqual([0, 60]);
    calls[0]!.resolve({ total: 150, items: mk(0, 60) });
    await vi.advanceTimersByTimeAsync(0);
    expect(list.total()).toBe(150);
    expect(list.item(59)?.id).toBe("i59");
    expect(list.item(60)).toBeUndefined();
    vi.useRealTimers();
  });

  it("fetches the next page near the end, once, never past total", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup();
    list.ensure(0);
    calls[0]!.resolve({ total: 100, items: mk(0, 60) });
    await vi.advanceTimersByTimeAsync(0);
    list.ensure(10); // 10 + 17 = 27 < 60
    expect(calls).toHaveLength(1);
    list.ensure(43); // 43 + 17 = 60
    list.ensure(44); // in flight: no second request
    expect(calls).toHaveLength(2);
    expect(calls[1]!.offset).toBe(60);
    calls[1]!.resolve({ total: 100, items: mk(60, 40) });
    await vi.advanceTimersByTimeAsync(0);
    list.ensure(99);
    expect(calls).toHaveLength(2);
    vi.useRealTimers();
  });

  it("reset aborts the in-flight request and drops its late answer", async () => {
    vi.useFakeTimers();
    const { calls, onError, list } = setup();
    list.ensure(0);
    list.reset();
    expect(calls[0]!.signal.aborted).toBe(true);
    calls[0]!.resolve({ total: 5, items: mk(0, 5) });
    await vi.advanceTimersByTimeAsync(0);
    expect(list.item(0)).toBeUndefined();
    expect(list.total()).toBeNull();
    list.ensure(0);
    expect(calls).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("does not report an aborted request as an error", async () => {
    vi.useFakeTimers();
    const { calls, onError, list } = setup();
    list.ensure(0);
    list.dispose();
    calls[0]!.reject(new NetworkError("aborted", true));
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("reports a failure with a retry for the same offset and keeps loaded items", async () => {
    vi.useFakeTimers();
    const { calls, onError, list } = setup();
    list.ensure(0);
    calls[0]!.resolve({ total: 200, items: mk(0, 60) });
    await vi.advanceTimersByTimeAsync(0);
    list.ensure(50);
    calls[1]!.reject(new Error("boom"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(list.item(0)?.id).toBe("i0");
    const retry = onError.mock.calls[0]![1] as () => void;
    retry();
    expect(calls).toHaveLength(3);
    expect(calls[2]!.offset).toBe(60);
    // a plain ensure after a failure fetches once per call, never loops
    calls[2]!.reject(new Error("boom"));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(3);
    list.ensure(50);
    expect(calls).toHaveLength(4);
    vi.useRealTimers();
  });

  it("restoring at index 300 loads the pages around focus, not page 0", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup();
    list.ensure(300);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.offset).toBe(300); // page 5
    calls[0]!.resolve({ total: 1000, items: mk(300, 60) });
    await vi.advanceTimersByTimeAsync(0);
    // window rows 49..52 -> items 294..318, lookahead to 318: page 4 (240..299) is missing
    expect(calls).toHaveLength(2);
    expect(calls[1]!.offset).toBe(240);
    calls[1]!.resolve({ total: 1000, items: mk(240, 60) });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    expect(list.item(295)?.id).toBe("i295");
    expect(list.item(310)?.id).toBe("i310");
    expect(calls.map((c) => c.offset).every((o) => o >= 240)).toBe(true);
    vi.useRealTimers();
  });

  it("covers the grid window range at row 6 (rows 5..8 plus lookahead)", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup({ total: 1000, pages: {} });
    list.ensure(40); // gridWindow -> [30, 54), lookahead 58 -> page 0 only
    calls[0]!.resolve({ total: 1000, items: mk(0, 60) });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(list.item(30)?.id).toBe("i30");
    list.ensure(55); // 55 + 18 = 73 -> needs page 1
    expect(calls).toHaveLength(2);
    expect(calls[1]!.offset).toBe(60);
    vi.useRealTimers();
  });

  it("a stale retry after reset is a no-op", async () => {
    vi.useFakeTimers();
    const { calls, onError, list } = setup();
    list.ensure(0);
    calls[0]!.reject(new Error("boom"));
    await vi.advanceTimersByTimeAsync(0);
    const retry = onError.mock.calls[0]![1] as () => void;
    list.reset();
    retry();
    expect(calls).toHaveLength(1);
    expect(list.total()).toBeNull();
    expect(list.item(0)).toBeUndefined();
    vi.useRealTimers();
  });

  it("restores an initial snapshot without fetching", () => {
    const { fetch, list } = setup({ total: 90, pages: { 0: mk(0, 60) } });
    expect(list.total()).toBe(90);
    expect(list.item(3)?.id).toBe("i3");
    expect(fetch).not.toHaveBeenCalled();
    expect(list.snapshot().pages[0]).toHaveLength(60);
  });

  it("stale snapshot: shows the old pages at once, re-fetches the pages around focus and replaces them", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup({ total: 100, pages: { 0: mk(0, 60), 1: mk(60, 40) } }, true);
    expect(list.total()).toBe(100);
    expect(list.item(20)?.id).toBe("i20");
    expect(list.fresh()).toBe(false);
    list.ensure(20);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.offset).toBe(0); // page 0 is present but stale
    // before the answer the old snapshot is still what is saved
    expect(Object.keys(list.snapshot().pages)).toEqual(["0", "1"]);
    calls[0]!.resolve({ total: 99, items: mk(1000, 60) });
    await vi.advanceTimersByTimeAsync(0);
    expect(list.fresh()).toBe(true);
    expect(list.total()).toBe(99);
    expect(list.item(20)?.id).toBe("i1020");
    // the window around 20 needs only page 0: the stale page 1 is dropped, not shown or saved
    expect(calls).toHaveLength(1);
    expect(list.item(70)).toBeUndefined();
    expect(Object.keys(list.snapshot().pages)).toEqual(["0"]);
    list.ensure(55);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.offset).toBe(60);
    vi.useRealTimers();
  });

  it("stale snapshot: keeps a stale neighbour on screen until its fresh page lands", async () => {
    vi.useFakeTimers();
    const { calls, list } = setup({ total: 100, pages: { 0: mk(0, 60), 1: mk(60, 40) } }, true);
    list.ensure(58); // window rows 8..11 -> pages 0 and 1
    expect(calls[0]!.offset).toBe(0);
    calls[0]!.resolve({ total: 100, items: mk(1000, 60) });
    await vi.advanceTimersByTimeAsync(0);
    expect(list.item(62)?.id).toBe("i62"); // old, still shown
    expect(Object.keys(list.snapshot().pages)).toEqual(["0"]); // but not saved as fresh
    expect(calls[1]!.offset).toBe(60);
    calls[1]!.resolve({ total: 100, items: mk(1060, 40) });
    await vi.advanceTimersByTimeAsync(0);
    expect(list.item(62)?.id).toBe("i1062");
    expect(Object.keys(list.snapshot().pages)).toEqual(["0", "1"]);
    vi.useRealTimers();
  });
});
