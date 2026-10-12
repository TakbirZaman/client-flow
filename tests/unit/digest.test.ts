// tests/unit/digest.test.ts
import { describe, expect, it } from "vitest";
import { proposalDigest, type DigestInput } from "@/features/proposals/digest";
import { signSchema } from "@/features/proposals/schemas";

const base: DigestInput = {
  title: "Website redesign",
  clientName: "Acme",
  currency: "USD",
  totalCents: 500_000,
  content: {
    sections: [{ heading: "Scope", body: "Design and build." }],
    items: [
      {
        description: "Design",
        quantity: 1,
        unitPriceCents: 500_000,
        taxRateBps: 0,
      },
    ],
  },
};

describe("proposalDigest", () => {
  it("is stable for identical content", () => {
    expect(proposalDigest(base)).toBe(proposalDigest(structuredClone(base)));
    expect(proposalDigest(base)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("changes when any signed term changes", () => {
    const changedPrice = structuredClone(base);
    changedPrice.content.items[0]!.unitPriceCents = 400_000;
    changedPrice.totalCents = 400_000;
    expect(proposalDigest(changedPrice)).not.toBe(proposalDigest(base));

    const changedBody = structuredClone(base);
    changedBody.content.sections[0]!.body = "Design only.";
    expect(proposalDigest(changedBody)).not.toBe(proposalDigest(base));
  });
});

describe("signSchema", () => {
  it("requires explicit consent", () => {
    expect(
      signSchema.safeParse({
        signerName: "Jane Doe",
        signerEmail: "j@x.co",
        consent: false,
      }).success,
    ).toBe(false);
    expect(
      signSchema.safeParse({
        signerName: "Jane Doe",
        signerEmail: "J@X.co",
        consent: true,
      }).success,
    ).toBe(true);
  });
});
