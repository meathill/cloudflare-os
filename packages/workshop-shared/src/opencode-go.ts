// 2026-12-29 核对 https://opencode.ai/inference/go/v1/models，单位为美元 / 百万 Token。
// 渠道的订阅额度不参与用户计费。旧会话保留停用型号的名称，不复用其他型号的价格。
type Rates = { input: number; output: number; cacheRead: number; cacheWrite: number };
type GoPrice = Rates & { tiers?: (Rates & { inputTokensAbove: number })[] };

type GoModel = {
  name: string;
  contextWindow: number;
  outputLimit: number;
  cost: GoPrice;
  textOnly?: boolean;
  messages?: boolean;
  deepseek?: boolean;
  hidden?: true;
};

function price(input: number, output: number, cacheRead: number, cacheWrite = 0): Rates {
  return { input, output, cacheRead, cacheWrite };
}

const DEEPSEEK = { contextWindow: 1_000_000, outputLimit: 384_000, deepseek: true };
const GLM = { contextWindow: 1_000_000, outputLimit: 131_072 };
const MIMO = { contextWindow: 1_048_576, outputLimit: 131_072 };
const KIMI = { contextWindow: 1_048_576, outputLimit: 1_048_576 };
const HY = { contextWindow: 1_048_576, outputLimit: 65_536 };

export const OPENCODE_GO_MODELS = {
  "deepseek-v4.1-flash": {
    ...DEEPSEEK,
    name: "DeepSeek V4.1 Flash 1214",
    cost: price(0.15, 0.6, 0.003),
  },
  "deepseek-v4-pro": {
    ...DEEPSEEK,
    name: "DeepSeek V4 Pro",
    textOnly: true,
    cost: price(0.66, 1.98, 0.022),
  },
  "glm-5.4": { ...GLM, name: "GLM 5.4", cost: price(1.4, 4.4, 0.26) },
  "glm-5.3-flash": { ...GLM, name: "GLM 5.3 Flash", cost: price(0.15, 0.5, 0.03) },
  "glm-5.3": { ...GLM, name: "GLM 5.3", textOnly: true, cost: price(1.4, 4.4, 0.26) },
  "kimi-k3.1-pro": { ...KIMI, name: "Kimi K3.1 Pro", cost: price(2, 10, 0.2, 2) },
  "kimi-k3": { ...KIMI, name: "Kimi K3", cost: price(3, 15, 0.3, 3) },
  "qwen3.8-flash": {
    name: "Qwen3.8 Flash",
    contextWindow: 1_000_000,
    outputLimit: 131_072,
    messages: true,
    cost: price(0.15, 0.47, 0.016, 0.2),
  },
  "mimo-v2.6-flash": { ...MIMO, name: "MiMo V2.6 Flash", cost: price(0.14, 0.28, 0.0028) },
  "mimo-v2.6-pro": { ...MIMO, name: "MiMo V2.6 Pro", cost: price(0.435, 0.87, 0.003625) },
  "minimax-m3.1-flash": {
    name: "MiniMax M3.1 Flash",
    contextWindow: 1_000_000,
    outputLimit: 524_288,
    cost: price(0.15, 0.6, 0.015),
  },
  "minimax-m3": {
    name: "MiniMax M3",
    contextWindow: 1_000_000,
    outputLimit: 131_072,
    messages: true,
    cost: {
      ...price(0.3, 1.2, 0.06),
      tiers: [{ inputTokensAbove: 512_000, ...price(0.6, 2.4, 0.12) }],
    },
  },
  hy4: { ...HY, name: "Hy4", cost: price(0.834, 2.501, 0.042) },
  "hy4-flash": { ...HY, name: "Hy4.1 Flash", cost: price(0.07, 0.281, 0.003) },
  "longcat-2.5": {
    name: "LongCat 2.5",
    contextWindow: 1_000_000,
    outputLimit: 262_144,
    cost: price(0.3, 1.2, 0.006),
  },
  "deepseek-v4.1-flash-fast": {
    ...DEEPSEEK,
    name: "DeepSeek V4.1 Flash 1214 Fast",
    cost: price(0.3, 1.2, 0.006),
    hidden: true,
  },
  "glm-5.3-fast": {
    ...GLM,
    name: "GLM 5.3 Fast",
    textOnly: true,
    cost: price(2.8, 8.8, 0.52),
    hidden: true,
  },
  "kimi-k3.1-pro-fast": {
    ...KIMI,
    name: "Kimi K3.1 Pro Fast",
    cost: price(4, 20, 0.4, 4),
    hidden: true,
  },
} satisfies Record<string, GoModel>;

export const RETIRED_GO_MODELS = {
  "kimi-k2.7-code": {
    name: "Kimi K2.7 Code",
    contextWindow: 262_144,
    outputLimit: 262_144,
    hidden: true,
  },
  "glm-5.2": { name: "GLM 5.2", contextWindow: 1_000_000, outputLimit: 131_072, hidden: true },
} as const;

export function getGoModel(id: string): GoModel | undefined {
  return Object.hasOwn(OPENCODE_GO_MODELS, id)
    ? OPENCODE_GO_MODELS[id as keyof typeof OPENCODE_GO_MODELS]
    : undefined;
}

// Go 的 multipliers 只判断 UTC 星期和时段，左闭右开。
const PEAK_HOURS: [number, number][] = [
  [1, 4],
  [6, 10],
];
const PEAK_FACTOR = 2;

export function goPricing(model: GoModel, at: Date) {
  const base = model.cost;
  if (!model.deepseek) return { cost: base };
  const day = at.getUTCDay();
  const hour = at.getUTCHours();
  const isPeak = day >= 1 && day <= 5 && PEAK_HOURS.some(([from, to]) => hour >= from && hour < to);
  const cost = isPeak
    ? price(
        base.input * PEAK_FACTOR,
        base.output * PEAK_FACTOR,
        base.cacheRead * PEAK_FACTOR,
        base.cacheWrite * PEAK_FACTOR,
      )
    : base;
  return { cost, peak: { base, hours: PEAK_HOURS, factor: PEAK_FACTOR } };
}
