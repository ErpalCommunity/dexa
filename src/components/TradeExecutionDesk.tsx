"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Layers2,
  Loader2,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  Zap,
} from "lucide-react";
import { useDexaWallet } from "@/components/SolanaProvider";
import { TokenMarketTerminalData, TradeQuoteResult } from "@/lib/types";
import { formatUsd } from "@/lib/format";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const SOL_ICON =
  "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989";
const USDC_ICON =
  "https://coin-images.coingecko.com/coins/images/6319/large/usdc.png?1696506694";
const SLIPPAGE_OPTIONS = [
  { label: "0.3%", bps: 30 },
  { label: "0.5%", bps: 50 },
  { label: "1.0%", bps: 100 },
];

function AssetPill({ symbol, iconUrl }: { symbol: string; iconUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0D1020] py-1 pl-1.5 pr-2.5 text-xs font-bold text-[#F8FAFC]">
      {iconUrl && !failed ? (
        <img
          src={iconUrl}
          alt={symbol}
          width={18}
          height={18}
          onError={() => setFailed(true)}
          className="h-[18px] w-[18px] shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#1C223D] text-[9px] font-bold text-[#A5B4FC]">
          {symbol.slice(0, 2).toUpperCase()}
        </span>
      )}
      <span>{symbol}</span>
    </span>
  );
}

interface Props {
  token: TokenMarketTerminalData;
}

