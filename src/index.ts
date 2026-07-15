import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { ArcAgent } from "./agent.js";
import { APP_KIT_CHAIN } from "./config.js";

function usage() {
  console.log(`
Arc Testnet Agent — chain: ${APP_KIT_CHAIN} (id 5042002)

Usage:
  npm start -- address
  npm start -- balance
  npm start -- receive [--watch] [--token USDC]
  npm start -- send <to> <amount> [token]
  npm start -- swap <tokenIn> <tokenOut> <amountIn>
  npm start -- bridge <amount> [toChain]
  npm start -- interactive

Examples:
  npm start -- balance
  npm start -- send 0xabc... 1.00 USDC
  npm start -- swap USDC EURC 1.00
  npm start -- bridge 1.00 Base_Sepolia
  npm start -- receive --watch

Env (.env):
  PRIVATE_KEY   required (0x-prefixed)
  KIT_KEY       required for send + swap (console.circle.com → Kit Key)
  DEFAULT_BRIDGE_TO   optional, default Base_Sepolia

Faucet: https://faucet.circle.com
Explorer: https://testnet.arcscan.app
`.trim());
}

async function interactive(agent: ArcAgent) {
  const rl = createInterface({ input, output });
  console.log(`Interactive mode. Wallet: ${agent.address}`);
  console.log("Commands: balance | receive | send | swap | bridge | help | quit");

  try {
    while (true) {
      const line = (await rl.question("> ")).trim();
      if (!line) continue;
      const [cmd, ...rest] = line.split(/\s+/);
      if (cmd === "quit" || cmd === "exit") break;
      if (cmd === "help") {
        usage();
        continue;
      }
      await dispatch(agent, [cmd, ...rest]);
    }
  } finally {
    rl.close();
  }
}

async function dispatch(agent: ArcAgent, args: string[]) {
  const [cmd, ...rest] = args;
  switch (cmd) {
    case "help":
    case "--help":
    case "-h":
      usage();
      return;
    case "address": {
      console.dir(agent.receiveInfo(), { depth: null, colors: true });
      return;
    }
    case "balance": {
      const bal = await agent.balance();
      console.dir(bal, { depth: null, colors: true });
      return;
    }
    case "receive": {
      const watch = rest.includes("--watch");
      const tokenIdx = rest.indexOf("--token");
      const token = tokenIdx >= 0 ? rest[tokenIdx + 1] : "USDC";
      console.dir(agent.receiveInfo(), { depth: null, colors: true });
      if (watch) {
        const result = await agent.watchReceive({ token });
        console.dir(result, { depth: null, colors: true });
      }
      return;
    }
    case "send": {
      const [to, amount, token = "USDC"] = rest;
      if (!to || !amount) throw new Error("Usage: send <to> <amount> [token]");
      await agent.send(to, amount, token);
      return;
    }
    case "swap": {
      const [tokenIn, tokenOut, amountIn] = rest;
      if (!tokenIn || !tokenOut || !amountIn) {
        throw new Error("Usage: swap <tokenIn> <tokenOut> <amountIn>");
      }
      await agent.swap(tokenIn, tokenOut, amountIn);
      return;
    }
    case "bridge": {
      const [amount, toChain] = rest;
      if (!amount) throw new Error("Usage: bridge <amount> [toChain]");
      await agent.bridge(amount, toChain);
      return;
    }
    case "interactive":
      await interactive(agent);
      return;
    default:
      usage();
      throw new Error(`Unknown command: ${cmd}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    usage();
    process.exitCode = 0;
    return;
  }

  const agent = ArcAgent.create();
  console.log(`Network: ${APP_KIT_CHAIN} | Wallet: ${agent.address}`);
  await dispatch(agent, args);
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
