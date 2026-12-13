"use client";

import { useMemo, useState } from "react";
import { Droplets } from "lucide-react";
import { DexPoolQuote } from "@/lib/types";
import { formatUsd } from "@/lib/format";

const FEE_TIERS = [
  { label: "0.05%", rate: 0.0005 },
  { label: "0.25%", rate: 0.0025 },
  { label: "1.00%", rate: 0.01 },
];

const SCENARIOS = [-50, -25, 0, 25, 50, 100];

interface Props {
  pool: DexPoolQuote | null;
  symbol: string;
}

export function LpYieldPlanner({ pool, symbol }: Props) {
  const [depositUsd, setDepositUsd] = useState<number>(5000);
  const [feeRate, setFeeRate] = useState<number>(0.0025);
  const [horizonDays, setHorizonDays] = useState<number>(30);

  const metrics = useMemo(() => {
    if (!pool || pool.liquidityUsd <= 0) return null;
    const dailyFeePoolUsd = pool.volume24hUsd * feeRate;
    const dailyAprRate = dailyFeePoolUsd / pool.liquidityUsd;
    const estAprPct = dailyAprRate * 365 * 100;
    const estFeesUsd = depositUsd * dailyAprRate * horizonDays;

    const rows = SCENARIOS.map((movePct) => {
      const k = 1 + movePct / 100;
      // Standard Uniswap V2 / constant-product IL formula: 2*sqrt(k)/(1+k) - 1
      const ilPct = k > 0 ? (2 * Math.sqrt(k) / (1 + k) - 1) * 100 : -100;
      const holdValue = depositUsd * (0.5 + 0.5 * k);
      const ilUsd = holdValue * (Math.abs(ilPct) / 100);
      const netVsHoldUsd = estFeesUsd - ilUsd;
      return {
        movePct,
        ilPct,
        ilUsd,
        netVsHoldUsd,
      };
    });

    return { estAprPct, estFeesUsd, rows };
  }, [pool, depositUsd, feeRate, horizonDays]);

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Droplets className="h-4 w-4 text-[#38BDF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            LP Yield vs Impermanent Loss
          </h2>
          {pool && (
            <span className="rounded-full bg-[#14182D] px-2.5 py-0.5 text-[10px] font-bold text-[#A5B4FC]">
              {pool.dex} · {pool.pairName}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-full bg-[#060710] p-1">
            {[1000, 5000, 25000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setDepositUsd(amt)}
                className={`h-6 rounded-full px-2.5 text-[10px] font-bold tabular-nums transition ${
                  depositUsd === amt
                    ? "bg-[#6366F1] text-white"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                ${amt / 1000}K
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[#060710] p-1">
            {FEE_TIERS.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => setFeeRate(t.rate)}
                className={`h-6 rounded-full px-2 text-[10px] font-bold tabular-nums transition ${
                  feeRate === t.rate
                    ? "bg-[#1C223D] text-[#38BDF8]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[#060710] p-1">
            {[30, 90, 365].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setHorizonDays(d)}
                className={`h-6 rounded-full px-2 text-[10px] font-bold tabular-nums transition ${
                  horizonDays === d
                    ? "bg-[#1C223D] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {metrics && pool ? (
        <div className="mt-3 space-y-3 tabular-nums">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Realized Pool APR</div>
              <div className="mt-0.5 text-sm font-bold text-[#38BDF8]">
                {metrics.estAprPct.toFixed(1)}%
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                24h Vol {formatUsd(pool.volume24hUsd)}
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">
                Est. Fees ({horizonDays}d)
              </div>
              <div className="mt-0.5 text-sm font-bold text-[#22C55E]">
                +{formatUsd(metrics.estFeesUsd)}
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                on {formatUsd(depositUsd)} LP
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Pool Depth (TVL)</div>
              <div className="mt-0.5 text-sm font-bold text-[#F8FAFC]">
                {formatUsd(pool.liquidityUsd)}
              </div>
              <div className="text-[10px] font-bold text-[#A5B4FC]">
                {(pool.volume24hUsd / Math.max(1, pool.liquidityUsd)).toFixed(2)}x daily turn
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-xs">
              <thead>
                <tr className="text-[10px] font-bold text-[#8B93A7]">
                  <th className="pb-2 pl-2">{symbol} Price Move</th>
                  <th className="pb-2 text-right">Impermanent Loss</th>
                  <th className="pb-2 text-right">Est. Fee Income</th>
                  <th className="pb-2 pr-2 text-right">Net LP vs Hold</th>
                </tr>
              </thead>
              <tbody>
                {metrics.rows.map((r) => (
                  <tr key={r.movePct} className="transition hover:bg-[#14182D]">
                    <td className="rounded-l-xl py-2 pl-2 font-bold text-[#F8FAFC]">
                      {r.movePct > 0 ? `+${r.movePct}%` : `${r.movePct}%`}
                    </td>
                    <td className="py-2 text-right font-bold text-[#F43F5E]">
                      {r.ilPct === 0 ? "0.00%" : `${r.ilPct.toFixed(2)}% (-${formatUsd(r.ilUsd)})`}
                    </td>
                    <td className="py-2 text-right font-bold text-[#22C55E]">
                      +{formatUsd(metrics.estFeesUsd)}
                    </td>
                    <td
                      className={`rounded-r-xl py-2 pr-2 text-right font-bold ${
                        r.netVsHoldUsd >= 0 ? "text-[#22C55E]" : "text-[#F43F5E]"
                      }`}
                    >
                      {r.netVsHoldUsd >= 0
                        ? `+${formatUsd(r.netVsHoldUsd)}`
                        : `-${formatUsd(Math.abs(r.netVsHoldUsd))}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs font-bold text-[#8B93A7]">
          Select an active DEX pool to estimate LP fee income vs Impermanent Loss.
        </p>
      )}
    </section>
  );
}
