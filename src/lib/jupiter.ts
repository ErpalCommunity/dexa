import { SlippageCurvePoint, TradeQuoteResult } from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

interface JupiterRawQuote {
  outAmount?: string;
  priceImpactPct?: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

async function fetchJupQuoteRaw(
  inputMint: string,
  outputMint: string,
  amountAtomic: string,
  slippageBps = 50
): Promise<JupiterRawQuote | null> {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: amountAtomic,
    slippageBps: String(Math.min(500, Math.max(10, slippageBps))),
  });

  const urls = [
    `https://lite-api.jup.ag/swap/v1/quote?${params.toString()}`,
    `https://quote-api.jup.ag/v6/quote?${params.toString()}`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
      if (!res.ok) continue;
      const data = (await res.json()) as JupiterRawQuote;
      if (data?.outAmount && Number(data.outAmount) > 0) return data;
    } catch {
      continue;
    }
  }
  return null;
}

function formatOut(raw: string, decimals: number): string {
  const n = Number(raw) / Math.pow(10, decimals);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return n.toPrecision(4);
}

function extractHops(q: JupiterRawQuote): string[] {
  const hops = Array.from(
    new Set((q.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean) as string[])
  );
  return hops.length > 0 ? hops : ["Jupiter Smart Route"];
}

/**
 * Live 4-size Jupiter Execution Depth & Slippage Curve Simulator (0.5 / 2 / 10 / 25 SOL).
 */
export async function fetchSlippageCurve(
  tokenMint: string,
  decimals: number,
  solUsd: number
): Promise<SlippageCurvePoint[]> {
  if (!tokenMint || tokenMint === SOL_MINT) return [];
  const sizes = [0.5, 2, 10, 25];

  const settled = await Promise.allSettled(
    sizes.map(async (sizeSol) => {
      const lamports = Math.floor(sizeSol * 1_000_000_000);
      const q = await fetchJupQuoteRaw(SOL_MINT, tokenMint, String(lamports), 100);
      if (!q?.outAmount) return null;
      return {
        sizeSol,
        sizeUsd: Number((sizeSol * solUsd).toFixed(0)),
        priceImpactPct: Math.abs(Number(q.priceImpactPct ?? 0)) * 100,
        outAmountFormatted: formatOut(q.outAmount, decimals),
        routeLabel: extractHops(q).slice(0, 2).join(" → "),
      } as SlippageCurvePoint;
    })
  );

  return settled
    .filter(
      (r): r is PromiseFulfilledResult<SlippageCurvePoint | null> =>
        r.status === "fulfilled" && r.value !== null
    )
    .map((r) => r.value as SlippageCurvePoint);
}

export async function fetchTwoWayQuote(opts: {
  side: "buy" | "sell";
  tokenMint: string;
  tokenDecimals: number;
  amount: number;
  slippageBps: number;
}): Promise<TradeQuoteResult | null> {
  const { side, tokenMint, tokenDecimals, amount, slippageBps } = opts;
  const isTargetSol = tokenMint === SOL_MINT;

  let inputMint = SOL_MINT;
  let outputMint = tokenMint;
  let inDecimals = 9;
  let outDecimals = tokenDecimals;

  if (side === "buy") {
    if (isTargetSol) {
      inputMint = USDC_MINT;
      outputMint = SOL_MINT;
      inDecimals = 6;
      outDecimals = 9;
    } else {
      inputMint = SOL_MINT;
      outputMint = tokenMint;
      inDecimals = 9;
      outDecimals = tokenDecimals;
    }
  } else {
    if (isTargetSol) {
      inputMint = SOL_MINT;
      outputMint = USDC_MINT;
      inDecimals = 9;
      outDecimals = 6;
    } else {
      inputMint = tokenMint;
      outputMint = SOL_MINT;
      inDecimals = tokenDecimals;
      outDecimals = 9;
    }
  }

  const atomic = Math.floor(amount * Math.pow(10, inDecimals));
  if (!Number.isFinite(atomic) || atomic <= 0) return null;

  const q = await fetchJupQuoteRaw(inputMint, outputMint, String(atomic), slippageBps);
  if (!q?.outAmount) return null;

  return {
    side,
    inputMint,
    outputMint,
    inAmount: String(atomic),
    outAmount: q.outAmount,
    outAmountFormatted: formatOut(q.outAmount, outDecimals),
    priceImpactPct: Math.abs(Number(q.priceImpactPct ?? 0)) * 100,
    routeHops: extractHops(q),
    rawQuote: q as Record<string, unknown>,
  };
}
