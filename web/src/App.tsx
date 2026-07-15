import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Msg = {
  id: string;
  role: "user" | "agent";
  text: string;
  pending?: boolean;
  explorerUrl?: string;
};

type Health = {
  ok: boolean;
  address?: string;
  chain?: string;
  error?: string;
  authRequired?: boolean;
};

const SUGGESTIONS = [
  "số dư",
  "địa chỉ",
  "swap 1 usdc sang eurc",
  "bridge 1 usdc sang Base Sepolia",
  "help",
];

const TOKEN_KEY = "arc-agent-access-token";

function sessionId() {
  const key = "arc-agent-session";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const id = crypto.randomUUID();
  localStorage.setItem(key, id);
  return id;
}

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/\S+)/g);
  return parts.map((part, i) =>
    part.startsWith("http") ? (
      <a key={i} href={part} target="_blank" rel="noreferrer">
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export default function App() {
  const sid = useMemo(() => sessionId(), []);
  const [health, setHealth] = useState<Health | null>(null);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [tokenInput, setTokenInput] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: "welcome",
      role: "agent",
      text: "Chào bạn — đây là ARC Agent trên Arc Testnet.\nChat miễn phí (không cần LLM API): hỏi số dư, gửi, swap, bridge.\nThử: “swap 1 usdc sang eurc” hoặc “số dư”.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/health")
      .then(async (r) => {
        const data = (await r.json()) as Health;
        setHealth(data);
        if (!data.authRequired) setUnlocked(true);
        else if (localStorage.getItem(TOKEN_KEY)) setUnlocked(true);
      })
      .catch(() => setHealth({ ok: false, error: "Server offline" }));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  function saveToken() {
    const value = tokenInput.trim();
    localStorage.setItem(TOKEN_KEY, value);
    setToken(value);
    setUnlocked(true);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", text: trimmed }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-Id": sid,
          ...(token ? { "X-Access-Token": token } : {}),
        },
        body: JSON.stringify({ message: trimmed }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setUnlocked(false);
        throw new Error(data.error || "Unauthorized");
      }
      if (!res.ok) throw new Error(data.error || "Chat failed");

      setPending(Boolean(data.pending));
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          role: "agent",
          text: data.reply,
          pending: Boolean(data.pending),
          explorerUrl: data.explorerUrl,
        },
      ]);
    } catch (err) {
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          role: "agent",
          text: `Lỗi: ${err instanceof Error ? err.message : String(err)}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  if (health?.authRequired && !unlocked) {
    return (
      <div className="app">
        <header className="hero">
          <h1 className="brand">ARC Agent</h1>
          <p className="tagline">Nhập access token để mở chat công khai an toàn.</p>
        </header>
        <form
          className="composer"
          style={{ gridTemplateColumns: "1fr auto", border: "1px solid var(--line)", padding: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            saveToken();
          }}
        >
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="CHAT_ACCESS_TOKEN"
            style={{
              width: "100%",
              minHeight: 56,
              border: "1px solid var(--line)",
              background: "rgba(0,0,0,0.25)",
              color: "var(--ink)",
              padding: "12px 14px",
            }}
          />
          <button className="send" type="submit">
            Vào
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="hero">
        <h1 className="brand">ARC Agent</h1>
        <p className="tagline">
          Chat tự do với agent trên Arc Testnet — gửi, nhận, swap và bridge USDC. Không tốn phí LLM.
        </p>
        <div className="meta">
          <span>
            Network <strong>{health?.chain ?? "Arc_Testnet"}</strong>
          </span>
          <span>
            Wallet{" "}
            <strong>
              {health?.address
                ? `${health.address.slice(0, 6)}…${health.address.slice(-4)}`
                : health?.ok === false
                  ? "offline"
                  : "…"}
            </strong>
          </span>
        </div>
      </header>

      <div className="suggestions">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => void sendMessage(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>

      <section className="chat" aria-label="Chat with ARC Agent">
        <div className="messages">
          {messages.map((msg) => (
            <div key={msg.id} className={`msg ${msg.role}`}>
              <span className="role">{msg.role === "user" ? "You" : "Agent"}</span>
              <div>{linkify(msg.text)}</div>
              {msg.pending && (
                <div className="pending-actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => void sendMessage("ok")}
                  >
                    Xác nhận
                  </button>
                  <button type="button" disabled={busy} onClick={() => void sendMessage("hủy")}>
                    Hủy
                  </button>
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="typing" aria-live="polite">
              Agent đang xử lý <span />
              <span />
              <span />
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form className="composer" onSubmit={onSubmit}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              pending
                ? "Gõ ok để xác nhận, hoặc hủy…"
                : "Vd: số dư · swap 1 usdc sang eurc · bridge 1 sang Base Sepolia"
            }
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            disabled={busy}
          />
          <button className="send" type="submit" disabled={busy || !input.trim()}>
            Gửi
          </button>
        </form>
      </section>

      <p className="footer-note">Public deploy · access token · confirm before funds move</p>
    </div>
  );
}
