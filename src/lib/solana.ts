import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";

export function isValidSolanaAddress(address: string): boolean {
  try {
    const pk = new PublicKey(address.trim());
    return PublicKey.isOnCurve(pk.toBytes()) || address.trim().length >= 32;
  } catch {
    return false;
  }
}

export function getSolanaConnection(): Connection {
  const rpcUrl =
    process.env.SOLANA_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
    "https://api.mainnet-beta.solana.com";
  return new Connection(rpcUrl, "confirmed");
}

export async function fetchWalletBalances(walletAddress: string, tokenMint?: string) {
  const conn = getSolanaConnection();
  const ownerPk = new PublicKey(walletAddress);

  const tasks: [Promise<number>, Promise<number | null>] = [
    conn.getBalance(ownerPk),
    tokenMint && isValidSolanaAddress(tokenMint)
      ? conn
          .getParsedTokenAccountsByOwner(ownerPk, { mint: new PublicKey(tokenMint) })
          .then((res) => {
            let sum = 0;
            for (const item of res.value) {
              const amt = (
                item.account.data as {
                  parsed?: { info?: { tokenAmount?: { uiAmount?: number | null } } };
                }
              )?.parsed?.info?.tokenAmount?.uiAmount;
              if (typeof amt === "number" && Number.isFinite(amt)) sum += amt;
            }
            return sum;
          })
          .catch(() => 0)
      : Promise.resolve(null),
  ];

  const [lamportsSettled, tokenBalSettled] = await Promise.allSettled(tasks);
  const lamports = lamportsSettled.status === "fulfilled" ? lamportsSettled.value : 0;
  const tokenBalance = tokenBalSettled.status === "fulfilled" ? tokenBalSettled.value : null;

  return {
    sol: lamports / LAMPORTS_PER_SOL,
    tokenBalance,
  };
}
