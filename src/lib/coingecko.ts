import {
  CrossDexSpreadSummary,
  DexPoolQuote,
  LiveTradeItem,
  OhlcvCandle,
  RadarPoolOpportunity,
  SearchTokenItem,
  SpreadScannerItem,
  TimeframeKey,
} from "./types";

type ApiTier = "analyst_pro" | "demo" | "public_geckoterminal";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number) {
  if (cache.size > 400) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

export function getCoinGeckoConfig(): {
  tier: ApiTier;
  baseUrl: string;
  headers: Record<string, string>;
} {
  const proKey = process.env.COINGECKO_API_KEY?.trim();
  const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();

  if (proKey) {
    return {
      tier: "analyst_pro",
      baseUrl: "https://pro-api.coingecko.com/api/v3/onchain",
      headers: { accept: "application/json", "x-cg-pro-api-key": proKey },
    };
  }
  if (demoKey) {
    return {
      tier: "demo",
      baseUrl: "https://api.coingecko.com/api/v3/onchain",
      headers: { accept: "application/json", "x-cg-demo-api-key": demoKey },
    };
  }
  return {
    tier: "public_geckoterminal",
    baseUrl: "https://api.geckoterminal.com/api/v2",
    headers: { accept: "application/json;version=20230302" },
  };
}

async function fetchOnchain<T>(
  path: string,
  ttlMs = 25_000
): Promise<{ data: T | null; tier: ApiTier }> {
  const cfg = getCoinGeckoConfig();
  const cacheKey = `${cfg.tier}:${path}`;
  const hit = getCached<T>(cacheKey);
  if (hit) return { data: hit, tier: cfg.tier };

  try {
    const res = await fetch(`${cfg.baseUrl}${path}`, {
      headers: cfg.headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const json = (await res.json()) as T;
      setCached(cacheKey, json, ttlMs);
      return { data: json, tier: cfg.tier };
    }
    if (cfg.tier !== "public_geckoterminal" && (res.status === 401 || res.status === 429)) {
      const fb = await fetch(`https://api.geckoterminal.com/api/v2${path}`, {
        headers: { accept: "application/json;version=20230302" },
        signal: AbortSignal.timeout(10_000),
      });
      if (fb.ok) {
        const json = (await fb.json()) as T;
        setCached(`public_geckoterminal:${path}`, json, ttlMs);
        return { data: json, tier: "public_geckoterminal" };
      }
    }
  } catch {
    // degrade gracefully
  }
  return { data: null, tier: cfg.tier };
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatDexName(dexId: string): string {
  const map: Record<string, string> = {
    raydium: "Raydium",
    "raydium-clmm": "Raydium CLMM",
    orca: "Orca",
    "orca-whirlpool": "Orca Whirlpool",
    meteora: "Meteora",
    "meteora-dlmm": "Meteora DLMM",
    pumpswap: "PumpSwap",
    pumpfun: "Pump.fun",
    jupiter: "Jupiter",
    "launchlab": "LaunchLab",
  };
  const key = dexId.toLowerCase();
  if (map[key]) return map[key];
  return dexId
    .split(/[-_]/g)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

export async function fetchSolUsdPrice(): Promise<number> {
  const cached = getCached<number>("cg:sol_usd");
  if (cached) return cached;

  const proKey = process.env.COINGECKO_API_KEY?.trim();
  const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
  const url = proKey
    ? "https://pro-api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd"
    : "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";
  const headers: Record<string, string> = { accept: "application/json" };
  if (proKey) headers["x-cg-pro-api-key"] = proKey;
  else if (demoKey) headers["x-cg-demo-api-key"] = demoKey;

  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const json = (await res.json()) as { solana?: { usd?: number } };
      const p = Number(json.solana?.usd ?? 0);
      if (p > 0) {
        setCached("cg:sol_usd", p, 60_000);
        return p;
      }
    }
  } catch {
    // ignore
  }
  return 100;
}

async function fetchRawOhlcvPage(
  poolAddress: string,
  unit: string,
  aggregate: number,
  limit: number,
  beforeTimestamp?: number
): Promise<OhlcvCandle[]> {
  const qs = `aggregate=${aggregate}&limit=${limit}${
    beforeTimestamp ? `&before_timestamp=${beforeTimestamp}` : ""
  }`;
  const path = `/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${unit}?${qs}`;

  let list: Array<number[]> | undefined;
  const res = await fetchOnchain<Record<string, unknown>>(path, 45_000);
  list = (
    (res.data?.data as Record<string, unknown> | undefined)?.attributes as
      | Record<string, unknown>
      | undefined
  )?.ohlcv_list as Array<number[]> | undefined;

  // For deep historical pagination (before_timestamp), Demo tier caps at 180d (401),
  // whereas GeckoTerminal's public endpoint serves another 180d page cleanly.
  if ((!Array.isArray(list) || list.length === 0) && beforeTimestamp) {
    try {
      const gt = await fetch(`https://api.geckoterminal.com/api/v2${path}`, {
        headers: { accept: "application/json;version=20230302" },
        signal: AbortSignal.timeout(9000),
      });
      if (gt.ok) {
        const json = (await gt.json()) as Record<string, unknown>;
        list = (
          (json?.data as Record<string, unknown> | undefined)?.attributes as
            | Record<string, unknown>
            | undefined
        )?.ohlcv_list as Array<number[]> | undefined;
      }
    } catch {
      // ignore deep page fallback error
    }
  }

  if (!Array.isArray(list)) return [];

  const out: OhlcvCandle[] = [];
  for (const r of list) {
    const timestamp = Number(r[0]);
    const open = Number(r[1]);
    const high = Number(r[2]);
    const low = Number(r[3]);
    const close = Number(r[4]);
    const volume = Number(r[5] ?? 0);
    if (
      Number.isFinite(timestamp) &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      close > 0
    ) {
      out.push({ timestamp, open, high, low, close, volume });
    }
  }
  return out;
}

async function fetchPaginatedOhlcv(
  poolAddress: string,
  unit: string,
  aggregate: number,
  maxPages: number
): Promise<OhlcvCandle[]> {
  const byTs = new Map<number, OhlcvCandle>();
  let before: number | undefined = undefined;

  for (let page = 0; page < maxPages; page++) {
    const rows = await fetchRawOhlcvPage(poolAddress, unit, aggregate, 1000, before);
    if (rows.length === 0) break;
    let oldest = Infinity;
    for (const c of rows) {
      byTs.set(c.timestamp, c);
      if (c.timestamp < oldest) oldest = c.timestamp;
    }
    if (!Number.isFinite(oldest) || (before !== undefined && oldest >= before)) break;
    if (rows.length < 40) break;
    before = oldest;
  }

  return Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
}

function aggregateWeeklyCandles(daily: OhlcvCandle[]): OhlcvCandle[] {
  const buckets = new Map<number, OhlcvCandle>();
  for (const c of daily) {
    const d = new Date(c.timestamp * 1000);
    const day = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = (day + 6) % 7;
    const mondayUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMon) / 1000;
    const prev = buckets.get(mondayUtc);
    if (!prev) {
      buckets.set(mondayUtc, {
        timestamp: mondayUtc,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      prev.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
}

export async function fetchPoolOhlcv(
  poolAddress: string,
  tf: TimeframeKey = "all"
): Promise<OhlcvCandle[]> {
  if (tf === "all") {
    // Pull deep multi-page daily history (365d+ on Demo/public, up to 3000d+ on Analyst/Pro).
    // Automatically fall back to 1h or 15m/5m for newly launched tokens with < 20 daily candles.
    const daily = await fetchPaginatedOhlcv(poolAddress, "day", 1, 4);
    if (daily.length >= 20) return daily;

    const hourly = await fetchPaginatedOhlcv(poolAddress, "hour", 1, 2);
    if (hourly.length >= 20) return hourly;

    const m15 = await fetchPaginatedOhlcv(poolAddress, "minute", 15, 2);
    if (m15.length >= daily.length && m15.length >= hourly.length) return m15;
    return hourly.length >= daily.length ? hourly : daily;
  }

  if (tf === "1w") {
    const daily = await fetchPaginatedOhlcv(poolAddress, "day", 1, 4);
    return aggregateWeeklyCandles(daily);
  }

  if (tf === "1d") {
    return fetchPaginatedOhlcv(poolAddress, "day", 1, 4);
  }

  const tfConfig: Record<
    "1m" | "5m" | "15m" | "1h" | "4h",
    { unit: string; aggregate: number; pages: number }
  > = {
    "1m": { unit: "minute", aggregate: 1, pages: 1 },
    "5m": { unit: "minute", aggregate: 5, pages: 1 },
    "15m": { unit: "minute", aggregate: 15, pages: 1 },
    "1h": { unit: "hour", aggregate: 1, pages: 2 },
    "4h": { unit: "hour", aggregate: 4, pages: 2 },
  };
  const cfg = tfConfig[tf];
  return fetchPaginatedOhlcv(poolAddress, cfg.unit, cfg.aggregate, cfg.pages);
}

export async function fetchPoolTrades(poolAddress: string): Promise<LiveTradeItem[]> {
  const res = await fetchOnchain<Record<string, unknown>>(
    `/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`,
    15_000
  );
  const raw = (res.data?.data ?? []) as Array<Record<string, unknown>>;
  if (!Array.isArray(raw)) return [];

  return raw.slice(0, 22).map((item) => {
    const a = (item.attributes ?? {}) as Record<string, unknown>;
    const kind = String(a.kind ?? "buy").toLowerCase() === "sell" ? "sell" : "buy";
    const volumeUsd = toNum(a.volume_in_usd) ?? 0;
    const tokenAmount =
      kind === "buy"
        ? toNum(a.to_token_amount) ?? toNum(a.from_token_amount) ?? 0
        : toNum(a.from_token_amount) ?? toNum(a.to_token_amount) ?? 0;
    const priceUsd =
      kind === "buy"
        ? toNum(a.price_to_in_usd) ?? toNum(a.price_from_in_usd) ?? 0
        : toNum(a.price_from_in_usd) ?? toNum(a.price_to_in_usd) ?? 0;

    return {
      txHash: String(a.tx_hash ?? ""),
      kind,
      volumeUsd,
      tokenAmount,
      priceUsd,
      timestamp: String(a.block_timestamp ?? new Date().toISOString()),
      maker: String(a.tx_from_address ?? ""),
      isWhale: volumeUsd >= 2_500,
    };
  });
}

export async function fetchTokenMultiPoolMarket(address: string, tf: TimeframeKey = "all") {
  const [tokenSettled, poolsSettled] = await Promise.allSettled([
    fetchOnchain<Record<string, unknown>>(
      `/networks/solana/tokens/${encodeURIComponent(address)}`,
      25_000
    ),
    fetchOnchain<Record<string, unknown>>(
      `/networks/solana/tokens/${encodeURIComponent(address)}/pools?page=1`,
      20_000
    ),
  ]);

  const tokenRes =
    tokenSettled.status === "fulfilled"
      ? tokenSettled.value
      : { data: null, tier: getCoinGeckoConfig().tier };
  const poolsRes =
    poolsSettled.status === "fulfilled"
      ? poolsSettled.value
      : { data: null, tier: getCoinGeckoConfig().tier };

  const tokenData = (tokenRes.data?.data ?? null) as Record<string, unknown> | null;
  if (!tokenData) return null;

  const attrs = (tokenData.attributes ?? {}) as Record<string, unknown>;
  const rawPools = (poolsRes.data?.data ?? []) as Array<Record<string, unknown>>;
  const tokenAddressLower = address.toLowerCase();

  const pools: DexPoolQuote[] = [];
  const baseOnlyPools: DexPoolQuote[] = [];
  for (const p of rawPools) {
    const pa = (p.attributes ?? {}) as Record<string, unknown>;
    const rels = (p.relationships ?? {}) as Record<string, Record<string, Record<string, string>>>;
    const baseId = String(rels?.base_token?.data?.id ?? "").replace(/^solana_/, "").toLowerCase();
    const isBase = baseId === tokenAddressLower;

    const priceUsd = isBase
      ? toNum(pa.base_token_price_usd)
      : toNum(pa.quote_token_price_usd) ?? toNum(pa.base_token_price_usd);

    const liquidityUsd = toNum(pa.reserve_in_usd) ?? 0;
    const volumes = pa.volume_usd as Record<string, string> | undefined;
    const volume24hUsd = toNum(volumes?.h24) ?? 0;
    const changes = pa.price_change_percentage as Record<string, string> | undefined;
    const tx24 = (pa.transactions as Record<string, Record<string, number>> | undefined)?.h24;
    const buys24h = Number(tx24?.buys ?? 0);
    const sells24h = Number(tx24?.sells ?? 0);
    const totalTx = buys24h + sells24h;

    if (!priceUsd || priceUsd <= 0 || liquidityUsd < 1_000) continue;

    const entry: DexPoolQuote = {
      poolAddress: String(pa.address || String(p.id ?? "").replace(/^solana_/, "")),
      dex: formatDexName(rels?.dex?.data?.id || "Solana DEX"),
      pairName: String(pa.name ?? "SOL Pool"),
      priceUsd,
      liquidityUsd,
      volume24hUsd,
      priceChange24h: toNum(changes?.h24),
      buys24h,
      sells24h,
      buyPressurePct: totalTx > 0 ? Math.round((buys24h / totalTx) * 100) : 50,
      createdAt: (pa.pool_created_at as string) || null,
    };
    pools.push(entry);
    if (isBase) baseOnlyPools.push(entry);
  }

  // Prefer pools where this token is the base_token so OHLCV candles always plot THIS token's price
  const canonicalPools = baseOnlyPools.length >= 2 ? baseOnlyPools : pools;
  canonicalPools.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
  const topPools = canonicalPools.slice(0, 8);

  // Filter pools with >= $10k liquidity, active 24h volume, and within ±15% of primary pool price (eliminates stale/dead outlier pools)
  const refPrice = topPools[0]?.priceUsd ?? 0;
  const liquidPools = topPools.filter(
    (p) =>
      p.liquidityUsd >= 10_000 &&
      p.volume24hUsd >= 500 &&
      refPrice > 0 &&
      Math.abs(p.priceUsd - refPrice) / refPrice <= 0.15
  );
  const spreadSet = liquidPools.length >= 2 ? liquidPools : topPools.slice(0, 1);

  let bestBuyPool: DexPoolQuote | null = null;
  let bestSellPool: DexPoolQuote | null = null;
  let spreadBps = 0;
  let spreadPct = 0;

  if (spreadSet.length >= 2) {
    const byPrice = [...spreadSet].sort((a, b) => a.priceUsd - b.priceUsd);
    bestBuyPool = byPrice[0];
    bestSellPool = byPrice[byPrice.length - 1];
    if (bestBuyPool.priceUsd > 0) {
      spreadPct = ((bestSellPool.priceUsd - bestBuyPool.priceUsd) / bestBuyPool.priceUsd) * 100;
      spreadBps = Math.round(spreadPct * 100);
    }
  } else if (spreadSet.length === 1) {
    bestBuyPool = spreadSet[0];
    bestSellPool = spreadSet[0];
  }

  const totalLiquidityUsd = topPools.reduce((sum, p) => sum + p.liquidityUsd, 0);
  const totalVolume24hUsd = topPools.reduce((sum, p) => sum + p.volume24hUsd, 0);
  const turnoverRatio = totalLiquidityUsd > 0 ? totalVolume24hUsd / totalLiquidityUsd : 0;

  const spread: CrossDexSpreadSummary = {
    bestBuyPool,
    bestSellPool,
    spreadBps,
    spreadPct,
    totalPoolsFound: pools.length,
    totalLiquidityUsd,
    totalVolume24hUsd,
    turnoverRatio,
  };

  const primaryPool = topPools[0] ?? null;

  const [ohlcvSettled, tradesSettled] = primaryPool
    ? await Promise.allSettled([
        fetchPoolOhlcv(primaryPool.poolAddress, tf),
        fetchPoolTrades(primaryPool.poolAddress),
      ])
    : [
        { status: "fulfilled" as const, value: [] as OhlcvCandle[] },
        { status: "fulfilled" as const, value: [] as LiveTradeItem[] },
      ];

  const ohlcv = ohlcvSettled.status === "fulfilled" ? ohlcvSettled.value : [];
  const trades = tradesSettled.status === "fulfilled" ? tradesSettled.value : [];

  const coingeckoCoinId = (attrs.coingecko_coin_id as string) || null;
  const coingeckoUrl = coingeckoCoinId
    ? `https://www.coingecko.com/en/coins/${coingeckoCoinId}?utm_source=dexa&utm_medium=referral`
    : `https://www.geckoterminal.com/solana/tokens/${address}?utm_source=dexa&utm_medium=referral`;

  return {
    apiTier: tokenRes.tier,
    address: String(attrs.address || address),
    name: String(attrs.name || "Unknown Token"),
    symbol: String(attrs.symbol || "TOKEN"),
    decimals: Number(attrs.decimals ?? 6),
    imageUrl: (attrs.image_url as string) || null,
    coingeckoCoinId,
    coingeckoUrl,
    priceUsd: toNum(attrs.price_usd) ?? primaryPool?.priceUsd ?? 0,
    priceChange24h: primaryPool?.priceChange24h ?? null,
    marketCapUsd: toNum(attrs.market_cap_usd),
    fdvUsd: toNum(attrs.fdv_usd),
    primaryPoolAddress: primaryPool?.poolAddress ?? null,
    pools: topPools,
    spread,
    ohlcv,
    trades,
  };
}

export async function fetchSolanaTradingRadar(): Promise<{
  trending: RadarPoolOpportunity[];
  newPools: RadarPoolOpportunity[];
}> {
  const [trendSettled, newSettled] = await Promise.allSettled([
    fetchOnchain<Record<string, unknown>>(
      `/networks/solana/trending_pools?include=base_token`,
      45_000
    ),
    fetchOnchain<Record<string, unknown>>(
      `/networks/solana/new_pools?include=base_token`,
      45_000
    ),
  ]);

  const parseList = (
    payload: Record<string, unknown> | null,
    isNew: boolean
  ): RadarPoolOpportunity[] => {
    if (!payload) return [];
    const pools = (payload.data ?? []) as Array<Record<string, unknown>>;
    const included = (payload.included ?? []) as Array<Record<string, unknown>>;
    const tokenMap = new Map<string, Record<string, unknown>>();
    for (const inc of included) {
      if (inc.type === "token" && typeof inc.id === "string") {
        tokenMap.set(inc.id, (inc.attributes ?? {}) as Record<string, unknown>);
      }
    }

    const seen = new Set<string>();
    const out: RadarPoolOpportunity[] = [];
    for (const pool of pools) {
      const a = (pool.attributes ?? {}) as Record<string, unknown>;
      const rels = (pool.relationships ?? {}) as Record<
        string,
        Record<string, Record<string, string>>
      >;
      const baseId = rels?.base_token?.data?.id;
      if (!baseId) continue;
      const addr = baseId.replace(/^solana_/, "");
      if (
        seen.has(addr) ||
        addr === "So11111111111111111111111111111111111111112" ||
        addr === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
      ) {
        continue;
      }
      seen.add(addr);

      const tok = tokenMap.get(baseId);
      const liq = toNum(a.reserve_in_usd) ?? 0;
      const vol = toNum((a.volume_usd as Record<string, string> | undefined)?.h24) ?? 0;
      const priceUsd = toNum(a.base_token_price_usd) ?? 0;
      if (priceUsd <= 0 || liq < 2_000) continue;

      const chg = toNum(
        (a.price_change_percentage as Record<string, string> | undefined)?.h24
      );
      const tx24 = (a.transactions as Record<string, Record<string, number>> | undefined)?.h24;
      const buys = Number(tx24?.buys ?? 0);
      const sells = Number(tx24?.sells ?? 0);
      const tot = buys + sells;

      out.push({
        address: addr,
        poolAddress: String(a.address || String(pool.id ?? "").replace(/^solana_/, "")),
        name: String(tok?.name || String(a.name || "Token").split("/")[0].trim()),
        symbol: String(tok?.symbol || String(a.name || "TOKEN").split("/")[0].trim()),
        imageUrl: (tok?.image_url as string) || null,
        dex: formatDexName(rels?.dex?.data?.id || "Solana DEX"),
        priceUsd,
        priceChange24h: chg,
        liquidityUsd: liq,
        volume24hUsd: vol,
        turnoverRatio: liq > 0 ? vol / liq : 0,
        buys24h: buys,
        sells24h: sells,
        buyPressurePct: tot > 0 ? (buys / tot) * 100 : 50,
        isNew,
      });
      if (out.length >= 14) break;
    }
    return out;
  };

  return {
    trending: parseList(
      trendSettled.status === "fulfilled" ? trendSettled.value.data : null,
      false
    ),
    newPools: parseList(
      newSettled.status === "fulfilled" ? newSettled.value.data : null,
      true
    ),
  };
}

export async function searchSolanaTokens(query: string): Promise<SearchTokenItem[]> {
  const clean = query.trim();
  if (!clean) return [];

  const res = await fetchOnchain<Record<string, unknown>>(
    `/search/pools?query=${encodeURIComponent(clean)}&network=solana&include=base_token`,
    25_000
  );
  const pools = (res.data?.data ?? []) as Array<Record<string, unknown>>;
  const included = (res.data?.included ?? []) as Array<Record<string, unknown>>;
  const tokenMap = new Map<string, Record<string, unknown>>();
  for (const inc of included) {
    if (inc.type === "token" && typeof inc.id === "string") {
      tokenMap.set(inc.id, (inc.attributes ?? {}) as Record<string, unknown>);
    }
  }

  const seen = new Set<string>();
  const results: SearchTokenItem[] = [];
  for (const pool of pools) {
    const a = (pool.attributes ?? {}) as Record<string, unknown>;
    const rels = (pool.relationships ?? {}) as Record<
      string,
      Record<string, Record<string, string>>
    >;
    const baseId = rels?.base_token?.data?.id;
    if (!baseId) continue;
    const addr = baseId.replace(/^solana_/, "");
    if (seen.has(addr)) continue;
    seen.add(addr);

    const tok = tokenMap.get(baseId);
    const chg = toNum(
      (a.price_change_percentage as Record<string, string> | undefined)?.h24
    );
    const vol = toNum((a.volume_usd as Record<string, string> | undefined)?.h24) ?? 0;

    results.push({
      address: addr,
      name: String(tok?.name || String(a.name || "").split("/")[0].trim() || "Token"),
      symbol: String(tok?.symbol || String(a.name || "").split("/")[0].trim() || "TOKEN"),
      imageUrl: (tok?.image_url as string) || null,
      priceUsd: toNum(a.base_token_price_usd),
      priceChange24h: chg,
      liquidityUsd: toNum(a.reserve_in_usd) ?? 0,
      volume24hUsd: vol,
      dex: formatDexName(rels?.dex?.data?.id || "Solana DEX"),
    });
  }

  // Rank canonical actively traded tokens first by 24h volume + liquidity
  results.sort((a, b) => b.volume24hUsd * 2 + b.liquidityUsd - (a.volume24hUsd * 2 + a.liquidityUsd));
  return results.slice(0, 8);
}

const CORE_SPREAD_MARKETS: Array<{
  address: string;
  symbol: string;
  name: string;
  imageUrl: string;
}> = [
  {
    address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    imageUrl: "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
  },
  {
    address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    imageUrl: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
  },
  {
    address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    imageUrl: "https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428",
  },
  {
    address: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    symbol: "PYTH",
    name: "Pyth Network",
    imageUrl: "https://coin-images.coingecko.com/coins/images/31924/large/pyth.png?1701245725",
  },
  {
    address: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
    symbol: "RAY",
    name: "Raydium",
    imageUrl: "https://coin-images.coingecko.com/coins/images/13928/large/PSigc4ie_400x400.jpg?1696513668",
  },
  {
    address: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
    symbol: "JTO",
    name: "Jito",
    imageUrl: "https://coin-images.coingecko.com/coins/images/33228/large/jto.png?1701137022",
  },
  {
    address: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE",
    symbol: "ORCA",
    name: "Orca",
    imageUrl: "https://coin-images.coingecko.com/coins/images/17547/large/Orca_Logo.png?1696517083",
  },
  {
    address: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    symbol: "POPCAT",
    name: "Popcat",
    imageUrl: "https://coin-images.coingecko.com/coins/images/33760/large/image.jpg?1702964227",
  },
  {
    address: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS",
    symbol: "KMNO",
    name: "Kamino",
    imageUrl: "https://coin-images.coingecko.com/coins/images/35801/large/Kamino_200x200.png?1767944671",
  },
  {
    address: "So11111111111111111111111111111111111111112",
    symbol: "SOL",
    name: "Solana",
    imageUrl: "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989",
  },
  {
    address: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
    symbol: "MEW",
    name: "cat in a dogs world",
    imageUrl: "https://coin-images.coingecko.com/coins/images/36440/large/MEW.png?1711442286",
  },
  {
    address: "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82",
    symbol: "BOME",
    name: "BOOK OF MEME",
    imageUrl: "https://coin-images.coingecko.com/coins/images/36071/large/bome.png?1710407255",
  },
  {
    address: "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7",
    symbol: "DRIFT",
    name: "Drift",
    imageUrl: "https://coin-images.coingecko.com/coins/images/37509/large/DRIFT.png?1715842607",
  },
  {
    address: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof",
    symbol: "RENDER",
    name: "Render",
    imageUrl: "https://coin-images.coingecko.com/coins/images/11636/large/rndr.png?1696511529",
  },
  {
    address: "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux",
    symbol: "HNT",
    name: "Helium",
    imageUrl: "https://coin-images.coingecko.com/coins/images/4284/large/helium_logo_use.png?1748092589",
  },
  {
    address: "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ",
    symbol: "W",
    name: "Wormhole",
    imageUrl: "https://coin-images.coingecko.com/coins/images/35087/large/W_Token_%283%29.png?1758122686",
  },
  {
    address: "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4",
    symbol: "JLP",
    name: "Jupiter Perps LP",
    imageUrl: "https://coin-images.coingecko.com/coins/images/33094/large/jlp.png?1700631386",
  },
  {
    address: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
    symbol: "FARTCOIN",
    name: "Fartcoin",
    imageUrl: "https://coin-images.coingecko.com/coins/images/50891/large/fart.jpg?1729503972",
  },
];

export async function fetchCrossDexSpreadScanner(): Promise<SpreadScannerItem[]> {
  const cached = getCached<SpreadScannerItem[]>("cg:spread_scanner_v1");
  if (cached) return cached;

  const settled = await Promise.allSettled(
    CORE_SPREAD_MARKETS.map(async (m): Promise<SpreadScannerItem | null> => {
      const res = await fetchOnchain<Record<string, unknown>>(
        `/networks/solana/tokens/${encodeURIComponent(m.address)}/pools?page=1`,
        60_000
      );
      const rawPools = (res.data?.data ?? []) as Array<Record<string, unknown>>;
      if (!Array.isArray(rawPools) || rawPools.length === 0) return null;

      const lower = m.address.toLowerCase();
      const parsed: Array<{
        dex: string;
        priceUsd: number;
        liquidityUsd: number;
        volume24hUsd: number;
        priceChange24h: number | null;
        isBase: boolean;
      }> = [];

      for (const p of rawPools) {
        const pa = (p.attributes ?? {}) as Record<string, unknown>;
        const rels = (p.relationships ?? {}) as Record<
          string,
          Record<string, Record<string, string>>
        >;
        const baseId = String(rels?.base_token?.data?.id ?? "")
          .replace(/^solana_/, "")
          .toLowerCase();
        const isBase = baseId === lower;
        const priceUsd = isBase
          ? toNum(pa.base_token_price_usd)
          : toNum(pa.quote_token_price_usd) ?? toNum(pa.base_token_price_usd);
        const liquidityUsd = toNum(pa.reserve_in_usd) ?? 0;
        const volume24hUsd =
          toNum((pa.volume_usd as Record<string, string> | undefined)?.h24) ?? 0;
        const priceChange24h = toNum(
          (pa.price_change_percentage as Record<string, string> | undefined)?.h24
        );
        if (!priceUsd || priceUsd <= 0 || liquidityUsd < 10_000) continue;

        parsed.push({
          dex: formatDexName(rels?.dex?.data?.id || "Solana DEX"),
          priceUsd,
          liquidityUsd,
          volume24hUsd,
          priceChange24h,
          isBase,
        });
      }

      const baseOnly = parsed.filter((x) => x.isBase);
      const effective = baseOnly.length >= 2 ? baseOnly : parsed;
      if (effective.length === 0) return null;
      effective.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
      const top = effective.slice(0, 8);
      const refPrice = top[0].priceUsd;

      // Keep only actively traded pools within ±15% of primary pool price so dead/stale pools never distort bps
      const activePools = top.filter(
        (x) =>
          x.volume24hUsd >= 1_000 &&
          refPrice > 0 &&
          Math.abs(x.priceUsd - refPrice) / refPrice <= 0.15
      );
      const spreadCandidates = activePools.length >= 2 ? activePools : [top[0]];

      const byPrice = [...spreadCandidates].sort((a, b) => a.priceUsd - b.priceUsd);
      const bestBuy = byPrice[0];
      const bestSell = byPrice[byPrice.length - 1];
      const spreadPct =
        bestBuy.priceUsd > 0
          ? ((bestSell.priceUsd - bestBuy.priceUsd) / bestBuy.priceUsd) * 100
          : 0;
      const spreadBps = Math.round(spreadPct * 100);
      const totalLiquidityUsd = top.reduce((acc, x) => acc + x.liquidityUsd, 0);
      const totalVolume24hUsd = top.reduce((acc, x) => acc + x.volume24hUsd, 0);

      return {
        address: m.address,
        symbol: m.symbol,
        name: m.name,
        imageUrl: m.imageUrl,
        priceUsd: top[0].priceUsd,
        priceChange24h: top[0].priceChange24h,
        spreadBps,
        spreadPct,
        bestBuyDex: bestBuy.dex,
        bestBuyPrice: bestBuy.priceUsd,
        bestSellDex: bestSell.dex,
        bestSellPrice: bestSell.priceUsd,
        poolCount: rawPools.length,
        totalLiquidityUsd,
        totalVolume24hUsd,
        estArbPer10kUsd: Number(((10_000 * spreadPct) / 100).toFixed(2)),
      };
    })
  );

  const items = settled
    .filter(
      (r): r is PromiseFulfilledResult<SpreadScannerItem | null> =>
        r.status === "fulfilled" && r.value !== null
    )
    .map((r) => r.value as SpreadScannerItem)
    .sort((a, b) => b.spreadBps - a.spreadBps);

  if (items.length > 0) {
    setCached("cg:spread_scanner_v1", items, 90_000);
  }
  return items;
}
