# Changelog

What shipped, by date (UTC). Every entry links to code in this repository or to something on chain.

## 2026-12-10

- Board: if live prices take more than 4 seconds, the agent's latest snapshot shows at once and is swapped for live prices when they arrive. No more empty "Connecting" screen.
- Functions run in one region (Washington, iad1), close to the price sources, so the scan cache stays warm for every visitor instead of starting cold in a second region.

## 2026-12-09 (evening)

- Holders: early access. Signed-in holders can get a push for every discount that passes all of the agent's guards. The X post for the same discount now waits until it has stayed valid for 15 minutes.
- Holders: watchlist lines now go to 10% under market.
- Holders: Agent Lab at /lab. Run your own version of the agent's rules over the last 48 hours of recorded gaps, compare with Kestrel's rules, and save a set to the Lab board.
- Faster on phones: fonts served from the site itself (no Google Fonts round trip), the globe spins at 30 fps without forcing a layout each frame, the scan bar and footer shimmer no longer repaint the page, the 48-hour history loads after the first view, and the hero text shows at once. Lighthouse mobile score on a local build went from 75 to 90.
- Team watchdog: every 10 minutes the site checks that the agent is running, its runs pass, the live wallet has gas and USDG, it has not halted, and the board is up. Problems go to the team's phones by push (api/cron-watch.js).
- History: each recorded gap now also notes whether the quote passed the agent's checks at that moment.

## 2026-12-09

### Agent
- **Board no longer hangs on "Connecting":** visitors in the same 15 s now share one cached scan (the page used to bust
  the cache on every request), the scan gives up after 20 s and serves the last good result, and if the live scan
  fails the board shows the agent's latest snapshot with its age.
