import type { Api, Model } from "@earendil-works/pi-ai";
import { getGoModel, goPricing } from "@gadgets/workshop-shared/opencode-go";

export function openCodeGoModel(id: string): Model<Api> | undefined {
  const entry = getGoModel(id);
  if (!entry) return undefined;
  const common = {
    id,
    name: entry.name,
    provider: "opencode-go",
    reasoning: true,
    input: entry.textOnly ? ["text" as const] : ["text" as const, "image" as const],
    cost: goPricing(entry, new Date()).cost,
    contextWindow: entry.contextWindow,
    maxTokens: entry.outputLimit,
  };
  if (entry.messages) {
    // Anthropic SDK 自己追加 /v1/messages。
    return {
      ...common,
      api: "anthropic-messages",
      baseUrl: "https://opencode.ai/inference/go/anthropic",
    };
  }
  return {
    ...common,
    api: "openai-completions",
    baseUrl: "https://opencode.ai/inference/go/openai/v1",
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsStrictMode: true,
      supportsLongCacheRetention: false,
      ...(entry.deepseek
        ? { thinkingFormat: "deepseek" as const, requiresReasoningContentOnAssistantMessages: true }
        : {}),
    },
  };
}
