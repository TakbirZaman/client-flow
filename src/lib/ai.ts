// src/lib/ai.ts
import Anthropic from "@anthropic-ai/sdk";
import { getConfig } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export type ModelTier = "fast" | "quality";

const DEFAULT_MODELS: Record<ModelTier, string> = {
  fast: "claude-haiku-4-5-20251001", // short, structured, high-volume tasks
  quality: "claude-sonnet-5-5", // longer drafting where quality matters
};

/**
 * USD per 1M tokens == micro-USD per token. VERIFY against
 * https://platform.claude.com/docs/en/about-claude/pricing before launch; prices change.
 */
const PRICES: Record<string, { in: number; out: number }> = {
  "claude-haiku-4-5-20251001": { in: 1, out: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
};
// Unknown model (e.g. an env override) is billed conservatively so budgets cannot be bypassed.
const FALLBACK_PRICE = { in: 5, out: 25 };

export function modelFor(tier: ModelTier): string {
  const config = getConfig();
  return (
    (tier === "fast" ? config.AI_MODEL_FAST : config.AI_MODEL_QUALITY) ??
    DEFAULT_MODELS[tier]
  );
}

export function costMicros(
  model: string,
  tokensIn: number,
  tokensOut: number,
): number {
  const price = PRICES[model] ?? FALLBACK_PRICE;
  return Math.ceil(tokensIn * price.in + tokensOut * price.out);
}

export interface Completion {
  text: string;
  tokensIn: number;
  tokensOut: number;
  model: string;
}

let client: Anthropic | undefined;

export async function complete(args: {
  tier: ModelTier;
  system: string;
  user: string;
  maxTokens: number;
}): Promise<Completion> {
  client ??= new Anthropic({
    apiKey: getConfig().ANTHROPIC_API_KEY,
    maxRetries: 2,
    timeout: 45_000,
  });
  const model = modelFor(args.tier);
  try {
    const res = await client.messages.create({
      model,
      max_tokens: args.maxTokens,
      system: args.system,
      messages: [{ role: "user", content: args.user }],
    });
    const text = res.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    return {
      text: text.trim(),
      tokensIn: res.usage.input_tokens,
      tokensOut: res.usage.output_tokens,
      model,
    };
  } catch (error) {
    logger.error({ err: error, model }, "anthropic request failed");
    throw new AppError(
      "INTERNAL",
      "The AI service is unavailable right now. Please try again in a moment.",
      502,
    );
  }
}
