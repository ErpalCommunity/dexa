"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Calculator,
  Check,
  Copy,
  Droplets,
  Flame,
  FlaskConical,
  Layers,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { DexaLogo } from "@/components/DexaLogo";
import { ConnectWalletButton } from "@/components/SolanaProvider";
import { CoinGeckoBadge } from "@/components/CoinGeckoBadge";
import { OhlcvChart } from "@/components/OhlcvChart";
import { CrossDexSpreadMatrix } from "@/components/CrossDexSpreadMatrix";
import { SlippageCurveCard } from "@/components/SlippageCurveCard";
import { LiveTradeTape } from "@/components/LiveTradeTape";
import { TradeExecutionDesk } from "@/components/TradeExecutionDesk";
import { ArbitrageCalculator } from "@/components/ArbitrageCalculator";
import { StrategyBacktester } from "@/components/StrategyBacktester";
import { LpYieldPlanner } from "@/components/LpYieldPlanner";
import {
  DexPoolQuote,
  OhlcvCandle,
  RadarPoolOpportunity,
  SearchTokenItem,
  SpreadScannerItem,
  TokenMarketTerminalData,
} from "@/lib/types";
import { formatPct, formatPrice, formatShortAddr, formatUsd } from "@/lib/format";

const SOL_ICON =
  "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989";
const DEFAULT_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

