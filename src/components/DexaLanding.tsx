"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  CandlestickChart,
  Gauge,
  Layers,
  Zap,
} from "lucide-react";
import { DexaLogo } from "@/components/DexaLogo";
import { ConnectWalletButton } from "@/components/SolanaProvider";
import { CoinGeckoBadge } from "@/components/CoinGeckoBadge";
import { SpreadScannerItem } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

function TokenAvatar({ src, symbol }: { src: string | null; symbol: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1C223D] text-[10px] font-bold text-[#A5B4FC]">
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={symbol}
      width={28}
      height={28}
      onError={() => setFailed(true)}
      className="h-7 w-7 shrink-0 rounded-full bg-[#14182D] object-cover"
    />
  );
}

export function DexaLanding() {
  const [spreads, setSpreads] = useState<SpreadScannerItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/scanner");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { spreads?: SpreadScannerItem[] };
        if (!cancelled) setSpreads(data.spreads ?? []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const topSpl = spreads.find((s) => s.symbol !== "SOL") ?? spreads[0] ?? null;
  const totalLiquidity = spreads.reduce((acc, s) => acc + s.totalLiquidityUsd, 0);
  const totalPools = spreads.reduce((acc, s) => acc + s.poolCount, 0);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Minimal Borderless Header (exact h-8 symmetry) */}
      <header className="sticky top-0 z-30 bg-[#060710]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <Link href="/" className="inline-flex items-center gap-2 transition hover:opacity-90">
            <DexaLogo size={24} />
            <span className="text-base font-bold tracking-tight text-[#F8FAFC]">dexa</span>
          </Link>

          <div className="flex items-center gap-2">
            <div className="hidden md:block">
              <CoinGeckoBadge compact />
            </div>
            <Link
              href="/terminal"
              className="inline-flex h-8 items-center gap-1.5 rounded-2xl bg-[#6366F1] px-3 text-xs font-bold text-white transition hover:bg-[#5558E6]"
            >
              <span>Launch Terminal</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
            </Link>
            <ConnectWalletButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 pt-12 sm:pt-16">
        {/* Hero Section */}
        <section className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-2xl bg-[#0D1020] px-3 py-1.5 text-[11px] font-bold text-[#CBD5E1]">
            <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
            <span>Live on Solana Mainnet · Meteora, Orca, Raydium &amp; PumpSwap</span>
          </div>

          <h1 className="mt-5 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl sm:leading-[1.08]">
            Capture Solana DEX spreads before they close.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm font-medium leading-relaxed text-[#8B93A7] sm:text-base">
            A borderless cross-DEX execution terminal uniting live CoinGecko multi-venue spreads,
            TradingView Pro charts with full drawing tools, 4-size Jupiter slippage curves, and
            instant two-way Solana swaps.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/terminal"
              className="inline-flex h-10 items-center gap-2 rounded-2xl bg-[#6366F1] px-5 text-xs font-bold tracking-tight text-white transition hover:bg-[#5558E6]"
            >
              <Zap className="h-4 w-4" strokeWidth={2.5} />
              <span>Launch Trading Terminal</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
            </Link>

            {topSpl && (
              <Link
                href={`/terminal?mint=${encodeURIComponent(topSpl.address)}`}
                className="inline-flex h-10 items-center gap-2 rounded-2xl bg-[#0D1020] px-4 text-xs font-bold tabular-nums text-[#F8FAFC] transition hover:bg-[#14182D]"
              >
                <span className="text-[#8B93A7]">Top Spread:</span>
                <span>{topSpl.symbol}</span>
                <span className="rounded bg-[#6366F1]/25 px-1.5 py-0.5 text-[11px] text-[#A5B4FC]">
                  {topSpl.spreadBps} bps
                </span>
              </Link>
            )}
          </div>
        </section>

        {/* Live Cross-DEX Arbitrage Snapshot Table */}
        <section className="mt-12 rounded-2xl bg-[#0D1020] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
              <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
                Live Cross-DEX Spreads Right Now
              </h2>
              {totalPools > 0 && (
                <span className="hidden rounded-xl bg-[#14182D] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#8B93A7] sm:inline-flex">
                  {totalPools} pools · {formatUsd(totalLiquidity)} scanned
                </span>
              )}
            </div>

            <Link
              href="/terminal"
              className="inline-flex items-center gap-1 rounded-xl bg-[#14182D] px-2.5 py-1 text-xs font-bold text-[#A5B4FC] transition hover:bg-[#1C223D] hover:text-white"
            >
              <span>Open Full Scanner</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
            </Link>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="text-[11px] font-bold text-[#8B93A7]">
                  <th className="pb-2 pl-2">Market</th>
                  <th className="pb-2 text-right">Live Spread</th>
                  <th className="pb-2 pl-4">Best Buy → Best Sell</th>
                  <th className="pb-2 text-right">Est. Edge / $10K</th>
                  <th className="pb-2 text-right">DEX Liquidity</th>
                  <th className="pb-2 pr-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {loading && spreads.length === 0 ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={6} className="py-1.5">
                        <div className="h-11 w-full animate-pulse rounded-xl bg-[#14182D]" />
                      </td>
                    </tr>
                  ))
                ) : (
                  spreads.slice(0, 6).map((item) => (
                    <tr
                      key={item.address}
                      className="transition hover:bg-[#14182D]"
                    >
                      <td className="rounded-l-xl py-2.5 pl-2">
                        <Link
                          href={`/terminal?mint=${encodeURIComponent(item.address)}`}
                          className="flex items-center gap-2.5"
                        >
                          <TokenAvatar src={item.imageUrl} symbol={item.symbol} />
                          <div>
                            <div className="font-bold text-[#F8FAFC]">{item.symbol}</div>
                            <div className="text-[11px] font-medium text-[#8B93A7]">
                              {formatPrice(item.priceUsd)}
                            </div>
                          </div>
                        </Link>
                      </td>

                      <td className="py-2.5 text-right">
                        <span className="inline-flex whitespace-nowrap rounded-xl bg-[#6366F1]/20 px-2 py-0.5 text-xs font-bold text-[#A5B4FC]">
                          {item.spreadBps} bps ({item.spreadPct.toFixed(2)}%)
                        </span>
                      </td>

                      <td className="py-2.5 pl-4 font-bold text-[#CBD5E1]">
                        <span className="text-[#22C55E]">{item.bestBuyDex}</span>
                        <span className="mx-1.5 text-[#64748B]">→</span>
                        <span className="text-[#A5B4FC]">{item.bestSellDex}</span>
                      </td>

                      <td className="py-2.5 text-right font-bold text-[#22C55E]">
                        +${item.estArbPer10kUsd.toFixed(2)}
                      </td>

                      <td className="py-2.5 text-right font-bold text-[#CBD5E1]">
                        {formatUsd(item.totalLiquidityUsd)}
                      </td>

                      <td className="rounded-r-xl py-2.5 pr-2 text-right">
                        <Link
                          href={`/terminal?mint=${encodeURIComponent(item.address)}`}
                          className="inline-flex h-7 items-center gap-1 rounded-xl bg-[#1C223D] px-2.5 text-[11px] font-bold text-[#F8FAFC] transition hover:bg-[#6366F1]"
                        >
                          <span>Trade</span>
                          <ArrowRight className="h-3 w-3" strokeWidth={2.5} />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3 Core Capability Cards (Symmetric Borderless Grid) */}
        <section className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#14182D] text-[#818CF8]">
              <Layers className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold tracking-tight text-[#F8FAFC]">
              Cross-DEX Spread Matrix
            </h3>
            <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#8B93A7]">
              Compare live pool prices across Raydium, Orca, Meteora &amp; PumpSwap via CoinGecko
              Onchain API and simulate net $1K–$25K arbitrage edge after slippage.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#14182D] text-[#818CF8]">
              <CandlestickChart className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold tracking-tight text-[#F8FAFC]">
              TradingView Pro Suite
            </h3>
            <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#8B93A7]">
              Full 1m to ALL history, EMA 20/50, Log scale, Fibonacci retracements, trendlines,
              price ruler, 2:1 Long/Short setups, and true fullscreen charting.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#14182D] text-[#818CF8]">
              <Gauge className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold tracking-tight text-[#F8FAFC]">
              4-Size Slippage &amp; Execution
            </h3>
            <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#8B93A7]">
              Preview live Jupiter impact at 0.5 / 2 / 10 / 25 SOL, connect Phantom, Solflare or
              Backpack via Privy, and sign real two-way Solana Mainnet swaps.
            </p>
          </div>
        </section>
      </main>

      <footer className="mt-auto py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#8B93A7]">
            <DexaLogo size={16} />
            <span className="text-[#F8FAFC]">dexa</span>
            <span>· Solana Cross-DEX Arbitrage &amp; Execution Terminal</span>
          </div>
          <CoinGeckoBadge />
        </div>
      </footer>
    </div>
  );
}
