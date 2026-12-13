"use client";

import { useState } from "react";
import { ArrowRight, Calculator } from "lucide-react";
import { TokenMarketTerminalData } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

const NOTIONAL_PRESETS = [1000, 5000, 10000, 25000];

export function ArbitrageCalculator({ token }: { token: TokenMarketTerminalData }) {
  const [notionalUsd, setNotionalUsd] = useState<number>(10000);

  const bestBuy = token.spread.bestBuyPool;
  const bestSell = token.spread.bestSellPool;
  const spreadPct = token.spread.spreadPct;
  const grossEdgeUsd = (notionalUsd * spreadPct) / 100;

  // Estimate round-trip slippage from the closest live Jupiter curve point
  const estSolSize = token.solUsd > 0 ? notionalUsd / token.solUsd : 10;
  const matchedPoint =
    token.slippageCurve.find((p) => p.sizeSol >= estSolSize) ??
    token.slippageCurve[token.slippageCurve.length - 1] ??
    null;
  const estSlippagePct = matchedPoint ? matchedPoint.priceImpactPct * 2 : 0.08;
  const estFeesAndSlippageUsd = (notionalUsd * (estSlippagePct + 0.08)) / 100;
  const netEdgeUsd = grossEdgeUsd - estFeesAndSlippageUsd;

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            Cross-DEX Arbitrage Simulator
          </h2>
        </div>

        <div className="flex items-center gap-1 rounded-2xl bg-[#060710] p-1">
          {NOTIONAL_PRESETS.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => setNotionalUsd(amt)}
              className={`h-6 rounded-xl px-2 text-[11px] font-bold tabular-nums transition ${
                notionalUsd === amt
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#14182D] hover:text-[#F8FAFC]"
              }`}
            >
              ${amt / 1000}K
            </button>
          ))}
        </div>
      </div>

      {bestBuy && bestSell ? (
        <div className="mt-3 space-y-2.5 tabular-nums">
          {/* Route Legs */}
          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-11">
            <div className="rounded-xl bg-[#14182D] p-3 sm:col-span-5">
              <div className="text-[10px] font-bold text-[#22C55E]">LEG 1 · BUY CHEAPEST</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xs font-bold text-[#F8FAFC]">{bestBuy.dex}</span>
                <span className="text-xs font-bold text-[#F8FAFC]">
                  {formatPrice(bestBuy.priceUsd)}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[#8B93A7]">
                {bestBuy.pairName} · Liq {formatUsd(bestBuy.liquidityUsd)}
              </div>
            </div>

            <div className="hidden justify-center sm:col-span-1 sm:flex">
              <ArrowRight className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
            </div>

            <div className="rounded-xl bg-[#14182D] p-3 sm:col-span-5">
              <div className="text-[10px] font-bold text-[#A5B4FC]">LEG 2 · SELL HIGHEST</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xs font-bold text-[#F8FAFC]">{bestSell.dex}</span>
                <span className="text-xs font-bold text-[#F8FAFC]">
                  {formatPrice(bestSell.priceUsd)}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[#8B93A7]">
                {bestSell.pairName} · Liq {formatUsd(bestSell.liquidityUsd)}
              </div>
            </div>
          </div>

          {/* PnL Breakdown */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#14182D] px-3 py-2">
              <div className="text-[10px] font-bold text-[#8B93A7]">Gross Spread Edge</div>
              <div className="mt-0.5 text-sm font-bold text-[#F8FAFC]">
                +{formatUsd(grossEdgeUsd)}
              </div>
              <div className="text-[10px] font-bold text-[#818CF8]">
                {token.spread.spreadBps} bps ({spreadPct.toFixed(2)}%)
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2">
              <div className="text-[10px] font-bold text-[#8B93A7]">Est. Slippage + Fees</div>
              <div className="mt-0.5 text-sm font-bold text-[#F59E0B]">
                -{formatUsd(estFeesAndSlippageUsd)}
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                ~{(estSlippagePct + 0.08).toFixed(2)}% round-trip
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2">
              <div className="text-[10px] font-bold text-[#8B93A7]">Net Capturable Edge</div>
              <div
                className={`mt-0.5 text-sm font-bold ${
                  netEdgeUsd > 0 ? "text-[#22C55E]" : "text-[#F43F5E]"
                }`}
              >
                {netEdgeUsd >= 0 ? `+${formatUsd(netEdgeUsd)}` : `-${formatUsd(Math.abs(netEdgeUsd))}`}
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                {netEdgeUsd > 0 ? "Positive spread edge" : "Below fee threshold"}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs font-bold text-[#8B93A7]">
          Requires at least two liquid Solana pools to simulate cross-DEX arbitrage.
        </p>
      )}
    </section>
  );
}
