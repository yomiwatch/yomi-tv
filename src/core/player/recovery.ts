// The playback safety net. A fatal media error is reported to the server with
// POST /play/{session}/failed, so that after two reports it picks a heavier
// step (transcode audio, then video), and playback restarts. At most
// `maxAttempts` play starts per title start, the first one included; a fatal
// after the last start gives up.
//
// Too many stalls are not a media failure: they mostly mean a slow network,
// and a report would make the server remember a heavier step for this TV for
// good. They restart at the position without a report and without using up a
// play attempt, at most MAX_STALL_RESTARTS times per title start. One stall
// longer than LONG_STALL_MS counts the same: on a much slower link a single
// fragment takes that long, and three stalls would never fit in the window.
import { ApiError } from "../api/errors";

export type Stage = "video" | "audio";

export interface Recovery {
  /** Decides after a fatal media error; reports it first unless giving up. */
  onFatal(stage?: Stage): Promise<"restart" | "giveUp">;
  /** Records a stall at `now` (ms); true when it makes 3 within 60 s, which counts as a failure. */
  onStall(now: number): boolean;
  /** Decides after a stall failure (see onStall); never reports. */
  onStallFailure(): "restart" | "giveUp";
  /** Play starts so far, the first included; stall restarts do not count. */
  attempts(): number;
}

export interface RecoveryDeps {
  /** Reports the failure of the current session (wraps `playFailed`). */
  report: (stage?: Stage) => Promise<void>;
}

export const MAX_ATTEMPTS = 4;
export const STALL_LIMIT = 3;
export const STALL_WINDOW_MS = 60_000;
export const MAX_STALL_RESTARTS = 3;
/** One stall this long (ms) is a stall failure by itself (see onStallFailure). */
export const LONG_STALL_MS = 15_000;

function noHeavierStep(e: unknown): boolean {
  return e instanceof ApiError && (e.code === "no_heavier_step" || e.status === 409);
}

export function createRecovery(deps: RecoveryDeps, maxAttempts = MAX_ATTEMPTS): Recovery {
  let starts = 1;
  let stalls: number[] = [];
  let stallRestarts = 0;

  /** False when the server says there is nothing heavier left. */
  async function report(stage?: Stage): Promise<boolean> {
    try {
      await deps.report(stage);
      return true;
    } catch (e) {
      // Any other failure (network, session already gone): restart anyway;
      // the new play request shows whether the server is still there.
      if (!noHeavierStep(e)) return true;
      // Nothing heavier for this stage: ask for the heavier step for both.
      if (stage === undefined) return false;
      return report(undefined);
    }
  }

  return {
    async onFatal(stage) {
      if (starts >= maxAttempts) return "giveUp";
      if (!(await report(stage))) return "giveUp";
      starts++;
      stalls = [];
      return "restart";
    },
    onStall(now) {
      stalls = stalls.filter((t) => now - t <= STALL_WINDOW_MS);
      stalls.push(now);
      if (stalls.length < STALL_LIMIT) return false;
      stalls = [];
      return true;
    },
    onStallFailure() {
      if (stallRestarts >= MAX_STALL_RESTARTS) return "giveUp";
      stallRestarts++;
      return "restart";
    },
    attempts: () => starts,
  };
}
