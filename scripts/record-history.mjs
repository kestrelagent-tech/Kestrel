// Records one snapshot of every stock token's gap and appends it to a rolling 48-hour history.
// Run by .github/workflows/history.yml every 15 minutes; the result lives on the `data` branch.
//   node scripts/record-history.mjs <path-to-history.json>
import fs from "node:fs";
import { scan, exportPoolHints, usePoolHints } from "../lib/core.js";

const file = process.argv[2] || "history.json";
const KEEP_MS = 48 * 3600 * 1000;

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
fs.writeFileSync(file.replace(/history\.json$/, "scan.json"), JSON.stringify(snap));
  process.exit(0);
}
const now = Date.parse(snap.at);
const t = Math.round(now / 60000); // minutes since epoch keeps the file small

for (const r of snap.rows) {
  if (r.gap == null) continue;
  const arr = hist.points[r.symbol] || (hist.points[r.symbol] = []);
  arr.push([t, Math.round(r.gap * 10000) / 10000, snap.session.open ? 1 : 0]);
}
const cutoff = Math.round((now - KEEP_MS) / 60000);
for (const sym of Object.keys(hist.points)) {
  hist.points[sym] = hist.points[sym].filter((p) => p[0] >= cutoff);
  if (!hist.points[sym].length) delete hist.points[sym];
}
hist.updated = snap.at;
fs.writeFileSync(file, JSON.stringify(hist));
fs.writeFileSync(poolsFile, JSON.stringify(exportPoolHints()));
fs.writeFileSync(file.replace(/history\.json$/, "scan.json"), JSON.stringify(snap));
console.log(`recorded ${snap.rows.filter((r) => r.gap != null).length} tokens at ${snap.at}`);
