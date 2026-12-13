"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Check,
  Copy,
  Flame,
  Loader2,
  Radar,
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
import {
  DexPoolQuote,
  OhlcvCandle,
  RadarPoolOpportunity,
  SearchTokenItem,
  TokenMarketTerminalData,
} from "@/lib/types";
import { formatPct, formatPrice, formatShortAddr, formatUsd } from "@/lib/format";

const SOL_ICON =
  "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989";

const QUICK_MARKETS = [
  {
    symbol: "JUP",
    name: "Jupiter",
    address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    logo: "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
  },
  {
    symbol: "BONK",
    name: "Bonk",
    address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    logo: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
  },
  {
    symbol: "WIF",
    name: "dogwifhat",
    address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    logo: "https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428",
  },
  {
    symbol: "PYTH",
    name: "Pyth Network",
    address: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    logo: "https://coin-images.coingecko.com/coins/images/31924/large/pyth.png?1701245725",
  },
  {
    symbol: "SOL",
    name: "Wrapped SOL",
    address: "So11111111111111111111111111111111111111112",
    logo: SOL_ICON,
  },
];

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
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#1D2133] text-[10px] font-bold text-[#A5B4FC]"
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
      className="shrink-0 rounded-full bg-[#161926] object-cover"
    />
  );
}

