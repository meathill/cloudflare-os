import type { Model } from "@earendil-works/pi-ai";

// pi-ai 1.6.0 曾收录的 Workers AI 型号。仅供旧会话和定时任务解析，选择器默认隐藏。
const DEFAULTS = {
  api: "openai-completions",
  provider: "cloudflare-workers-ai",
  baseUrl: "https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/v1",
  reasoning: true,
  compat: {
    supportsStore: false,
    supportsStrictMode: true,
    supportsLongCacheRetention: false,
    sendSessionAffinityHeaders: true,
  },
} as const;

export const LEGACY_WORKERS_MODELS: Record<string, Model<"openai-completions">> = {
  "@cf/deepseek-ai/deepseek-v4-pro-0813": {
    ...DEFAULTS,
    id: "@cf/deepseek-ai/deepseek-v4-pro-0813",
    name: "DeepSeek V4 Pro 0813",
    input: ["text"],
    contextWindow: 1_048_576,
    maxTokens: 1_048_576,
    cost: { input: 1.32, output: 3.96, cacheRead: 0.044, cacheWrite: 0 },
    compat: {
      ...DEFAULTS.compat,
      requiresReasoningContentOnAssistantMessages: true,
      thinkingFormat: "deepseek",
    },
    thinkingLevelMap: { minimal: null, low: null, medium: null, high: "high", max: "max" },
  },
  "@cf/moonshotai/kimi-k2.7-code": {
    ...DEFAULTS,
    id: "@cf/moonshotai/kimi-k2.7-code",
    name: "Kimi K2.7 Code",
    input: ["text", "image"],
    contextWindow: 262_144,
    maxTokens: 262_144,
    cost: { input: 0.95, output: 4, cacheRead: 0.19, cacheWrite: 0 },
  },
  "@cf/zai-org/glm-5.2": {
    ...DEFAULTS,
    id: "@cf/zai-org/glm-5.2",
    name: "GLM 5.2",
    input: ["text"],
    contextWindow: 262_144,
    maxTokens: 256_000,
    cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
    thinkingLevelMap: {
      off: "none",
      minimal: null,
      low: null,
      medium: null,
      high: "high",
      xhigh: null,
      max: "max",
    },
  },
  "@cf/zai-org/glm-5.3-flash": {
    ...DEFAULTS,
    id: "@cf/zai-org/glm-5.3-flash",
    name: "GLM 5.3 Flash",
    input: ["text", "image"],
    contextWindow: 1_048_576,
    maxTokens: 1_048_576,
    cost: { input: 0.15, output: 0.5, cacheRead: 0.03, cacheWrite: 0 },
    thinkingLevelMap: {
      off: null,
      minimal: null,
      low: "low",
      medium: null,
      high: "high",
      xhigh: null,
      max: "max",
    },
  },
};
