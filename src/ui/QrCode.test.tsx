import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it } from "vitest";
import { qrMatrix, qrPath } from "@yomiwatch/sdk/qr";
import { QrCode } from "./QrCode";

afterEach(cleanup);

describe("QrCode", () => {
  it("draws the modules of the text", () => {
    const text = "https://connect.yomi.watch/p/K7MQ2F";
    render(() => <QrCode text={text} size={380} label="QR label" />);
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label")).toBe("QR label");
    expect(svg.getAttribute("data-text")).toBe(text);
    expect(svg.querySelector("path")!.getAttribute("d")).toBe(qrPath(qrMatrix(text)));
    const n = qrMatrix(text).length + 8;
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${n} ${n}`);
    expect(svg.getAttribute("width")).toBe("380");
  });

  it("draws nothing without text", () => {
    render(() => <QrCode text="" size={380} label="QR label" />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
