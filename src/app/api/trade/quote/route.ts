import { NextRequest, NextResponse } from "next/server";
import { fetchTwoWayQuote } from "@/lib/jupiter";
import { isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const side = req.nextUrl.searchParams.get("side") === "sell" ? "sell" : "buy";
  const tokenMint = req.nextUrl.searchParams.get("tokenMint")?.trim() || "";
  const tokenDecimals = Number(req.nextUrl.searchParams.get("decimals") || "6");
  const amount = Number(req.nextUrl.searchParams.get("amount") || "0");
  const slippageBps = Number(req.nextUrl.searchParams.get("slippageBps") || "50");

  if (!isValidSolanaAddress(tokenMint)) {
    return NextResponse.json({ error: "Invalid token address" }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Enter a valid amount" }, { status: 400 });
  }

  const quote = await fetchTwoWayQuote({
    side,
    tokenMint,
    tokenDecimals,
    amount,
    slippageBps,
  });

  if (!quote) {
    return NextResponse.json(
      { error: "No liquid Jupiter route found for this order size." },
      { status: 502 }
    );
  }

  return NextResponse.json(quote);
}
