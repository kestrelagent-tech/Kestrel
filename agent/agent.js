// Kestrel agent: hovers over Robinhood Stock Tokens, dives (buys) when the Uniswap price
// sits below the reference price, climbs out when the gap closes, the stop hits, or time runs out.
//
// Paper mode (default): no wallet, no packages.   node agent.js
// Live mode: real swaps with USDG on Uniswap v3.  npm install && LIVE=1 PRIVATE_KEY=0x... node agent.js

import fs from "node:fs";
import { scan, marketSession, usePoolHints } from "./lib/core.js";

// ---- load .env if present (no dependency) ----
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const num = (k, d) => (process.env[k] !== undefined && process.env[k] !== "" ? Number(process.env[k]) : d);
const CFG = {
  live: process.env.LIVE === "1",
  pollSec: num("POLL_SEC", 15),
  entryGap: num("ENTRY_GAP", -0.02),   // dive when DEX is >= 2% under reference
  // optional entry line per pool fee tier, e.g. {"500":-0.015,"3000":-0.015}: tiers not listed keep ENTRY_GAP.
  // The paper run uses it to test lower lines in cheap pools before the live wallet ever does.
  tierEntry: (() => { try { return JSON.parse(process.env.TIER_ENTRY || "null"); } catch (_) { return null; } })(),
  exitGap: num("EXIT_GAP", -0.003),    // climb out when the gap is back within 0.3%
  stop: num("STOP", -0.04),            // stop if DEX falls 4% below our entry price
  timeoutH: num("TIMEOUT_H", 6),       // never hold longer than this
  sizeUsdg: num("SIZE_USDG", 25),      // USDG per dive
  maxPos: num("MAX_POSITIONS", 3),
  slippage: num("SLIPPAGE", 0.01),
  minFillGap: num("MIN_FILL_GAP", -0.01), // after fee and price impact the fill must still be 1% under reference
  minEdge: num("MIN_EDGE", 0.005),          // and, after paying the pool fee again on the way out, 0.5% must be left
  maxLossUsdg: num("MAX_LOSS_USDG", 10),  // once realized losses reach this, open nothing new
  only: (process.env.ONLY || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
};

if (process.env.POOL_HINTS && fs.existsSync(process.env.POOL_HINTS)) {
  try { usePoolHints(JSON.parse(fs.readFileSync(process.env.POOL_HINTS, "utf8"))); } catch (_) { /* discover on chain */ }
}

const STATE_FILE = process.env.STATE_FILE || "state.json";
const LOG_FILE = process.env.LOG_FILE || "dives.jsonl";
let state = { positions: {}, closed: [], realizedUsdg: 0 };
if (fs.existsSync(STATE_FILE)) state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
const log = (ev) => {
  const line = { t: new Date().toISOString(), mode: CFG.live ? "live" : "paper", ...ev };
  fs.appendFileSync(LOG_FILE, JSON.stringify(line) + "\n");
  console.log(`[${line.t}] ${ev.type.toUpperCase()} ${ev.symbol || ""} ${ev.note || ""}`);
};

let live = null;
if (CFG.live) {
  const mod = await import("./live.js");
  live = await mod.init();
  console.log(`LIVE mode. Wallet ${live.address}`);
} else {
  console.log("PAPER mode. No real trades. Set LIVE=1 and PRIVATE_KEY to trade for real.");
}
console.log("Config:", JSON.stringify(CFG));

async function dive(row) {
  if (CFG.live) {
    const r = await live.buy(row.token, row.fee, CFG.sizeUsdg, CFG.slippage);
    return { qty: r.qty, qtyRaw: r.qtyRaw, cost: CFG.sizeUsdg, tx: r.tx, entry: CFG.sizeUsdg / r.qty };
  }
  // paper fill: pay the pool fee on the way in, like a real swap would
  const feeRate = (row.fee || 3000) / 1e6;
  const fill = row.dex * (1 + feeRate);
  const qty = CFG.sizeUsdg / fill;
  return { qty, cost: CFG.sizeUsdg, entry: fill, tx: null };
}

async function climbOut(pos, row) {
  if (CFG.live) {
    const r = await live.sell(pos.token, pos.fee, pos.qtyRaw, CFG.slippage);
    return { proceeds: r.usdg, tx: r.tx };
  }
  const feeRate = (pos.fee || 3000) / 1e6;
  return { proceeds: pos.qty * row.dex * (1 - feeRate), tx: null };
}

async function tick() {
  // In the scheduled workflow the recorder has just taken a snapshot: reuse it, so the stats, the paper
  // run and the live run all judge the same prices. Anything older than 3 minutes is scanned afresh.
  let snap = null;
  if (process.env.SNAPSHOT_FILE) {
    try {
      const s = JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE, "utf8"));
      if (s && s.rows && Date.now() - Date.parse(s.at) < 180e3) snap = s;
    } catch (_) { /* no usable snapshot: scan below */ }
  }
  if (!snap) snap = await scan({ entryGap: CFG.entryGap });
  const bySym = Object.fromEntries(snap.rows.map((r) => [r.symbol, r]));
  const priced = snap.rows.filter((r) => r.gap != null && !r.thin).sort((x, y) => x.gap - y.gap);
  state.lastScan = {
    at: snap.at, session: snap.session.label, tokens: priced.length,
    deepest: priced[0] ? { symbol: priced[0].symbol, gap: priced[0].gap } : null,
  };
  const now = Date.now();

  // 1) manage open positions
  for (const [sym, pos] of Object.entries(state.positions)) {
    const row = bySym[sym];
    if (!row || row.dex == null) continue;
    const ageH = (now - pos.openedAt) / 3.6e6;
    const fromEntry = (row.dex - pos.entry) / pos.entry;
    let why = null;
    const quoteOk = row.spread == null || row.spread <= snap.config.maxSpread;
    if (row.gap != null && row.gap >= CFG.exitGap && snap.session.open && quoteOk) why = "gap closed";
    else if (fromEntry <= CFG.stop) why = "stop hit";
    else if (ageH >= CFG.timeoutH) why = "time out";
    if (!why) continue;
    try {
      const r = await climbOut(pos, row);
      const pnl = r.proceeds - pos.cost;
      state.realizedUsdg += pnl;
      state.closed.push({ ...pos, closedAt: now, exit: row.dex, exitRef: row.ref, proceeds: r.proceeds, pnl, why, sellTx: r.tx || null });
      delete state.positions[sym];
      save();
      log({ type: "climb", symbol: sym, note: `${why} | pnl ${pnl.toFixed(2)} USDG | total ${state.realizedUsdg.toFixed(2)}`, tx: r.tx });
    } catch (e) {
      log({ type: "error", symbol: sym, note: `exit failed: ${e.message}` });
    }
  }

  // 2) look for new dives
  if (!snap.session.open) return;
  if (state.realizedUsdg <= -CFG.maxLossUsdg) {
    if (!state.halted) { state.halted = new Date().toISOString(); save(); log({ type: "halt", note: `realized loss ${state.realizedUsdg.toFixed(2)} USDG reached the ${CFG.maxLossUsdg} USDG limit: no new entries` }); }
    return;
  }
  // With per-tier lines the snapshot's -2% signal is not enough on its own, so the same guards are applied
  // here: a market quote no wider than maxSpread, a pool of minTvl or more, and no gap deeper than maxGap.
  const g = snap.config || {};
  const eligible = (r) => {
    if (!CFG.tierEntry) return r.signal === "discount";
    const line = CFG.tierEntry[String(r.fee)] ?? CFG.entryGap;
    return r.gap != null && r.gap <= line && (r.signal === "discount" || r.signal === "none")
      && (r.spread == null || r.spread <= (g.maxSpread ?? 0.01)) && (r.tvl || 0) >= (g.minTvl ?? 5000) && Math.abs(r.gap) <= (g.maxGap ?? 0.08);
  };
  const candidates = snap.rows
    .filter((r) => eligible(r) && !state.positions[r.symbol])
    .filter((r) => !CFG.only.length || CFG.only.includes(r.symbol.toUpperCase()))
    .sort((a, b) => a.gap - b.gap);
  for (const row of candidates) {
    if (Object.keys(state.positions).length >= CFG.maxPos) break;
    // check the price the trade would really get, not just the pool's mid price
    try {
      const feeRate = (row.fee || 3000) / 1e6;
      const fill = CFG.live ? CFG.sizeUsdg / (await live.quoteBuy(row.token, row.fee, CFG.sizeUsdg)).qty : row.dex * (1 + feeRate);
      const fillGap = (fill - row.ref) / row.ref;
      // selling costs the pool fee again, so the discount has to cover both fees and still leave an edge.
      // In a 1% pool that means a fill 1.5% or more under the market price (about 2.5% on the pool price).
      const need = Math.min(CFG.minFillGap, -(feeRate + CFG.minEdge));
      if (fillGap > need) { console.log(`skip ${row.symbol}: fill would be ${(fillGap * 100).toFixed(2)}% from reference, needs ${(need * 100).toFixed(2)}% to cover the fee out`); continue; }
    } catch (e) { console.log(`skip ${row.symbol}: quote failed: ${e.message}`); continue; }
    try {
      const r = await dive(row);
      state.positions[row.symbol] = {
        symbol: row.symbol, token: row.token, fee: row.fee, pool: row.pool,
        qty: r.qty, qtyRaw: r.qtyRaw ? r.qtyRaw.toString() : null,
        cost: r.cost, entry: r.entry, ref: row.ref, gapAtEntry: row.gap, openedAt: now, buyTx: r.tx || null,
      };
      save();
      log({ type: "dive", symbol: row.symbol, note: `gap ${(row.gap * 100).toFixed(2)}% | ref ${row.ref.toFixed(2)} dex ${row.dex.toFixed(2)} | ${r.cost} USDG`, tx: r.tx });
    } catch (e) {
      log({ type: "error", symbol: row.symbol, note: `entry failed: ${e.message}` });
    }
  }
}

async function loop() {
  for (;;) {
    try {
      await tick();
      const s = marketSession();
      process.stdout.write(`\r${new Date().toLocaleTimeString()} | ${s.label} | open ${Object.keys(state.positions).length} | realized ${state.realizedUsdg.toFixed(2)} USDG   `);
    } catch (e) {
      console.error(`\nscan error: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, CFG.pollSec * 1000));
  }
}

if (process.env.ONCE === "1") {
  // one hunt and exit: used by the public paper-mode run in GitHub Actions
  try { await tick(); } catch (e) { console.error(`scan error: ${e.message}`); state.lastError = e.message; }
  state.lastRun = new Date().toISOString();
  state.runs = (state.runs || 0) + 1;
  save();
  console.log(`\nopen ${Object.keys(state.positions).length} | realized ${state.realizedUsdg.toFixed(2)} USDG`);
} else {
  loop();
}
