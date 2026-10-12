import { describe, it, expect } from "vitest";
import { laborCost, margin, monday } from "@/features/operations/calculations";
import {
  publicIPv4,
  webhookUrl,
  webhookSignature,
} from "@/features/webhooks/security";
import { fileType } from "@/features/files/service";
describe("profit and capacity", () => {
  it("costs all tracked time and rounds once", () =>
    expect(
      laborCost([
        { durationSec: 1800, costRateCents: 2000 },
        { durationSec: 900, costRateCents: 4000 },
      ]),
    ).toBe(2000));
  it("does not invent a margin with zero revenue", () => {
    expect(margin(0, 100)).toBeNull();
    expect(margin(10000, 12000)).toBe(-20);
  });
  it("normalizes Sunday to the previous Monday", () =>
    expect(monday("2026-10-11").toISOString()).toBe(
      "2026-10-05T00:00:00.000Z",
    ));
  it("rejects rolled over dates", () =>
    expect(() => monday("2026-02-30")).toThrow());
});
describe("outbound webhook restrictions", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
  ])("blocks %s", (ip) => expect(publicIPv4(ip)).toBe(false));
  it("allows a public address", () => expect(publicIPv4("8.8.8.8")).toBe(true));
  it.each([
    "http://example.com",
    "https://127.0.0.1",
    "https://user:pass@example.com",
    "https://example.com:8443",
  ])("rejects unsafe URL %s", (u) => expect(() => webhookUrl(u)).toThrow());
  it("binds signatures to the exact bytes and timestamp", () => {
    expect(webhookSignature("secret", "1", "{}")).not.toBe(
      webhookSignature("secret", "2", "{}"),
    );
    expect(webhookSignature("secret", "1", "{}")).not.toBe(
      webhookSignature("secret", "1", "{ }"),
    );
  });
});
describe("file signatures", () => {
  it("rejects active HTML regardless of supplied extension", () =>
    expect(fileType(Buffer.from("<html>bad</html>"))).toBeNull());
  it("recognizes PDF bytes", () =>
    expect(fileType(Buffer.from("%PDF-1.7"))).toBe("application/pdf"));
});
