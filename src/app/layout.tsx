import type { Metadata } from "next";
import "./globals.css";
import { SolanaProvider } from "@/components/SolanaProvider";

export const metadata: Metadata = {
  title: "dexa — Solana Cross-DEX Execution & Spread Terminal",
  description:
    "Compare live Solana DEX spreads across Raydium, Orca, Meteora & PumpSwap, inspect OHLCV & order flow, simulate Jupiter slippage curves, and execute two-way swaps.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060710] text-[#F8FAFC] antialiased selection:bg-[#6366F1]/30 selection:text-white">
        <SolanaProvider>{children}</SolanaProvider>
      </body>
    </html>
  );
}
