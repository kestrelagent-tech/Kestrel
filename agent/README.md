# Kestrel agent

Kestrel hunts price gaps on Robinhood Stock Tokens on Robinhood Chain (chain 4663).
It compares each token's Uniswap v3 price against USDG with the Robinhood reference
price (bid/ask midpoint x token multiplier), and:

- **dives** (buys with USDG) when the DEX price is at least `ENTRY_GAP` below the reference,
- **climbs out** (sells the same amount) when the gap closes to `EXIT_GAP`, when the price
  falls `STOP` below the entry, or after `TIMEOUT_H` hours.

Pools holding less than `MIN_TVL` USD (default 5,000) are marked thin and never traded, because a
thin pool can show a big gap that disappears the moment you buy.

It is buy-only: a wallet cannot short, so premiums are only shown, never traded.
From Friday 20:00 to Sunday 20:00 New York time the reference price is frozen, so Kestrel
opens nothing new on weekends.

## Paper mode (no wallet, no install)

```bash
node agent.js
```

Every dive and exit goes to `dives.jsonl`; open positions and PnL live in `state.json`.

## Live mode

1. Use a fresh wallet with a small amount of USDG and some ETH for gas on Robinhood Chain.
2. `cp .env.example .env`, set `PRIVATE_KEY`, set `LIVE=1`.
3. `npm install`
4. `node agent.js`

Live mode approves USDG and each traded token to Uniswap SwapRouter02 once, quotes every
swap with QuoterV2 and refuses fills worse than `SLIPPAGE`.

Run it 24/7 with pm2: `npx pm2 start agent.js --name kestrel`.

## Contracts used

| Contract | Address |
|---|---|
| USDG | 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168 |
| UniswapV3Factory | 0x1f7d7550b1b028f7571e69a784071f0205fd2efa |
| QuoterV2 | 0x33e885ed0ec9bf04ecfb19341582aadcb4c8a9e7 |
| SwapRouter02 | 0xcaf681a66d020601342297493863e78c959e5cb2 |

Stock token addresses come live from `https://api.robinhood.com/rhj/assets`.

## Risks

Gaps can widen before they close. Thin pools move fast. Stock Tokens are restricted in some
jurisdictions. Never put more in the agent wallet than you can lose. Not financial advice.