export function TradeExecutionDesk({ token }: Props) {
  const { connected, address, connect, signAndSendSwap } = useDexaWallet();

  const isTargetSol = token.address === SOL_MINT;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [execMode, setExecMode] = useState<"market" | "split">("market");
  const [clips, setClips] = useState<number>(3);
  const [completedClips, setCompletedClips] = useState<number>(0);

  const [amountStr, setAmountStr] = useState<string>(isTargetSol ? "50" : "0.5");
  const [slippageBps, setSlippageBps] = useState<number>(50);

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<number | null>(null);

  const [quote, setQuote] = useState<TradeQuoteResult | null>(null);
  const [clipQuote, setClipQuote] = useState<TradeQuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [executing, setExecuting] = useState(false);
  const [txSig, setTxSig] = useState<string | null>(null);
  const [execError, setExecError] = useState<string | null>(null);

  useEffect(() => {
    setSide("buy");
    setAmountStr(token.address === SOL_MINT ? "50" : "0.5");
    setCompletedClips(0);
    setTxSig(null);
    setExecError(null);
  }, [token.address]);

  useEffect(() => {
    setCompletedClips(0);
  }, [execMode, clips, side, amountStr]);

  useEffect(() => {
    if (!connected || !address) {
      setSolBalance(null);
      setTokenBalance(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/balance/${encodeURIComponent(address)}?mint=${encodeURIComponent(token.address)}`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { sol: number; tokenBalance: number | null };
        if (!cancelled) {
          setSolBalance(data.sol);
          setTokenBalance(data.tokenBalance);
        }
      } catch {
        // ignore balance error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connected, address, token.address, txSig]);

  useEffect(() => {
    const parsed = Number(amountStr);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQuote(null);
      setClipQuote(null);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const fetchQ = async (amt: number) => {
          const params = new URLSearchParams({
            side,
            tokenMint: token.address,
            decimals: String(token.decimals || 6),
            amount: String(amt),
            slippageBps: String(slippageBps),
          });
          const r = await fetch(`/api/trade/quote?${params.toString()}`);
          const d = await r.json();
          if (!r.ok) return { ok: false as const, error: d.error as string };
          return { ok: true as const, data: d as TradeQuoteResult };
        };

        if (execMode === "split") {
          const [fullRes, perClipRes] = await Promise.all([
            fetchQ(parsed),
            fetchQ(Number((parsed / clips).toFixed(6))),
          ]);
          if (cancelled) return;
          if (!perClipRes.ok) {
            setQuote(null);
            setClipQuote(null);
            setQuoteError(perClipRes.error || "No split route available.");
          } else {
            setQuote(fullRes.ok ? fullRes.data : null);
            setClipQuote(perClipRes.data);
          }
        } else {
          const fullRes = await fetchQ(parsed);
          if (cancelled) return;
          if (!fullRes.ok) {
            setQuote(null);
            setClipQuote(null);
            setQuoteError(fullRes.error || "No route available for this size.");
          } else {
            setQuote(fullRes.data);
            setClipQuote(null);
          }
        }
      } catch {
        if (!cancelled) {
          setQuote(null);
          setClipQuote(null);
          setQuoteError("Could not reach Jupiter routing engine.");
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [side, amountStr, slippageBps, execMode, clips, token.address, token.decimals]);

  const paySymbol = side === "buy" ? (isTargetSol ? "USDC" : "SOL") : token.symbol;
  const payIcon = side === "buy" ? (isTargetSol ? USDC_ICON : SOL_ICON) : token.imageUrl;
  const receiveSymbol = side === "buy" ? token.symbol : isTargetSol ? "USDC" : "SOL";
  const receiveIcon = side === "buy" ? token.imageUrl : isTargetSol ? USDC_ICON : SOL_ICON;
  const activeQuote = execMode === "split" ? clipQuote : quote;

  const availableBalance =
    side === "buy"
      ? isTargetSol
        ? null
        : solBalance
      : isTargetSol
      ? solBalance
      : tokenBalance;

  const estimatedPayUsd = (() => {
    const amt = Number(amountStr);
    if (!Number.isFinite(amt) || amt <= 0) return null;
    if (side === "buy") {
      return isTargetSol ? amt : amt * token.solUsd;
    }
    return amt * token.priceUsd;
  })();

  const impactSavedPct =
    execMode === "split" && quote && clipQuote
      ? Math.max(0, quote.priceImpactPct - clipQuote.priceImpactPct)
      : 0;
  const estSavedUsd =
    estimatedPayUsd !== null ? (estimatedPayUsd * impactSavedPct) / 100 : 0;

  async function handleExecuteSwap() {
    if (!connected || !address) {
      connect();
      return;
    }
    if (!activeQuote?.rawQuote) return;

    setExecuting(true);
    setExecError(null);
    setTxSig(null);

    try {
      const swapRes = await fetch("/api/trade/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteResponse: activeQuote.rawQuote,
          userPublicKey: address,
        }),
      });
      const swapData = (await swapRes.json()) as { swapTransaction?: string; error?: string };
      if (!swapRes.ok || !swapData.swapTransaction) {
        throw new Error(swapData.error || "Failed to build swap transaction.");
      }

      const rawBytes = Uint8Array.from(atob(swapData.swapTransaction), (c) => c.charCodeAt(0));
      const signature = await signAndSendSwap(rawBytes);
      setTxSig(signature);
      if (execMode === "split") {
        setCompletedClips((c) => Math.min(clips, c + 1));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Transaction cancelled or failed.";
      setExecError(msg);
    } finally {
      setExecuting(false);
    }
  }

  const clipAmount = (() => {
    const parsed = Number(amountStr);
    return Number.isFinite(parsed) && parsed > 0 ? Number((parsed / clips).toFixed(4)) : 0;
  })();

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Zap className="h-4 w-4 shrink-0 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="whitespace-nowrap text-xs font-bold tracking-tight text-[#F8FAFC]">
            Execution Desk
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 rounded-2xl bg-[#060710] p-1">
          <SlidersHorizontal className="ml-1 mr-0.5 h-3 w-3 text-[#8B93A7]" strokeWidth={2.5} />
          {SLIPPAGE_OPTIONS.map((opt) => (
            <button
              key={opt.bps}
              type="button"
              onClick={() => setSlippageBps(opt.bps)}
              className={`h-6 rounded-xl px-1.5 text-[10px] font-bold tabular-nums transition ${
                slippageBps === opt.bps
                  ? "bg-[#14182D] text-[#F8FAFC]"
                  : "text-[#8B93A7] hover:text-[#F8FAFC]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Buy / Sell Segmented Toggle */}
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-[#060710] p-1">
        <button
          type="button"
          onClick={() => {
            setSide("buy");
            setAmountStr(isTargetSol ? "50" : execMode === "split" ? "10" : "0.5");
            setTxSig(null);
            setExecError(null);
          }}
          className={`h-8 rounded-xl text-xs font-bold transition ${
            side === "buy"
              ? "bg-[#22C55E] text-[#060710]"
              : "text-[#8B93A7] hover:bg-[#14182D] hover:text-[#F8FAFC]"
          }`}
        >
          Buy {token.symbol}
        </button>
        <button
          type="button"
          onClick={() => {
            setSide("sell");
            setAmountStr(
              tokenBalance && tokenBalance > 0
                ? String(Number((tokenBalance * 0.5).toFixed(4)))
                : "100"
            );
            setTxSig(null);
            setExecError(null);
          }}
          className={`h-8 rounded-xl text-xs font-bold transition ${
            side === "sell"
              ? "bg-[#F43F5E] text-white"
              : "text-[#8B93A7] hover:bg-[#14182D] hover:text-[#F8FAFC]"
          }`}
        >
          Sell {token.symbol}
        </button>
      </div>

      {/* Execution Mode: Market vs Smart Split (TWAP Clips) */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-[#060710] p-1">
          <button
            type="button"
            onClick={() => setExecMode("market")}
            className={`h-6 rounded-xl text-[11px] font-bold transition ${
              execMode === "market"
                ? "bg-[#1C223D] text-[#F8FAFC]"
                : "text-[#8B93A7] hover:text-white"
            }`}
          >
            Market
          </button>
          <button
            type="button"
            onClick={() => {
              setExecMode("split");
              if (side === "buy" && !isTargetSol && Number(amountStr) < 2) {
                setAmountStr("10");
              }
            }}
            className={`inline-flex h-6 items-center justify-center gap-1 rounded-xl text-[11px] font-bold transition ${
              execMode === "split"
                ? "bg-[#6366F1] text-white"
                : "text-[#8B93A7] hover:text-white"
            }`}
          >
            <Layers2 className="h-3 w-3" strokeWidth={2.5} />
            Smart Split
          </button>
        </div>

        {execMode === "split" && (
          <div className="flex items-center gap-1 rounded-2xl bg-[#060710] p-1">
            {[3, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setClips(n)}
                className={`h-6 rounded-xl px-2 text-[10px] font-bold tabular-nums transition ${
                  clips === n
                    ? "bg-[#1C223D] text-[#A5B4FC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                {n}×
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Input Amount Box */}
      <div className="mt-2.5 rounded-2xl bg-[#14182D] p-3">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#8B93A7]">
          <span>
            {execMode === "split" ? `Total Order (${paySymbol})` : `You Pay (${paySymbol})`}
          </span>
          {availableBalance !== null && (
            <button
              type="button"
              onClick={() => {
                const safeMax =
                  paySymbol === "SOL"
                    ? Math.max(0, availableBalance - 0.01)
                    : availableBalance;
                setAmountStr(String(Number(safeMax.toFixed(4))));
              }}
              className="tabular-nums text-[#818CF8] transition hover:text-white"
            >
              Bal: {availableBalance.toLocaleString("en-US", { maximumFractionDigits: 4 })} · Max
            </button>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <input
            type="number"
            min="0"
            step="any"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="0.00"
            className="w-full bg-transparent text-xl font-bold tabular-nums text-[#F8FAFC] outline-none placeholder:text-[#4B5563]"
          />
          <AssetPill symbol={paySymbol} iconUrl={payIcon} />
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tabular-nums text-[#8B93A7]">
            {estimatedPayUsd !== null ? `≈ ${formatUsd(estimatedPayUsd)}` : "—"}
          </span>

          <div className="flex items-center gap-1">
            {side === "buy" ? (
              (isTargetSol
                ? ["25", "100", "250", "500"]
                : execMode === "split"
                ? ["5", "10", "25", "50"]
                : ["0.1", "0.5", "1", "5"]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountStr(preset)}
                  className="rounded-full bg-[#0D1020] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#CBD5E1] transition hover:bg-[#1C223D] hover:text-white"
                >
                  {preset}
                </button>
              ))
            ) : (
              [0.25, 0.5, 1].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    if (availableBalance && availableBalance > 0) {
                      const val =
                        paySymbol === "SOL" && pct === 1
                          ? Math.max(0, availableBalance - 0.01)
                          : availableBalance * pct;
                      setAmountStr(String(Number(val.toFixed(4))));
                    }
                  }}
                  className="rounded-full bg-[#0D1020] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#CBD5E1] transition hover:bg-[#1C223D] hover:text-white"
                >
                  {pct * 100}%
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Live Output Quote / Smart Split Comparison Box */}
      <div className="mt-2 rounded-2xl bg-[#14182D] p-3">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#8B93A7]">
          <span>
            {execMode === "split"
              ? `Per Clip (${clipAmount} ${paySymbol} × ${clips})`
              : `Estimated Receive (${receiveSymbol})`}
          </span>
          {quoteLoading && (
            <span className="inline-flex items-center gap-1 text-[#818CF8]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Quoting
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="text-xl font-bold tabular-nums text-[#F8FAFC]">
            {activeQuote ? activeQuote.outAmountFormatted : "—"}
          </span>
          <AssetPill symbol={receiveSymbol} iconUrl={receiveIcon} />
        </div>

        {activeQuote && (
          <div className="mt-2.5 space-y-1.5 pt-2 text-[11px] font-bold">
            <div className="flex items-center justify-between text-[#8B93A7]">
              <span className="inline-flex items-center gap-1">
                <Route className="h-3 w-3 text-[#818CF8]" strokeWidth={2.5} />
                Smart Route
              </span>
              <span className="max-w-[165px] truncate text-[#CBD5E1]">
                {activeQuote.routeHops.join(" → ")}
              </span>
            </div>

            {execMode === "split" && quote ? (
              <>
                <div className="flex items-center justify-between text-[#8B93A7]">
                  <span>Single vs Split Impact</span>
                  <span className="tabular-nums text-[#22C55E]">
                    {quote.priceImpactPct.toFixed(2)}% → {activeQuote.priceImpactPct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#8B93A7]">
                  <span>Slippage Saved</span>
                  <span className="tabular-nums text-[#A5B4FC]">
                    {impactSavedPct > 0.005
                      ? `~${formatUsd(estSavedUsd)} (${Math.round(impactSavedPct * 100)} bps)`
                      : "Deep book (<1 bps)"}
                  </span>
                </div>
                {/* Clip Execution Progress Bar */}
                <div className="pt-1">
                  <div className="flex items-center justify-between text-[10px] text-[#8B93A7]">
                    <span>Clip Progress</span>
                    <span className="tabular-nums text-[#F8FAFC]">
                      {completedClips} / {clips} executed
                    </span>
                  </div>
                  <div className="mt-1 flex gap-1">
                    {Array.from({ length: clips }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-1.5 flex-1 rounded-full ${
                          idx < completedClips ? "bg-[#22C55E]" : "bg-[#0D1020]"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between text-[#8B93A7]">
                <span>Price Impact</span>
                <span
                  className={`tabular-nums ${
                    activeQuote.priceImpactPct <= 0.5
                      ? "text-[#22C55E]"
                      : activeQuote.priceImpactPct <= 2
                      ? "text-[#F59E0B]"
                      : "text-[#F43F5E]"
                  }`}
                >
                  {activeQuote.priceImpactPct < 0.01
                    ? "<0.01%"
                    : `${activeQuote.priceImpactPct.toFixed(2)}%`}
                </span>
              </div>
            )}
          </div>
        )}

        {quoteError && (
          <p className="mt-2 text-[11px] font-bold text-[#F43F5E]">{quoteError}</p>
        )}
      </div>

      {/* Pre-Trade MEV & Execution Risk Guard */}
      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#14182D] px-3 py-2 text-[10px] font-bold">
        <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={2.5} />
          MEV &amp; PQ Guard
        </span>
        <span className="tabular-nums text-[#8B93A7]">
          {activeQuote && activeQuote.priceImpactPct > 1.2 ? (
            <span className="text-[#F59E0B]">Elevated MEV · Use Split</span>
          ) : (
            <span className="text-[#22C55E]">Low MEV · Dynamic Priority</span>
          )}
        </span>
      </div>

      {/* Primary Action Button */}
      <button
        type="button"
        disabled={connected && (executing || quoteLoading || !activeQuote)}
        onClick={handleExecuteSwap}
        className={`mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-2xl text-xs font-bold tracking-tight transition disabled:opacity-45 ${
          !connected
            ? "bg-[#6366F1] text-white hover:bg-[#5558E6]"
            : side === "buy"
            ? "bg-[#22C55E] text-[#060710] hover:bg-[#16A34A]"
            : "bg-[#F43F5E] text-white hover:bg-[#E11D48]"
        }`}
      >
        {!connected ? (
          <>
            <Wallet className="h-4 w-4" strokeWidth={2.5} />
            Connect Wallet to Trade
          </>
        ) : executing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.5} />
            Awaiting Wallet Signature…
          </>
        ) : execMode === "split" ? (
          <>
            <span>
              Execute Clip {Math.min(clips, completedClips + 1)}/{clips} ({clipAmount} {paySymbol})
            </span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
          </>
        ) : (
          <>
            <span>
              {side === "buy" ? `Buy ${token.symbol}` : `Sell ${token.symbol}`} via Jupiter
            </span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.5} />
          </>
        )}
      </button>

      {execError && (
        <div className="mt-2.5 rounded-xl bg-[#F43F5E]/15 px-3 py-2 text-[11px] font-bold text-[#FDA4AF]">
          {execError}
        </div>
      )}

      {txSig && (
        <a
          href={`https://solscan.io/tx/${txSig}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#22C55E]/15 px-3 py-2 text-[11px] font-bold text-[#86EFAC] transition hover:bg-[#22C55E]/25"
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.5} />
            Swap submitted on Solana Mainnet
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
        </a>
      )}
    </section>
  );
}
