export type TimeframeKey = "1m" | "5m" | "15m" | "1h" | "4h" | "1d" | "1w" | "all";

export interface DexPoolQuote {
  poolAddress: string;
  dex: string;
  pairName: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24h: number | null;
  buys24h: number;
  sells24h: number;
  buyPressurePct: number;
  createdAt: string | null;
}

export interface CrossDexSpreadSummary {
  bestBuyPool: DexPoolQuote | null;
  bestSellPool: DexPoolQuote | null;
  spreadBps: number;
  spreadPct: number;
  totalPoolsFound: number;
  totalLiquidityUsd: number;
  totalVolume24hUsd: number;
  turnoverRatio: number;
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LiveTradeItem {
  txHash: string;
  kind: "buy" | "sell";
  volumeUsd: number;
  tokenAmount: number;
  priceUsd: number;
  timestamp: string;
  maker: string;
  isWhale: boolean;
}

export interface SlippageCurvePoint {
  sizeSol: number;
  sizeUsd: number;
  priceImpactPct: number;
  outAmountFormatted: string;
  routeLabel: string;
}

export interface TokenMarketTerminalData {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  coingeckoUrl: string;
  priceUsd: number;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  solUsd: number;
  primaryPoolAddress: string | null;
  pools: DexPoolQuote[];
  spread: CrossDexSpreadSummary;
  ohlcv: OhlcvCandle[];
  trades: LiveTradeItem[];
  slippageCurve: SlippageCurvePoint[];
  apiTier: "analyst_pro" | "demo" | "public_geckoterminal";
  updatedAt: string;
}

export interface RadarPoolOpportunity {
  address: string;
  poolAddress: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  dex: string;
  priceUsd: number;
  priceChange24h: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  turnoverRatio: number;
  buys24h: number;
  sells24h: number;
  buyPressurePct: number;
  isNew: boolean;
}

export interface SearchTokenItem {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  priceUsd: number | null;
  priceChange24h: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  dex: string;
}

export interface SpreadScannerItem {
  address: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number;
  priceChange24h: number | null;
  spreadBps: number;
  spreadPct: number;
  bestBuyDex: string;
  bestBuyPrice: number;
  bestSellDex: string;
  bestSellPrice: number;
  poolCount: number;
  totalLiquidityUsd: number;
  totalVolume24hUsd: number;
  estArbPer10kUsd: number;
}

export interface TradeQuoteResult {
  side: "buy" | "sell";
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  outAmountFormatted: string;
  priceImpactPct: number;
  routeHops: string[];
  rawQuote: Record<string, unknown>;
}
