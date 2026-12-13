"use client";

import { ArrowLeftRight, Layers, TrendingUp } from "lucide-react";
import { CrossDexSpreadSummary, DexPoolQuote } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

interface Props {
  pools: DexPoolQuote[];
  spread: CrossDexSpreadSummary;
  selectedPoolAddress: string | null;
  onSelectPool: (pool: DexPoolQuote) => void;
}

export function CrossDexSpreadMatrix({
  pools,
  spread,
  selectedPoolAddress,
  onSelectPool,
}: Props) {
  const bestBuyAddr = spread.bestBuyPool?.poolAddress ?? null;
  const bestSellAddr = spread.bestSellPool?.poolAddress ?? null;

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            Cross-DEX Spread Matrix
          </h2>
          <span className="rounded-xl bg-[#14182D] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#8B93A7]">
            {spread.totalPoolsFound} {spread.totalPoolsFound === 1 ? "Venue" : "Venues"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex whitespace-nowrap items-center gap-1 rounded-xl px-2 py-1 text-xs font-bold tabular-nums ${
              spread.spreadBps >= 35
                ? "bg-[#6366F1]/20 text-[#A5B4FC]"
                : "bg-[#14182D] text-[#CBD5E1]"
            }`}
          >
            <ArrowLeftRight className="h-3 w-3" strokeWidth={2.5} />
            {spread.spreadBps} bps ({spread.spreadPct.toFixed(2)}%)
          </span>
        </div>
      </div>

      {/* Best Execution Summary Strip */}
      {spread.bestBuyPool && spread.bestSellPool && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-[#14182D] px-3 py-2">
            <div className="text-[11px] font-bold text-[#8B93A7]">Best Buy Venue</div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#22C55E]">
                {spread.bestBuyPool.dex}
              </span>
              <span className="text-xs font-bold tabular-nums text-[#F8FAFC]">
                {formatPrice(spread.bestBuyPool.priceUsd)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#14182D] px-3 py-2">
            <div className="text-[11px] font-bold text-[#8B93A7]">Best Sell Venue</div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-[#818CF8]">
                {spread.bestSellPool.dex}
              </span>
              <span className="text-xs font-bold tabular-nums text-[#F8FAFC]">
                {formatPrice(spread.bestSellPool.priceUsd)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#14182D] px-3 py-2">
            <div className="text-[11px] font-bold text-[#8B93A7]">24h Vol / Liq Turnover</div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums text-[#F8FAFC]">
                <TrendingUp className="h-3 w-3 text-[#818CF8]" strokeWidth={2.5} />
                {spread.turnoverRatio.toFixed(2)}x
              </span>
              <span className="text-[11px] font-bold tabular-nums text-[#8B93A7]">
                Liq {formatUsd(spread.totalLiquidityUsd)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Pool Comparison Rows */}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-left text-xs">
          <thead>
            <tr className="text-[11px] font-bold text-[#8B93A7]">
              <th className="pb-2 pl-2">DEX Venue</th>
              <th className="pb-2 text-right">Pool Price</th>
              <th className="pb-2 text-right">Liquidity</th>
              <th className="pb-2 text-right">24h Vol</th>
              <th className="pb-2 pr-2 text-right">Order Flow (Buy %)</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {pools.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center font-bold text-[#8B93A7]">
                  No active liquidity pools returned for this token.
                </td>
              </tr>
            ) : (
              pools.map((pool) => {
                const isSelected = pool.poolAddress === selectedPoolAddress;
                const isBestBuy =
                  pools.length > 1 && pool.poolAddress === bestBuyAddr && spread.spreadBps > 0;
                const isBestSell =
                  pools.length > 1 && pool.poolAddress === bestSellAddr && spread.spreadBps > 0;

                return (
                  <tr
                    key={pool.poolAddress}
                    onClick={() => onSelectPool(pool)}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-[#1B2140]" : "hover:bg-[#14182D]"
                    }`}
                  >
                    <td className="rounded-l-xl py-2.5 pl-2 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#F8FAFC]">{pool.dex}</span>
                        {isBestBuy && (
                          <span className="rounded bg-[#22C55E]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#22C55E]">
                            BEST BUY
                          </span>
                        )}
                        {isBestSell && (
                          <span className="rounded bg-[#6366F1]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#A5B4FC]">
                            BEST SELL
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-[#8B93A7]">
                        {pool.pairName}
                      </div>
                    </td>

                    <td className="py-2.5 text-right font-bold text-[#F8FAFC]">
                      {formatPrice(pool.priceUsd)}
                    </td>

                    <td className="py-2.5 text-right font-bold text-[#CBD5E1]">
                      {formatUsd(pool.liquidityUsd)}
                    </td>

                    <td className="py-2.5 text-right font-bold text-[#CBD5E1]">
                      {formatUsd(pool.volume24hUsd)}
                    </td>

                    <td className="rounded-r-xl py-2.5 pl-3 pr-2 text-right">
                      <div className="ml-auto flex w-28 flex-col items-end gap-1">
                        <span className="whitespace-nowrap text-[11px] font-bold text-[#F8FAFC]">
                          {Math.round(pool.buyPressurePct)}% Buy
                        </span>
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#F43F5E]/40">
                          <div
                            className="h-full bg-[#22C55E]"
                            style={{ width: `${pool.buyPressurePct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
