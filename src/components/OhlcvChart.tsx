"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { Activity, Loader2, Maximize2 } from "lucide-react";
import { OhlcvCandle, TimeframeKey } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

const TIMEFRAMES: Array<{ key: TimeframeKey; label: string }> = [
  { key: "15m", label: "15M" },
  { key: "1h", label: "1H" },
  { key: "4h", label: "4H" },
  { key: "1d", label: "1D" },
  { key: "all", label: "ALL" },
];

interface Props {
  poolAddress: string | null;
  poolLabel: string;
  initialCandles: OhlcvCandle[];
  symbol: string;
}

function formatCandleTime(tsSec: number, tf: TimeframeKey): string {
  const d = new Date(tsSec * 1000);
  if (tf === "1d" || tf === "all") {
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function getPricePrecision(samplePrice: number): { precision: number; minMove: number } {
  if (!Number.isFinite(samplePrice) || samplePrice <= 0) {
    return { precision: 4, minMove: 0.0001 };
  }
  if (samplePrice >= 100) return { precision: 2, minMove: 0.01 };
  if (samplePrice >= 1) return { precision: 4, minMove: 0.0001 };
  if (samplePrice >= 0.01) return { precision: 5, minMove: 0.00001 };
  if (samplePrice >= 0.0001) return { precision: 6, minMove: 0.000001 };
  return { precision: 8, minMove: 0.00000001 };
}

export function OhlcvChart({ poolAddress, poolLabel, initialCandles, symbol }: Props) {
  const [tf, setTf] = useState<TimeframeKey>("all");
  const [candles, setCandles] = useState<OhlcvCandle[]>(initialCandles);
  const [loading, setLoading] = useState(false);
  const [hovered, setHovered] = useState<OhlcvCandle | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    setCandles(initialCandles);
    setTf("all");
    setHovered(null);
  }, [poolAddress, initialCandles]);

  async function handleSelectTf(nextTf: TimeframeKey) {
    setTf(nextTf);
    setHovered(null);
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

  const rangeStats = useMemo(() => {
    if (candles.length < 2) return null;
    const first = candles[0].open || candles[0].close;
    const last = candles[candles.length - 1].close;
    const pctDelta = first > 0 ? ((last - first) / first) * 100 : 0;
    const spanDays = Math.max(
      1,
      Math.round((candles[candles.length - 1].timestamp - candles[0].timestamp) / 86400)
    );
    return { pctDelta, isUp: pctDelta >= 0, spanDays, count: candles.length };
  }, [candles]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const latestClose = candles[candles.length - 1]?.close ?? 1;
    const priceFormat = {
      type: "price" as const,
      ...getPricePrecision(latestClose),
    };

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 310,
      layout: {
        background: { type: ColorType.Solid, color: "#0B0D14" },
        textColor: "#8B93A7",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(30, 35, 53, 0.45)" },
        horzLines: { color: "rgba(30, 35, 53, 0.45)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(129, 140, 248, 0.45)",
          labelBackgroundColor: "#1D2133",
        },
        horzLine: {
          color: "rgba(129, 140, 248, 0.45)",
          labelBackgroundColor: "#1D2133",
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: {
          top: 0.08,
          bottom: 0.24,
        },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: tf !== "1d" && tf !== "all",
        secondsVisible: false,
        rightOffset: 3,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: true,
      },
    });

    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22C55E",
      downColor: "#F43F5E",
      wickUpColor: "#22C55E",
      wickDownColor: "#F43F5E",
      borderVisible: false,
      priceFormat,
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    const candleByTs = new Map<number, OhlcvCandle>();
    const tvCandles = candles.map((c) => {
      candleByTs.set(c.timestamp, c);
      return {
        time: c.timestamp as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
    });

    const tvVolumes = candles.map((c) => ({
      time: c.timestamp as UTCTimestamp,
      value: c.volume,
      color: c.close >= c.open ? "rgba(34, 197, 94, 0.28)" : "rgba(244, 63, 94, 0.28)",
    }));

    candleSeries.setData(tvCandles);
    volumeSeries.setData(tvVolumes);

    // Show the entire loaded lifetime of the token immediately
    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHovered(null);
        return;
      }
      const match = candleByTs.get(param.time) ?? null;
      setHovered(match);
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, tf]);

  const activeCandle =
    hovered ?? (candles.length > 0 ? candles[candles.length - 1] : null);

  return (
    <section className="rounded-lg bg-[#0F111A] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#818CF8]" strokeWidth={2.5} />
          <h2 className="text-sm font-bold tracking-tight text-[#F8FAFC]">
            {symbol} / USD
          </h2>
          <span className="rounded-md bg-[#161926] px-2 py-0.5 text-[11px] font-bold text-[#8B93A7]">
            {poolLabel}
          </span>
          <span className="hidden rounded-md bg-[#161926] px-2 py-0.5 text-[10px] font-bold text-[#A5B4FC] sm:inline-flex">
            TradingView
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#07080D] p-1">
            {TIMEFRAMES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectTf(item.key)}
                className={`h-6 rounded-md px-2.5 text-[11px] font-bold transition ${
                  tf === item.key
                    ? "bg-[#6366F1] text-white"
                    : "text-[#8B93A7] hover:bg-[#161926] hover:text-[#F8FAFC]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#161926] text-[#8B93A7] transition hover:bg-[#1D2133] hover:text-white"
            title="Fit full token history"
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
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

        {rangeStats && (
          <div className="flex items-center gap-1.5">
            <span className="hidden rounded-md bg-[#161926] px-2 py-0.5 text-[11px] font-bold text-[#8B93A7] sm:inline-flex">
              {rangeStats.count} candles · {rangeStats.spanDays}d
            </span>
            <span
              className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold ${
                rangeStats.isUp
                  ? "bg-[#22C55E]/15 text-[#22C55E]"
                  : "bg-[#F43F5E]/15 text-[#F43F5E]"
              }`}
            >
              {tf.toUpperCase()} {rangeStats.pctDelta >= 0 ? "+" : ""}
              {rangeStats.pctDelta.toFixed(2)}%
            </span>
          </div>
        )}
      </div>

      {/* TradingView Lightweight Charts Candlestick Canvas */}
      <div className="relative mt-3 h-[310px] w-full overflow-hidden rounded-md bg-[#0B0D14]">
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0D14]/70 backdrop-blur-[1px]">
            <Loader2 className="h-5 w-5 animate-spin text-[#818CF8]" strokeWidth={2.5} />
          </div>
        )}

        {candles.length > 0 ? (
          <div ref={containerRef} className="h-full w-full" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs font-bold text-[#8B93A7]">
            OHLCV candles are warming up for this pool.
          </div>
        )}
      </div>
    </section>
  );
}
