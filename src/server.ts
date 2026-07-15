import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getAgent, handleChat } from "./chat.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const webDist = path.join(root, "web", "dist");
const port = Number(process.env.PORT || 8787);
const accessToken = process.env.CHAT_ACCESS_TOKEN?.trim() || "";

function json(res: import("node:http").ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-Session-Id, X-Access-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(payload);
}

function readBody(req: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function authorized(req: import("node:http").IncomingMessage, bodyToken?: string) {
  if (!accessToken) return true;
  const header = String(req.headers["x-access-token"] || "");
  const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return header === accessToken || bearer === accessToken || bodyToken === accessToken;
}

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

async function serveStatic(res: import("node:http").ServerResponse, urlPath: string) {
  let rel = urlPath === "/" ? "/index.html" : urlPath;
  rel = rel.split("?")[0];
  const filePath = path.join(webDist, rel);
  if (!filePath.startsWith(webDist)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  } catch {
    try {
      const data = await readFile(path.join(webDist, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(data);
    } catch {
      res.writeHead(404).end("UI chưa build. Chạy: npm run build:web");
    }
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  if (url.pathname === "/api/health" && req.method === "GET") {
    try {
      const agent = getAgent();
      json(res, 200, {
        ok: true,
        chain: "Arc_Testnet",
        chainId: 5042002,
        address: agent.address,
        authRequired: Boolean(accessToken),
      });
    } catch (err) {
      json(res, 500, {
        ok: false,
        authRequired: Boolean(accessToken),
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (url.pathname === "/api/chat" && req.method === "POST") {
    try {
      const raw = await readBody(req);
      const body = raw ? JSON.parse(raw) : {};
      if (!authorized(req, body.accessToken)) {
        json(res, 401, { error: "Unauthorized — nhập access token" });
        return;
      }
      const message = String(body.message || "").trim();
      const sessionId = String(req.headers["x-session-id"] || body.sessionId || "default");
      if (!message) {
        json(res, 400, { error: "message is required" });
        return;
      }
      const result = await handleChat(sessionId, message);
      json(res, 200, result);
    } catch (err) {
      json(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  await serveStatic(res, url.pathname);
});

server.listen(port, () => {
  console.log(`Arc Agent chat → http://localhost:${port}`);
  console.log(`API health     → http://localhost:${port}/api/health`);
  if (accessToken) console.log("CHAT_ACCESS_TOKEN is enabled");
});
