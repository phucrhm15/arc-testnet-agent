import { createPublicClient, http, formatUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arcTestnet } from "viem/chains";

/** App Kit chain identifier — always Arc Testnet for this agent. */
export const APP_KIT_CHAIN = "Arc_Testnet" as const;

export const USDC_ERC20 = "0x3600000000000000000000000000000000000000" as const;
export const EURC_ERC20 = "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a" as const;

export const ERC20_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

export type AgentConfig = {
  privateKey: Hex;
  kitKey?: string;
  rpcUrl: string;
  defaultBridgeTo: string;
};

export function loadConfig(): AgentConfig {
  const privateKey = process.env.PRIVATE_KEY?.trim();
  if (!privateKey || !privateKey.startsWith("0x") || privateKey.length < 66) {
    throw new Error(
      "PRIVATE_KEY must be set in .env (0x-prefixed hex). See .env.example.",
    );
  }

  return {
    privateKey: privateKey as Hex,
    kitKey: process.env.KIT_KEY?.trim() || undefined,
    rpcUrl: process.env.ARC_RPC_URL?.trim() || "https://rpc.testnet.arc.network",
    defaultBridgeTo: process.env.DEFAULT_BRIDGE_TO?.trim() || "Base_Sepolia",
  };
}

export function requireKitKey(config: AgentConfig): string {
  if (!config.kitKey) {
    throw new Error(
      "KIT_KEY is required for send/swap. Create one at https://console.circle.com (Keys → Kit Key) and add it to .env",
    );
  }
  return config.kitKey;
}

export function getAccount(config: AgentConfig) {
  return privateKeyToAccount(config.privateKey);
}

export function getPublicClient(config: AgentConfig) {
  return createPublicClient({
    chain: arcTestnet,
    transport: http(config.rpcUrl),
  });
}

export function tokenAddress(symbol: string): Address {
  const upper = symbol.toUpperCase();
  if (upper === "USDC") return USDC_ERC20;
  if (upper === "EURC") return EURC_ERC20;
  if (upper.startsWith("0x") && upper.length === 42) return upper as Address;
  throw new Error(`Unknown token "${symbol}". Use USDC, EURC, or a 0x contract address.`);
}

export async function readErc20Balance(
  config: AgentConfig,
  owner: Address,
  symbol: string,
): Promise<{ symbol: string; raw: bigint; formatted: string; decimals: number }> {
  const client = getPublicClient(config);
  const address = tokenAddress(symbol);
  const [raw, decimals, onchainSymbol] = await Promise.all([
    client.readContract({ address, abi: ERC20_ABI, functionName: "balanceOf", args: [owner] }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "symbol" }),
  ]);

  return {
    symbol: onchainSymbol,
    raw,
    decimals,
    formatted: formatUnits(raw, decimals),
  };
}

export async function readNativeUsdcBalance(
  config: AgentConfig,
  owner: Address,
): Promise<{ formatted: string; raw: bigint }> {
  // Native gas USDC on Arc uses 18 decimals in eth_getBalance.
  const client = getPublicClient(config);
  const raw = await client.getBalance({ address: owner });
  return { raw, formatted: formatUnits(raw, 18) };
}