export function DexaTerminal() {
  const [mode, setMode] = useState<"radar" | "terminal">("radar");
  const [radarTab, setRadarTab] = useState<"trending" | "new">("trending");

  const [solUsd, setSolUsd] = useState<number | null>(null);
  const [trendingPools, setTrendingPools] = useState<RadarPoolOpportunity[]>([]);
  const [newPools, setNewPools] = useState<RadarPoolOpportunity[]>([]);
  const [radarLoading, setRadarLoading] = useState(true);

  const [market, setMarket] = useState<TokenMarketTerminalData | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [selectedPool, setSelectedPool] = useState<DexPoolQuote | null>(null);
  const [poolCandles, setPoolCandles] = useState<OhlcvCandle[]>([]);

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchTokenItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);

  const loadRadar = useCallback(async () => {
    setRadarLoading(true);
    try {
      const res = await fetch("/api/radar");
      if (res.ok) {
        const data = (await res.json()) as {
          trending?: RadarPoolOpportunity[];
          newPools?: RadarPoolOpportunity[];
          solUsd?: number;
        };
        setTrendingPools(data.trending ?? []);
        setNewPools(data.newPools ?? []);
        if (typeof data.solUsd === "number" && data.solUsd > 0) {
          setSolUsd(data.solUsd);
        }
      }
    } finally {
      setRadarLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRadar();
  }, [loadRadar]);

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

  // Debounced live CoinGecko search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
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
          setSearchResults(data.results ?? []);
          setSearchOpen(true);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const openMarket = useCallback(async (address: string) => {
    const clean = address.trim();
    if (!clean) return;
    setMode("terminal");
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
      if (typed.solUsd > 0) setSolUsd(typed.solUsd);
    } catch {
      setMarketError("Network error while loading Solana market telemetry.");
    } finally {
      setMarketLoading(false);
    }
  }, []);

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
      // keep existing candles if pool switch fails
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    // Direct Solana base58 mint check
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
      openMarket(trimmed);
      return;
    }
    if (searchResults.length > 0) {
      openMarket(searchResults[0].address);
    }
  }

  function handleCopyAddress(addr: string) {
    navigator.clipboard?.writeText(addr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  const activeRadarList = radarTab === "trending" ? trendingPools : newPools;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Symmetric 3-Zone Header */}
      <header className="sticky top-0 z-30 bg-[#07080D]/85 backdrop-blur-md">
        <div className="mx-auto grid h-14 max-w-6xl grid-cols-2 items-center gap-3 px-4 sm:grid-cols-3">
          {/* Left: Brand Mark */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setMode("radar")}
              className="inline-flex items-center gap-2 text-left transition hover:opacity-90"
            >
              <DexaLogo size={24} />
              <span className="text-base font-bold tracking-tight text-[#F8FAFC]">dexa</span>
            </button>
          </div>

          {/* Center: Mode Switcher (h-8 exact symmetry) */}
          <div className="hidden justify-center sm:flex">
            <div className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F111A] p-1">
              <button
                type="button"
                onClick={() => setMode("radar")}
                className={`inline-flex h-6 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition ${
                  mode === "radar"
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-[#F8FAFC]"
                }`}
              >
                <Radar className="h-3.5 w-3.5" strokeWidth={2.5} />
                Market Radar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (market) {
                    setMode("terminal");
                  } else {
                    openMarket(QUICK_MARKETS[0].address);
                  }
                }}
                className={`inline-flex h-6 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition ${
                  mode === "terminal"
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-[#F8FAFC]"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" strokeWidth={2.5} />
                Terminal
              </button>
            </div>
          </div>

          {/* Right: Live SOL Price + Connect Wallet (both h-8) */}
          <div className="flex items-center justify-end gap-2">
            {solUsd !== null && (
              <button
                type="button"
                onClick={() => openMarket(QUICK_MARKETS[4].address)}
                className="hidden h-8 items-center gap-1.5 rounded-lg bg-[#0F111A] px-2.5 text-xs font-bold tabular-nums text-[#CBD5E1] transition hover:bg-[#161926] hover:text-white md:inline-flex"
                title="Live SOL spot price via CoinGecko"
              >
                <img
                  src={SOL_ICON}
                  alt="SOL"
                  width={15}
                  height={15}
                  className="h-3.5 w-3.5 rounded-full object-cover"
                />
                <span>${solUsd.toFixed(2)}</span>
              </button>
            )}
            <ConnectWalletButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-10 pt-4">
        {/* Command Search + Quick Market Chips */}
        <div className="mx-auto w-full max-w-3xl">
          {mode === "radar" && (
            <div className="mb-5 text-center">
              <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
                Trade Solana spreads with live execution depth.
              </h1>
              <p className="mt-1.5 text-xs font-medium text-[#8B93A7] sm:text-sm">
                Compare Raydium, Orca, Meteora &amp; PumpSwap prices, simulate Jupiter slippage curves, and execute two-way swaps.
              </p>
            </div>
          )}

          <div ref={searchRef} className="relative">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8B93A7]"
                strokeWidth={2.5}
              />
              <input
                type="text"
                value={query}
                onFocus={() => {
                  if (searchResults.length > 0) setSearchOpen(true);
                }}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any Solana token or paste mint address (e.g. JUP, BONK, WIF)..."
                className="h-11 w-full rounded-lg bg-[#0F111A] pl-10 pr-24 text-sm font-bold text-[#F8FAFC] outline-none transition placeholder:font-medium placeholder:text-[#64748B] focus:bg-[#141724]"
              />
              <div className="absolute right-2 flex items-center gap-1">
                {searchLoading && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#818CF8]" strokeWidth={2.5} />
                )}
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSearchResults([]);
                      setSearchOpen(false);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex h-7 items-center rounded-md bg-[#6366F1] px-2.5 text-xs font-bold text-white transition hover:bg-[#5558E6]"
                >
                  Open
                </button>
              </div>
            </form>

            {/* Live Search Dropdown */}
            {searchOpen && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-12 z-40 max-h-80 overflow-y-auto rounded-lg bg-[#0F111A] p-1.5 shadow-2xl">
                {searchResults.map((item) => (
                  <button
                    key={item.address}
                    type="button"
                    onClick={() => {
                      setQuery("");
                      openMarket(item.address);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition hover:bg-[#161926]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <TokenAvatar src={item.imageUrl} symbol={item.symbol} size={26} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-[#F8FAFC]">
                            {item.symbol}
                          </span>
                          <span className="truncate text-[11px] font-medium text-[#8B93A7]">
                            {item.name}
                          </span>
                        </div>
                        <div className="text-[10px] font-bold text-[#64748B]">
                          {item.dex} · Liq {formatUsd(item.liquidityUsd)} · Vol {formatUsd(item.volume24hUsd)}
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

          {/* 1-Click Quick Token Chips with Official CoinGecko Logos */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            {QUICK_MARKETS.map((tk) => {
              const isActive = mode === "terminal" && market?.address === tk.address;
              return (
                <button
                  key={tk.address}
                  type="button"
                  onClick={() => openMarket(tk.address)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition ${
                    isActive
                      ? "bg-[#6366F1] text-white"
                      : "bg-[#0F111A] text-[#CBD5E1] hover:bg-[#161926] hover:text-white"
                  }`}
                >
                  <img
                    src={tk.logo}
                    alt={tk.symbol}
                    width={16}
                    height={16}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                  <span>{tk.symbol}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile Mode Switcher */}
        <div className="mt-3 flex justify-center sm:hidden">
          <div className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0F111A] p-1">
            <button
              type="button"
              onClick={() => setMode("radar")}
              className={`inline-flex h-6 items-center gap-1.5 rounded-md px-3 text-xs font-bold ${
                mode === "radar" ? "bg-[#1D2133] text-white" : "text-[#8B93A7]"
              }`}
            >
              <Radar className="h-3.5 w-3.5" strokeWidth={2.5} />
              Radar
            </button>
            <button
              type="button"
              onClick={() => (market ? setMode("terminal") : openMarket(QUICK_MARKETS[0].address))}
              className={`inline-flex h-6 items-center gap-1.5 rounded-md px-3 text-xs font-bold ${
                mode === "terminal" ? "bg-[#1D2133] text-white" : "text-[#8B93A7]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" strokeWidth={2.5} />
              Terminal
            </button>
          </div>
        </div>

        {/* VIEW 1: LIVE SOLANA MARKET RADAR */}
        {mode === "radar" && (
          <section className="mt-6 rounded-lg bg-[#0F111A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#07080D] p-1">
                  <button
                    type="button"
                    onClick={() => setRadarTab("trending")}
                    className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-xs font-bold transition ${
                      radarTab === "trending"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-[#F8FAFC]"
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" strokeWidth={2.5} />
                    Trending Pools
                  </button>
                  <button
                    type="button"
                    onClick={() => setRadarTab("new")}
                    className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-xs font-bold transition ${
                      radarTab === "new"
                        ? "bg-[#6366F1] text-white"
                        : "text-[#8B93A7] hover:text-[#F8FAFC]"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={2.5} />
                    New Launches
                  </button>
                </div>

                <button
                  type="button"
                  onClick={loadRadar}
                  disabled={radarLoading}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#161926] text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
                  title="Refresh live radar"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin text-[#818CF8]" : ""}`}
                    strokeWidth={2.5}
                  />
                </button>
              </div>

              <CoinGeckoBadge />
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-bold text-[#8B93A7]">
                    <th className="pb-2 pl-2">Market / Venue</th>
                    <th className="pb-2 text-right">Price</th>
                    <th className="pb-2 text-right">24h</th>
                    <th className="pb-2 text-right">Liquidity</th>
                    <th className="pb-2 text-right">24h Volume</th>
                    <th className="pb-2 text-right">Vol / Liq</th>
                    <th className="pb-2 pr-2 text-right">Buy Flow</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {radarLoading && activeRadarList.length === 0 ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={7} className="py-2">
                          <div className="h-10 w-full animate-pulse rounded-md bg-[#161926]" />
                        </td>
                      </tr>
                    ))
                  ) : activeRadarList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center font-bold text-[#8B93A7]">
                        No live pools available right now — try clicking JUP, BONK, or WIF above.
                      </td>
                    </tr>
                  ) : (
                    activeRadarList.map((row) => (
                      <tr
                        key={row.poolAddress}
                        onClick={() => openMarket(row.address)}
                        className="cursor-pointer transition hover:bg-[#161926]"
                      >
                        <td className="rounded-l-md py-2.5 pl-2 pr-3">
                          <div className="flex items-center gap-2.5">
                            <TokenAvatar src={row.imageUrl} symbol={row.symbol} size={28} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-bold text-[#F8FAFC]">
                                  {row.symbol}
                                </span>
                                <span className="rounded bg-[#1D2133] px-1.5 py-0.5 text-[10px] font-bold text-[#A5B4FC]">
                                  {row.dex}
                                </span>
                              </div>
                              <div className="truncate text-[11px] font-medium text-[#8B93A7]">
                                {row.name}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 text-right font-bold text-[#F8FAFC]">
                          {formatPrice(row.priceUsd)}
                        </td>

                        <td className="py-2.5 text-right">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                              (row.priceChange24h ?? 0) >= 0
                                ? "bg-[#22C55E]/15 text-[#22C55E]"
                                : "bg-[#F43F5E]/15 text-[#F43F5E]"
                            }`}
                          >
                            {formatPct(row.priceChange24h)}
                          </span>
                        </td>

                        <td className="py-2.5 text-right font-bold text-[#CBD5E1]">
                          {formatUsd(row.liquidityUsd)}
                        </td>

                        <td className="py-2.5 text-right font-bold text-[#CBD5E1]">
                          {formatUsd(row.volume24hUsd)}
                        </td>

                        <td className="py-2.5 text-right font-bold text-[#818CF8]">
                          {row.turnoverRatio.toFixed(2)}x
                        </td>

                        <td className="rounded-r-md py-2.5 pl-3 pr-2 text-right">
                          <div className="ml-auto flex w-24 flex-col items-end gap-1">
                            <span className="whitespace-nowrap text-[11px] font-bold text-[#F8FAFC]">
                              {Math.round(row.buyPressurePct)}%
                            </span>
                            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#F43F5E]/40">
                              <div
                                className="h-full bg-[#22C55E]"
                                style={{ width: `${row.buyPressurePct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* VIEW 2: FULL CROSS-DEX TRADING TERMINAL */}
        {mode === "terminal" && (
          <div className="mt-5 space-y-3">
            {marketLoading && (
              <div className="flex h-72 flex-col items-center justify-center gap-2.5 rounded-lg bg-[#0F111A]">
                <Loader2 className="h-6 w-6 animate-spin text-[#818CF8]" strokeWidth={2.5} />
                <p className="text-xs font-bold text-[#8B93A7]">
                  Aggregating CoinGecko Onchain pools, OHLCV &amp; Jupiter depth curve…
                </p>
              </div>
            )}

            {!marketLoading && marketError && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg bg-[#0F111A] p-8 text-center">
                <p className="text-sm font-bold text-[#FDA4AF]">{marketError}</p>
                <button
                  type="button"
                  onClick={() => setMode("radar")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#161926] px-3 text-xs font-bold text-[#F8FAFC] hover:bg-[#1D2133]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2.5} />
                  Back to Market Radar
                </button>
              </div>
            )}

            {!marketLoading && market && (
              <>
                {/* Token Telemetry Header Strip */}
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-[#0F111A] p-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setMode("radar")}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#161926] text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
                      title="Back to Market Radar"
                    >
                      <ArrowLeft className="h-4 w-4" strokeWidth={2.5} />
                    </button>

                    <TokenAvatar src={market.imageUrl} symbol={market.symbol} size={38} />

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-lg font-bold tracking-tight text-[#F8FAFC]">
                          {market.name}
                        </h1>
                        <span className="rounded-md bg-[#161926] px-2 py-0.5 text-xs font-bold text-[#A5B4FC]">
                          {market.symbol}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyAddress(market.address)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#161926] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
                          title="Copy Solana mint address"
                        >
                          {formatShortAddr(market.address)}
                          {copied ? (
                            <Check className="h-3 w-3 text-[#22C55E]" strokeWidth={2.5} />
                          ) : (
                            <Copy className="h-3 w-3" strokeWidth={2.5} />
                          )}
                        </button>
                        <a
                          href={market.coingeckoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-[#161926] px-2 py-0.5 text-[11px] font-bold text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
                        >
                          CoinGecko
                          <ArrowUpRight className="h-3 w-3" strokeWidth={2.5} />
                        </a>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs tabular-nums">
                        <span className="text-xl font-bold text-[#F8FAFC]">
                          {formatPrice(market.priceUsd)}
                        </span>
                        {market.priceChange24h !== null && (
                          <span
                            className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-bold ${
                              market.priceChange24h >= 0
                                ? "bg-[#22C55E]/15 text-[#22C55E]"
                                : "bg-[#F43F5E]/15 text-[#F43F5E]"
                            }`}
                          >
                            {formatPct(market.priceChange24h)} (24h)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Symmetric Compact Metric Pills */}
                  <div className="grid w-full grid-cols-2 gap-2 tabular-nums sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                    <div className="flex flex-col items-end rounded-md bg-[#161926] px-3 py-1.5">
                      <span className="text-[10px] font-bold text-[#8B93A7]">DEX Liquidity</span>
                      <span className="inline-flex whitespace-nowrap text-xs font-bold text-[#F8FAFC]">
                        {formatUsd(market.spread.totalLiquidityUsd)}
                      </span>
                    </div>
                    <div className="flex flex-col items-end rounded-md bg-[#161926] px-3 py-1.5">
                      <span className="text-[10px] font-bold text-[#8B93A7]">24h Volume</span>
                      <span className="inline-flex whitespace-nowrap text-xs font-bold text-[#F8FAFC]">
                        {formatUsd(market.spread.totalVolume24hUsd)}
                      </span>
                    </div>
                    <div className="flex flex-col items-end rounded-md bg-[#161926] px-3 py-1.5">
                      <span className="text-[10px] font-bold text-[#8B93A7]">Cross-DEX Spread</span>
                      <span className="inline-flex whitespace-nowrap text-xs font-bold text-[#A5B4FC]">
                        {market.spread.spreadBps} bps
                      </span>
                    </div>
                    <div className="flex flex-col items-end rounded-md bg-[#161926] px-3 py-1.5">
                      <span className="text-[10px] font-bold text-[#8B93A7]">
                        {market.marketCapUsd ? "Market Cap" : "FDV"}
                      </span>
                      <span className="inline-flex whitespace-nowrap text-xs font-bold text-[#F8FAFC]">
                        {formatUsd(market.marketCapUsd ?? market.fdvUsd)}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Main 12-Column Trading Desk Layout */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                  {/* Left 8 Columns: Chart + Cross-DEX Spread Matrix + Order Flow */}
                  <div className="space-y-3 lg:col-span-8">
                    <OhlcvChart
                      poolAddress={selectedPool?.poolAddress ?? market.primaryPoolAddress}
                      poolLabel={
                        selectedPool
                          ? `${selectedPool.dex} · ${selectedPool.pairName}`
                          : "Primary Pool"
                      }
                      initialCandles={poolCandles}
                      symbol={market.symbol}
                    />

                    <CrossDexSpreadMatrix
                      pools={market.pools}
                      spread={market.spread}
                      selectedPoolAddress={selectedPool?.poolAddress ?? market.primaryPoolAddress}
                      onSelectPool={handleSelectPoolFromMatrix}
                    />

                    <LiveTradeTape trades={market.trades} />
                  </div>

                  {/* Right 4 Columns: Two-Way Execution Desk + Jupiter Slippage Curve */}
                  <div className="space-y-3 lg:col-span-4">
                    <TradeExecutionDesk token={market} />

                    <SlippageCurveCard points={market.slippageCurve} symbol={market.symbol} />

                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0F111A] px-3.5 py-2.5">
                      <span className="text-[11px] font-bold text-[#8B93A7]">Market Feed</span>
                      <CoinGeckoBadge compact />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* Clean Minimal Footer with Required CoinGecko Attribution */}
      <footer className="mt-auto py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#8B93A7]">
            <DexaLogo size={16} />
            <span className="text-[#F8FAFC]">dexa</span>
            <span>· Solana Cross-DEX Execution Terminal</span>
          </div>
          <CoinGeckoBadge />
        </div>
      </footer>
    </div>
  );
}
