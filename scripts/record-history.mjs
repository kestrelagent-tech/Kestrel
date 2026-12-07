// Records one snapshot of every stock token's gap and appends it to a rolling 48-hour history.
// Run by .github/workflows/history.yml every 15 minutes; the result lives on the `data` branch.
//   node scripts/record-history.mjs <path-to-history.json>
import fs from "node:fs";
import { scan, exportPoolHints } from "../lib/core.js";

const file = process.argv[2] || "history.json";
const KEEP_MS = 48 * 3600 * 1000;

let hist = { updated: null, every: 15, points: {} };
try { hist = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { /* first run */ }
hist.points = hist.points || {};

const snap = await scan();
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
fs.writeFileSync(file.replace(/history\.json$/, "pools.json"), JSON.stringify(exportPoolHints()));
console.log(`recorded ${snap.rows.filter((r) => r.gap != null).length} tokens at ${snap.at}`);
