"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import {
  CandlestickChart,
  Crosshair,
  Expand,
  LineChart,
  Loader2,
  Minimize2,
  Minus,
  Scan,
  Slash,
  Trash2,
} from "lucide-react";
import { OhlcvCandle, TimeframeKey } from "@/lib/types";
import { formatPrice, formatUsd } from "@/lib/format";

const TIMEFRAMES: Array<{ key: TimeframeKey; label: string }> = [
  { key: "1m", label: "1m" },
  { key: "5m", label: "5m" },
  { key: "15m", label: "15m" },
  { key: "1h", label: "1h" },
  { key: "4h", label: "4h" },
  { key: "1d", label: "1D" },
  { key: "1w", label: "1W" },
  { key: "all", label: "ALL" },
];

type ChartStyle = "candles" | "area";
type DrawTool = "crosshair" | "hline" | "trendline";

interface TrendPoint {
  time: UTCTimestamp;
  value: number;
}

interface Props {
  poolAddress: string | null;
  poolLabel: string;
  initialCandles: OhlcvCandle[];
  symbol: string;
}

function formatCandleTime(tsSec: number, tf: TimeframeKey): string {
  const d = new Date(tsSec * 1000);
  if (tf === "1d" || tf === "1w" || tf === "all") {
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

function computeEma(
  candles: OhlcvCandle[],
  period: number
): Array<{ time: UTCTimestamp; value: number }> {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += candles[i].close;
  let ema = sum / period;
  const out: Array<{ time: UTCTimestamp; value: number }> = [
    { time: candles[period - 1].timestamp as UTCTimestamp, value: ema },
  ];
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    out.push({ time: candles[i].timestamp as UTCTimestamp, value: ema });
  }
  return out;
}

export function OhlcvChart({ poolAddress, poolLabel, initialCandles, symbol }: Props) {
  const [tf, setTf] = useState<TimeframeKey>("all");
  const [candles, setCandles] = useState<OhlcvCandle[]>(initialCandles);
  const [loading, setLoading] = useState(false);
  const [hovered, setHovered] = useState<OhlcvCandle | null>(null);

  // TradingView-style controls
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [logScale, setLogScale] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // Drawing tools state
  const [tool, setTool] = useState<DrawTool>("crosshair");
  const [hLines, setHLines] = useState<number[]>([]);
  const [trendlines, setTrendlines] = useState<Array<[TrendPoint, TrendPoint]>>([]);
  const [pendingTrendStart, setPendingTrendStart] = useState<TrendPoint | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const priceLineHandlesRef = useRef<IPriceLine[]>([]);
  const trendSeriesHandlesRef = useRef<Array<ISeriesApi<"Line">>>([]);

  // Keep latest tool/pending refs inside chart click listener without recreating chart
  const toolRef = useRef<DrawTool>(tool);
  const pendingTrendRef = useRef<TrendPoint | null>(pendingTrendStart);
  toolRef.current = tool;
  pendingTrendRef.current = pendingTrendStart;

  useEffect(() => {
    setCandles(initialCandles);
    setTf("all");
    setHovered(null);
    setHLines([]);
    setTrendlines([]);
    setPendingTrendStart(null);
  }, [poolAddress, initialCandles]);

  // Escape exits fullscreen mode or cancels drawing tool
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (pendingTrendRef.current) {
          setPendingTrendStart(null);
        } else if (toolRef.current !== "crosshair") {
          setTool("crosshair");
        } else if (expanded) {
          setExpanded(false);
        }
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [expanded]);

  // Lock body scroll when fullscreen expanded
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const handleSelectTf = useCallback(
    async (nextTf: TimeframeKey) => {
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
    },
    [poolAddress]
  );

  const ema20Data = useMemo(() => computeEma(candles, 20), [candles]);
  const ema50Data = useMemo(() => computeEma(candles, 50), [candles]);

  const ema20Map = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of ema20Data) m.set(Number(p.time), p.value);
    return m;
  }, [ema20Data]);

  const ema50Map = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of ema50Data) m.set(Number(p.time), p.value);
    return m;
  }, [ema50Data]);

  const rangeStats = useMemo(() => {
    if (candles.length < 2) return null;
    const first = candles[0].open || candles[0].close;
    const last = candles[candles.length - 1].close;
    const pctDelta = first > 0 ? ((last - first) / first) * 100 : 0;
    const spanHours = (candles[candles.length - 1].timestamp - candles[0].timestamp) / 3600;
    const spanLabel =
      spanHours >= 48
        ? `${Math.round(spanHours / 24)}d`
        : `${Math.max(1, Math.round(spanHours))}h`;
    return { pctDelta, isUp: pctDelta >= 0, spanLabel, count: candles.length };
  }, [candles]);

  // Build & manage TradingView Lightweight Chart instance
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
      height: el.clientHeight || (expanded ? 620 : 380),
      layout: {
        background: { type: ColorType.Solid, color: "#0A0C12" },
        textColor: "#8B93A7",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(30, 35, 53, 0.42)" },
        horzLines: { color: "rgba(30, 35, 53, 0.42)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(129, 140, 248, 0.55)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#1D2133",
        },
        horzLine: {
          color: "rgba(129, 140, 248, 0.55)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#1D2133",
        },
      },
      rightPriceScale: {
        borderVisible: false,
        mode: logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
        scaleMargins: {
          top: 0.12,
          bottom: showVolume ? 0.24 : 0.08,
        },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: tf !== "1d" && tf !== "1w" && tf !== "all",
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 7,
        minBarSpacing: 1.5,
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

    const candleByTs = new Map<number, OhlcvCandle>();
    for (const c of candles) candleByTs.set(c.timestamp, c);

    // Main Price Series (Candles or Area)
    if (chartStyle === "candles") {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: "#22C55E",
        downColor: "#F43F5E",
        wickUpColor: "#22C55E",
        wickDownColor: "#F43F5E",
        borderVisible: false,
        priceFormat,
      });
      s.setData(
        candles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      mainSeriesRef.current = s;
    } else {
      const isUp =
        candles.length >= 2 && candles[candles.length - 1].close >= candles[0].open;
      const lineColor = isUp ? "#22C55E" : "#F43F5E";
      const s = chart.addSeries(AreaSeries, {
        lineColor,
        topColor: isUp ? "rgba(34, 197, 94, 0.26)" : "rgba(244, 63, 94, 0.26)",
        bottomColor: "rgba(10, 12, 18, 0.0)",
        lineWidth: 2,
        priceFormat,
      });
      s.setData(
        candles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          value: c.close,
        }))
      );
      mainSeriesRef.current = s;
    }

    // Volume Histogram
    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volSeries.setData(
        candles.map((c) => ({
          time: c.timestamp as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? "rgba(34, 197, 94, 0.28)" : "rgba(244, 63, 94, 0.28)",
        }))
      );
    }

    // EMA 20 Overlay
    if (showEma20 && ema20Data.length > 0) {
      const ema20Series = chart.addSeries(LineSeries, {
        color: "#818CF8",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema20Series.setData(ema20Data);
    }

    // EMA 50 Overlay
    if (showEma50 && ema50Data.length > 0) {
      const ema50Series = chart.addSeries(LineSeries, {
        color: "#F59E0B",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema50Series.setData(ema50Data);
    }

    // Smart initial viewport:
    // - ALL / 1W / 1D fit the entire loaded lifetime from edge to edge
    // - Intraday (1m/5m/15m/1h/4h) show crisp, readable candles (last ~120 bars) with full left scroll
    if (tf === "all" || tf === "1w" || tf === "1d" || candles.length <= 130) {
      chart.timeScale().fitContent();
    } else {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, candles.length - 120),
        to: candles.length + 4,
      });
    }

    // Live Crosshair OHLCV Readout
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHovered(null);
        return;
      }
      setHovered(candleByTs.get(param.time) ?? null);
    });

    // Interactive Drawing Tools Click Handler
    chart.subscribeClick((param) => {
      const activeTool = toolRef.current;
      if (activeTool === "crosshair" || !param.point || !mainSeriesRef.current) return;
      const price = mainSeriesRef.current.coordinateToPrice(param.point.y);
      if (price === null || !Number.isFinite(price)) return;

      if (activeTool === "hline") {
        setHLines((prev) => [...prev, Number(price)]);
        setTool("crosshair");
      } else if (activeTool === "trendline") {
        if (!param.time || typeof param.time !== "number") return;
        const pt: TrendPoint = { time: param.time as UTCTimestamp, value: Number(price) };
        if (!pendingTrendRef.current) {
          setPendingTrendStart(pt);
        } else {
          const start = pendingTrendRef.current;
          if (start.time !== pt.time) {
            const ordered: [TrendPoint, TrendPoint] =
              start.time < pt.time ? [start, pt] : [pt, start];
            setTrendlines((prev) => [...prev, ordered]);
          }
          setPendingTrendStart(null);
          setTool("crosshair");
        }
      }
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0) {
          chart.applyOptions({ width: w, height: h });
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      priceLineHandlesRef.current = [];
      trendSeriesHandlesRef.current = [];
      mainSeriesRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, tf, chartStyle, showEma20, showEma50, showVolume, logScale, expanded, ema20Data, ema50Data]);

  // Sync user-drawn Horizontal Price Lines & Trendlines onto active chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    // Clear old horizontal lines
    for (const handle of priceLineHandlesRef.current) {
      try {
        series.removePriceLine(handle);
      } catch {
        // ignore
      }
    }
    priceLineHandlesRef.current = hLines.map((price) =>
      series.createPriceLine({
        price,
        color: "#A5B4FC",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Level",
      })
    );

    // Clear old trendline series
    for (const ts of trendSeriesHandlesRef.current) {
      try {
        chart.removeSeries(ts);
      } catch {
        // ignore
      }
    }
    trendSeriesHandlesRef.current = trendlines.map(([a, b]) => {
      const line = chart.addSeries(LineSeries, {
        color: "#38BDF8",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      line.setData([a, b]);
      return line;
    });
  }, [hLines, trendlines, candles, chartStyle, expanded, showEma20, showEma50, showVolume, logScale]);

  const activeCandle =
    hovered ?? (candles.length > 0 ? candles[candles.length - 1] : null);
  const activeEma20 = activeCandle ? ema20Map.get(activeCandle.timestamp) ?? null : null;
  const activeEma50 = activeCandle ? ema50Map.get(activeCandle.timestamp) ?? null : null;
  const totalDrawings = hLines.length + trendlines.length;

  const wrapperClass = expanded
    ? "fixed inset-0 z-[999] flex flex-col bg-[#07080D] p-3.5"
    : "rounded-lg bg-[#0F111A] p-3.5";

  const chartNode = (
    <section className={wrapperClass}>
        {/* Top TradingView Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Timeframe Bar (1m .. ALL) */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#07080D] p-1">
            {TIMEFRAMES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectTf(item.key)}
                className={`h-6 rounded-md px-2 text-[11px] font-bold transition ${
                  tf === item.key
                    ? "bg-[#6366F1] text-white"
                    : "text-[#8B93A7] hover:bg-[#161926] hover:text-[#F8FAFC]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Right: Chart Type + Indicators + Log + Fit + Fullscreen */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Candles / Area toggle */}
            <div className="flex items-center gap-0.5 rounded-lg bg-[#07080D] p-1">
              <button
                type="button"
                onClick={() => setChartStyle("candles")}
                className={`inline-flex h-6 w-7 items-center justify-center rounded-md transition ${
                  chartStyle === "candles"
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
                title="Candlesticks"
              >
                <CandlestickChart className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => setChartStyle("area")}
                className={`inline-flex h-6 w-7 items-center justify-center rounded-md transition ${
                  chartStyle === "area"
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
                title="Area / Line"
              >
                <LineChart className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </div>

            {/* Indicators */}
            <div className="flex items-center gap-1 rounded-lg bg-[#07080D] p-1">
              <button
                type="button"
                onClick={() => setShowEma20((v) => !v)}
                className={`h-6 rounded-md px-2 text-[10px] font-bold transition ${
                  showEma20
                    ? "bg-[#6366F1]/25 text-[#A5B4FC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                EMA20
              </button>
              <button
                type="button"
                onClick={() => setShowEma50((v) => !v)}
                className={`h-6 rounded-md px-2 text-[10px] font-bold transition ${
                  showEma50
                    ? "bg-[#F59E0B]/20 text-[#FBBF24]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                EMA50
              </button>
              <button
                type="button"
                onClick={() => setShowVolume((v) => !v)}
                className={`h-6 rounded-md px-2 text-[10px] font-bold transition ${
                  showVolume
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
              >
                VOL
              </button>
              <button
                type="button"
                onClick={() => setLogScale((v) => !v)}
                className={`h-6 rounded-md px-2 text-[10px] font-bold transition ${
                  logScale
                    ? "bg-[#1D2133] text-[#F8FAFC]"
                    : "text-[#8B93A7] hover:text-white"
                }`}
                title="Toggle logarithmic price scale"
              >
                LOG
              </button>
            </div>

            {/* Fit All History */}
            <button
              type="button"
              onClick={() => chartRef.current?.timeScale().fitContent()}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#161926] px-2.5 text-[11px] font-bold text-[#CBD5E1] transition hover:bg-[#1D2133] hover:text-white"
              title="Fit all loaded candles into view"
            >
              <Scan className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span className="hidden sm:inline">Fit</span>
            </button>

            {/* Fullscreen Expand / Collapse */}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                expanded
                  ? "bg-[#6366F1] text-white hover:bg-[#5558E6]"
                  : "bg-[#161926] text-[#CBD5E1] hover:bg-[#1D2133] hover:text-white"
              }`}
              title={expanded ? "Exit fullscreen (Esc)" : "Expand chart fullscreen"}
            >
              {expanded ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Expand className="h-3.5 w-3.5" strokeWidth={2.5} />
                  <span className="hidden sm:inline">Expand</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Main Workspace: Left Drawing Toolbar + TradingView Canvas */}
        <div
          className={`mt-2.5 flex gap-2 ${
            expanded ? "min-h-0 flex-1" : "h-[390px]"
          }`}
        >
          {/* TradingView-style Left Drawing Rail */}
          <div className="flex w-9 shrink-0 flex-col items-center gap-1.5 rounded-md bg-[#0A0C12] py-2">
            <button
              type="button"
              onClick={() => {
                setTool("crosshair");
                setPendingTrendStart(null);
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
                tool === "crosshair"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#161926] hover:text-white"
              }`}
              title="Crosshair cursor"
            >
              <Crosshair className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>

            <button
              type="button"
              onClick={() => {
                setTool("hline");
                setPendingTrendStart(null);
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
                tool === "hline"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#161926] hover:text-white"
              }`}
              title="Horizontal support / resistance line (click chart)"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>

            <button
              type="button"
              onClick={() => {
                setTool("trendline");
                setPendingTrendStart(null);
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
                tool === "trendline"
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#161926] hover:text-white"
              }`}
              title="Trendline (click start and end points)"
            >
              <Slash className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>

            {totalDrawings > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHLines([]);
                  setTrendlines([]);
                  setPendingTrendStart(null);
                }}
                className="mt-auto inline-flex h-7 w-7 items-center justify-center rounded-md text-[#F43F5E] transition hover:bg-[#F43F5E]/15"
                title={`Clear ${totalDrawings} drawing(s)`}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            )}
          </div>

          {/* TradingView Chart Canvas + Floating OHLCV Legend */}
          <div className="relative min-w-0 flex-1 overflow-hidden rounded-md bg-[#0A0C12]">
            {/* Floating TradingView Legend */}
            <div className="pointer-events-none absolute left-2.5 right-20 top-2 z-10 flex flex-col gap-0.5 tabular-nums">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-[#F8FAFC]">
                  {symbol} / USD · {tf.toUpperCase()}
                </span>
                <span className="font-bold text-[#8B93A7]">{poolLabel}</span>
                {rangeStats && (
                  <>
                    <span className="rounded bg-[#161926]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#8B93A7]">
                      {rangeStats.count} bars · {rangeStats.spanLabel}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        rangeStats.isUp
                          ? "bg-[#22C55E]/15 text-[#22C55E]"
                          : "bg-[#F43F5E]/15 text-[#F43F5E]"
                      }`}
                    >
                      {rangeStats.pctDelta >= 0 ? "+" : ""}
                      {rangeStats.pctDelta.toFixed(2)}%
                    </span>
                  </>
                )}
              </div>

              {activeCandle && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                  <span className="font-medium text-[#8B93A7]">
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
                  {showEma20 && activeEma20 !== null && (
                    <span className="text-[#818CF8]">
                      EMA20 <strong>{formatPrice(activeEma20)}</strong>
                    </span>
                  )}
                  {showEma50 && activeEma50 !== null && (
                    <span className="text-[#FBBF24]">
                      EMA50 <strong>{formatPrice(activeEma50)}</strong>
                    </span>
                  )}
                </div>
              )}

              {tool !== "crosshair" && (
                <span className="mt-0.5 inline-flex w-fit rounded bg-[#6366F1]/25 px-2 py-0.5 text-[10px] font-bold text-[#C7D2FE]">
                  {tool === "hline"
                    ? "Click anywhere on the chart to place a horizontal level (Esc to cancel)"
                    : pendingTrendStart
                    ? "Click second point to finish trendline (Esc to cancel)"
                    : "Click first point to start trendline (Esc to cancel)"}
                </span>
              )}
            </div>

            {loading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0A0C12]/70 backdrop-blur-[1px]">
                <Loader2 className="h-5 w-5 animate-spin text-[#818CF8]" strokeWidth={2.5} />
              </div>
            )}

            {candles.length > 0 ? (
              <div
                ref={containerRef}
                className={`h-full w-full ${
                  tool === "crosshair" ? "cursor-crosshair" : "cursor-cell"
                }`}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs font-bold text-[#8B93A7]">
                OHLCV candles are warming up for this pool.
              </div>
            )}
          </div>
        </div>
      </section>
  );

  if (expanded && typeof document !== "undefined") {
    return createPortal(chartNode, document.body);
  }

  return chartNode;
}
