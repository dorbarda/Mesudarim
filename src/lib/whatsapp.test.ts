import { describe, expect, it } from "vitest";
import { generateWhatsappSummary } from "./whatsapp";

describe("generateWhatsappSummary", () => {
  it("formats top competitors, benchmarks, climber, and best/worst stocks cleanly", () => {
    const text = generateWhatsappSummary({
      year: 2027,
      asOfDate: new Date(2027, 0, 15),
      siteUrl: "https://mesudarim-smoky.vercel.app",
      entries: [
        {
          id: "1",
          name: "דור",
          kind: "human",
          isMe: true,
          rank: 1,
          rankDelta: 2,
          h1Return: 0.142,
          h2Return: null,
          totalReturn: 0.142,
          ilsReturn: 0.15,
          dailyChange: 0.01,
          top3Symbols: ["NVDA"],
          h1Holdings: [],
          h2Holdings: [],
          h1Status: "locked",
        },
        {
          id: "spy",
          name: "SPY",
          kind: "benchmark",
          isMe: false,
          rank: null,
          rankDelta: null,
          h1Return: 0.045,
          h2Return: null,
          totalReturn: 0.045,
          ilsReturn: 0.05,
          dailyChange: 0.002,
          top3Symbols: ["SPY"],
          h1Holdings: [],
          h2Holdings: [],
          h1Status: "locked",
        },
      ],
      highlights: {
        bestStock: {
          symbol: "NVDA",
          name: "NVIDIA",
          exchange: "NASDAQ",
          currency: "USD",
          market: "US",
          entryPrice: 130,
          currentPrice: 169,
          stockReturn: 0.3,
          dailyChange: 0.02,
          delisted: false,
          holderCount: 1,
          holders: [{ participantId: "1", name: "דור", weight: 20 }],
        },
        worstStock: {
          symbol: "OSCR",
          name: "Oscar",
          exchange: "NYSE",
          currency: "USD",
          market: "US",
          entryPrice: 15,
          currentPrice: 13.5,
          stockReturn: -0.1,
          dailyChange: -0.01,
          delisted: false,
          holderCount: 1,
          holders: [{ participantId: "1", name: "דור", weight: 20 }],
        },
        top5Stocks: [],
      },
    });

    expect(text).toContain("*סיכום מסודרים 2027 (15.1.2027)*");
    expect(text).toContain("1. דור: +14.20% (▲2)");
    expect(text).toContain("*מדדי ייחוס:* SPY +4.50%");
    expect(text).toContain("*המניה המובילה:* NVDA (+30.00%) – דור");
    expect(text).toContain("*המניה החלשה:* OSCR (−10.00%) – דור");
    expect(text).toContain("https://mesudarim-smoky.vercel.app");
  });
});
