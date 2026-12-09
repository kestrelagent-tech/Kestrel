import { scan, usePoolHints } from "../lib/core.js";

const HINTS_URL = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/pools.json";
let last = null;
let lastAt = 0;
let hintsAt = 0;

async function loadHints() {
  if (Date.now() - hintsAt < 3600 * 1000) return;
  hintsAt = Date.now();
  try {
    const r = await fetch(HINTS_URL);
    if (r.ok) usePoolHints(await r.json());
  } catch (_) { /* fall back to on-chain discovery */ }
}

const SNAP_URL = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/scan.json";
const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("scan took too long")), ms));

export default async function handler(req, res) {
  try {
    if (!last || Date.now() - lastAt > 12000) {
      await Promise.race([loadHints(), timeout(3000)]).catch(() => {});
      // a slow RPC or quote API must not hang the page: give the live scan 20 s, then fall back
      last = await Promise.race([scan(), timeout(20000)]);
      last.build = process.env.VERCEL_GIT_COMMIT_SHA || null;
      last.sources = { reference: "https://api.robinhood.com/rhj/prices", onchain: "Uniswap v3 slot0 via " + (process.env.RPC_URL ? "private RPC" : "https://rpc.mainnet.chain.robinhood.com") };
      lastAt = Date.now();
    }
    res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=60");
    res.status(200).json(last);
  } catch (e) {
    if (last) {
      // keep the page alive with the most recent good scan while the RPC recovers
      res.setHeader("Cache-Control", "s-maxage=5");
      return res.status(200).json({ ...last, stale: true });
    }
    // a cold instance with no scan yet: serve the agent's latest snapshot from the data branch
    try {
      const r = await Promise.race([fetch(SNAP_URL), timeout(4000)]);
      if (r.ok) {
        const snap = await r.json();
        res.setHeader("Cache-Control", "s-maxage=5");
        return res.status(200).json({ ...snap, stale: true, source: "agent snapshot" });
      }
    } catch (_) { /* nothing to fall back on */ }
    res.status(502).json({ error: String((e && e.message) || e) });
  }
}
