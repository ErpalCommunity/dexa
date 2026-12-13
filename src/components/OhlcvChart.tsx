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
  AlignJustify,
  CandlestickChart,
  Columns2,
  Crosshair,
  Expand,
  LineChart,
  Loader2,
  Minimize2,
  Minus,
  RotateCcw,
  Ruler,
  Scan,
  Slash,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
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
type DrawTool =
  | "crosshair"
  | "trendline"
  | "hline"
  | "fib"
  | "measure"
  | "long"
  | "short";

interface ChartPoint {
  time: UTCTimestamp;
  value: number;
}

type DrawingItem =
  | { id: number; type: "hline"; price: number }
  | { id: number; type: "trendline"; a: ChartPoint; b: ChartPoint }
  | { id: number; type: "fib"; high: number; low: number }
  | { id: number; type: "measure"; a: ChartPoint; b: ChartPoint }
  | { id: number; type: "long"; entry: number; tp: number; sl: number }
  | { id: number; type: "short"; entry: number; tp: number; sl: number };

const FIB_LEVELS: Array<{ ratio: number; label: string; color: string }> = [
  { ratio: 0, label: "0%", color: "#8B93A7" },
  { ratio: 0.236, label: "23.6%", color: "#38BDF8" },
  { ratio: 0.382, label: "38.2%", color: "#818CF8" },
  { ratio: 0.5, label: "50%", color: "#A5B4FC" },
  { ratio: 0.618, label: "61.8%", color: "#F59E0B" },
  { ratio: 0.786, label: "78.6%", color: "#FB7185" },
  { ratio: 1, label: "100%", color: "#8B93A7" },
];

