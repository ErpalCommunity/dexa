"use client";

import { useState } from "react";
import { ArrowUpRight, Flame, Radio } from "lucide-react";
import { LiveTradeItem } from "@/lib/types";
import { formatPrice, formatShortAddr, formatTimeAgo, formatUsd } from "@/lib/format";

interface Props {
  trades: LiveTradeItem[];
}

export function LiveTradeTape({ trades }: Props) {
  const [whalesOnly, setWhalesOnly] = useState(false);

  const visible = whalesOnly ? trades.filter((t) => t.isWhale) : trades;
  const whaleCount = trades.filter((t) => t.isWhale).length;

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">Live Order Flow</h2>
          <span className="rounded-xl bg-[#14182D] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#8B93A7]">
            {trades.length} prints
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-2xl bg-[#060710] p-1">
          <button
            type="button"
            onClick={() => setWhalesOnly(false)}
            className={`h-6 rounded-xl px-2 text-[11px] font-bold transition ${
              !whalesOnly
                ? "bg-[#14182D] text-[#F8FAFC]"
                : "text-[#8B93A7] hover:text-[#F8FAFC]"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setWhalesOnly(true)}
            className={`inline-flex h-6 items-center gap-1 rounded-xl px-2 text-[11px] font-bold transition ${
              whalesOnly
                ? "bg-[#6366F1] text-white"
                : "text-[#8B93A7] hover:text-[#F8FAFC]"
            }`}
          >
            <Flame className="h-3 w-3" strokeWidth={2.5} />
            Whales ({whaleCount})
          </button>
        </div>
      </div>

      <div className="mt-3 max-h-[300px] space-y-1 overflow-y-auto pr-1 tabular-nums">
        {visible.length === 0 ? (
          <div className="py-8 text-center text-xs font-bold text-[#8B93A7]">
            {whalesOnly
              ? "No whale prints (≥ $2.5K) in the latest tape window."
              : "No recent DEX prints returned yet."}
          </div>
        ) : (
          visible.map((t, idx) => {
            const isBuy = t.kind === "buy";
            return (
              <a
                key={`${t.txHash}-${idx}`}
                href={`https://solscan.io/tx/${t.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-xl bg-[#14182D]/70 px-2.5 py-2 text-xs transition hover:bg-[#1C223D]"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex w-10 justify-center rounded py-0.5 text-[10px] font-bold ${
                      isBuy
                        ? "bg-[#22C55E]/15 text-[#22C55E]"
                        : "bg-[#F43F5E]/15 text-[#F43F5E]"
                    }`}
                  >
                    {isBuy ? "BUY" : "SELL"}
                  </span>
                  <span className="font-bold text-[#F8FAFC]">{formatUsd(t.volumeUsd)}</span>
                  {t.isWhale && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#6366F1]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#A5B4FC]">
                      <Flame className="h-2.5 w-2.5" strokeWidth={2.5} />
                      WHALE
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11px]">
                  <span className="font-bold text-[#CBD5E1]">{formatPrice(t.priceUsd)}</span>
                  <span className="hidden font-medium text-[#8B93A7] sm:inline">
                    {formatShortAddr(t.maker)}
                  </span>
                  <span className="w-7 text-right font-bold text-[#8B93A7]">
                    {formatTimeAgo(t.timestamp)}
                  </span>
                  <ArrowUpRight className="h-3 w-3 text-[#8B93A7]" strokeWidth={2.5} />
                </div>
              </a>
            );
          })
        )}
      </div>
    </section>
  );
}
