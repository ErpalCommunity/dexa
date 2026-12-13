import { NextRequest, NextResponse } from "next/server";
import { fetchWalletBalances, isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  const { address } = await context.params;
  const clean = address.trim();
  const mint = req.nextUrl.searchParams.get("mint")?.trim() || undefined;

  if (!isValidSolanaAddress(clean)) {
    return NextResponse.json({ error: "Invalid Solana wallet address" }, { status: 400 });
  }

  try {
    const balances = await fetchWalletBalances(clean, mint);
    return NextResponse.json(balances, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ sol: 0, tokenBalance: null }, { status: 200 });
  }
}
