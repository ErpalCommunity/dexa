import { Suspense } from "react";
import { DexaTerminal } from "@/components/DexaTerminal";

export default function TerminalPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#07080D]" />}>
      <DexaTerminal />
    </Suspense>
  );
}