function TokenAvatar({
  src,
  symbol,
  size = 24,
}: {
  src: string | null | undefined;
  symbol: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#1C223D] text-[10px] font-bold text-[#A5B4FC]"
      >
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={symbol}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full bg-[#14182D] object-cover"
    />
  );
}

export function DexaTerminal() {
  const searchParams = useSearchParams();
  const requestedMint = searchParams.get("mint")?.trim() || null;

  const [scannerTab, setScannerTab] = useState<"spreads" | "trending" | "new">("spreads");
  const [bottomTab, setBottomTab] = useState<"venues" | "arb" | "backtest" | "lp" | "flow">("venues");
  const [mobilePane, setMobilePane] = useState<"chart" | "scanner" | "trade">("chart");

  const [solUsd, setSolUsd] = useState<number | null>(null);
  const [spreads, setSpreads] = useState<SpreadScannerItem[]>([]);
  const [trendingPools, setTrendingPools] = useState<RadarPoolOpportunity[]>([]);
  const [newPools, setNewPools] = useState<RadarPoolOpportunity[]>([]);
  const [scannerLoading, setScannerLoading] = useState(true);

  const [activeMint, setActiveMint] = useState<string>(DEFAULT_MINT);
  const [market, setMarket] = useState<TokenMarketTerminalData | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [selectedPool, setSelectedPool] = useState<DexPoolQuote | null>(null);
  const [poolCandles, setPoolCandles] = useState<OhlcvCandle[]>([]);

  // 2x Split TradingView comparison state
  const [splitMode, setSplitMode] = useState(false);
  const [comparePool, setComparePool] = useState<DexPoolQuote | null>(null);
  const [compareCandles, setCompareCandles] = useState<OhlcvCandle[]>([]);

  // Live Spread Alerts (bps threshold + 30s auto-refresh)
  const [alertBps, setAlertBps] = useState<number>(75);
  const [alertBanner, setAlertBanner] = useState<SpreadScannerItem | null>(null);

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchTokenItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const initialLoadedRef = useRef(false);

  const openMarket = useCallback(async (address: string) => {
    const clean = address.trim();
    if (!clean) return;
    setActiveMint(clean);
    setSearchOpen(false);
    setMarketLoading(true);
    setMarketError(null);

    try {
      const res = await fetch(`/api/market/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setMarketError(data.error || "Unable to load market data for this token.");
        setMarket(null);
        return;
      }
      const typed = data as TokenMarketTerminalData;
      setMarket(typed);
      setSelectedPool(typed.pools[0] ?? null);
      setPoolCandles(typed.ohlcv ?? []);
      setComparePool(typed.pools[1] ?? typed.pools[0] ?? null);
      setCompareCandles([]);
      if (typed.solUsd > 0) setSolUsd(typed.solUsd);
    } catch {
      setMarketError("Network error while loading Solana market telemetry.");
    } finally {
      setMarketLoading(false);
    }
  }, []);

  const loadScanner = useCallback(
    async (autoOpenTopSpread = false) => {
      setScannerLoading(true);
      try {
        const res = await fetch("/api/scanner");
        if (res.ok) {
          const data = (await res.json()) as {
            spreads?: SpreadScannerItem[];
            trending?: RadarPoolOpportunity[];
            newPools?: RadarPoolOpportunity[];
            solUsd?: number;
          };
          const list = data.spreads ?? [];
          setSpreads(list);
          setTrendingPools(data.trending ?? []);
          setNewPools(data.newPools ?? []);
          if (typeof data.solUsd === "number" && data.solUsd > 0) {
            setSolUsd(data.solUsd);
          }
          if (autoOpenTopSpread) {
            if (requestedMint) {
              openMarket(requestedMint);
            } else {
              const topSpl =
                list.find((item) => item.symbol !== "SOL") ?? list[0];
              openMarket(topSpl?.address ?? DEFAULT_MINT);
            }
          }
        } else if (autoOpenTopSpread) {
          openMarket(requestedMint ?? DEFAULT_MINT);
        }
      } catch {
        if (autoOpenTopSpread) openMarket(requestedMint ?? DEFAULT_MINT);
      } finally {
        setScannerLoading(false);
      }
    },
    [openMarket, requestedMint]
  );

  useEffect(() => {
    if (initialLoadedRef.current) return;
    initialLoadedRef.current = true;
    loadScanner(true);
  }, [loadScanner]);

  // 30s live auto-refresh for Cross-DEX Spread Scanner + alert trigger
  useEffect(() => {
    const id = setInterval(() => {
      loadScanner(false);
    }, 30_000);
    return () => clearInterval(id);
  }, [loadScanner]);

  useEffect(() => {
    if (alertBps <= 0 || spreads.length === 0) {
      setAlertBanner(null);
      return;
    }
    const trigger = spreads.find(
      (s) => s.spreadBps >= alertBps && s.address !== activeMint
    );
    if (trigger) {
      setAlertBanner(trigger);
    }
  }, [spreads, alertBps, activeMint]);

  // Load secondary pool OHLCV automatically whenever 2x Split View is toggled on
  useEffect(() => {
    if (!splitMode || !comparePool) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/ohlcv/${encodeURIComponent(comparePool.poolAddress)}?tf=all`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { candles?: OhlcvCandle[] };
        if (!cancelled && Array.isArray(data.candles)) {
          setCompareCandles(data.candles);
        }
      } catch {
        // ignore compare pool load error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [splitMode, comparePool]);

  // Close search dropdown on outside click
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Instant 0ms local search across loaded Solana markets + fast 150ms remote CoinGecko search for long-tail tokens
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 1) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    const qLower = trimmed.toLowerCase();
    const localMatches: SearchTokenItem[] = [];
    const seen = new Set<string>();

    for (const s of spreads) {
      if (
        s.symbol.toLowerCase().includes(qLower) ||
        s.name.toLowerCase().includes(qLower) ||
        s.address.toLowerCase().startsWith(qLower)
      ) {
        seen.add(s.address);
        localMatches.push({
          address: s.address,
          name: s.name,
          symbol: s.symbol,
          imageUrl: s.imageUrl,
          priceUsd: s.priceUsd,
          priceChange24h: s.priceChange24h,
          liquidityUsd: s.totalLiquidityUsd,
          volume24hUsd: s.totalVolume24hUsd,
          dex: `${s.bestBuyDex} · ${s.spreadBps} bps`,
        });
      }
    }

    for (const r of [...trendingPools, ...newPools]) {
      if (seen.has(r.address)) continue;
      if (
        r.symbol.toLowerCase().includes(qLower) ||
        r.name.toLowerCase().includes(qLower) ||
        r.address.toLowerCase().startsWith(qLower)
      ) {
        seen.add(r.address);
        localMatches.push({
          address: r.address,
          name: r.name,
          symbol: r.symbol,
          imageUrl: r.imageUrl,
          priceUsd: r.priceUsd,
          priceChange24h: r.priceChange24h,
          liquidityUsd: r.liquidityUsd,
          volume24hUsd: r.volume24hUsd,
          dex: r.dex,
        });
      }
    }

    if (localMatches.length > 0) {
      setSearchResults(localMatches.slice(0, 8));
      setSearchOpen(true);
    }

    if (trimmed.length < 2) {
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { results?: SearchTokenItem[] };
        if (!cancelled) {
          const merged = [...localMatches];
          for (const item of data.results ?? []) {
            if (!seen.has(item.address)) {
              seen.add(item.address);
              merged.push(item);
            }
          }
          setSearchResults(merged.slice(0, 8));
          setSearchOpen(true);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, spreads, trendingPools, newPools]);

  async function handleSelectPoolFromMatrix(pool: DexPoolQuote) {
    setSelectedPool(pool);
    try {
      const res = await fetch(`/api/ohlcv/${encodeURIComponent(pool.poolAddress)}?tf=all`);
      if (res.ok) {
        const data = (await res.json()) as { candles?: OhlcvCandle[] };
        if (Array.isArray(data.candles) && data.candles.length > 0) {
          setPoolCandles(data.candles);
        }
      }
    } catch {
      // keep current candles on pool switch error
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
      setQuery("");
      setMobilePane("chart");
      openMarket(trimmed);
      return;
    }
    if (searchResults.length > 0) {
      setQuery("");
      setMobilePane("chart");
      openMarket(searchResults[0].address);
    }
  }

  function handleCopyAddress(addr: string) {
    navigator.clipboard?.writeText(addr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const whaleCount = market ? market.trades.filter((t) => t.isWhale).length : 0;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Pro Terminal Transparent Top Execution Bar (Exact h-8 Control Symmetry) */}
      <header className="relative z-40 bg-transparent">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3">
          {/* Left: Brand + Inline Command Search */}
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 text-left transition hover:opacity-90"
              title="Back to dexa overview"
            >
              <DexaLogo size={22} />
              <span className="text-sm font-bold tracking-tight text-[#F8FAFC]">dexa</span>
            </Link>

            <div ref={searchRef} className="relative w-44 sm:w-64 lg:w-72">
              <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8B93A7]"
                  strokeWidth={2.5}
                />
                <input
                  type="text"
                  value={query}
                  onFocus={() => {
                    if (searchResults.length > 0) setSearchOpen(true);
                  }}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search token or mint..."
                  className="h-8 w-full rounded-2xl bg-[#0D1020] pl-8 pr-7 text-xs font-bold text-[#F8FAFC] outline-none transition placeholder:font-medium placeholder:text-[#64748B] focus:bg-[#14182D]"
                />
                {searchLoading ? (
                  <Loader2
                    className="absolute right-2 h-3.5 w-3.5 animate-spin text-[#818CF8]"
                    strokeWidth={2.5}
                  />
                ) : query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSearchResults([]);
                      setSearchOpen(false);
                    }}
                    className="absolute right-1.5 inline-flex h-5 w-5 items-center justify-center rounded text-[#8B93A7] hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="h-3 w-3" strokeWidth={2.5} />
                  </button>
                ) : null}
              </form>

              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 top-10 z-[100] max-h-80 w-80 overflow-y-auto rounded-2xl bg-[#0D1020] p-2 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
                  {searchResults.map((item) => (
                    <button
                      key={item.address}
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setMobilePane("chart");
                        openMarket(item.address);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-[#14182D]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <TokenAvatar src={item.imageUrl} symbol={item.symbol} size={22} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-[#F8FAFC]">
                              {item.symbol}
                            </span>
                            <span className="truncate text-[10px] font-medium text-[#8B93A7]">
                              {item.dex}
                            </span>
                          </div>
                          <div className="text-[10px] font-bold text-[#64748B]">
                            Liq {formatUsd(item.liquidityUsd)} · Vol {formatUsd(item.volume24hUsd)}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end tabular-nums">
                        <span className="text-xs font-bold text-[#F8FAFC]">
                          {formatPrice(item.priceUsd)}
                        </span>
                        {item.priceChange24h !== null && (
                          <span
                            className={`text-[10px] font-bold ${
                              item.priceChange24h >= 0 ? "text-[#22C55E]" : "text-[#F43F5E]"
                            }`}
                          >
                            {formatPct(item.priceChange24h)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center: Live Active Pair Telemetry Strip (Desktop) */}
          {market && (
            <div className="hidden items-center gap-3 tabular-nums lg:flex">
              <div className="flex items-center gap-2">
                <TokenAvatar src={market.imageUrl} symbol={market.symbol} size={20} />
                <span className="text-xs font-bold text-[#F8FAFC]">{market.symbol}/USD</span>
                <span className="text-xs font-bold text-[#F8FAFC]">
                  {formatPrice(market.priceUsd)}
                </span>
                {market.priceChange24h !== null && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      market.priceChange24h >= 0
                        ? "bg-[#22C55E]/15 text-[#22C55E]"
                        : "bg-[#F43F5E]/15 text-[#F43F5E]"
                    }`}
                  >
                    {formatPct(market.priceChange24h)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className="rounded-xl bg-[#6366F1]/20 px-2 py-1 text-[#A5B4FC]">
                  Spread {market.spread.spreadBps} bps
                </span>
                <span className="rounded-xl bg-[#0D1020] px-2 py-1 text-[#CBD5E1]">
                  Liq {formatUsd(market.spread.totalLiquidityUsd)}
                </span>
                <span className="hidden rounded-xl bg-[#0D1020] px-2 py-1 text-[#CBD5E1] xl:inline-flex">
                  24h Vol {formatUsd(market.spread.totalVolume24hUsd)}
                </span>
              </div>
            </div>
          )}

          {/* Right: SOL Spot + CoinGecko Attribution + Connect Wallet (all h-8) */}
          <div className="flex shrink-0 items-center gap-2">
            {solUsd !== null && (
              <button
                type="button"
                onClick={() => openMarket("So11111111111111111111111111111111111111112")}
                className="hidden h-8 items-center gap-1.5 rounded-2xl bg-[#0D1020] px-2.5 text-xs font-bold tabular-nums text-[#CBD5E1] transition hover:bg-[#14182D] hover:text-white md:inline-flex"
                title="Live SOL price via CoinGecko"
              >
                <img
                  src={SOL_ICON}
                  alt="SOL"
                  width={14}
                  height={14}
                  className="h-3.5 w-3.5 rounded-full object-cover"
                />
                <span>${solUsd.toFixed(2)}</span>
              </button>
            )}
            <div className="hidden 2xl:block">
              <CoinGeckoBadge compact />
            </div>
            <ConnectWalletButton />
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Pane Switcher */}
      <div className="mx-auto flex w-full max-w-[1440px] px-3 pt-2 xl:hidden">
        <div className="grid h-8 w-full grid-cols-3 gap-1 rounded-2xl bg-[#0D1020] p-1">
          <button
            type="button"
            onClick={() => setMobilePane("scanner")}
            className={`rounded-xl text-xs font-bold transition ${
              mobilePane === "scanner" ? "bg-[#6366F1] text-white" : "text-[#8B93A7]"
            }`}
          >
            Spread Scanner
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("chart")}
            className={`rounded-xl text-xs font-bold transition ${
              mobilePane === "chart" ? "bg-[#6366F1] text-white" : "text-[#8B93A7]"
            }`}
          >
            Chart &amp; Venues
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("trade")}
            className={`rounded-xl text-xs font-bold transition ${
              mobilePane === "trade" ? "bg-[#6366F1] text-white" : "text-[#8B93A7]"
            }`}
          >
            Trade Desk
          </button>
        </div>
      </div>

      {/* Main 3-Pane Pro Trading Workspace (DexScreener / Hyperliquid Layout) */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-3 px-3 pb-6 pt-3 xl:grid-cols-12">
        {/* LEFT PANE (xl:col-span-3): Live Cross-DEX Arbitrage & Spread Scanner */}
        <aside
          className={`flex flex-col self-start rounded-2xl bg-[#0D1020] p-3 xl:col-span-3 xl:flex ${
            mobilePane === "scanner" ? "flex" : "hidden"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <ArrowLeftRight className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
              <h1 className="text-xs font-bold tracking-tight text-[#F8FAFC]">
                Spread Scanner
              </h1>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setAlertBps((prev) =>
                    prev === 0 ? 50 : prev === 50 ? 75 : prev === 75 ? 100 : 0
                  )
                }
                className={`inline-flex h-7 items-center gap-1 rounded-xl px-2 text-[10px] font-bold tabular-nums transition ${
                  alertBps > 0
                    ? "bg-[#6366F1]/25 text-[#A5B4FC]"
                    : "bg-[#14182D] text-[#8B93A7] hover:text-white"
                }`}
                title="Cycle live spread alert threshold (Off / 50 / 75 / 100 bps)"
              >
                <Bell className="h-3 w-3" strokeWidth={2.5} />
                <span>{alertBps > 0 ? `≥${alertBps}b` : "Off"}</span>
              </button>
              <button
                type="button"
                onClick={() => loadScanner(false)}
                disabled={scannerLoading}
                className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#14182D] text-[#8B93A7] transition hover:bg-[#1C223D] hover:text-white"
                title="Rescan all Solana DEX spreads"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${scannerLoading ? "animate-spin text-[#818CF8]" : ""}`}
                  strokeWidth={2.5}
                />
              </button>
            </div>
          </div>

          {/* Scanner Mode Tabs */}
          <div className="mt-2.5 grid h-8 grid-cols-3 gap-1 rounded-2xl bg-[#060710] p-1">
            <button
              type="button"
              onClick={() => setScannerTab("spreads")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition ${
                scannerTab === "spreads"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:text-white"
              }`}
            >
              <ArrowLeftRight className="h-3 w-3" strokeWidth={2.5} />
              Spreads
            </button>
            <button
              type="button"
              onClick={() => setScannerTab("trending")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition ${
                scannerTab === "trending"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:text-white"
              }`}
            >
              <Flame className="h-3 w-3" strokeWidth={2.5} />
              Hot
            </button>
            <button
              type="button"
              onClick={() => setScannerTab("new")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition ${
                scannerTab === "new"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:text-white"
              }`}
            >
              <Sparkles className="h-3 w-3" strokeWidth={2.5} />
              New
            </button>
          </div>

          {/* Scanner List */}
          <div className="mt-2.5 space-y-1.5 overflow-y-auto pr-0.5 tabular-nums xl:max-h-[760px]">
            {scannerLoading && spreads.length === 0 ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-[#14182D]" />
              ))
            ) : scannerTab === "spreads" ? (
              spreads.map((item) => {
                const isSelected = activeMint === item.address;
                const isHotSpread = item.spreadBps >= 50;
                return (
                  <button
                    key={item.address}
                    type="button"
                    onClick={() => {
                      setMobilePane("chart");
                      openMarket(item.address);
                    }}
                    className={`w-full rounded-xl px-2.5 py-2 text-left transition ${
                      isSelected ? "bg-[#1B2140]" : "bg-[#14182D]/55 hover:bg-[#14182D]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <TokenAvatar src={item.imageUrl} symbol={item.symbol} size={24} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-[#F8FAFC]">
                              {item.symbol}
                            </span>
                            <span
                              className={`inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isHotSpread
                                  ? "bg-[#6366F1]/25 text-[#A5B4FC]"
                                  : "bg-[#0D1020] text-[#CBD5E1]"
                              }`}
                            >
                              {item.spreadBps} bps
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] font-bold text-[#8B93A7]">
                            {item.bestBuyDex} → {item.bestSellDex}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end">
                        <span className="text-xs font-bold text-[#F8FAFC]">
                          {formatPrice(item.priceUsd)}
                        </span>
                        <span className="text-[10px] font-bold text-[#22C55E]">
                          +${item.estArbPer10kUsd.toFixed(0)} / $10K
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            ) : (
              (scannerTab === "trending" ? trendingPools : newPools).map((row) => {
                const isSelected = activeMint === row.address;
                return (
                  <button
                    key={row.poolAddress}
                    type="button"
                    onClick={() => {
                      setMobilePane("chart");
                      openMarket(row.address);
                    }}
                    className={`w-full rounded-xl px-2.5 py-2 text-left transition ${
                      isSelected ? "bg-[#1B2140]" : "bg-[#14182D]/55 hover:bg-[#14182D]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <TokenAvatar src={row.imageUrl} symbol={row.symbol} size={24} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-[#F8FAFC]">
                              {row.symbol}
                            </span>
                            <span className="rounded bg-[#0D1020] px-1.5 py-0.5 text-[10px] font-bold text-[#8B93A7]">
                              {row.dex}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] font-bold text-[#8B93A7]">
                            Liq {formatUsd(row.liquidityUsd)} · {row.turnoverRatio.toFixed(1)}x
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end">
                        <span className="text-xs font-bold text-[#F8FAFC]">
                          {formatPrice(row.priceUsd)}
                        </span>
                        <span
                          className={`text-[10px] font-bold ${
                            (row.priceChange24h ?? 0) >= 0 ? "text-[#22C55E]" : "text-[#F43F5E]"
                          }`}
                        >
                          {formatPct(row.priceChange24h)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between pt-2 text-[10px] font-bold text-[#64748B]">
            <span>Ranked by live Cross-DEX bps</span>
            <span>CoinGecko Onchain</span>
          </div>
        </aside>

        {/* CENTER PANE (xl:col-span-6): TradingView Pro Chart + Venues / Arb / Order Flow */}
        <div
          className={`min-w-0 space-y-3 xl:col-span-6 xl:block ${
            mobilePane === "chart" ? "block" : "hidden"
          }`}
        >
          {marketLoading && !market ? (
            <div className="flex h-[460px] flex-col items-center justify-center gap-2.5 rounded-2xl bg-[#0D1020]">
              <Loader2 className="h-6 w-6 animate-spin text-[#818CF8]" strokeWidth={2.5} />
              <p className="text-xs font-bold text-[#8B93A7]">
                Loading TradingView candlesticks &amp; multi-DEX liquidity pools…
              </p>
            </div>
          ) : marketError && !market ? (
            <div className="rounded-2xl bg-[#0D1020] p-8 text-center">
              <p className="text-sm font-bold text-[#FDA4AF]">{marketError}</p>
            </div>
          ) : market ? (
            <>
              {/* Compact Pair Identity & Market Intel Bar */}
              <div className="rounded-2xl bg-[#0D1020] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <TokenAvatar src={market.imageUrl} symbol={market.symbol} size={34} />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#F8FAFC]">{market.name}</span>
                        <span className="rounded-full bg-[#14182D] px-2 py-0.5 text-[11px] font-bold text-[#A5B4FC]">
                          {market.symbol}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyAddress(market.address)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#14182D] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#8B93A7] transition hover:text-white"
                        >
                          {formatShortAddr(market.address)}
                          {copied ? (
                            <Check className="h-2.5 w-2.5 text-[#22C55E]" strokeWidth={2.5} />
                          ) : (
                            <Copy className="h-2.5 w-2.5" strokeWidth={2.5} />
                          )}
                        </button>
                        <a
                          href={market.coingeckoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 rounded-full bg-[#14182D] px-2 py-0.5 text-[10px] font-bold text-[#8B93A7] transition hover:text-white"
                        >
                          CoinGecko
                          <ArrowUpRight className="h-2.5 w-2.5" strokeWidth={2.5} />
                        </a>
                        <a
                          href={`https://solscan.io/token/${market.address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 rounded-full bg-[#14182D] px-2 py-0.5 text-[10px] font-bold text-[#8B93A7] transition hover:text-white"
                        >
                          Solscan
                          <ArrowUpRight className="h-2.5 w-2.5" strokeWidth={2.5} />
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Live Price + Spread Pill */}
                  <div className="flex flex-wrap items-center gap-2 tabular-nums">
                    <span className="text-base font-bold text-[#F8FAFC]">
                      {formatPrice(market.priceUsd)}
                    </span>
                    {market.priceChange24h !== null && (
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          market.priceChange24h >= 0
                            ? "bg-[#22C55E]/15 text-[#22C55E]"
                            : "bg-[#F43F5E]/15 text-[#F43F5E]"
                        }`}
                      >
                        {formatPct(market.priceChange24h)}
                      </span>
                    )}
                    <span className="inline-flex whitespace-nowrap rounded-full bg-[#6366F1]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#A5B4FC]">
                      {market.spread.spreadBps} bps spread
                    </span>
                  </div>
                </div>

                {/* Live Token Market Profile Strip */}
                <div className="mt-2.5 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-5">
                  <div className="rounded-xl bg-[#14182D] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold text-[#8B93A7]">
                      {market.marketCapUsd ? "Market Cap" : "FDV"}
                    </div>
                    <div className="text-xs font-bold text-[#F8FAFC]">
                      {formatUsd(market.marketCapUsd ?? market.fdvUsd)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#14182D] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold text-[#8B93A7]">DEX Liquidity</div>
                    <div className="text-xs font-bold text-[#F8FAFC]">
                      {formatUsd(market.spread.totalLiquidityUsd)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#14182D] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold text-[#8B93A7]">24h Volume</div>
                    <div className="text-xs font-bold text-[#F8FAFC]">
                      {formatUsd(market.spread.totalVolume24hUsd)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#14182D] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold text-[#8B93A7]">Vol / Liq</div>
                    <div className="text-xs font-bold text-[#38BDF8]">
                      {market.spread.turnoverRatio.toFixed(2)}x
                    </div>
                  </div>
                  <div className="col-span-2 rounded-xl bg-[#14182D] px-2.5 py-1.5 sm:col-span-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-[#8B93A7]">
                      <span>24h Buy</span>
                      <span className="text-[#F8FAFC]">
                        {Math.round(market.pools[0]?.buyPressurePct ?? 50)}%
                      </span>
                    </div>
                    <div className="mt-1 flex h-1.5 w-full overflow-hidden rounded-full bg-[#F43F5E]/40">
                      <div
                        className="h-full bg-[#22C55E]"
                        style={{ width: `${Math.round(market.pools[0]?.buyPressurePct ?? 50)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* TradingView Pro Candlestick Terminal (+ Optional 2x Split DEX Comparison) */}
              <div className="relative">
                {marketLoading && (
                  <div className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-xl bg-[#14182D] px-2 py-1 text-[10px] font-bold text-[#A5B4FC]">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Syncing
                  </div>
                )}
                <div className={splitMode ? "grid grid-cols-1 gap-3 lg:grid-cols-2" : ""}>
                  <OhlcvChart
                    poolAddress={selectedPool?.poolAddress ?? market.primaryPoolAddress}
                    poolLabel={
                      selectedPool
                        ? `${selectedPool.dex} · ${selectedPool.pairName}`
                        : "Primary Pool"
                    }
                    initialCandles={poolCandles}
                    symbol={market.symbol}
                    splitActive={splitMode}
                    onToggleSplit={() => setSplitMode((v) => !v)}
                    compactMode={splitMode}
                  />

                  {splitMode && comparePool && (
                    <OhlcvChart
                      poolAddress={comparePool.poolAddress}
                      poolLabel={`${comparePool.dex} · ${comparePool.pairName} (Compare)`}
                      initialCandles={compareCandles.length > 0 ? compareCandles : poolCandles}
                      symbol={market.symbol}
                      onCloseSplit={() => setSplitMode(false)}
                      compactMode
                    />
                  )}
                </div>
              </div>

              {/* Bottom Tabbed Intelligence Deck (Venues / Arb / Backtest / LP Planner / Order Flow) */}
              <div className="space-y-2.5">
                <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-[#0D1020] p-1">
                  <button
                    type="button"
                    onClick={() => setBottomTab("venues")}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                      bottomTab === "venues"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-white"
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Venues ({market.spread.totalPoolsFound})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBottomTab("arb")}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                      bottomTab === "arb"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-white"
                    }`}
                  >
                    <Calculator className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Arb
                  </button>
                  <button
                    type="button"
                    onClick={() => setBottomTab("backtest")}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                      bottomTab === "backtest"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-white"
                    }`}
                  >
                    <FlaskConical className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Backtest
                  </button>
                  <button
                    type="button"
                    onClick={() => setBottomTab("lp")}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                      bottomTab === "lp"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-white"
                    }`}
                  >
                    <Droplets className="h-3.5 w-3.5" strokeWidth={2.5} />
                    LP Planner
                  </button>
                  <button
                    type="button"
                    onClick={() => setBottomTab("flow")}
                    className={`inline-flex h-7 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 text-xs font-bold transition ${
                      bottomTab === "flow"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-white"
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Flow ({market.trades.length}
                    {whaleCount > 0 ? ` · ${whaleCount}W` : ""})
                  </button>
                </div>

                {bottomTab === "venues" && (
                  <CrossDexSpreadMatrix
                    pools={market.pools}
                    spread={market.spread}
                    selectedPoolAddress={selectedPool?.poolAddress ?? market.primaryPoolAddress}
                    onSelectPool={handleSelectPoolFromMatrix}
                  />
                )}

                {bottomTab === "arb" && <ArbitrageCalculator token={market} />}

                {bottomTab === "backtest" && (
                  <StrategyBacktester candles={poolCandles} symbol={market.symbol} />
                )}

                {bottomTab === "lp" && (
                  <LpYieldPlanner
                    pool={selectedPool ?? market.pools[0] ?? null}
                    symbol={market.symbol}
                  />
                )}

                {bottomTab === "flow" && <LiveTradeTape trades={market.trades} />}
              </div>
            </>
          ) : null}
        </div>

        {/* RIGHT PANE (xl:col-span-3): Two-Way Execution Desk + Live Jupiter Slippage Curve */}
        <aside
          className={`min-w-0 space-y-3 self-start xl:col-span-3 xl:block ${
            mobilePane === "trade" ? "block" : "hidden"
          }`}
        >
          {market ? (
            <>
              <TradeExecutionDesk token={market} />
              <SlippageCurveCard points={market.slippageCurve} symbol={market.symbol} />
            </>
          ) : (
            <div className="space-y-3">
              <div className="h-80 animate-pulse rounded-2xl bg-[#0D1020]" />
              <div className="h-56 animate-pulse rounded-2xl bg-[#0D1020]" />
            </div>
          )}
        </aside>
      </main>

      {/* Live Spread Alert Toast */}
      {alertBanner && alertBps > 0 && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-2xl bg-[#14182D] px-3.5 py-2.5 shadow-2xl">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#22C55E]" />
          <div className="text-xs tabular-nums">
            <div className="font-bold text-[#F8FAFC]">
              {alertBanner.symbol} Spread Alert ·{" "}
              <span className="text-[#A5B4FC]">{alertBanner.spreadBps} bps</span>
            </div>
            <div className="text-[11px] font-medium text-[#8B93A7]">
              {alertBanner.bestBuyDex} → {alertBanner.bestSellDex} (+${alertBanner.estArbPer10kUsd.toFixed(0)} / $10K)
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const target = alertBanner.address;
              setAlertBanner(null);
              openMarket(target);
            }}
            className="h-7 rounded-xl bg-[#6366F1] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#5558E6]"
          >
            Trade
          </button>
          <button
            type="button"
            onClick={() => setAlertBanner(null)}
            className="text-[#8B93A7] hover:text-white"
            aria-label="Dismiss spread alert"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        </div>
      )}

      {/* Clean Minimal Footer with Required CoinGecko Attribution */}
      <footer className="mt-auto py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3">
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
