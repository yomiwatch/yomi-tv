import { describe, expect, it } from "vitest";
import { codeFromScan, normalizeCode, pairUrl } from "./code";

describe("pairing code", () => {
  it("normalizes typed codes", () => {
    expect(normalizeCode("k7m-q2f")).toBe("K7MQ2F");
    expect(normalizeCode(" K7M Q2F ")).toBe("K7MQ2F");
    expect(normalizeCode("K7MQ2")).toBeNull();
    expect(normalizeCode("K7MQ2I")).toBeNull();
    expect(normalizeCode("K7--MQ2F")).toBeNull();
  });

  it("reads the code from a Connect URL", () => {
    expect(codeFromScan("https://connect.yomi.watch/p/K7MQ2F")).toBe("K7MQ2F");
    expect(codeFromScan("https://connect.yomi.watch/p/k7mq2f/")).toBe("K7MQ2F");
    expect(codeFromScan("https://x.example/p/K7MQ2F?a=1")).toBe("K7MQ2F");
  });

  it("reads a bare code", () => {
    expect(codeFromScan("K7MQ2F")).toBe("K7MQ2F");
  });

  it("refuses other content", () => {
    expect(codeFromScan("https://example.com/")).toBeNull();
    expect(codeFromScan("WIFI:S:x;;")).toBeNull();
    expect(codeFromScan("https://connect.yomi.watch/p/")).toBeNull();
  });

  it("builds the QR URL", () => {
    expect(pairUrl("https://connect.yomi.watch/", "K7MQ2F")).toBe("https://connect.yomi.watch/p/K7MQ2F");
  });
});
