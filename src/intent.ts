export type Intent =
  | { type: "help" }
  | { type: "balance" }
  | { type: "address" }
  | { type: "receive"; watch?: boolean; token?: string }
  | { type: "send"; to: string; amount: string; token: string }
  | { type: "swap"; tokenIn: string; tokenOut: string; amountIn: string }
  | { type: "bridge"; amount: string; toChain?: string }
  | { type: "confirm" }
  | { type: "cancel" }
  | { type: "unknown"; raw: string };

const ADDR_RE = /0x[a-fA-F0-9]{40}/;
const AMOUNT_RE = /(\d+(?:[.,]\d+)?)/;
const TOKEN_RE = /(USDC|EURC|USDT)/i;

function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/,/g, ".");
}

function mapChain(fragment: string): string | undefined {
  const t = fragment.toLowerCase();
  if (/base/.test(t) && /sepolia|test/.test(t)) return "Base_Sepolia";
  if (/base/.test(t)) return "Base_Sepolia";
  if (/eth/.test(t) && /sepolia/.test(t)) return "Ethereum_Sepolia";
  if (/arbitrum/.test(t)) return "Arbitrum_Sepolia";
  if (/optimism|op\b/.test(t)) return "Optimism_Sepolia";
  if (/solana/.test(t)) return "Solana_Devnet";
  if (/arc/.test(t)) return "Arc_Testnet";
  return undefined;
}

function pickAmount(text: string): string | undefined {
  const m = text.match(AMOUNT_RE);
  if (!m) return undefined;
  return m[1].replace(",", ".");
}

function pickTokens(text: string): string[] {
  const matches = [...text.toUpperCase().matchAll(/USDC|EURC|USDT/g)].map((m) => m[0]);
  return matches;
}

/** Free local intent parser (VI + EN). No LLM / API key required. */
export function parseIntent(message: string): Intent {
  const raw = message.trim();
  const text = normalize(raw);

  if (!text) return { type: "unknown", raw };

  if (/^(ok|okay|yes|y|confirm|xac nhan|dong y|lam di|chay di|go)\b/.test(text)) {
    return { type: "confirm" };
  }
  if (/^(no|n|cancel|huy|dung|thoi)\b/.test(text)) {
    return { type: "cancel" };
  }

  if (
    /^(help|huong dan|tro giup|\?)$/.test(text) ||
    /\b(giup|help|huong dan)\b/.test(text)
  ) {
    return { type: "help" };
  }

  if (
    /\b(balance|so du|kiem tra so du|check balance|bao nhieu|wallet balance)\b/.test(
      text,
    )
  ) {
    return { type: "balance" };
  }

  if (
    /\b(address|dia chi|vi cua toi|my wallet|nhan token|receive address)\b/.test(text) &&
    !/\b(gui|send|chuyen)\b/.test(text)
  ) {
    return { type: "address" };
  }

  if (/\b(receive|nhan|doi tien ve|watch)\b/.test(text) && !/\bsend|gui|swap|bridge\b/.test(text)) {
    const token = text.match(TOKEN_RE)?.[1]?.toUpperCase() ?? "USDC";
    return { type: "receive", watch: /\bwatch|theo doi\b/.test(text), token };
  }

  // swap / đổi
  if (/\b(swap|doi|exchange|chuyen doi)\b/.test(text) || /\bsang\b.+\b(eurc|usdc|usdt)\b/.test(text)) {
    const tokens = pickTokens(raw);
    const amount = pickAmount(text);
    let tokenIn = tokens[0];
    let tokenOut = tokens[1];

    // "1 usdc sang eurc" / "doi usdc thanh eurc"
    if (!tokenOut && /\b(sang|thanh|to|->|→)\b/.test(text)) {
      const parts = text.split(/\b(?:sang|thanh|to|->|→)\b/);
      if (parts.length >= 2) {
        tokenIn = parts[0].match(TOKEN_RE)?.[1]?.toUpperCase() ?? tokenIn;
        tokenOut = parts[1].match(TOKEN_RE)?.[1]?.toUpperCase() ?? tokenOut;
      }
    }

    if (tokenIn && tokenOut && amount) {
      return { type: "swap", tokenIn, tokenOut, amountIn: amount };
    }
    if (tokenIn && tokenOut) {
      return { type: "swap", tokenIn, tokenOut, amountIn: amount ?? "1" };
    }
  }

  // send / gửi
  if (/\b(send|gui|chuyen|transfer)\b/.test(text)) {
    const to = raw.match(ADDR_RE)?.[0];
    const amount = pickAmount(text);
    const token = raw.match(TOKEN_RE)?.[0]?.toUpperCase() ?? "USDC";
    if (to && amount) return { type: "send", to, amount, token };
  }

  // bridge
  if (/\b(bridge|cau noi|chuyen chuoi|cross[- ]?chain)\b/.test(text)) {
    const amount = pickAmount(text) ?? "1";
    const toChain = mapChain(text);
    return { type: "bridge", amount, toChain };
  }

  // short forms: "1 usdc -> eurc"
  if (TOKEN_RE.test(raw) && /\b(sang|thanh|->|→|to)\b/.test(text)) {
    const tokens = pickTokens(raw);
    const amount = pickAmount(text);
    if (tokens.length >= 2 && amount) {
      return { type: "swap", tokenIn: tokens[0], tokenOut: tokens[1], amountIn: amount };
    }
  }

  return { type: "unknown", raw };
}

export const HELP_TEXT = `Bạn có thể chat tự do (tiếng Việt hoặc English), ví dụ:

• số dư / balance
• địa chỉ / address
• swap 1 usdc sang eurc
• gửi 1 usdc tới 0x...
• bridge 1 usdc sang Base Sepolia
• nhận / receive

Với send / swap / bridge, tôi sẽ đưa bản xem trước — trả lời **ok** hoặc bấm Xác nhận để chạy.`;
