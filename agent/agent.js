// Kestrel agent: hovers over Robinhood Stock Tokens, dives (buys) when the Uniswap price
// sits below the reference price, climbs out when the gap closes, the stop hits, or time runs out.
//
// Paper mode (default): no wallet, no packages.   node agent.js
// Live mode: real swaps with USDG on Uniswap v3.  npm install && LIVE=1 PRIVATE_KEY=0x... node agent.js

import fs from "node:fs";
import { scan, marketSession } from "./lib/core.js";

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
  exitGap: num("EXIT_GAP", -0.003),    // climb out when the gap is back within 0.3%
  stop: num("STOP", -0.04),            // stop if DEX falls 4% below our entry price
  timeoutH: num("TIMEOUT_H", 6),       // never hold longer than this
  sizeUsdg: num("SIZE_USDG", 25),      // USDG per dive
  maxPos: num("MAX_POSITIONS", 3),
  slippage: num("SLIPPAGE", 0.01),
  only: (process.env.ONLY || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
};

const STATE_FILE = "state.json";
const LOG_FILE = "dives.jsonl";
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
  const qty = CFG.sizeUsdg / row.dex;
  return { qty, cost: CFG.sizeUsdg, entry: row.dex, tx: null };
}

async function climbOut(pos, row) {
  if (CFG.live) {
    const r = await live.sell(pos.token, pos.fee, pos.qtyRaw, CFG.slippage);
    return { proceeds: r.usdg, tx: r.tx };
  }
  return { proceeds: pos.qty * row.dex, tx: null };
}

async function tick() {
  const snap = await scan({ entryGap: CFG.entryGap });
  const bySym = Object.fromEntries(snap.rows.map((r) => [r.symbol, r]));
  const now = Date.now();

  // 1) manage open positions
  for (const [sym, pos] of Object.entries(state.positions)) {
    const row = bySym[sym];
    if (!row || row.dex == null) continue;
    const ageH = (now - pos.openedAt) / 3.6e6;
    const fromEntry = (row.dex - pos.entry) / pos.entry;
    let why = null;
    if (row.gap != null && row.gap >= CFG.exitGap && snap.session.open) why = "gap closed";
    else if (fromEntry <= CFG.stop) why = "stop hit";
    else if (ageH >= CFG.timeoutH) why = "time out";
    if (!why) continue;
    try {
      const r = await climbOut(pos, row);
      const pnl = r.proceeds - pos.cost;
      state.realizedUsdg += pnl;
      state.closed.push({ ...pos, closedAt: now, exit: row.dex, proceeds: r.proceeds, pnl, why });
      delete state.positions[sym];
      save();
      log({ type: "climb", symbol: sym, note: `${why} | pnl ${pnl.toFixed(2)} USDG | total ${state.realizedUsdg.toFixed(2)}`, tx: r.tx });
    } catch (e) {
      log({ type: "error", symbol: sym, note: `exit failed: ${e.message}` });
    }
  }

  // 2) look for new dives
  if (!snap.session.open) return;
  const candidates = snap.rows
    .filter((r) => r.signal === "discount" && !state.positions[r.symbol])
    .filter((r) => !CFG.only.length || CFG.only.includes(r.symbol.toUpperCase()))
    .sort((a, b) => a.gap - b.gap);
  for (const row of candidates) {
    if (Object.keys(state.positions).length >= CFG.maxPos) break;
    try {
      const r = await dive(row);
      state.positions[row.symbol] = {
        symbol: row.symbol, token: row.token, fee: row.fee, pool: row.pool,
        qty: r.qty, qtyRaw: r.qtyRaw ? r.qtyRaw.toString() : null,
        cost: r.cost, entry: r.entry, ref: row.ref, gapAtEntry: row.gap, openedAt: now,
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

loop();
