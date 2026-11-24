import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { NetworkError } from "../api/errors";
import type { Item, ListResult } from "../api/types";
import { createPagedList } from "./pagedList";

const mk = (offset: number, n: number): Item[] =>
  Array.from({ length: n }, (_, i) => ({ id: `i${offset + i}` }) as unknown as Item);

interface Call { offset: number; limit: number; signal: AbortSignal; resolve: (r: ListResult) => void; reject: (e: unknown) => void }

function setup(initial?: Parameters<typeof createPagedList>[0]["initial"]) {
  const calls: Call[] = [];
  const onError = vi.fn();
  const fetch = vi.fn(
    (offset: number, limit: number, signal: AbortSignal) =>
      new Promise<ListResult>((resolve, reject) => calls.push({ offset, limit, signal, resolve, reject })),
  );
  const list = createRoot(() => createPagedList({ fetch, columns: 6, onError, initial }));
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
});
