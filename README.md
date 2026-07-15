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
npm start -- balance
npm start -- address
npm start -- receive [--watch]
npm start -- send <to> <amount> [token]
npm start -- swap USDC EURC 1.00
npm start -- bridge 1.00 Base_Sepolia
```

## Notes

- Arc uses **USDC as gas** (not ETH).
- Bridging to Base Sepolia also needs a small amount of **Base Sepolia ETH** for the mint step.
- Never commit `.env`.
