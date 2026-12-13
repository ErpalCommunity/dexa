import { NextResponse } from "next/server";
import { fetchSolanaTradingRadar, fetchSolUsdPrice } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [radarSettled, solUsdSettled] = await Promise.allSettled([
      fetchSolanaTradingRadar(),
      fetchSolUsdPrice(),
    ]);
    const radar =
      radarSettled.status === "fulfilled"
        ? radarSettled.value
        : { trending: [], newPools: [] };
    const solUsd = solUsdSettled.status === "fulfilled" ? solUsdSettled.value : 100;

    return NextResponse.json(
      { ...radar, solUsd },
      { headers: { "Cache-Control": "public, s-maxage=45, stale-while-revalidate=90" } }
    );
  } catch {
    return NextResponse.json({ trending: [], newPools: [], solUsd: 100 }, { status: 200 });
  }
}
