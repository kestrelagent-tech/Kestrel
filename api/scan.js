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

export default async function handler(req, res) {
  try {
    if (!last || Date.now() - lastAt > 12000) {
      await loadHints();
      last = await scan();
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
    res.status(502).json({ error: String((e && e.message) || e) });
  }
}
