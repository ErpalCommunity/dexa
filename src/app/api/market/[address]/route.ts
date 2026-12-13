import { NextRequest, NextResponse } from "next/server";
import { fetchSolUsdPrice, fetchTokenMultiPoolMarket } from "@/lib/coingecko";
import { fetchSlippageCurve } from "@/lib/jupiter";
import { isValidSolanaAddress } from "@/lib/solana";
import { TimeframeKey, TokenMarketTerminalData } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_TFS: TimeframeKey[] = ["1m", "5m", "15m", "1h", "4h", "1d", "1w", "all"];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const { address } = await context.params;
  const clean = address.trim();
  const tfParam = (req.nextUrl.searchParams.get("tf") || "all") as TimeframeKey;
  const tf: TimeframeKey = VALID_TFS.includes(tfParam) ? tfParam : "all";

  if (!isValidSolanaAddress(clean)) {
    return NextResponse.json(
      { error: "Enter a valid Solana token mint address or search by symbol." },
      { status: 400 }
    );
  }

  try {
    const [marketSettled, solUsdSettled] = await Promise.allSettled([
      fetchTokenMultiPoolMarket(clean, tf),
      fetchSolUsdPrice(),
    ]);

    const market = marketSettled.status === "fulfilled" ? marketSettled.value : null;
    const solUsd = solUsdSettled.status === "fulfilled" ? solUsdSettled.value : 100;

    if (!market) {
      return NextResponse.json(
        { error: "No active Solana DEX pools found on CoinGecko for this mint." },
        { status: 404 }
      );
    }

    const curveSettled = await Promise.allSettled([
      fetchSlippageCurve(clean, market.decimals, solUsd),
    ]);
    const slippageCurve =
      curveSettled[0].status === "fulfilled" ? curveSettled[0].value : [];

    const payload: TokenMarketTerminalData = {
      ...market,
      solUsd,
      slippageCurve,
      updatedAt: new Date().toISOString(),
    };

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
    });
  } catch (err) {
    console.error("Error in /api/market/[address]:", err);
    return NextResponse.json(
      { error: "Failed to load Solana market data." },
      { status: 500 }
    );
  }
}
