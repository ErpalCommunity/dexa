# dexa — Solana Cross-DEX Execution & Spread Terminal

[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Solana Mainnet](https://img.shields.io/badge/Solana-Mainnet-14F195?style=flat-square&logo=solana&logoColor=black)](https://solana.com)
[![CoinGecko API](https://img.shields.io/badge/Data-CoinGecko%20API-8DC63F?style=flat-square)](https://www.coingecko.com/en/api)
[![MIT License](https://img.shields.io/badge/License-MIT-222222?style=flat-square)](LICENSE)

> Compare live Solana DEX spreads across Raydium, Orca, Meteora & PumpSwap, inspect real-time OHLCV & whale order flow, simulate Jupiter slippage curves across order sizes, and execute two-way Mainnet swaps from one minimal terminal.

Built from scratch for the **Superteam × CoinGecko Long Tail Hackathon — Trading & Financial Markets with CoinGecko Data** track.

- **Live App:** https://usedexa.fun
- **Terminal Direct Link:** https://usedexa.fun/terminal
- **Repository:** https://github.com/ErpalCommunity/dexa
- **Market Data:** Powered by [CoinGecko API](https://www.coingecko.com/en/api?utm_source=dexa&utm_medium=referral)

---

## Architecture

```mermaid
flowchart LR
  T[Trader / Privy Solana Wallet] --> UI[dexa Terminal + TradingView Pro Charts]
  UI --> SCAN[/api/scanner & /api/token]
  UI --> TRADE[/api/trade/quote & /api/trade/swap]
  UI --> BAL[/api/balance]
  SCAN --> CG[CoinGecko Onchain API: Pools, OHLCV, Trades]
  TRADE --> JUP[Jupiter Routing & Swap v1]
  BAL --> RPC[Solana Mainnet RPC / Helius]
```

---

## Screenshots

### 1. Landing Overview & Live Cross-DEX Arbitrage Spreads (`/`)
![dexa Landing Page](docs/screenshots/landing.png)

### 2. 3-Pane Trading Workspace & Full 8-Tool TradingView Drawing Suite (`/terminal`)
![dexa 3-Pane Trading Workspace](docs/screenshots/radar.png)

### 3. Fullscreen TradingView Pro Chart (`1m`–`ALL`, EMA20/50, Fibonacci, Ruler, R:R)
![dexa Fullscreen TradingView Terminal](docs/screenshots/terminal.png)

### 4. Cross-DEX Arbitrage Simulator & Live Jupiter 4-Size Slippage Curve
![dexa Cross-DEX Arbitrage Simulator](docs/screenshots/spread-matrix.png)

---

## Key Features

- **Live Cross-DEX Spread Scanner & Alerts (`/api/scanner`):** Continuously scans active Solana DEX pools (Meteora, Orca, Raydium, Raydium CLMM, PumpSwap) every 30s, ranking opportunities by live spread (`bps`), Best Buy → Best Sell venue route, and estimated arbitrage edge per `$10K`, with configurable `≥ 50 / 75 / 100 bps` spread alerts.
- **Interactive TradingView Pro Chart (`1m`–`ALL`, `2× Split` & Fullscreen):** Powered by TradingView `lightweight-charts` with multi-page lifetime history (`364+` daily candles / `1,000` intraday bars), `EMA 20/50`, `VOL`, `LOG`, full 8-tool drawing rail (Trendlines, Horizontal Levels, Fibonacci 0–100%, Move Ruler, Long/Short 2:1 R:R, Undo/Clear), side-by-side **`2× Split` DEX comparison**, and edge-to-edge **Fullscreen**.
- **Cross-DEX Arbitrage Simulator & Venue Matrix:** Compares every active pool for the selected token, highlights `BEST BUY` vs `BEST SELL` venues, lets traders click any pool to chart it, and simulates `$1K / $5K / $10K / $25K` Leg 1 → Leg 2 gross spread minus live round-trip Jupiter slippage & fees.
- **OHLCV Strategy Backtester & LP Yield vs IL Planner:** Backtest `EMA 9/21`, `RSI 14`, and `20-Bar Breakout` rules on real CoinGecko pool history with explicit fee/slippage assumptions, Equity Curve vs Buy & Hold, Win Rate, and Max Drawdown; plus estimate real pool Fee APR against Impermanent Loss across price moves for Raydium, Orca & Meteora LPs.
- **Two-Way Execution Desk (`Market` & `Smart Split` Clips) + MEV Guard + 4-Size Slippage Curve:** Simulates live Jupiter impact at `0.5 / 2 / 10 / 25 SOL`, compares single-order vs `3× / 5× Smart Split` slippage savings, surfaces pre-trade MEV risk, connects Phantom/Solflare/Backpack via Privy, reads Helius RPC balances, and executes real Solana Mainnet swaps.

---

## How Coingecko API is used

CoinGecko API is the live market intelligence backbone of `dexa` (implemented in [`src/lib/coingecko.ts`](src/lib/coingecko.ts) with Pro/Analyst → Demo → public fallback, server-side TTL caching, and `Promise.allSettled` null-safety):

1. **Multi-Venue Pool & Spread Engine:** `/onchain/networks/solana/tokens/{address}/pools` fetches all active Solana DEX pools (Raydium, Orca, Meteora, PumpSwap) to compute live cross-DEX spreads in `bps`, Best Buy/Sell venues, aggregate liquidity, 24h volume, Vol/Liq turnover, and per-pool buy/sell pressure.
2. **Token Metadata & Market Telemetry:** `/onchain/networks/solana/tokens/{address}` supplies token logos, decimals, spot price, 24h change, market cap / FDV, and direct CoinGecko asset links.
3. **Interactive Multi-Timeframe OHLCV:** `/onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` powers the `15m`, `1h`, `4h`, and `1d` charts and volume histograms (including switching charts by clicking individual DEX pools in the matrix).
4. **Live Order Flow & Whale Prints:** `/onchain/networks/solana/pools/{pool_address}/trades` feeds the live trade tape and flags whale prints (`≥ $2,500`).
5. **Solana Trading Radar & Search:** `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/new_pools`, `/onchain/search/pools`, and `/simple/price?ids=solana&vs_currencies=usd` power live discovery, volume+liquidity-ranked search, and USD valuation.

All CoinGecko data is visibly attributed with the CoinGecko logo and referral link across the Radar, Execution Terminal, and Footer.

---

## How Solana is used

- **Privy Solana Wallet Integration:** Users connect Phantom, Solflare, or Backpack directly on `solana:mainnet` via `@privy-io/react-auth/solana` (`useConnectWallet`, `useWallets`, `useSignAndSendTransaction`).
- **Onchain Balance Reads (`@solana/web3.js`):** Connected SOL and SPL token balances are read via server-side `/api/balance/[address]` backed by Helius / Solana Mainnet RPC (`getBalance` and `getParsedTokenAccountsByOwner`), keeping RPC credentials strictly server-side.
- **Live Jupiter Smart Routing & Execution:** `/api/trade/quote` and `/api/trade/swap` simulate live 4-size slippage curves (`0.5 / 2 / 10 / 25 SOL`), compute two-way `BUY` & `SELL` quotes with hop-by-hop routes and custom slippage bps, build Mainnet `VersionedTransaction` payloads, and execute signed swaps with instant Solscan transaction links.

---

## Local Setup

### 1. Clone & install

```bash
git clone https://github.com/ErpalCommunity/dexa.git
cd dexa
npm install --legacy-peer-deps
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your keys (never commit `.env.local`):

```bash
cp .env.example .env.local
```

Required / optional variables (see [`.env.example`](.env.example)):
- `COINGECKO_API_KEY` — CoinGecko Pro / Analyst API key (optional; uses Pro endpoint when set)
- `COINGECKO_DEMO_API_KEY` — CoinGecko Demo API key (fallback when Pro key is unset)
- `SOLANA_RPC_URL` — Server-side Solana Mainnet RPC URL (e.g. Helius; falls back to public mainnet-beta RPC)
- `NEXT_PUBLIC_PRIVY_APP_ID` — Privy App ID for Solana wallet modal (optional; falls back to injected Phantom/Solflare if omitted)

### 3. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Attribution

Market, pool, OHLCV, and onchain trade data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=dexa&utm_medium=referral).
