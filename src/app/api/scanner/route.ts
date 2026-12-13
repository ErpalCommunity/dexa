import { NextResponse } from "next/server";
import {
  fetchCrossDexSpreadScanner,
  fetchSolUsdPrice,
  fetchSolanaTradingRadar,
} from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [spreadsSettled, radarSettled, solSettled] = await Promise.allSettled([
      fetchCrossDexSpreadScanner(),
      fetchSolanaTradingRadar(),
      fetchSolUsdPrice(),
    ]);

    const spreads = spreadsSettled.status === "fulfilled" ? spreadsSettled.value : [];
    const radar =
      radarSettled.status === "fulfilled"
        ? radarSettled.value
        : { trending: [], newPools: [] };
    const solUsd = solSettled.status === "fulfilled" ? solSettled.value : 100;

    return NextResponse.json(
      {
        spreads,
        trending: radar.trending,
        newPools: radar.newPools,
        solUsd,
      },
      { headers: { "Cache-Control": "public, s-maxage=45, stale-while-revalidate=90" } }
    );
  } catch {
    return NextResponse.json(
      { spreads: [], trending: [], newPools: [], solUsd: 100 },
      { status: 200 }
    );
  }
}
