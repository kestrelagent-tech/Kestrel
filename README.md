# Kestrel

Kestrel hunts price gaps on Robinhood Stock Tokens on Robinhood Chain (chain 4663).

It compares each stock token's Uniswap v3 price against USDG with the real market
reference price from Robinhood, then dives (buys) when the on-chain price slips below
the reference and climbs out when the gap closes.

Live dashboard: https://kestrel-lilac.vercel.app

## What is in this repo

| Path | What it does |
|---|---|
| `index.html` | The dashboard: horizon chart, live board and dive log |
| `api/scan.js` | Vercel function that returns the current gap of every stock token |
| `lib/core.js` | The scanner, shared by the dashboard and the agent. No dependencies |
| `agent/` | The trading agent you run on your own machine |

## How a gap is measured

- **Reference price:** bid and ask midpoint from `https://api.robinhood.com/rhj/prices`,
  multiplied by the token's current multiplier from `/rhj/assets`.
- **On-chain price:** `slot0` of the deepest Uniswap v3 pool between the token and USDG.
- **Gap:** `(on-chain - reference) / reference`.

From Friday 8 pm to Sunday 8 pm New York time the reference price is frozen, so gaps
are shown but no new dives are opened.

## Run the agent

```bash
cd agent
node agent.js                      # paper mode: no wallet, no install
npm install                        # live mode only
LIVE=1 PRIVATE_KEY=0x... node agent.js
```

Settings live in `agent/.env.example`. See [`agent/README.md`](agent/README.md) for the
full guide.

## Deploy the dashboard

Import this repo into Vercel with no framework preset and no build command. The page is
static and `api/scan.js` runs as a Node function. Set `RPC_URL` to use your own
Robinhood Chain RPC instead of the public one.

## Contracts

| Contract | Address |
|---|---|
| USDG | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` |
| UniswapV3Factory | `0x1f7d7550b1b028f7571e69a784071f0205fd2efa` |
| QuoterV2 | `0x33e885ed0ec9bf04ecfb19341582aadcb4c8a9e7` |
| SwapRouter02 | `0xcaf681a66d020601342297493863e78c959e5cb2` |

## Risks

Gaps can widen before they close, and thin pools move fast. Stock Tokens are restricted
in some jurisdictions. Never put more in the agent wallet than you can lose. Nothing
here is financial advice.

Kestrel is independent and not affiliated with Robinhood or Uniswap.
