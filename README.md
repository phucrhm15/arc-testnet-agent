# Arc Testnet Agent

CLI agent on **Arc Testnet** (chain ID `5042002`) using Circle App Kit for:

- **Send / receive** USDC & EURC
- **Swap** (e.g. USDC → EURC)
- **Bridge** USDC via CCTP (e.g. Arc ↔ Base Sepolia)

## Setup

```bash
npm install
cp .env.example .env
```

Fill `.env`:

| Variable | Required | Notes |
|----------|----------|--------|
| `PRIVATE_KEY` | Yes | `0x`-prefixed EVM key |
| `KIT_KEY` | For swap | Format `KIT_KEY:<id>:<secret>` from [Circle Console](https://console.circle.com) |
| `ARC_RPC_URL` | Optional | Default `https://rpc.testnet.arc.network` |
| `DEFAULT_BRIDGE_TO` | Optional | Default `Base_Sepolia` |

Fund Arc Testnet USDC: https://faucet.circle.com

## Commands

```bash
npm run cli -- balance
npm run cli -- address
npm run cli -- receive [--watch]
npm run cli -- send <to> <amount> [token]
npm run cli -- swap USDC EURC 1.00
npm run cli -- bridge 1.00 Base_Sepolia
```

## Chat UI

Free local chat (no LLM API key) — Vietnamese / English intent parser:

```bash
npm install
npm --prefix web install
npm run chat
```

Open http://localhost:8787

Dev (API + Vite HMR in two terminals):

```bash
npm run dev:server
npm run dev:web
```

Then open http://localhost:5173

## Deploy (public site)

One-click Render (Docker):

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/phucrhm15/arc-testnet-agent)

Set secrets in the Render dashboard:

- `PRIVATE_KEY`
- `KIT_KEY` (format `KIT_KEY:<id>:<secret>`)
- `CHAT_ACCESS_TOKEN` (share only with people allowed to use the agent)

Repo: https://github.com/phucrhm15/arc-testnet-agent

## Notes

- Arc uses **USDC as gas** (not ETH).
- Bridging to Base Sepolia also needs a small amount of **Base Sepolia ETH** for the mint step.
- Never commit `.env`.