- **Status page** at [kestrelfi.xyz/status](https://www.kestrelfi.xyz/status): last run, the last 40 runs, snapshot age, chain, market quotes and the live wallet, checked live.
- **Paper experiment, 9 to 16 Dec:** the paper run enters at 1.5% under market in pools with a 0.05% or 0.3% fee
  (2% elsewhere), with the same guards. Two days of history suggested those dips still clear both fees. The live
  wallet keeps 2% until the week's paper results are in.
- **Trades page** at [kestrelfi.xyz/trades](https://www.kestrelfi.xyz/trades): every live round trip with both transactions,
  the pool fees and the result, plus open positions. New trades store their buy and sell transactions in the state.
- **The first round trip closed:** $QUBT sold when its gap closed, for **-0.04 USDG** ([sell tx](https://robinhoodchain.blockscout.com/tx/0xced87dad9a777634bfd83f843fdb4cdd488b03ba5c9e50ea4dec3659b80d1b81)).
  The gap did close, but the pool charged 1% on the way in and 1% on the way out.
- **Entries now cover the fee out:** the real fill must leave 0.5% after paying the pool fee again when selling
  ([`agent/agent.js`](agent/agent.js)). In a 1% pool that is a fill 1.5% under market, about 2.5% on the pool price.

### Holder features
- **Strict Content Security Policy** on every page: scripts only from the site's own files (every inline script moved to
  [`js/`](js)), no inline handlers, connections only to the site, GitHub raw and the GitHub API, and no framing.
- **Hardened after an independent review:** push alerts go only to real browser push services, with a 5 s timeout and
  in parallel; a vote counts only while its wallet still holds enough (one stake, one counted vote); each Dive game's
  score counts once; sign-in messages are bound to the address they were issued for; errors no longer show internals.
- **[kestrelfi.xyz/holders](https://www.kestrelfi.xyz/holders)** for wallets holding 2,000,000 $KESTREL or more. Sign in with a
  plain-text signature (EIP-4361): no transaction, no approval ([`lib/holders.js`](lib/holders.js), [`api/h.js`](api/h.js)).
- **Phone price alerts:** a watchlist of up to 12 stock tokens with your own line, pushed to your phone, checked every
  5 minutes, at most once every 6 hours per stock, only on trusted quotes ([`api/cron-alerts.js`](api/cron-alerts.js), [`sw.js`](sw.js)).
- **Kestrel Dive weekly leaderboard** for signed-in holders, with scores checked against game length.
- **Votes** on what Kestrel builds next, one per holder wallet ([`polls.json`](polls.json)).

### Earlier the same day
- **First live trade:** the agent wallet bought $QUBT 2.13% under its market price, with a real fill 1.13% under after the
  1% pool fee ([tx](https://robinhoodchain.blockscout.com/tx/0x4543173539a1c6904d1e5c884ab2f0b32dce4d6f0ea870e6fb26f21fa87a638f)).
- **A page for every stock token** at `/t/<TICKER>`, e.g. [kestrelfi.xyz/t/NVDA](https://www.kestrelfi.xyz/t/NVDA): current gap,
  signal and what it means, 48-hour chart, long-run stats and the agent's trades for that token ([`api/t.js`](api/t.js)).
  Listed in a new [sitemap](https://www.kestrelfi.xyz/sitemap.xml).
- **Docs** at [kestrelfi.xyz/docs](https://www.kestrelfi.xyz/docs): every rule with the numbers from the code, $KESTREL facts, risks, FAQ.
- **Faster agent:** Vercel Cron starts the agent's GitHub workflow every 5 minutes ([`api/cron-agent.js`](api/cron-agent.js));
  the key stays in GitHub.
- The latest snapshot is now published to the data branch as `scan.json`.

## 2026-12-08

### Later the same day
- **Agent stats page** at [kestrelfi.xyz/stats](https://www.kestrelfi.xyz/stats) ([`stats.html`](stats.html)), fed by a new
  never-trimmed `stats.json` on the data branch ([`scripts/record-history.mjs`](scripts/record-history.mjs)).
- **Posts to X** for every live trade, with its transaction link, and for new valid discounts
  ([`scripts/notify.mjs`](scripts/notify.mjs)). Telegram support removed.
- **Live trade banner** on the home page once the agent wallet has made a swap.

### Token
- **$KESTREL launched on Pons** at 15:00 UTC. Contract `0x99eEbb870f2a7BBf81610596e92370e6868Cb4b4`,
  listed in [`token.json`](token.json) and on the site's token card.
- **First burn:** 11,701,141 $KESTREL (1.17% of supply) sent to `0x000…dEaD`,
  [tx 0x2996f7bc…](https://robinhoodchain.blockscout.com/tx/0x2996f7bc9392265ecc040ee3e9a32d78d38a2bc0ad294324b8a339de7ded7845).
- **Transparency page** at [kestrelfi.xyz/transparency](https://www.kestrelfi.xyz/transparency): the contract, every
  official wallet with its live balance, and every burn, each checked against its own receipt
  ([`api/token.js`](api/token.js), [`transparency.html`](transparency.html)).
- **Live token stats** on the token card: price, 24h change, liquidity and burned supply.

### Agent
- **Live wallet switched on:** the agent now also runs from a small funded public wallet,
  [`0x6d5f…b599`](https://robinhoodchain.blockscout.com/address/0x6d5f670b6d124718674432d04c6a53c97792b599),
  next to the paper run. It buys only when a discount passes every guard.
- **Guards before real funds** ([`agent/agent.js`](agent/agent.js), [`agent/live.js`](agent/live.js)):
  the real fill, after pool fee and price impact, must still be 1% under the reference; every swap is
  simulated before it is sent; approvals cover only the amount swapped; a total-loss limit stops new entries;
  a repository variable switches the live run on and off.
- **Bad-quote filter** ([`lib/core.js`](lib/core.js)): gaps built on a reference quote wider than 1% bid to ask,
  or deeper than 8% in a deep pool, are flagged instead of traded.

### Site
- Left-hand navigation with icons, a live side card and a phone rail that opens and closes.
- Token detail sheet, a gap log with 48 hours of history, share cards and dive alerts.
- Kestrel Dive, a small game built on the live tickers.
- "What is real and what is simulated" stated on the site, in the README and in [`llms.txt`](llms.txt).

## 2026-12-07

- **First release:** the gap board for every Robinhood Stock Token on Robinhood Chain, comparing each
  Uniswap v3 pool price with Robinhood's reference price ([`lib/core.js`](lib/core.js), [`api/scan.js`](api/scan.js)).
- **Public agent run in paper mode**, every GitHub Actions run logged, state committed to the
  [`data` branch](https://github.com/kestrelagent-tech/Kestrel/tree/data).
- Thin-pool filter, pool caching and RPC back-off, so the board keeps serving during rate limits.
- 3D token globe, light and dark themes, real company logos.
