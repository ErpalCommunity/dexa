"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Loader2 } from "lucide-react";
import { OhlcvCandle, TimeframeKey } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

const TIMEFRAMES: TimeframeKey[] = ["15m", "1h", "4h", "1d"];

interface Props {
  poolAddress: string | null;
  poolLabel: string;
  initialCandles: OhlcvCandle[];
  symbol: string;
}

function formatCandleTime(tsSec: number, tf: TimeframeKey): string {
  const d = new Date(tsSec * 1000);
  if (tf === "1d") {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function OhlcvChart({ poolAddress, poolLabel, initialCandles, symbol }: Props) {
  const [tf, setTf] = useState<TimeframeKey>("1h");
  const [candles, setCandles] = useState<OhlcvCandle[]>(initialCandles);
  const [loading, setLoading] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    setCandles(initialCandles);
    setTf("1h");
    setHoverIdx(null);
  }, [poolAddress, initialCandles]);

  async function handleSelectTf(nextTf: TimeframeKey) {
    setTf(nextTf);
    setHoverIdx(null);
    if (!poolAddress) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/ohlcv/${encodeURIComponent(poolAddress)}?tf=${nextTf}`
      );
      if (res.ok) {
        const data = (await res.json()) as { candles?: OhlcvCandle[] };
        if (Array.isArray(data.candles)) {
          setCandles(data.candles);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const chart = useMemo(() => {
    const W = 720;
    const H = 248;
    const padTop = 14;
    const padBottom = 46;
    const plotH = H - padTop - padBottom;
    const volH = 34;

    if (candles.length < 2) {
      return null;
    }

    const closes = candles.map((c) => c.close);
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const vols = candles.map((c) => c.volume);

    const minP = Math.min(...lows);
    const maxP = Math.max(...highs);
    const rangeP = maxP - minP || minP * 0.01 || 1;
    const maxV = Math.max(...vols, 1);

    const first = closes[0];
    const last = closes[closes.length - 1];
    const pctDelta = first > 0 ? ((last - first) / first) * 100 : 0;
    const isUp = pctDelta >= 0;

    const points = candles.map((c, i) => {
      const x = (i / (candles.length - 1)) * W;
      const y = padTop + (1 - (c.close - minP) / rangeP) * plotH;
      const barH = Math.max(2, (c.volume / maxV) * volH);
      return { x, y, barH, candle: c };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");
    const areaPath = `${linePath} L${W},${padTop + plotH} L0,${padTop + plotH} Z`;

    return {
      W,
      H,
      padTop,
      plotH,
      minP,
      maxP,
      pctDelta,
      isUp,
      points,
      linePath,
      areaPath,
    };
  }, [candles]);

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles.length > 0
      ? candles[candles.length - 1]
      : null;

  const strokeColor = chart?.isUp ? "#22C55E" : "#F43F5E";

  return (
    <section className="rounded-lg bg-[#0F111A] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            {symbol} / USD Chart
          </h2>
          <span className="rounded-md bg-[#161926] px-2 py-0.5 text-[11px] font-bold text-[#8B93A7]">
            {poolLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#07080D] p-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => handleSelectTf(item)}
              className={`h-6 rounded-md px-2.5 text-[11px] font-bold transition ${
                tf === item
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#161926] hover:text-[#F8FAFC]"
              }`}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Live OHLCV Crosshair Readout */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
        {activeCandle ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-bold text-[#8B93A7]">
              {formatCandleTime(activeCandle.timestamp, tf)}
            </span>
            <span className="text-[#8B93A7]">
              O <strong className="text-[#F8FAFC]">{formatPrice(activeCandle.open)}</strong>
            </span>
            <span className="text-[#8B93A7]">
              H <strong className="text-[#22C55E]">{formatPrice(activeCandle.high)}</strong>
            </span>
            <span className="text-[#8B93A7]">
              L <strong className="text-[#F43F5E]">{formatPrice(activeCandle.low)}</strong>
            </span>
            <span className="text-[#8B93A7]">
              C <strong className="text-[#F8FAFC]">{formatPrice(activeCandle.close)}</strong>
            </span>
            <span className="text-[#8B93A7]">
              Vol <strong className="text-[#818CF8]">{formatUsd(activeCandle.volume)}</strong>
            </span>
          </div>
        ) : (
          <span className="text-[#8B93A7]">No OHLCV history returned for this pool yet.</span>
        )}

        {chart && (
          <span
            className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${
              chart.isUp
                ? "bg-[#22C55E]/15 text-[#22C55E]"
                : "bg-[#F43F5E]/15 text-[#F43F5E]"
            }`}
          >
            {tf.toUpperCase()} {chart.pctDelta >= 0 ? "+" : ""}
            {chart.pctDelta.toFixed(2)}%
          </span>
        )}
      </div>

      {/* Interactive SVG Canvas */}
      <div className="relative mt-3 h-[248px] w-full overflow-hidden rounded-md bg-[#0B0D14]">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0D14]/70 backdrop-blur-[1px]">
            <Loader2 className="h-5 w-5 animate-spin text-[#818CF8]" strokeWidth={2.5} />
          </div>
        )}

        {chart ? (
          <svg
            viewBox={`0 0 ${chart.W} ${chart.H}`}
            preserveAspectRatio="none"
            className="h-full w-full cursor-crosshair select-none"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              const idx = Math.round(ratio * (chart.points.length - 1));
              setHoverIdx(idx);
            }}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="dexaAreaFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.26" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal reference guides */}
            {[0.25, 0.5, 0.75].map((r) => (
              <line
                key={r}
                x1={0}
                x2={chart.W}
                y1={chart.padTop + chart.plotH * r}
                y2={chart.padTop + chart.plotH * r}
                stroke="#1E2335"
                strokeWidth="1"
                strokeDasharray="3 5"
              />
            ))}

            {/* Volume Histogram Bars */}
            {chart.points.map((p, idx) => {
              const barW = Math.max(2, chart.W / chart.points.length - 2.5);
              const isBull = p.candle.close >= p.candle.open;
              return (
                <rect
                  key={p.candle.timestamp}
                  x={Math.max(0, p.x - barW / 2)}
                  y={chart.H - p.barH - 4}
                  width={barW}
                  height={p.barH}
                  rx={1.5}
                  fill={isBull ? "#22C55E" : "#F43F5E"}
                  fillOpacity={hoverIdx === idx ? 0.65 : 0.24}
                />
              );
            })}

            {/* Area & Main Price Curve */}
            <path d={chart.areaPath} fill="url(#dexaAreaFill)" />
            <path
              d={chart.linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Hover Crosshair */}
            {hoverIdx !== null && chart.points[hoverIdx] && (
              <g>
                <line
                  x1={chart.points[hoverIdx].x}
                  x2={chart.points[hoverIdx].x}
                  y1={0}
                  y2={chart.H}
                  stroke="#818CF8"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={chart.points[hoverIdx].x}
                  cy={chart.points[hoverIdx].y}
                  r="4.5"
                  fill={strokeColor}
                  stroke="#07080D"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
        ) : (
          <div className="flex h-full items-center justify-center text-xs font-bold text-[#8B93A7]">
            OHLCV candles are warming up for this pool.
          </div>
        )}

        {/* High / Low corner labels */}
        {chart && (
          <>
            <span className="pointer-events-none absolute right-2 top-2 rounded bg-[#07080D]/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#8B93A7]">
              H {formatPrice(chart.maxP)}
            </span>
            <span className="pointer-events-none absolute bottom-11 right-2 rounded bg-[#07080D]/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#8B93A7]">
              L {formatPrice(chart.minP)}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
