"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { PrivyProvider, useConnectWallet, usePrivy } from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useSignAndSendTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { LogOut, Wallet } from "lucide-react";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let output = "";
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    output += BASE58_ALPHABET[0];
  }
  for (let i = digits.length - 1; i >= 0; i--) {
    output += BASE58_ALPHABET[digits[i]];
  }
  return output;
}

interface DexaWalletContextValue {
  ready: boolean;
  connected: boolean;
  address: string | null;
  connect: () => void;
  disconnect: () => void;
  signAndSendSwap: (rawTxBytes: Uint8Array) => Promise<string>;
}

const DexaWalletContext = createContext<DexaWalletContextValue | null>(null);

export function useDexaWallet(): DexaWalletContextValue {
  const ctx = useContext(DexaWalletContext);
  if (!ctx) {
    throw new Error("useDexaWallet must be used inside SolanaProvider");
  }
  return ctx;
}

function PrivySolanaBridge({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, logout } = usePrivy();
  const { connectWallet } = useConnectWallet();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();

  const activeWallet = wallets[0] ?? null;
  const address = activeWallet?.address ?? null;
  const connected = Boolean(address);

  const connect = useCallback(() => {
    connectWallet({
      walletChainType: "solana-only",
      walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack"],
    });
  }, [connectWallet]);

  const disconnect = useCallback(async () => {
    try {
      if (
        activeWallet &&
        "disconnect" in activeWallet &&
        typeof activeWallet.disconnect === "function"
      ) {
        await activeWallet.disconnect();
      }
    } catch {
      // ignore disconnect errors
    }
    if (authenticated) {
      try {
        await logout();
      } catch {
        // ignore logout errors
      }
    }
  }, [activeWallet, authenticated, logout]);

  const signAndSendSwap = useCallback(
    async (rawTxBytes: Uint8Array): Promise<string> => {
      if (!activeWallet) {
        throw new Error("Connect a Solana wallet first.");
      }
      const res = await signAndSendTransaction({
        transaction: rawTxBytes,
        wallet: activeWallet,
        chain: "solana:mainnet",
      });
      return encodeBase58(res.signature);
    },
    [activeWallet, signAndSendTransaction]
  );

  const value = useMemo<DexaWalletContextValue>(
    () => ({
      ready,
      connected,
      address,
      connect,
      disconnect,
      signAndSendSwap,
    }),
    [ready, connected, address, connect, disconnect, signAndSendSwap]
  );

  return <DexaWalletContext.Provider value={value}>{children}</DexaWalletContext.Provider>;
}

interface InjectedSolanaProvider {
  publicKey?: PublicKey;
  connect: () => Promise<{ publicKey: PublicKey }>;
  disconnect: () => Promise<void>;
  signAndSendTransaction: (tx: VersionedTransaction) => Promise<{ signature: string }>;
}

function FallbackSolanaBridge({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const getInjected = (): InjectedSolanaProvider | null => {
    if (typeof window === "undefined") return null;
    const w = window as unknown as {
      phantom?: { solana?: InjectedSolanaProvider };
      solana?: InjectedSolanaProvider;
    };
    return w.phantom?.solana || w.solana || null;
  };

  const connect = useCallback(async () => {
    const provider = getInjected();
    if (!provider) {
      setNotice("Configure NEXT_PUBLIC_PRIVY_APP_ID or install Phantom / Solflare.");
      setTimeout(() => setNotice(null), 4500);
      return;
    }
    try {
      const res = await provider.connect();
      setAddress(res.publicKey.toBase58());
      setNotice(null);
    } catch {
      // user rejected
    }
  }, []);

  const disconnect = useCallback(async () => {
    const provider = getInjected();
    if (provider) {
      try {
        await provider.disconnect();
      } catch {
        // ignore
      }
    }
    setAddress(null);
  }, []);

  const signAndSendSwap = useCallback(async (rawTxBytes: Uint8Array): Promise<string> => {
    const provider = getInjected();
    if (!provider) {
      throw new Error("No Solana wallet detected.");
    }
    const tx = VersionedTransaction.deserialize(rawTxBytes);
    const { signature } = await provider.signAndSendTransaction(tx);
    return signature;
  }, []);

  const value = useMemo<DexaWalletContextValue>(
    () => ({
      ready: true,
      connected: Boolean(address),
      address,
      connect,
      disconnect,
      signAndSendSwap,
    }),
    [address, connect, disconnect, signAndSendSwap]
  );

  return (
    <DexaWalletContext.Provider value={value}>
      {children}
      {notice && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl bg-[#14182D] px-3.5 py-2.5 text-xs font-bold text-[#F8FAFC] shadow-2xl">
          {notice}
        </div>
      )}
    </DexaWalletContext.Provider>
  );
}

export function ConnectWalletButton() {
  const { connected, address, connect, disconnect } = useDexaWallet();

  if (connected && address) {
    return (
      <button
        type="button"
        onClick={disconnect}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#14182D] px-3.5 text-xs font-bold tabular-nums text-[#F8FAFC] transition hover:bg-[#1C223D]"
        title="Disconnect wallet"
      >
        <span className="h-2 w-2 rounded-full bg-[#6366F1]" />
        <span>
          {address.slice(0, 4)}…{address.slice(-4)}
        </span>
        <LogOut className="h-3.5 w-3.5 text-[#8B93A7]" strokeWidth={2.5} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={connect}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#F8FAFC] px-3.5 text-xs font-bold tracking-tight text-[#060710] transition hover:bg-[#E2E8F0]"
    >
      <Wallet className="h-3.5 w-3.5" strokeWidth={2.5} />
      <span>Connect</span>
    </button>
  );
}

export function SolanaProvider({ children }: { children: React.ReactNode }) {
  const privyAppId = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim();
  const solanaConnectors = useMemo(
    () => toSolanaWalletConnectors({ shouldAutoConnect: true }),
    []
  );

  if (!privyAppId) {
    return <FallbackSolanaBridge>{children}</FallbackSolanaBridge>;
  }

  return (
    <PrivyProvider
      appId={privyAppId}
      config={{
        loginMethods: ["wallet"],
        appearance: {
          theme: "#0D1020",
          accentColor: "#6366F1",
          logo: "/dexa-mark.svg",
          walletChainType: "solana-only",
          walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack"],
          showWalletLoginFirst: true,
        },
        externalWallets: {
          solana: {
            connectors: solanaConnectors,
            chain: "solana:mainnet",
          },
        },
        embeddedWallets: {
          solana: {
            createOnLogin: "users-without-wallets",
          },
        },
      }}
    >
      <PrivySolanaBridge>{children}</PrivySolanaBridge>
    </PrivyProvider>
  );
}
