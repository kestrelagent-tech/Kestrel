# Kestrel

[![Kestrel on HEY Research](https://heyresearch.xyz/api/badge/kestrel?style=pill)](https://heyresearch.xyz/project/kestrel)

Kestrel hunts price gaps on Robinhood Stock Tokens on Robinhood Chain (chain 4663).

It compares each stock token's Uniswap v3 price against USDG with the real market
reference price from Robinhood, then dives (buys) when the on-chain price slips below
the reference and climbs out when the gap closes.

Live dashboard: https://www.kestrelfi.xyz

## What is in this repo

| Path | What it does |
|---|---|
| `index.html` | The dashboard: gap map, live board and gap log |
| `api/scan.js` | Vercel function that returns the current gap of every stock token |
| `lib/core.js` | The scanner, shared by the dashboard and the agent. No dependencies |
| `api/og.js`, `api/share.js` | Share image and share page for one token (`/s/NVDA`) |
| `scripts/` | The snapshot recorder and the posts to X |
| `agent/` | The trading agent you run on your own machine |

## How a gap is measured

- **Reference price:** bid and ask midpoint from `https://api.robinhood.com/rhj/prices`,
  multiplied by the token's current multiplier from `/rhj/assets`.
- **On-chain price:** `slot0` of the deepest Uniswap v3 pool between the token and USDG.
- **Gap:** `(on-chain - reference) / reference`.

From Friday 8 pm to Sunday 8 pm New York time the reference price is frozen, so gaps
are shown but no new dives are opened.

## Verify it yourself

Every number on the dashboard can be checked without trusting this site:

- **Raw data:** `https://www.kestrelfi.xyz/api/scan` returns every row the page draws, including
  the pool address, fee tier and pool size.
- **On-chain price:** open any pool address on
  [Blockscout](https://robinhoodchain.blockscout.com) and read `slot0`, or call it yourself on
  `https://rpc.mainnet.chain.robinhood.com` (chain 4663).
- **Reference price:** `https://api.robinhood.com/rhj/prices/<TICKER>`, multiplied by
  `currentMultiplier` from `https://api.robinhood.com/rhj/assets`.
- **Gap history:** the [`data` branch](https://github.com/kestrelagent-tech/Kestrel/tree/data) holds
  `history.json`, written by the `Record gap history` GitHub Action in this repo. It is scheduled
  about every 5 minutes: Vercel Cron calls `api/cron-agent.js`, which starts the workflow on GitHub (the
  agent's key never leaves GitHub). GitHub's own 15-minute schedule stays as a backup.
- **Agent execution:** the same workflow runs `agent/agent.js` once in paper mode (real prices,
  simulated USDG, pool fees included, no wallet) and commits `state.json` and `dives.jsonl` to the
  `data` branch. Every run is listed under the repo's Actions tab.
- **Deployed code:** the footer of the site links the exact commit that is live.

The dashboard only reads public prices and never asks visitors for a wallet. Since 8 Dec 2026 the agent
also runs from one small funded public wallet, which buys only when a discount passes every guard: [`0x6d5f670b6d124718674432d04c6a53c97792b599`](https://robinhoodchain.blockscout.com/address/0x6d5f670b6d124718674432d04c6a53c97792b599),
(it had made no swap yet when switched on), alongside a paper run of the same code.

## Live run (real money)

The workflow can also run the agent with real funds, from a wallet used for nothing else. It stays off
until these are set:

1. Create a fresh wallet and fund it with a small amount of USDG plus a little ETH for gas on Robinhood Chain.
2. Add its private key as the repository secret `LIVE_PRIVATE_KEY` (Settings > Secrets and variables > Actions).
   It is only read inside the Actions run and never written to the repo or the logs.
3. Put the wallet's public address in `live.json`. The site then shows the wallet, its balances, and every
   buy and sell with a link to the transaction.
4. Set the repository variable `LIVE_ENABLED` to `true` (Settings > Secrets and variables > Actions > Variables).
   This is the on/off switch: set it to anything else and the live run stops at the next run.
5. Optional repository variables: `LIVE_SIZE_USDG` (default 10 USDG per entry), `LIVE_MAX_POSITIONS` (default 2)
   and `LIVE_MAX_LOSS_USDG` (default 10: once realized losses reach it, the agent opens nothing new).

Before every buy the agent asks the pool what the trade would really get, after the pool fee and price impact,
and skips it unless that fill is still at least 1% under the reference. Swaps are simulated before they are
sent, approvals cover only the amount being swapped, and a "gap closed" exit is ignored while the reference
quote is too wide to trust.

Exits are checked each time the Action runs. GitHub starts scheduled runs late, so a stop can fill past -4%.

## Posts to X

After each scheduled run, `scripts/notify.mjs` posts to X:

- **every live trade**, buy or sell, with a link to its transaction (the first one is marked "First live trade");
- **new valid discounts** (every guard passed, market open): at most 4 a day and the same token at most once
  every 6 hours. These carry no link, because the X API bills a post with a link at a higher rate.

It stays silent until these repository secrets are set (Settings > Secrets and variables > Actions),
from an X developer app owned by the account that should post:

- `X_CLIENT_ID` and `X_CLIENT_SECRET`: the app's OAuth 2.0 client credentials.
- `X_REFRESH_TOKEN`: from "Generate OAuth 2.0 Access Token" in the console, with the scopes `tweet.read`,
  `users.read`, `tweet.write` and `offline.access` (include refresh token).

X rotates the refresh token on every use, so the newest one is kept between runs in `x-token.enc` on the
`data` branch, encrypted with a key derived from `X_CLIENT_SECRET`. To start over, put a fresh refresh
token in `X_REFRESH_TOKEN`. Apps created before December 2026 can use OAuth 1.0a instead, with
`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN` and `X_ACCESS_SECRET`. Optional variables: `X_DIVES=0` posts trades only,
`X_MAX_DIVES_PER_DAY` changes the daily cap.

## Agent stats

[kestrelfi.xyz/stats](https://www.kestrelfi.xyz/stats) is built from the `data` branch alone: how many
snapshots sat below -2%, how many of those passed every guard, how long each valid discount took to close,
and the paper and live record. The long-running counts live in `stats.json`, which `scripts/record-history.mjs`
updates on every run and never trims.

## Guards against bad quotes

A gap is only a signal when the reference quote is tight (bid to ask within 1%) and, in a deep pool, under 8%.
Outside regular hours some quotes go wide or stale; those rows show as Wide quote or Unverified and are not
traded. Both limits can be changed with `MAX_SPREAD` and `MAX_GAP`.

## What is real and what is simulated

- **Real:** every price on the site (Robinhood API reference, Uniswap v3 on-chain) and the gap log, which lists
  price gaps of 2% or more. Gaps are market readings, not trades.
- **Real:** the live agent wallet [`0x6d5f670b6d124718674432d04c6a53c97792b599`](https://robinhoodchain.blockscout.com/address/0x6d5f670b6d124718674432d04c6a53c97792b599).
  A GitHub Action runs `agent/agent.js` with `LIVE=1`; every buy and sell is an on-chain swap, logged with its
  transaction hash in `live-trades.jsonl` on the `data` branch. It is sized small on purpose.
- **Simulated:** a paper run of the same agent, with real prices and pool fees, kept for comparison.

## Official links

- Site: https://www.kestrelfi.xyz
- X: https://x.com/kestrellfi (double L; @kestrelfi with one L belongs to someone else)
- Code: https://github.com/kestrelagent-tech/Kestrel
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- Transparency: https://www.kestrelfi.xyz/transparency
- Docs: https://www.kestrelfi.xyz/docs
- Trades: https://www.kestrelfi.xyz/trades (every live round trip, both transactions, fees, result)
- Status: https://www.kestrelfi.xyz/status
- Agent stats: https://www.kestrelfi.xyz/stats
- For holders: https://www.kestrelfi.xyz/holders (alerts, Dive leaderboard, votes)

Any other account or contract is not ours.

## $KESTREL

Launched on Pons (Robinhood Chain) on 8 Dec 2026 at 15:00 UTC.

- Contract: `0x99eEbb870f2a7BBf81610596e92370e6868Cb4b4`
- Pons: https://ponsfamily.com/launchpad/0x99eebb870f2a7bbf81610596e92370e6868cb4b4
- Chart: [DexScreener](https://dexscreener.com/robinhood/0x662fff24ee9f012365a8cc38b203e976febdeffc44d6b759effcdb76e63c9dda)

Every official wallet, its live balance and every burn: [kestrelfi.xyz/transparency](https://www.kestrelfi.xyz/transparency).
First burn: 11,701,141 $KESTREL to the dead address, [tx 0x2996f7bc…](https://robinhoodchain.blockscout.com/tx/0x2996f7bc9392265ecc040ee3e9a32d78d38a2bc0ad294324b8a339de7ded7845).

This is the only official contract; it is also listed on [kestrelfi.xyz](https://www.kestrelfi.xyz) and in
`token.json`. The token gives no share of the agent's trades or profits.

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

## License

MIT. See [LICENSE](LICENSE).

## License

Code: MIT, see [LICENSE](LICENSE). The Schibsted Grotesk font files in `brand/fonts/` are under the
SIL Open Font License 1.1, see [brand/fonts/OFL.txt](brand/fonts/OFL.txt).
