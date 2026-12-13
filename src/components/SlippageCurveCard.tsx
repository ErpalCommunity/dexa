"use client";

import { Gauge } from "lucide-react";
import { SlippageCurvePoint } from "@/lib/types";
import { formatUsd } from "@/lib/format";

interface Props {
  points: SlippageCurvePoint[];
  symbol: string;
}

export function SlippageCurveCard({ points, symbol }: Props) {
  const maxImpact = Math.max(...points.map((p) => p.priceImpactPct), 1);

  const largest = points[points.length - 1];
  const guidance =
    points.length === 0
      ? symbol === "SOL"
        ? "Native SOL routes directly against USDC with ultra-deep multi-venue liquidity."
        : "Live Jupiter depth quotes unavailable for this pair right now."
      : largest.priceImpactPct <= 0.35
      ? `Deep book — even ${largest.sizeSol} SOL (${formatUsd(largest.sizeUsd)}) executes under ${largest.priceImpactPct.toFixed(2)}% impact.`
      : largest.priceImpactPct <= 1.5
      ? `Moderate book — orders up to 10 SOL stay clean; consider TWAP splitting above ${largest.sizeSol} SOL.`
      : `Thin depth at size — ${largest.sizeSol} SOL moves price ${largest.priceImpactPct.toFixed(2)}%. Split into smaller clips.`;

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Gauge className="h-4 w-4 shrink-0 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="whitespace-nowrap text-xs font-bold tracking-tight text-[#F8FAFC]">
            Jupiter Slippage Curve
          </h2>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-xl bg-[#14182D] px-2 py-0.5 text-[10px] font-bold text-[#8B93A7]">
          4-Size Sim
        </span>
      </div>

      <p className="mt-2 text-xs font-medium leading-relaxed text-[#8B93A7]">{guidance}</p>

      {points.length > 0 && (
        <div className="mt-3 space-y-2 tabular-nums">
          {points.map((pt) => {
            const barWidth = Math.min(100, Math.max(6, (pt.priceImpactPct / maxImpact) * 100));
            const tone =
              pt.priceImpactPct <= 0.35
                ? { bar: "bg-[#22C55E]", text: "text-[#22C55E]" }
                : pt.priceImpactPct <= 1.5
                ? { bar: "bg-[#F59E0B]", text: "text-[#F59E0B]" }
                : { bar: "bg-[#F43F5E]", text: "text-[#F43F5E]" };

            return (
              <div key={pt.sizeSol} className="rounded-xl bg-[#14182D] px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#F8FAFC]">{pt.sizeSol} SOL</span>
                    <span className="text-[11px] font-bold text-[#8B93A7]">
                      ({formatUsd(pt.sizeUsd)})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#CBD5E1]">
                      ≈ {pt.outAmountFormatted} {symbol}
                    </span>
                    <span className={`font-bold ${tone.text}`}>
                      {pt.priceImpactPct < 0.01 ? "<0.01%" : `${pt.priceImpactPct.toFixed(2)}%`}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#090B16]">
                    <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${barWidth}%` }} />
                  </div>
                  <span className="max-w-[130px] truncate text-[10px] font-bold text-[#8B93A7]">
                    {pt.routeLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
