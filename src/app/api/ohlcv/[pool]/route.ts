import { NextRequest, NextResponse } from "next/server";
import { fetchPoolOhlcv } from "@/lib/coingecko";
import { isValidSolanaAddress } from "@/lib/solana";
import { TimeframeKey } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_TFS: TimeframeKey[] = ["1m", "5m", "15m", "1h", "4h", "1d", "1w", "all"];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ pool: string }> }
) {
  const { pool } = await context.params;
  const clean = pool.trim();
  const tfParam = (req.nextUrl.searchParams.get("tf") || "all") as TimeframeKey;
  const tf: TimeframeKey = VALID_TFS.includes(tfParam) ? tfParam : "all";

  if (!isValidSolanaAddress(clean)) {
    return NextResponse.json({ candles: [] }, { status: 400 });
  }

  try {
    const candles = await fetchPoolOhlcv(clean, tf);
    return NextResponse.json(
      { candles, tf },
      { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" } }
    );
  } catch {
    return NextResponse.json({ candles: [], tf }, { status: 200 });
  }
}