interface Props {
  poolAddress: string | null;
  poolLabel: string;
  initialCandles: OhlcvCandle[];
  symbol: string;
  splitActive?: boolean;
  onToggleSplit?: () => void;
  onCloseSplit?: () => void;
  compactMode?: boolean;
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

export function OhlcvChart({
  poolAddress,
  poolLabel,
  initialCandles,
  symbol,
  splitActive = false,
  onToggleSplit,
  onCloseSplit,
  compactMode = false,
}: Props) {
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

  // Full TradingView drawing suite
  const [tool, setTool] = useState<DrawTool>("crosshair");
  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [pendingPoint, setPendingPoint] = useState<ChartPoint | null>(null);
  const nextIdRef = useRef(1);

  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const priceLineHandlesRef = useRef<IPriceLine[]>([]);
  const extraSeriesHandlesRef = useRef<Array<ISeriesApi<"Line">>>([]);

  const toolRef = useRef<DrawTool>(tool);
  const pendingRef = useRef<ChartPoint | null>(pendingPoint);
  toolRef.current = tool;
  pendingRef.current = pendingPoint;

  useEffect(() => {
    setCandles(initialCandles);
    setTf("all");
    setHovered(null);
    setDrawings([]);
    setPendingPoint(null);
  }, [poolAddress, initialCandles]);

  // Escape exits drawing tool or fullscreen mode cleanly
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (pendingRef.current) {
          setPendingPoint(null);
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

  // Latest active Measure Ruler summary badge (if any measure exists)
  const latestMeasure = useMemo(() => {
    for (let i = drawings.length - 1; i >= 0; i--) {
      const d = drawings[i];
      if (d.type === "measure") {
        const pct = d.a.value > 0 ? ((d.b.value - d.a.value) / d.a.value) * 100 : 0;
        const delta = d.b.value - d.a.value;
        return { pct, delta, from: d.a.value, to: d.b.value };
      }
    }
    return null;
  }, [drawings]);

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
      height: el.clientHeight || (expanded ? 620 : 390),
      layout: {
        background: { type: ColorType.Solid, color: "#090B16" },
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
          labelBackgroundColor: "#1C223D",
        },
        horzLine: {
          color: "rgba(129, 140, 248, 0.55)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#1C223D",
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

    if (tf === "all" || tf === "1w" || tf === "1d" || candles.length <= 130) {
      chart.timeScale().fitContent();
    } else {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, candles.length - 120),
        to: candles.length + 4,
      });
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHovered(null);
        return;
      }
      setHovered(candleByTs.get(param.time) ?? null);
    });

    chart.subscribeClick((param) => {
      const activeTool = toolRef.current;
      if (activeTool === "crosshair" || !param.point || !mainSeriesRef.current) return;
      const price = mainSeriesRef.current.coordinateToPrice(param.point.y);
      if (price === null || !Number.isFinite(price)) return;
      const numPrice = Number(price);

      if (activeTool === "hline") {
        setDrawings((prev) => [...prev, { id: nextIdRef.current++, type: "hline", price: numPrice }]);
        setTool("crosshair");
        return;
      }

      if (activeTool === "long") {
        setDrawings((prev) => [
          ...prev,
          {
            id: nextIdRef.current++,
            type: "long",
            entry: numPrice,
            tp: numPrice * 1.06,
            sl: numPrice * 0.97,
          },
        ]);
        setTool("crosshair");
        return;
      }

      if (activeTool === "short") {
        setDrawings((prev) => [
          ...prev,
          {
            id: nextIdRef.current++,
            type: "short",
            entry: numPrice,
            tp: numPrice * 0.94,
            sl: numPrice * 1.03,
          },
        ]);
        setTool("crosshair");
        return;
      }

      // 2-click tools: trendline, fib, measure
      const fallbackTs = candles[candles.length - 1]?.timestamp as UTCTimestamp;
      const clickTime =
        typeof param.time === "number" ? (param.time as UTCTimestamp) : fallbackTs;
      const pt: ChartPoint = { time: clickTime, value: numPrice };

      if (!pendingRef.current) {
        setPendingPoint(pt);
        return;
      }

      const start = pendingRef.current;
      if (activeTool === "fib") {
        const high = Math.max(start.value, pt.value);
        const low = Math.min(start.value, pt.value);
        if (high > low) {
          setDrawings((prev) => [...prev, { id: nextIdRef.current++, type: "fib", high, low }]);
        }
      } else if (activeTool === "trendline") {
        if (start.time !== pt.time) {
          const [a, b] = start.time < pt.time ? [start, pt] : [pt, start];
          setDrawings((prev) => [...prev, { id: nextIdRef.current++, type: "trendline", a, b }]);
        }
      } else if (activeTool === "measure") {
        if (start.time !== pt.time) {
          const [a, b] = start.time < pt.time ? [start, pt] : [pt, start];
          setDrawings((prev) => [...prev, { id: nextIdRef.current++, type: "measure", a, b }]);
        }
      }

      setPendingPoint(null);
      setTool("crosshair");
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
      extraSeriesHandlesRef.current = [];
      mainSeriesRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, tf, chartStyle, showEma20, showEma50, showVolume, logScale, expanded, ema20Data, ema50Data]);

  // Sync all TradingView drawings (H-Lines, Trendlines, Fib Retracements, Measure Rulers, Long/Short R:R)
  useEffect(() => {
    const series = mainSeriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    for (const h of priceLineHandlesRef.current) {
      try {
        series.removePriceLine(h);
      } catch {
        // ignore
      }
    }
    priceLineHandlesRef.current = [];

    for (const s of extraSeriesHandlesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore
      }
    }
    extraSeriesHandlesRef.current = [];

    for (const d of drawings) {
      if (d.type === "hline") {
        priceLineHandlesRef.current.push(
          series.createPriceLine({
            price: d.price,
            color: "#A5B4FC",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "Level",
          })
        );
      } else if (d.type === "trendline") {
        const line = chart.addSeries(LineSeries, {
          color: "#38BDF8",
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        line.setData([d.a, d.b]);
        extraSeriesHandlesRef.current.push(line);
      } else if (d.type === "measure") {
        const isUp = d.b.value >= d.a.value;
        const line = chart.addSeries(LineSeries, {
          color: isUp ? "#22C55E" : "#F43F5E",
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        line.setData([d.a, d.b]);
        extraSeriesHandlesRef.current.push(line);
      } else if (d.type === "fib") {
        const diff = d.high - d.low;
        for (const lvl of FIB_LEVELS) {
          const p = d.high - diff * lvl.ratio;
          priceLineHandlesRef.current.push(
            series.createPriceLine({
              price: p,
              color: lvl.color,
              lineWidth: 1,
              lineStyle: lvl.ratio === 0 || lvl.ratio === 1 ? LineStyle.Solid : LineStyle.Dotted,
              axisLabelVisible: true,
              title: `Fib ${lvl.label}`,
            })
          );
        }
      } else if (d.type === "long" || d.type === "short") {
        priceLineHandlesRef.current.push(
          series.createPriceLine({
            price: d.tp,
            color: "#22C55E",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `${d.type === "long" ? "LONG" : "SHORT"} TP (2R)`,
          }),
          series.createPriceLine({
            price: d.entry,
            color: "#818CF8",
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "Entry",
          }),
          series.createPriceLine({
            price: d.sl,
            color: "#F43F5E",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "SL (-1R)",
          })
        );
      }
    }
  }, [drawings, candles, chartStyle, expanded, showEma20, showEma50, showVolume, logScale]);

  const activeCandle =
    hovered ?? (candles.length > 0 ? candles[candles.length - 1] : null);
  const activeEma20 = activeCandle ? ema20Map.get(activeCandle.timestamp) ?? null : null;
  const activeEma50 = activeCandle ? ema50Map.get(activeCandle.timestamp) ?? null : null;

  const toolHint: Record<DrawTool, string> = {
    crosshair: "",
    trendline: pendingPoint
      ? "Trendline: click second point (Esc to cancel)"
      : "Trendline: click first point on chart",
    hline: "Horizontal Level: click anywhere to place support/resistance",
    fib: pendingPoint
      ? "Fib Retracement: click second swing point (Esc to cancel)"
      : "Fib Retracement: click swing high or low first",
    measure: pendingPoint
      ? "Measure Ruler: click second candle to measure % move"
      : "Measure Ruler: click starting candle",
    long: "Long 2:1 R:R Setup: click entry price on chart",
    short: "Short 2:1 R:R Setup: click entry price on chart",
  };

  const wrapperClass = expanded
    ? "fixed inset-0 z-[999] flex flex-col bg-[#060710] p-3.5"
    : "rounded-2xl bg-[#0D1020] p-3.5";

  const chartNode = (
    <section className={wrapperClass}>
      {/* Top TradingView Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-[#060710] p-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelectTf(item.key)}
              className={`h-6 rounded-xl px-2 text-[11px] font-bold transition ${
                tf === item.key
                  ? "bg-[#6366F1] text-white"
                  : "text-[#8B93A7] hover:bg-[#14182D] hover:text-[#F8FAFC]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-2xl bg-[#060710] p-1">
            <button
              type="button"
              onClick={() => setChartStyle("candles")}
              className={`inline-flex h-6 w-7 items-center justify-center rounded-xl transition ${
                chartStyle === "candles"
                  ? "bg-[#1C223D] text-[#F8FAFC]"
                  : "text-[#8B93A7] hover:text-white"
              }`}
              title="Candlesticks"
            >
              <CandlestickChart className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => setChartStyle("area")}
              className={`inline-flex h-6 w-7 items-center justify-center rounded-xl transition ${
                chartStyle === "area"
                  ? "bg-[#1C223D] text-[#F8FAFC]"
                  : "text-[#8B93A7] hover:text-white"
              }`}
              title="Area / Line"
            >
              <LineChart className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-2xl bg-[#060710] p-1">
            <button
              type="button"
              onClick={() => setShowEma20((v) => !v)}
              className={`h-6 rounded-xl px-2 text-[10px] font-bold transition ${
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
              className={`h-6 rounded-xl px-2 text-[10px] font-bold transition ${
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
              className={`h-6 rounded-xl px-2 text-[10px] font-bold transition ${
                showVolume
                  ? "bg-[#1C223D] text-[#F8FAFC]"
                  : "text-[#8B93A7] hover:text-white"
              }`}
            >
              VOL
            </button>
            <button
              type="button"
              onClick={() => setLogScale((v) => !v)}
              className={`h-6 rounded-xl px-2 text-[10px] font-bold transition ${
                logScale
                  ? "bg-[#1C223D] text-[#F8FAFC]"
                  : "text-[#8B93A7] hover:text-white"
              }`}
              title="Toggle logarithmic price scale"
            >
              LOG
            </button>
          </div>

          <button
            type="button"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            className="inline-flex h-8 items-center gap-1 rounded-2xl bg-[#14182D] px-2.5 text-[11px] font-bold text-[#CBD5E1] transition hover:bg-[#1C223D] hover:text-white"
            title="Fit all loaded candles into view"
          >
            <Scan className="h-3.5 w-3.5" strokeWidth={2.5} />
            <span className="hidden sm:inline">Fit</span>
          </button>

          {onToggleSplit && !expanded && (
            <button
              type="button"
              onClick={onToggleSplit}
              className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-bold transition ${
                splitActive
                  ? "bg-[#6366F1] text-white hover:bg-[#5558E6]"
                  : "bg-[#14182D] text-[#CBD5E1] hover:bg-[#1C223D] hover:text-white"
              }`}
              title={splitActive ? "Return to single chart" : "Compare two live DEX pools side-by-side"}
            >
              {splitActive ? (
                <>
                  <Square className="h-3 w-3" strokeWidth={2.5} />
                  <span>1× Single</span>
                </>
              ) : (
                <>
                  <Columns2 className="h-3.5 w-3.5" strokeWidth={2.5} />
                  <span className="hidden sm:inline">2× Split</span>
                </>
              )}
            </button>
          )}

          {onCloseSplit && !expanded && (
            <button
              type="button"
              onClick={onCloseSplit}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[#F43F5E]/15 px-3 text-[11px] font-bold text-[#FDA4AF] transition hover:bg-[#F43F5E]/25 hover:text-white"
              title="Close comparison chart"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.5} />
              <span>Close</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded-2xl px-2.5 text-[11px] font-bold transition ${
              expanded
                ? "bg-[#6366F1] text-white hover:bg-[#5558E6]"
                : "bg-[#14182D] text-[#CBD5E1] hover:bg-[#1C223D] hover:text-white"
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

      {/* Main Workspace: Full 8-Tool Left Drawing Rail + TradingView Canvas */}
      <div
        className={`mt-2.5 flex gap-2 ${
          expanded ? "min-h-0 flex-1" : compactMode ? "h-[330px]" : "h-[400px]"
        }`}
      >
        {/* TradingView Left Drawing Toolbar (8 Real Interactive Tools) */}
        <div className="flex w-9 shrink-0 flex-col items-center gap-1 rounded-xl bg-[#090B16] py-2">
          {(
            [
              { id: "crosshair", icon: Crosshair, title: "Crosshair cursor" },
              { id: "trendline", icon: Slash, title: "Trendline (2 clicks)" },
              { id: "hline", icon: Minus, title: "Horizontal Support / Resistance (1 click)" },
              { id: "fib", icon: AlignJustify, title: "Fibonacci Retracement 0–100% (2 clicks)" },
              { id: "measure", icon: Ruler, title: "Price Move Ruler / Measure (2 clicks)" },
              { id: "long", icon: TrendingUp, title: "Long Position 2:1 R:R Setup (1 click)" },
              { id: "short", icon: TrendingDown, title: "Short Position 2:1 R:R Setup (1 click)" },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTool(item.id);
                  setPendingPoint(null);
                }}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-xl transition ${
                  active
                    ? "bg-[#6366F1] text-white"
                    : "text-[#8B93A7] hover:bg-[#14182D] hover:text-white"
                }`}
                title={item.title}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            );
          })}

          {drawings.length > 0 && (
            <div className="mt-auto flex flex-col items-center gap-1 pt-1">
              <button
                type="button"
                onClick={() => setDrawings((prev) => prev.slice(0, -1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-xl text-[#CBD5E1] transition hover:bg-[#14182D] hover:text-white"
                title="Undo last drawing"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawings([]);
                  setPendingPoint(null);
                }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-xl text-[#F43F5E] transition hover:bg-[#F43F5E]/15"
                title={`Clear all ${drawings.length} drawing(s)`}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </div>
          )}
        </div>

        {/* TradingView Canvas + Floating Legend */}
        <div className="relative min-w-0 flex-1 overflow-hidden rounded-xl bg-[#090B16]">
          <div className="pointer-events-none absolute left-2.5 right-20 top-2 z-10 flex flex-col gap-0.5 tabular-nums">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-[#F8FAFC]">
                {symbol} / USD · {tf.toUpperCase()}
              </span>
              <span className="font-bold text-[#8B93A7]">{poolLabel}</span>
              {rangeStats && (
                <>
                  <span className="rounded bg-[#14182D]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#8B93A7]">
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
              {latestMeasure && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    latestMeasure.pct >= 0
                      ? "bg-[#22C55E]/20 text-[#22C55E]"
                      : "bg-[#F43F5E]/20 text-[#F43F5E]"
                  }`}
                >
                  Ruler: {latestMeasure.pct >= 0 ? "+" : ""}
                  {latestMeasure.pct.toFixed(2)}% ({formatPrice(latestMeasure.from)} →{" "}
                  {formatPrice(latestMeasure.to)})
                </span>
              )}
            </div>

            {activeCandle && !compactMode && (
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
                {toolHint[tool]}
              </span>
            )}
          </div>

          {loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#090B16]/70 backdrop-blur-[1px]">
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
