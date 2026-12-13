import {
  CrossDexSpreadSummary,
  DexPoolQuote,
  LiveTradeItem,
  OhlcvCandle,
  RadarPoolOpportunity,
  SearchTokenItem,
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

export async function fetchPoolOhlcv(
  poolAddress: string,
  tf: TimeframeKey = "1h"
): Promise<OhlcvCandle[]> {
  const tfConfig: Record<TimeframeKey, { unit: string; aggregate: number; limit: number }> = {
    "15m": { unit: "minute", aggregate: 15, limit: 48 },
    "1h": { unit: "hour", aggregate: 1, limit: 48 },
    "4h": { unit: "hour", aggregate: 4, limit: 48 },
    "1d": { unit: "day", aggregate: 1, limit: 45 },
  };
  const cfg = tfConfig[tf] || tfConfig["1h"];

  const res = await fetchOnchain<Record<string, unknown>>(
    `/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${cfg.unit}?aggregate=${cfg.aggregate}&limit=${cfg.limit}`,
    30_000
  );

  const list = (
    (res.data?.data as Record<string, unknown> | undefined)?.attributes as
      | Record<string, unknown>
      | undefined
  )?.ohlcv_list as Array<number[]> | undefined;

  if (!Array.isArray(list)) return [];

  return list
    .map((r) => ({
      timestamp: Number(r[0]),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5] ?? 0),
    }))
    .filter((c) => Number.isFinite(c.timestamp) && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);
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

export async function fetchTokenMultiPoolMarket(address: string, tf: TimeframeKey = "1h") {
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

    pools.push({
      poolAddress: String(pa.address || String(p.id ?? "").replace(/^solana_/, "")),
      dex: formatDexName(rels?.dex?.data?.id || "Solana DEX"),
      pairName: String(pa.name ?? "SOL Pool"),
      priceUsd,
      liquidityUsd,
      volume24hUsd,
      priceChange24h: toNum(changes?.h24),
      buys24h,
      sells24h,
      buyPressurePct: totalTx > 0 ? (buys24h / totalTx) * 100 : 50,
      createdAt: (pa.pool_created_at as string) || null,
    });
  }

  pools.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
  const topPools = pools.slice(0, 8);

  // Filter pools with >= $10k liquidity (or fallback to all topPools) for realistic cross-DEX spread
  const liquidPools = topPools.filter((p) => p.liquidityUsd >= 10_000);
  const spreadSet = liquidPools.length >= 2 ? liquidPools : topPools;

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
      if (out.length >= 8) break;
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
