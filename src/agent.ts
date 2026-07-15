import { inspect } from "node:util";
import { AppKit, BridgeChain } from "@circle-fin/app-kit";
import { createViemAdapterFromPrivateKey } from "@circle-fin/adapter-viem-v2";
import { isAddress, type Address } from "viem";
import {
  APP_KIT_CHAIN,
  getAccount,
  loadConfig,
  readErc20Balance,
  readNativeUsdcBalance,
  requireKitKey,
  type AgentConfig,
} from "./config.js";

function parseBridgeChain(name: string): BridgeChain {
  const value = Object.values(BridgeChain).find((c) => c === name);
  if (!value) {
    const testnets = Object.values(BridgeChain).filter((c) =>
      /Testnet|Sepolia|Devnet|Fuji|Amoy|Apothem/i.test(c),
    );
    throw new Error(
      `Unknown bridge chain "${name}". Testnet options include: ${testnets.join(", ")}`,
    );
  }
  return value;
}

let quiet = false;

export function setAgentQuiet(value: boolean) {
  quiet = value;
}

function print(label: string, value: unknown) {
  if (quiet) return;
  console.log(label);
  console.log(inspect(value, { depth: null, colors: true, compact: false }));
}

export class ArcAgent {
  readonly config: AgentConfig;
  readonly kit: AppKit;
  readonly address: Address;

  private constructor(config: AgentConfig) {
    this.config = config;
    this.kit = new AppKit();
    this.address = getAccount(config).address;
  }

  static create(): ArcAgent {
    return new ArcAgent(loadConfig());
  }

  private adapter() {
    return createViemAdapterFromPrivateKey({
      privateKey: this.config.privateKey,
    });
  }

  /** Show wallet address used to receive funds. */
  receiveInfo() {
    return {
      chain: APP_KIT_CHAIN,
      chainId: 5042002,
      address: this.address,
      faucet: "https://faucet.circle.com",
      explorer: `https://testnet.arcscan.app/address/${this.address}`,
      note: "Send Arc Testnet USDC/EURC to this address. Gas is paid in native USDC.",
    };
  }

  async balance(tokens: string[] = ["USDC", "EURC"]) {
    const native = await readNativeUsdcBalance(this.config, this.address);
    const erc20 = [];
    for (const token of tokens) {
      try {
        erc20.push(await readErc20Balance(this.config, this.address, token));
      } catch (err) {
        erc20.push({
          symbol: token,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return {
      chain: APP_KIT_CHAIN,
      address: this.address,
      nativeGasUsdc18: native.formatted,
      tokens: erc20,
    };
  }

  /** Poll until USDC ERC-20 balance increases (basic receive watcher). */
  async watchReceive(opts: { token?: string; timeoutMs?: number; intervalMs?: number } = {}) {
    const token = opts.token ?? "USDC";
    const timeoutMs = opts.timeoutMs ?? 120_000;
    const intervalMs = opts.intervalMs ?? 5_000;
    const before = await readErc20Balance(this.config, this.address, token);
    const started = Date.now();

    console.log(
      `Watching ${token} at ${this.address} (start=${before.formatted}). Waiting up to ${timeoutMs / 1000}s…`,
    );

    while (Date.now() - started < timeoutMs) {
      await new Promise((r) => setTimeout(r, intervalMs));
      const now = await readErc20Balance(this.config, this.address, token);
      if (now.raw > before.raw) {
        return {
          received: true,
          token,
          before: before.formatted,
          after: now.formatted,
          delta: (Number(now.formatted) - Number(before.formatted)).toString(),
          address: this.address,
        };
      }
      process.stdout.write(".");
    }
    console.log("");
    return {
      received: false,
      token,
      before: before.formatted,
      after: before.formatted,
      address: this.address,
      note: "No incoming transfer detected before timeout.",
    };
  }

  private buildSendParams(to: string, amount: string, token = "USDC") {
    if (!isAddress(to)) throw new Error(`Invalid recipient address: ${to}`);
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new Error('Amount must be a positive number string, e.g. "1.00"');
    }
    const adapter = this.adapter();
    return {
      from: { adapter, chain: APP_KIT_CHAIN },
      to: to as Address,
      amount,
      token: token.toUpperCase(),
      ...(this.config.kitKey ? { config: { kitKey: this.config.kitKey } } : {}),
    };
  }

  private buildSwapParams(
    tokenIn: string,
    tokenOut: string,
    amountIn: string,
    slippageBps = 300,
  ) {
    const kitKey = requireKitKey(this.config);
    const amountNum = Number(amountIn);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new Error('amountIn must be a positive number string, e.g. "1.00"');
    }
    const adapter = this.adapter();
    return {
      from: { adapter, chain: APP_KIT_CHAIN },
      tokenIn: tokenIn.toUpperCase(),
      tokenOut: tokenOut.toUpperCase(),
      amountIn,
      config: { kitKey, slippageBps },
    };
  }

  async previewSend(to: string, amount: string, token = "USDC") {
    const sendParams = this.buildSendParams(to, amount, token);
    const estimate = await this.kit.estimateSend(sendParams);
    return { to, amount, token: token.toUpperCase(), estimate };
  }

  async send(to: string, amount: string, token = "USDC") {
    const sendParams = this.buildSendParams(to, amount, token);
    const estimate = await this.kit.estimateSend(sendParams);
    print("estimateSend", estimate);
    const result = await this.kit.send(sendParams);
    print("send", result);
    return { estimate, result };
  }

  async previewSwap(
    tokenIn: string,
    tokenOut: string,
    amountIn: string,
    slippageBps = 300,
  ) {
    const swapParams = this.buildSwapParams(tokenIn, tokenOut, amountIn, slippageBps);
    const estimate = await this.kit.estimateSwap(swapParams);
    return {
      tokenIn: tokenIn.toUpperCase(),
      tokenOut: tokenOut.toUpperCase(),
      amountIn,
      estimate,
    };
  }

  async swap(tokenIn: string, tokenOut: string, amountIn: string, slippageBps = 300) {
    const swapParams = this.buildSwapParams(tokenIn, tokenOut, amountIn, slippageBps);
    const estimate = await this.kit.estimateSwap(swapParams);
    print("estimateSwap", estimate);
    const result = await this.kit.swap(swapParams);
    print("swap", result);
    return { estimate, result };
  }

  async bridge(amount: string, toChain?: string) {
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new Error("Amount must be a positive number string, e.g. \"1.00\"");
    }

    const destination = parseBridgeChain(toChain ?? this.config.defaultBridgeTo);
    const adapter = this.adapter();

    // Bridge uses CCTP — no kit key required.
    let result = await this.kit.bridge({
      from: { adapter, chain: BridgeChain.Arc_Testnet },
      to: { adapter, chain: destination },
      amount,
    });

    if (result && typeof result === "object" && "state" in result && result.state === "error") {
      console.log("Bridge returned error state — retrying with kit.retryBridge…");
      result = await this.kit.retryBridge(result, {
        from: adapter,
        to: adapter,
      });
    }

    print("bridge", result);
    return result;
  }
}
