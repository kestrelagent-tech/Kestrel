// Records one snapshot of every stock token's gap and appends it to a rolling 48-hour history.
// Run by .github/workflows/history.yml on every agent run; the result lives on the `data` branch.
//   node scripts/record-history.mjs <path-to-history.json>
import fs from "node:fs";
import { scan, exportPoolHints, usePoolHints } from "../lib/core.js";

const file = process.argv[2] || "history.json";
const KEEP_MS = 48 * 3600 * 1000;
const UNTRUSTED = new Set(["no-pool", "no-ref", "market-closed", "halted", "wide-quote", "thin", "suspect"]);

let hist = { updated: null, every: 15, points: {} };
try { hist = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { /* first run */ }
hist.points = hist.points || {};

const poolsFile = file.replace(/history\.json$/, "pools.json");
// reuse the pools found last time, so a run does not ask the factory about every token again
// (four times a day the hints are skipped, so new or moved pools are still found)
const fresh = new Date().getUTCHours() % 6 === 0 && new Date().getUTCMinutes() < 15;
if (!fresh) { try { usePoolHints(JSON.parse(fs.readFileSync(poolsFile, "utf8"))); } catch (_) { /* first run */ } }

let snap = null;
for (let attempt = 1; attempt <= 3 && !snap; attempt++) {
  try { snap = await scan(); } catch (e) {
    console.log(`scan attempt ${attempt} failed: ${e.message}`);
    if (attempt < 3) await new Promise((r) => setTimeout(r, 20000 * attempt));
  }
}
if (!snap) {
  // the public RPC is throttling us: keep the previous history and try again in 15 minutes
  console.log("::warning::RPC unavailable, history left unchanged this run");
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(hist));
  if (!fs.existsSync(poolsFile)) fs.writeFileSync(poolsFile, JSON.stringify(exportPoolHints()));
  process.exit(0);
}
const now = Date.parse(snap.at);
const t = Math.round(now / 60000); // minutes since epoch keeps the file small

for (const r of snap.rows) {
  if (r.gap == null) continue;
  const arr = hist.points[r.symbol] || (hist.points[r.symbol] = []);
  // 4th field: 1 when the quote passed the agent's checks at that moment (not halted, not too wide,
  // pool not too thin, gap not too deep to be real). Agent Lab uses it; older points do not have it.
  arr.push([t, Math.round(r.gap * 10000) / 10000, snap.session.open ? 1 : 0, UNTRUSTED.has(r.signal) ? 0 : 1]);
}
const cutoff = Math.round((now - KEEP_MS) / 60000);
for (const sym of Object.keys(hist.points)) {
  hist.points[sym] = hist.points[sym].filter((p) => p[0] >= cutoff);
  if (!hist.points[sym].length) delete hist.points[sym];
}
hist.updated = snap.at;

// Long-running statistics, kept forever (the 48-hour history above is trimmed).
// A discount "episode" starts when a token shows a valid discount signal (every guard passed)
// and ends when its gap is back above -0.3% while the market is open.
const statsFile = file.replace(/history\.json$/, "stats.json");
let st = null;
try { st = JSON.parse(fs.readFileSync(statsFile, "utf8")); } catch (_) { /* first run */ }
if (!st || !st.tokens) st = { since: snap.at, runs: 0, openRuns: 0, tokens: {}, episodes: [] };
st.runs++;
if (snap.session.open) st.openRuns++;
const CLOSE = -0.003;
for (const r of snap.rows) {
  if (r.gap == null) continue;
  const k = st.tokens[r.symbol] || (st.tokens[r.symbol] = { samples: 0, openSamples: 0, rawDips: 0, flagged: 0, deepest: null, deepestAt: null, lastFlagged: null, open: null });
  k.samples++;
  if (!snap.session.open) continue;
  k.openSamples++;
  if (r.gap <= -0.02) {
    k.rawDips++; // below -2% before the guards: includes bad quotes and thin pools
    // why a dip was thrown out, counted from the day this was added (stats.whySince)
    if (r.signal !== "discount") {
      st.why = st.why || {}; st.whySince = st.whySince || snap.at;
      st.why[r.signal] = (st.why[r.signal] || 0) + 1;
      k.why = k.why || {}; k.why[r.signal] = (k.why[r.signal] || 0) + 1;
    }
  }
  if (r.signal === "discount") {
    k.flagged++;
    k.lastFlagged = snap.at;
    if (k.deepest == null || r.gap < k.deepest) { k.deepest = Math.round(r.gap * 10000) / 10000; k.deepestAt = snap.at; }
    if (!k.open) k.open = { start: snap.at, deepest: r.gap };
    else k.open.deepest = Math.min(k.open.deepest, r.gap);
  } else if (k.open && r.gap >= CLOSE) {
    const min = Math.round((now - Date.parse(k.open.start)) / 60000);
    st.episodes.push({ s: r.symbol, start: k.open.start, end: snap.at, min, deepest: Math.round(k.open.deepest * 10000) / 10000 });
    k.open = null;
  }
}
st.episodes = st.episodes.slice(-200);
st.updated = snap.at;
fs.writeFileSync(statsFile, JSON.stringify(st));
fs.writeFileSync(file, JSON.stringify(hist));
fs.writeFileSync(poolsFile, JSON.stringify(exportPoolHints()));
fs.writeFileSync(file.replace(/history\.json$/, "scan.json"), JSON.stringify(snap));
console.log(`recorded ${snap.rows.filter((r) => r.gap != null).length} tokens at ${snap.at}`);
