"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  CandlestickChart,
  Droplets,
  FlaskConical,
  Gauge,
  Zap,
} from "lucide-react";
import { DexaLogo } from "@/components/DexaLogo";
import { ConnectWalletButton } from "@/components/SolanaProvider";
import { CoinGeckoBadge } from "@/components/CoinGeckoBadge";
import { SpreadScannerItem } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

const HERO_STICKERS = [
  {
    symbol: "SOL",
    address: "So11111111111111111111111111111111111111112",
    logo: "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989",
    pos: "left-[3%] top-4",
    rot: "-8deg",
    dur: "6.4s",
    delay: "0s",
    size: 54,
  },
  {
    symbol: "JUP",
    address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    logo: "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
    pos: "right-[4%] top-2",
    rot: "7deg",
    dur: "7.1s",
    delay: "0.6s",
    size: 56,
  },
  {
    symbol: "BONK",
    address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    logo: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
    pos: "left-[9%] top-40",
    rot: "9deg",
    dur: "5.8s",
    delay: "1.1s",
    size: 46,
  },
  {
    symbol: "WIF",
    address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    logo: "https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428",
    pos: "right-[9%] top-36",
    rot: "-7deg",
    dur: "6.8s",
    delay: "0.3s",
    size: 48,
  },
  {
    symbol: "ORCA",
    address: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE",
    logo: "https://coin-images.coingecko.com/coins/images/17547/large/Orca_Logo.png?1696517083",
    pos: "left-[1%] bottom-6",
    rot: "-5deg",
    dur: "7.4s",
    delay: "1.5s",
    size: 42,
  },
  {
    symbol: "RAY",
    address: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
    logo: "https://coin-images.coingecko.com/coins/images/13928/large/PSigc4ie_400x400.jpg?1696513668",
    pos: "right-[2%] bottom-4",
    rot: "6deg",
    dur: "6.1s",
    delay: "0.9s",
    size: 44,
  },
  {
    symbol: "POPCAT",
    address: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    logo: "https://coin-images.coingecko.com/coins/images/33760/large/image.jpg?1702964227",
    pos: "left-[18%] -bottom-2",
    rot: "5deg",
    dur: "6.9s",
    delay: "1.9s",
    size: 38,
  },
  {
    symbol: "MEW",
    address: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
    logo: "https://coin-images.coingecko.com/coins/images/36440/large/MEW.png?1711442286",
    pos: "right-[18%] -bottom-2",
    rot: "-6deg",
    dur: "7.5s",
    delay: "1.2s",
    size: 38,
  },
];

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

  const spreadBySymbol = new Map(spreads.map((s) => [s.symbol, s]));

  return (
    <div className="flex min-h-screen flex-col">
      {/* Minimal Transparent Header (exact h-8 symmetry) */}
      <header className="relative z-40 bg-transparent">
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
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#6366F1] px-3.5 text-xs font-bold text-white transition hover:bg-[#5558E6]"
            >
              <span>Launch Terminal</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
            </Link>
            <ConnectWalletButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 pt-10 sm:pt-14">
        {/* Uniswap-Style Interactive Floating Token Stickers Hero */}
        <section className="relative mx-auto w-full max-w-5xl py-6 sm:py-10">
          {/* Floating Clickable Token Stickers (Desktop) */}
          <div className="pointer-events-none absolute inset-0 hidden lg:block">
            {HERO_STICKERS.map((st) => {
              const live = spreadBySymbol.get(st.symbol);
              return (
                <Link
                  key={st.symbol}
                  href={`/terminal?mint=${encodeURIComponent(st.address)}`}
                  style={
                    {
                      "--rot": st.rot,
                      "--dur": st.dur,
                      "--delay": st.delay,
                    } as React.CSSProperties
                  }
                  className={`sticker-float pointer-events-auto group absolute ${st.pos} flex items-center gap-2 rounded-full bg-[#0D1020] p-2 shadow-[0_14px_40px_rgba(0,0,0,0.65)] transition hover:z-20 hover:scale-110 hover:bg-[#14182D]`}
                  title={`Trade ${st.symbol} on dexa`}
                >
                  <img
                    src={st.logo}
                    alt={st.symbol}
                    width={st.size}
                    height={st.size}
                    style={{ width: st.size, height: st.size }}
                    className="rounded-full object-cover"
                  />
                  {live && (
                    <span className="hidden pr-2 text-left text-[11px] font-bold tabular-nums group-hover:block">
                      <span className="block text-[#F8FAFC]">{st.symbol}</span>
                      <span className="text-[#A5B4FC]">{live.spreadBps} bps</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>

          <div className="relative z-10 mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0D1020] px-3.5 py-1.5 text-[11px] font-bold text-[#CBD5E1]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              <span>Solana Mainnet · {spreads.length || 18} Markets · Live DEX Spreads</span>
            </div>

            <h1 className="mt-5 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl sm:leading-[1.06]">
              Trade Solana spreads with real execution depth.
            </h1>

            <p className="mx-auto mt-3.5 max-w-lg text-sm font-medium leading-relaxed text-[#8B93A7]">
              Scan Meteora, Orca, Raydium &amp; PumpSwap spreads, backtest strategies, plan LP yield,
              and execute Smart Split swaps.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/terminal"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#6366F1] px-6 text-xs font-bold tracking-tight text-white transition hover:bg-[#5558E6]"
              >
                <Zap className="h-4 w-4" strokeWidth={2.5} />
                <span>Launch Terminal</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
              </Link>

              {topSpl && (
                <Link
                  href={`/terminal?mint=${encodeURIComponent(topSpl.address)}`}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#0D1020] pl-2.5 pr-4 text-xs font-bold tabular-nums text-[#F8FAFC] transition hover:bg-[#14182D]"
                >
                  <TokenAvatar src={topSpl.imageUrl} symbol={topSpl.symbol} />
                  <span>{topSpl.symbol}</span>
                  <span className="rounded-full bg-[#6366F1]/25 px-2 py-0.5 text-[11px] text-[#A5B4FC]">
                    {topSpl.spreadBps} bps
                  </span>
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Live Cross-DEX Arbitrage Snapshot Table (Top 10 Markets) */}
        <section className="mt-8 rounded-2xl bg-[#0D1020] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
              <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
                Live Solana Cross-DEX Spreads
              </h2>
              {totalPools > 0 && (
                <span className="hidden rounded-full bg-[#14182D] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#8B93A7] sm:inline-flex">
                  {totalPools} pools · {formatUsd(totalLiquidity)} TVL
                </span>
              )}
            </div>

            <Link
              href="/terminal"
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#14182D] px-3 text-xs font-bold text-[#A5B4FC] transition hover:bg-[#1C223D] hover:text-white"
            >
              <span>All {spreads.length || 18} Markets</span>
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
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={6} className="py-1.5">
                        <div className="h-11 w-full animate-pulse rounded-xl bg-[#14182D]" />
                      </td>
                    </tr>
                  ))
                ) : (
                  spreads.slice(0, 10).map((item) => (
                    <tr key={item.address} className="transition hover:bg-[#14182D]">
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
                        <span className="inline-flex whitespace-nowrap rounded-full bg-[#6366F1]/20 px-2.5 py-0.5 text-xs font-bold text-[#A5B4FC]">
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
                          className="inline-flex h-7 items-center gap-1 rounded-full bg-[#1C223D] px-3 text-[11px] font-bold text-[#F8FAFC] transition hover:bg-[#6366F1]"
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

        {/* 4 Compact Visual Capability Pills (Short, Zero Wall-of-Text) */}
        <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#14182D] text-[#818CF8]">
              <CandlestickChart className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#F8FAFC]">TradingView Pro</h3>
            <p className="mt-1 text-xs font-medium text-[#8B93A7]">
              1m–ALL candles, 8 drawing tools, 2× Split &amp; Fullscreen.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#14182D] text-[#38BDF8]">
              <FlaskConical className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#F8FAFC]">OHLCV Backtester</h3>
            <p className="mt-1 text-xs font-medium text-[#8B93A7]">
              Test EMA, RSI &amp; Breakout rules on real pool history.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#14182D] text-[#22C55E]">
              <Droplets className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#F8FAFC]">LP Yield vs IL</h3>
            <p className="mt-1 text-xs font-medium text-[#8B93A7]">
              Realized pool APR vs Impermanent Loss across price moves.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0D1020] p-4">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#14182D] text-[#A5B4FC]">
              <Gauge className="h-4 w-4" strokeWidth={2.5} />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#F8FAFC]">Smart Split Swaps</h3>
            <p className="mt-1 text-xs font-medium text-[#8B93A7]">
              4-size Jupiter curve, 3×/5× clips &amp; MEV Risk Guard.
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
