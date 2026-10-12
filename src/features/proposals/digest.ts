// src/features/proposals/digest.ts
import { sha256 } from "@/lib/crypto";
import type { ProposalContent } from "@/features/proposals/schemas";

export interface DigestInput {
  title: string;
  clientName: string;
  currency: string;
  totalCents: number;
  content: ProposalContent;
}

/**
 * Deterministic SHA-256 of exactly what the signer saw. Key order is fixed here, so the same
 * content always hashes the same. Stored on the Contract as proof of what was signed.
 */
export function proposalDigest(input: DigestInput): string {
  const canonical = JSON.stringify({
    title: input.title,
    client: input.clientName,
    currency: input.currency,
    totalCents: input.totalCents,
    sections: input.content.sections.map((s) => ({
      heading: s.heading,
      body: s.body,
    })),
    items: input.content.items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPriceCents: i.unitPriceCents,
      taxRateBps: i.taxRateBps,
    })),
  });
  return sha256(canonical);
}
