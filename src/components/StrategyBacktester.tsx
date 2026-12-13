"use client";

import { useMemo, useState } from "react";
import { FlaskConical } from "lucide-react";
import { OhlcvCandle } from "@/lib/types";
import { formatUsd } from "@/lib/format";

type StrategyId = "ema_cross" | "rsi_reversion" | "breakout";

const STRATEGIES: Array<{ id: StrategyId; label: string; desc: string }> = [
  {
    id: "ema_cross",
    label: "EMA 9 / 21 Cross",
    desc: "Long when fast EMA(9) crosses above EMA(21); exit to USDC on cross below.",
  },
  {
    id: "rsi_reversion",
    label: "RSI 14 Reversion",
    desc: "Buy oversold dips (RSI < 32); take profit when momentum stretches (RSI > 68).",
  },
  {
    id: "breakout",
    label: "20-Bar Breakout",
    desc: "Enter on 20-bar high breakout; exit on 10-bar low breakdown.",
  },
];

function calcEmaSeries(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length).fill(NaN);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function calcRsiSeries(values: number[], period = 14): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (values.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

interface Props {
  candles: OhlcvCandle[];
  symbol: string;
}

export function StrategyBacktester({ candles, symbol }: Props) {
  const [strategy, setStrategy] = useState<StrategyId>("ema_cross");
  const [capital, setCapital] = useState<number>(10000);
  const [feeBps, setFeeBps] = useState<number>(30); // 0.30% DEX fee + slippage per leg

  const result = useMemo(() => {
    if (candles.length < 25) return null;

    const closes = candles.map((c) => c.close);
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const ema9 = calcEmaSeries(closes, 9);
    const ema21 = calcEmaSeries(closes, 21);
    const rsi14 = calcRsiSeries(closes, 14);

    const feeRate = feeBps / 10_000;
    let cash = capital;
    let units = 0;
    let entryEquity = capital;
    let totalFees = 0;
    let trades = 0;
    let wins = 0;

    let peakEquity = capital;
    let maxDrawdownPct = 0;

    const equityCurve: number[] = [];
    const buyHoldCurve: number[] = [];
    const bhStart = closes[0];

    for (let i = 0; i < closes.length; i++) {
      const price = closes[i];
      let wantLong = units > 0;

      if (strategy === "ema_cross") {
        if (Number.isFinite(ema9[i]) && Number.isFinite(ema21[i])) {
          wantLong = ema9[i] > ema21[i];
        }
      } else if (strategy === "rsi_reversion") {
        if (Number.isFinite(rsi14[i])) {
          if (units === 0 && rsi14[i] < 32) wantLong = true;
          else if (units > 0 && rsi14[i] > 68) wantLong = false;
        }
      } else if (strategy === "breakout" && i >= 20) {
        const prevHigh = Math.max(...highs.slice(i - 20, i));
        const prevLow = Math.min(...lows.slice(i - 10, i));
        if (units === 0 && price > prevHigh) wantLong = true;
        else if (units > 0 && price < prevLow) wantLong = false;
      }

      if (wantLong && units === 0 && cash > 0) {
        const fee = cash * feeRate;
        totalFees += fee;
        entryEquity = cash;
        units = (cash - fee) / price;
        cash = 0;
        trades++;
      } else if (!wantLong && units > 0) {
        const gross = units * price;
        const fee = gross * feeRate;
        totalFees += fee;
        cash = gross - fee;
        units = 0;
        if (cash > entryEquity) wins++;
      }

      const eq = units > 0 ? units * price : cash;
      if (eq > peakEquity) peakEquity = eq;
      const dd = peakEquity > 0 ? ((peakEquity - eq) / peakEquity) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;

      equityCurve.push(eq);
      buyHoldCurve.push(capital * (price / bhStart));
    }

    // Count open winning position if still long at end
    const finalEquity = equityCurve[equityCurve.length - 1];
    if (units > 0 && finalEquity > entryEquity) wins++;

    const strategyReturnPct = ((finalEquity - capital) / capital) * 100;
    const buyHoldFinal = buyHoldCurve[buyHoldCurve.length - 1];
    const buyHoldReturnPct = ((buyHoldFinal - capital) / capital) * 100;
    const winRatePct = trades > 0 ? (wins / trades) * 100 : 0;

    return {
      finalEquity,
      strategyReturnPct,
      buyHoldReturnPct,
      alphaPct: strategyReturnPct - buyHoldReturnPct,
      trades,
      winRatePct,
      maxDrawdownPct,
      totalFees,
      equityCurve,
      buyHoldCurve,
    };
  }, [candles, strategy, capital, feeBps]);

  const svgPaths = useMemo(() => {
    if (!result || result.equityCurve.length < 2) return null;
    const W = 560;
    const H = 120;
    const all = [...result.equityCurve, ...result.buyHoldCurve];
    const min = Math.min(...all);
    const max = Math.max(...all);
    const range = max - min || 1;
    const toPath = (arr: number[]) =>
      arr
        .map((v, i) => {
          const x = (i / (arr.length - 1)) * W;
          const y = 8 + (1 - (v - min) / range) * (H - 16);
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
    return {
      W,
      H,
      strat: toPath(result.equityCurve),
      bh: toPath(result.buyHoldCurve),
    };
  }, [result]);

  const activeStrat = STRATEGIES.find((s) => s.id === strategy) ?? STRATEGIES[0];

  return (
    <section className="rounded-2xl bg-[#0D1020] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            OHLCV Strategy Backtester
          </h2>
          <span className="rounded-full bg-[#14182D] px-2.5 py-0.5 text-[10px] font-bold text-[#94A3B8]">
            {candles.length} real CoinGecko bars
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-full bg-[#060710] p-1">
            {[1000, 5000, 10000].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCapital(c)}
                className={`h-6 rounded-full px-2.5 text-[10px] font-bold tabular-nums transition ${
                  capital === c
                    ? "bg-[#6366F1] text-white"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                ${c / 1000}K
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full bg-[#060710] p-1">
            {[15, 30, 50].map((bps) => (
              <button
                key={bps}
                type="button"
                onClick={() => setFeeBps(bps)}
                className={`h-6 rounded-full px-2 text-[10px] font-bold tabular-nums transition ${
                  feeBps === bps
                    ? "bg-[#1C223D] text-[#A5B4FC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
                title="Assumed DEX fee + slippage per leg"
              >
                {(bps / 100).toFixed(2)}% fee
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Strategy Selector Pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {STRATEGIES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStrategy(s.id)}
            className={`h-7 rounded-full px-3 text-xs font-bold transition ${
              strategy === s.id
                ? "bg-[#6366F1] text-white"
                : "bg-[#14182D] text-[#94A3B8] hover:bg-[#1C223D] hover:text-white"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <p className="mt-2 text-xs font-medium text-[#8B93A7]">{activeStrat.desc}</p>

      {result && svgPaths ? (
        <div className="mt-3 space-y-3 tabular-nums">
          {/* Equity Curve vs Buy & Hold */}
          <div className="rounded-xl bg-[#090B16] p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[#38BDF8]">
                  <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                  Strategy ({result.strategyReturnPct >= 0 ? "+" : ""}
                  {result.strategyReturnPct.toFixed(1)}%)
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                  <span className="h-2 w-2 rounded-full bg-[#64748B]" />
                  Buy &amp; Hold {symbol} ({result.buyHoldReturnPct >= 0 ? "+" : ""}
                  {result.buyHoldReturnPct.toFixed(1)}%)
                </span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  result.alphaPct >= 0
                    ? "bg-[#22C55E]/15 text-[#22C55E]"
                    : "bg-[#F43F5E]/15 text-[#F43F5E]"
                }`}
              >
                vs B&amp;H: {result.alphaPct >= 0 ? "+" : ""}
                {result.alphaPct.toFixed(1)}%
              </span>
            </div>

            <svg
              viewBox={`0 0 ${svgPaths.W} ${svgPaths.H}`}
              preserveAspectRatio="none"
              className="h-[110px] w-full"
            >
              <path
                d={svgPaths.bh}
                fill="none"
                stroke="#475569"
                strokeWidth="1.6"
                strokeDasharray="4 4"
              />
              <path
                d={svgPaths.strat}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* 4 Key Risk & Execution Metrics */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Ending Equity</div>
              <div className="mt-0.5 text-sm font-bold text-[#F8FAFC]">
                {formatUsd(result.finalEquity)}
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                from {formatUsd(capital)}
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Win Rate / Trades</div>
              <div className="mt-0.5 text-sm font-bold text-[#F8FAFC]">
                {result.winRatePct.toFixed(0)}%
              </div>
              <div className="text-[10px] font-bold text-[#A5B4FC]">
                {result.trades} round-trips
              </div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Max Drawdown</div>
              <div className="mt-0.5 text-sm font-bold text-[#F43F5E]">
                -{result.maxDrawdownPct.toFixed(1)}%
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">Peak-to-trough risk</div>
            </div>

            <div className="rounded-xl bg-[#14182D] px-3 py-2.5">
              <div className="text-[10px] font-bold text-[#8B93A7]">Fees &amp; Slippage</div>
              <div className="mt-0.5 text-sm font-bold text-[#F59E0B]">
                -{formatUsd(result.totalFees)}
              </div>
              <div className="text-[10px] font-bold text-[#8B93A7]">
                @ {(feeBps / 100).toFixed(2)}% / leg
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs font-bold text-[#8B93A7]">
          Need at least 25 OHLCV candles to run historical strategy simulation.
        </p>
      )}
    </section>
  );
}
