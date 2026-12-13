import { NextRequest, NextResponse } from "next/server";
import { isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      quoteResponse?: Record<string, unknown>;
      userPublicKey?: string;
    };

    if (!body.quoteResponse || !body.userPublicKey || !isValidSolanaAddress(body.userPublicKey)) {
      return NextResponse.json(
        { error: "Missing quoteResponse or valid userPublicKey" },
        { status: 400 }
      );
    }

    const endpoints = [
      "https://lite-api.jup.ag/swap/v1/swap",
      "https://quote-api.jup.ag/v6/swap",
    ];

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            quoteResponse: body.quoteResponse,
            userPublicKey: body.userPublicKey,
            wrapAndUnwrapSol: true,
            dynamicComputeUnitLimit: true,
            prioritizationFeeLamports: "auto",
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as { swapTransaction?: string };
        if (data.swapTransaction) {
          return NextResponse.json({ swapTransaction: data.swapTransaction });
        }
      } catch {
        continue;
      }
    }

    return NextResponse.json(
      { error: "Failed to construct Jupiter swap transaction." },
      { status: 502 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
