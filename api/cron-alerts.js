// Sends holder price alerts. Vercel Cron calls it every 5 minutes; it reads the latest snapshot from
// the data branch and pushes a notification to every holder whose watchlist has a stock past their line.
// Each stock alerts a holder at most once every 6 hours, and only on a quote that can be trusted:
// a pool of $5,000 or more and a market quote no wider than 1%.
import webpush from "web-push";
import { HOLDER_MIN, readJSON, writeJSON, listPaths, kestrelBalances } from "../lib/holders.js";

const RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/scan.json";
const COOLDOWN = 6 * 3600 * 1000;
const SKIP = new Set(["no-pool", "no-ref", "market-closed", "halted", "wide-quote", "suspect"]);
const price = (n) => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(2) : n.toPrecision(4));

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).json({ ok: false });
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return res.status(200).json({ ok: false, skipped: "VAPID keys not set" });
  webpush.setVapidDetails("https://www.kestrelfi.xyz", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

  const r = await fetch(RAW + "?t=" + Date.now()).catch(() => null);
  const snap = r && r.ok ? await r.json().catch(() => null) : null;
  if (!snap || !snap.rows || Date.now() - Date.parse(snap.at) > 20 * 60 * 1000) return res.status(200).json({ ok: true, skipped: "no fresh snapshot" });
  const rows = Object.fromEntries(snap.rows.map((x) => [x.symbol, x]));

  const files = await listPaths("alerts/");
  const subs = (await Promise.all(files.map((p) => readJSON(p)))).filter((a) => a && a.sub && a.watch && a.watch.length);
  if (!subs.length) return res.status(200).json({ ok: true, holders: 0, sent: 0 });
  const bal = await kestrelBalances(subs.map((a) => a.address));

  let sent = 0, gone = 0;
  const now = Date.now();
  for (let i = 0; i < subs.length; i++) {
    const a = subs[i];
    if (!(bal[i] >= HOLDER_MIN)) continue; // alerts are for wallets that still hold enough
    a.last = a.last || {};
    let changed = false;
    for (const w of a.watch) {
      const x = rows[w.s];
      if (!x || x.gap == null || SKIP.has(x.signal) || (x.tvl || 0) < 5000 || (x.spread != null && x.spread > 0.01)) continue;
      if (x.gap > w.below) continue;
      if (a.last[w.s] && now - Date.parse(a.last[w.s]) < COOLDOWN) continue;
      const payload = {
        title: `$${w.s} is ${Math.abs(x.gap * 100).toFixed(2)}% under its market price`,
        body: `Market ${price(x.ref)}, on chain ${price(x.dex)}. Your line: ${(w.below * 100).toFixed(1)}%.`,
        url: `/t/${encodeURIComponent(w.s)}`,
        tag: "kestrel-" + w.s,
      };
      try {
        await webpush.sendNotification(a.sub, JSON.stringify(payload), { TTL: 1800, urgency: "high" });
        a.last[w.s] = new Date(now).toISOString();
        sent++; changed = true;
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) { a.sub = null; gone++; changed = true; break; } // the phone dropped the subscription
      }
    }
    if (changed) await writeJSON(`alerts/${a.address}.json`, a);
  }
  console.log(`cron-alerts holders=${subs.length} sent=${sent} gone=${gone}`);
  return res.status(200).json({ ok: true, holders: subs.length, sent, gone });
}
