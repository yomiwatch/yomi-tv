import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { base64url, hashSecret, newPairingSecret, sha256 } from "./secret";

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const utf8 = (s: string) => new TextEncoder().encode(s);
const nodeHash = (s: string) => createHash("sha256").update(s, "utf8").digest("base64url");

describe("sha256 fallback", () => {
  it("matches the known vectors", () => {
    expect(hex(sha256(utf8("abc")))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hex(sha256(utf8("")))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hex(sha256(utf8("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });
  it("matches node's sha256 at every length around the block boundaries", () => {
    for (let n = 0; n < 200; n++) {
      const s = "x".repeat(n);
      expect(base64url(sha256(utf8(s)))).toBe(nodeHash(s));
    }
  });
});

describe("pairing secret", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is 43 base64url characters with a matching 43-character hash", async () => {
    const { secret, secretHash } = await newPairingSecret();
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(secretHash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(secretHash).toBe(nodeHash(secret));
  });

  it("is new every time", async () => {
    const a = await newPairingSecret();
    const b = await newPairingSecret();
    expect(a.secret).not.toBe(b.secret);
    expect(a.secretHash).not.toBe(b.secretHash);
  });

  it("hashes without crypto.subtle (plain http)", async () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => real.getRandomValues(a) });
    expect(globalThis.crypto.subtle).toBeUndefined();
    expect(await hashSecret("abc")).toBe(nodeHash("abc"));
    const { secret, secretHash } = await newPairingSecret();
    expect(secretHash).toBe(nodeHash(secret));
  });
});
