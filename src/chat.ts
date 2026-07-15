import { ArcAgent, setAgentQuiet } from "./agent.js";
import { HELP_TEXT, parseIntent, type Intent } from "./intent.js";

setAgentQuiet(true);

type PendingAction =
  | { kind: "send"; to: string; amount: string; token: string }
  | { kind: "swap"; tokenIn: string; tokenOut: string; amountIn: string }
  | { kind: "bridge"; amount: string; toChain?: string };

type ChatResponse = {
  reply: string;
  data?: unknown;
  pending?: boolean;
  explorerUrl?: string;
};

const sessions = new Map<string, { pending?: PendingAction }>();

function getSession(id: string) {
  let s = sessions.get(id);
  if (!s) {
    s = {};
    sessions.set(id, s);
  }
  return s;
}

function short(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
  } catch {
    return String(value);
  }
}

function findExplorer(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const obj = payload as Record<string, unknown>;
  if (typeof obj.explorerUrl === "string") return obj.explorerUrl;
  if (obj.result && typeof obj.result === "object") {
    const r = obj.result as Record<string, unknown>;
    if (typeof r.explorerUrl === "string") return r.explorerUrl;
  }
  return undefined;
}

let agentSingleton: ArcAgent | null = null;

export function getAgent(): ArcAgent {
  if (!agentSingleton) agentSingleton = ArcAgent.create();
  return agentSingleton;
}

export async function handleChat(sessionId: string, message: string): Promise<ChatResponse> {
  const agent = getAgent();
  const session = getSession(sessionId);
  const intent = parseIntent(message);

  if (intent.type === "confirm") {
    if (!session.pending) {
      return { reply: "Không có lệnh đang chờ xác nhận. Hãy nói ví dụ: swap 1 usdc sang eurc" };
    }
    const pending = session.pending;
    session.pending = undefined;
    return executePending(agent, pending);
  }

  if (intent.type === "cancel") {
    session.pending = undefined;
    return { reply: "Đã hủy lệnh đang chờ." };
  }

  switch (intent.type) {
    case "help":
      return { reply: HELP_TEXT };
    case "balance": {
      const data = await agent.balance();
      const lines = (data.tokens as Array<{ symbol?: string; formatted?: string; error?: string }>)
        .map((t) =>
          t.error ? `• ${t.symbol}: lỗi (${t.error})` : `• ${t.symbol}: ${t.formatted}`,
        )
        .join("\n");
      return {
        reply: `Số dư trên Arc Testnet\nĐịa chỉ: ${data.address}\nGas (native USDC): ${data.nativeGasUsdc18}\n${lines}`,
        data,
      };
    }
    case "address": {
      const data = agent.receiveInfo();
      return {
        reply: `Địa chỉ nhận trên Arc Testnet:\n\`${data.address}\`\nExplorer: ${data.explorer}\nFaucet: ${data.faucet}`,
        data,
      };
    }
    case "receive": {
      const data = agent.receiveInfo();
      return {
        reply: `Gửi token về địa chỉ này trên Arc Testnet:\n\`${data.address}\`\nMở explorer: ${data.explorer}`,
        data,
      };
    }
    case "send": {
      const preview = await agent.previewSend(intent.to, intent.amount, intent.token);
      session.pending = {
        kind: "send",
        to: intent.to,
        amount: intent.amount,
        token: intent.token,
      };
      return {
        reply: `Xem trước gửi ${intent.amount} ${intent.token} → ${intent.to}\n\nƯớc tính:\n\`\`\`\n${short(preview.estimate)}\n\`\`\`\nTrả lời **ok** để thực hiện, hoặc **hủy**.`,
        data: preview,
        pending: true,
      };
    }
    case "swap": {
      const preview = await agent.previewSwap(intent.tokenIn, intent.tokenOut, intent.amountIn);
      session.pending = {
        kind: "swap",
        tokenIn: intent.tokenIn,
        tokenOut: intent.tokenOut,
        amountIn: intent.amountIn,
      };
      const out = (preview.estimate as { estimatedOutput?: { amount?: string; token?: string } })
        ?.estimatedOutput;
      return {
        reply: `Xem trước swap ${intent.amountIn} ${intent.tokenIn} → ${intent.tokenOut}\nƯớc nhận: **${out?.amount ?? "?"} ${out?.token ?? intent.tokenOut}**\n\nTrả lời **ok** để swap, hoặc **hủy**.`,
        data: preview,
        pending: true,
      };
    }
    case "bridge": {
      const toChain = intent.toChain ?? agent.config.defaultBridgeTo;
      session.pending = { kind: "bridge", amount: intent.amount, toChain };
      return {
        reply: `Xem trước bridge **${intent.amount} USDC**\nArc Testnet → **${toChain}**\n\nLưu ý: chain đích cần gas native (vd. ETH trên Base Sepolia).\nTrả lời **ok** để bridge, hoặc **hủy**.`,
        data: { amount: intent.amount, toChain },
        pending: true,
      };
    }
    case "unknown":
    default:
      return {
        reply: `Mình chưa hiểu: “${(intent as Intent & { raw?: string }).raw ?? message}”\n\n${HELP_TEXT}`,
      };
  }
}

async function executePending(agent: ArcAgent, pending: PendingAction): Promise<ChatResponse> {
  if (pending.kind === "send") {
    const data = await agent.send(pending.to, pending.amount, pending.token);
    const explorerUrl = findExplorer(data.result);
    return {
      reply: `Đã gửi ${pending.amount} ${pending.token}.${explorerUrl ? `\nTx: ${explorerUrl}` : ""}`,
      data,
      explorerUrl,
    };
  }
  if (pending.kind === "swap") {
    const data = await agent.swap(pending.tokenIn, pending.tokenOut, pending.amountIn);
    const explorerUrl = findExplorer(data.result);
    const amountOut = (data.result as { amountOut?: string })?.amountOut;
    return {
      reply: `Swap xong: ${pending.amountIn} ${pending.tokenIn} → ${amountOut ?? "?"} ${pending.tokenOut}.${explorerUrl ? `\nTx: ${explorerUrl}` : ""}`,
      data,
      explorerUrl,
    };
  }
  const data = await agent.bridge(pending.amount, pending.toChain);
  const explorerUrl = findExplorer(data);
  return {
    reply: `Bridge ${pending.amount} USDC → ${pending.toChain ?? "destination"} hoàn tất (hoặc xem chi tiết steps).${explorerUrl ? `\nTx: ${explorerUrl}` : ""}`,
    data,
    explorerUrl,
  };
}
