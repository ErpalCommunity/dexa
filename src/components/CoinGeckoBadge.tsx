"use client";

import { ArrowUpRight } from "lucide-react";

export function CoinGeckoBadge({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="https://www.coingecko.com/en/api?utm_source=dexa&utm_medium=referral"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-8 items-center gap-2 rounded-full bg-[#0D1020] px-3 text-xs font-bold tracking-tight text-[#CBD5E1] transition hover:bg-[#14182D] hover:text-white"
    >
      <img
        src="/coingecko.png"
        alt="CoinGecko"
        width={16}
        height={16}
        className="h-4 w-4 shrink-0 rounded-full object-cover"
      />
      <span>{compact ? "CoinGecko API" : "Data provided by CoinGecko"}</span>
      <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A7]" strokeWidth={2.5} />
    </a>
  );
}
