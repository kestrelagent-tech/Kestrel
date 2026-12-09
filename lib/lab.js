// Agent Lab: run a holder's own version of Kestrel's rules over the gaps the agent recorded.
// The data is history.json on the data branch: every stock token's gap to its market price, taken on
// each agent run (about every 5 minutes) during market hours, for the last 48 hours, and whether that
// quote passed the agent's checks at that moment (recorded from 9 Dec 2026; older points count as
// unchecked). Pool fees come from the latest snapshot. Nothing here touches a wallet.
//
// What it measures is the gap alone: it treats the market price as unchanged while a position is held
// and assumes the quoted price is filled with no price impact. Both are said on the page.

const RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/";

export const LIMITS = {
  entry: [-0.01, -0.015, -0.02, -0.025, -0.03, -0.04, -0.05],
  exit: [-0.005, -0.003, 0, 0.003],
  holdH: [1, 3, 6, 12],
  size: [4, 10, 25, 100],
  maxPos: [1, 2, 3, 5],
  skipBelow: [-0.08, -0.1, -0.2, -1],
};
// close to the live wallet's settings (agent/agent.js and the workflow)
export const KESTREL = { entry: -0.02, exit: -0.003, holdH: 6, size: 4, maxPos: 2, feeRule: true, trusted: true, skipBelow: -0.08 };

const pick = (list, v, d) => (list.includes(Number(v)) ? Number(v) : d);
export function cleanRules(r) {
  r = r || {};
  return {
    entry: pick(LIMITS.entry, r.entry, KESTREL.entry),
    exit: pick(LIMITS.exit, r.exit, KESTREL.exit),
    holdH: pick(LIMITS.holdH, r.holdH, KESTREL.holdH),
    size: pick(LIMITS.size, r.size, KESTREL.size),
    maxPos: pick(LIMITS.maxPos, r.maxPos, KESTREL.maxPos),
    feeRule: r.feeRule !== false,
    trusted: r.trusted !== false,
    skipBelow: pick(LIMITS.skipBelow, r.skipBelow, KESTREL.skipBelow),
  };
}
export const sameRules = (a, b) => Object.keys(KESTREL).every((k) => a[k] === b[k]);

let memo = null;
export async function labData() {
  if (memo && Date.now() - memo.at < 120_000) return memo.v;
  const get = async (f) => {
    const r = await fetch(RAW + f + "?t=" + Math.floor(Date.now() / 120_000), { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error("data " + r.status);
    return r.json();
  };
  const [hist, snap] = await Promise.all([get("history.json"), get("scan.json")]);
  const meta = {};
  for (const x of snap.rows || []) meta[x.symbol] = { fee: (x.fee || 3000) / 1e6 };
  const events = [];
  let from = Infinity, to = 0, checkedFrom = Infinity;
  for (const [s, pts] of Object.entries(hist.points || {})) {
    if (!meta[s]) continue;
    for (const [t, g, open, ok] of pts) {
      if (!open) continue;
      events.push([t, s, g, ok === 1]);
      if (ok !== undefined && t < checkedFrom) checkedFrom = t;
      if (t < from) from = t;
      if (t > to) to = t;
    }
  }
  events.sort((a, b) => a[0] - b[0]);
  const v = { events, meta, from: from * 60000, to: to * 60000, checkedFrom: checkedFrom < Infinity ? checkedFrom * 60000 : null, tokens: Object.keys(meta).length };
  memo = { v, at: Date.now() };
  return v;
}

const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

export function simulate(data, rules) {
  const R = cleanRules(rules);
  const open = new Map();
  const trades = [];
  function close(s, p, t, g, why) {
    const { fee } = data.meta[s];
    const units = (R.size * (1 - fee)) / (1 + p.g);   // market price taken as 1
    const gross = units * (1 + g);
    const proceeds = gross * (1 - fee);
    trades.push({
      s, t0: p.t * 60000, g0: round(p.g), t1: t * 60000, g1: round(g), why,
      fees: round(R.size * fee + gross * fee), pnl: round(proceeds - R.size),
    });
    open.delete(s);
  }
  for (const [t, s, g, ok] of data.events) {
    const p = open.get(s);
    if (p) {
      if (g >= R.exit) close(s, p, t, g, "gap closed");
      else if (t - p.t >= R.holdH * 60) close(s, p, t, g, "time out");
      continue;
    }
    if (open.size >= R.maxPos || g > R.entry || g < R.skipBelow) continue;
    const m = data.meta[s];
    if (R.trusted && !ok) continue; // quote failed, or was not checked, at that moment
    if (R.feeRule && g > -(2 * m.fee + 0.005)) continue; // the gap must pay both pool fees and leave 0.5%
    open.set(s, { t, g });
  }
  const still = [...open].map(([s, p]) => ({ s, t0: p.t * 60000, g0: round(p.g) }));
  const wins = trades.filter((x) => x.pnl > 0).length;
  const net = trades.reduce((a, x) => a + x.pnl, 0);
  const fees = trades.reduce((a, x) => a + x.fees, 0);
  return {
    rules: R, from: data.from, to: data.to, checkedFrom: data.checkedFrom, tokens: data.tokens,
    summary: { trades: trades.length, wins, net: round(net, 3), fees: round(fees, 3), open: still.length },
    trades: trades.slice(-60).reverse(), open: still,
  };
}
