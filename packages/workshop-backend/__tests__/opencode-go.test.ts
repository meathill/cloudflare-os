import { calculateCost, type Usage } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SUGGESTED_MODELS } from "@gadgets/workshop-shared/api";
import { getModel, modelPricing } from "../src/ai-models.js";

const USER = { type: "user" as const, id: "a@x.com", name: "A" };
const ENV = { OPENCODE_API_KEY: "go-key" } as unknown as Cloudflare.Env;
const config = (model: string) => ({ provider: "opencode-go" as const, model, apiToken: "" });

afterEach(() => vi.useRealTimers());

describe("OpenCode Go 渠道定价", () => {
  it.each([
    ["2026-12-29T00:59:59Z", 1],
    ["2026-12-29T01:00:00Z", 2],
    ["2026-12-29T04:00:00Z", 1],
    ["2026-12-29T06:00:00Z", 2],
    ["2026-12-29T10:00:00Z", 1],
    ["2027-01-02T07:00:00Z", 1],
  ] as const)("以 UTC 请求时间确定 DeepSeek 单价 %s", (time, factor) => {
    const date = new Date(time);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(date);
    for (const [id, input, output, cacheRead] of [
      ["deepseek-v4.1-flash", 0.15, 0.6, 0.003],
      ["deepseek-v4.1-flash-fast", 0.3, 1.2, 0.006],
      ["deepseek-v4-pro", 0.66, 1.98, 0.022],
    ] as const) {
      const price = {
        input: input * factor,
        output: output * factor,
        cacheRead: cacheRead * factor,
        cacheWrite: 0,
      };
      expect(modelPricing(config(id), date)?.price).toEqual(price);
      expect(getModel(ENV, config(id), USER).model.cost).toEqual(price);
    }
  });

  it("长对话跨时段，每次发请求重新取价，流式响应不受结束时刻影响", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T00:59:59Z"));
    const charge = vi.fn(async () => ({ plan: "standard", chargedUsd: 0, balanceUsd: 1 }));
    const handle = getModel(
      { ...ENV, BILLING: { charge } } as unknown as Cloudflare.Env,
      config("deepseek-v4.1-flash"),
      USER,
      {
        userGateway: { accountId: "user", apiKey: "unused" },
      },
    );
    async function send() {
      const stream = handle.stream(
        handle.model,
        {
          messages: [{ role: "user", content: "测试", timestamp: 0 }],
        },
        {
          maxRetries: 0,
          fetch: (async () => {
            vi.setSystemTime(new Date("2026-12-29T01:00:00Z"));
            const chunk = {
              id: "id",
              object: "chat.completion.chunk",
              created: 0,
              model: handle.model.id,
              choices: [
                { index: 0, delta: { role: "assistant", content: "OK" }, finish_reason: "stop" },
              ],
              usage: { prompt_tokens: 100000, completion_tokens: 10000, total_tokens: 110000 },
            };
            return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
              headers: { "content-type": "text/event-stream" },
            });
          }) as typeof fetch,
        },
      );
      const message = await stream.result();
      expect(message.stopReason).toBe("stop");
      return message.usage.cost.total;
    }
    expect(await send()).toBeCloseTo(0.021, 8);
    expect(await send()).toBeCloseTo(0.042, 8);
    expect(charge).toHaveBeenCalledTimes(2);
    for (const [i, amount] of [0.021, 0.042].entries()) {
      expect(charge).toHaveBeenNthCalledWith(
        i + 1,
        USER.id,
        expect.objectContaining({
          rawCostUsd: expect.closeTo(amount, 8),
          model: "opencode-go/deepseek-v4.1-flash",
        }),
      );
    }
  });

  it.each([512000, 512001])("MiniMax M3 的阶梯含缓存输入 %i", (count) => {
    const model = getModel(ENV, config("minimax-m3"), USER).model;
    const usage: Usage = {
      input: 510000,
      output: 10,
      cacheRead: count - 510000,
      cacheWrite: 0,
      totalTokens: count + 10,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    };
    const factor = count > 512000 ? 2 : 1;
    const price = modelPricing(config(model.id), new Date())!.price;
    expect(price.longContext).toEqual({
      inputTokensAbove: 512000,
      input: 0.6,
      output: 2.4,
      cacheRead: 0.12,
      cacheWrite: 0,
    });
    expect(calculateCost(model, usage).total).toBeCloseTo(
      ((510000 * 0.3 + 12 + usage.cacheRead * 0.06) * factor) / 1e6,
      9,
    );
  });

  it("区分缓存写入与读取，Fast 型号默认隐藏", () => {
    const price = modelPricing(config("kimi-k3.1-pro"), new Date())!.price;
    expect(price).toEqual({ input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2 });
    const catalog = SUGGESTED_MODELS["opencode-go"];
    for (const id of ["glm-5.3-fast", "kimi-k3.1-pro-fast", "deepseek-v4.1-flash-fast"]) {
      expect(catalog[id]?.hidden).toBe(true);
    }
  });

  it("拒绝未配密钥、已下架或没有价格的型号", () => {
    expect(() => getModel({} as Cloudflare.Env, config("glm-5.3"), USER)).toThrow(
      "OPENCODE_API_KEY",
    );
    for (const id of ["unpriced", "constructor"]) {
      expect(() => getModel(ENV, config(id), USER)).toThrow("没有渠道价");
      expect(modelPricing(config(id), new Date())).toBeUndefined();
    }
    for (const id of ["glm-5.2", "kimi-k2.7-code"]) {
      expect(() => getModel(ENV, config(id), USER)).toThrow("请重新选择");
    }
  });
});
