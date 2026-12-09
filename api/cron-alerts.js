// Sends holder price alerts. Vercel Cron calls it every 5 minutes; it reads the latest snapshot from
// the data branch and pushes a notification to every holder whose watchlist has a stock past their line,
// and, to holders who chose it, every discount that passed all of the agent's guards (before X sees it).
// Each stock alerts a holder at most once every 6 hours, and only on a quote that can be trusted:
// a pool of $5,000 or more and a market quote no wider than 1%.
import webpush from "web-push";
import { del } from "@vercel/blob";
import { HOLDER_MIN, readJSON, writeJSON, listBlobs, kestrelBalances, cleanSub } from "../lib/holders.js";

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

  // balances first, from the file names alone, so only current holders' files are read
  const files = (await listBlobs("alerts/")).map((b) => ({ ...b, address: (b.pathname.match(/^alerts\/(0x[0-9a-fA-F]{40})\.json$/) || [])[1] })).filter((b) => b.address);
  if (!files.length) return res.status(200).json({ ok: true, holders: 0, sent: 0 });
  const bal = await kestrelBalances(files.map((f) => f.address));
  const stale = files.filter((f, i) => !(bal[i] >= HOLDER_MIN) && Date.now() - new Date(f.uploadedAt).getTime() > 30 * 864e5);
  if (stale.length) await del(stale.map((f) => f.pathname)).catch(() => {}); // below the line for a month: forget it
  const holders = files.filter((f, i) => bal[i] >= HOLDER_MIN);

  let sent = 0, gone = 0;
  const now = Date.now();
  async function one(f) {
    const a = await readJSON(f.pathname);
    const sub = a && cleanSub(a.sub);
    if (!sub || (!a.all && !(a.watch && a.watch.length))) return;
    a.last = a.last || {};
    let changed = false;
    const fresh = (s) => !(a.last[s] && now - Date.parse(a.last[s]) < COOLDOWN);
    async function push(s, payload) {
      // marked as sent before trying, so a push service that hangs or fails cannot make this repeat every run
      a.last[s] = new Date(now).toISOString(); changed = true;
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 1800, urgency: "high", timeout: 5000 });
        sent++;
        return true;
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) { a.sub = null; gone++; return false; } // the phone dropped the subscription
        return true;
      }
    }
    // early access: every discount that passed all of the agent's guards, before it is posted on X
    if (a.all) for (const x of snap.rows) {
      if (x.signal !== "discount" || x.gap == null || !fresh(x.symbol)) continue;
      const ok = await push(x.symbol, {
        title: `Valid discount: $${x.symbol} ${Math.abs(x.gap * 100).toFixed(2)}% under market`,
        body: `Every Kestrel guard passed. Market ${price(x.ref)}, on chain ${price(x.dex)}. Holders see it first; X gets it in 15 minutes if it lasts.`,
        url: `/t/${encodeURIComponent(x.symbol)}`,
        tag: "kestrel-" + x.symbol,
      });
      if (!ok) break;
    }
    if (a.sub) for (const w of a.watch || []) {
      const x = rows[w.s];
      if (!x || x.gap == null || SKIP.has(x.signal) || (x.tvl || 0) < 5000 || (x.spread != null && x.spread > 0.01)) continue;
      if (x.gap > w.below) continue;
      if (!fresh(w.s)) continue;
      const ok = await push(w.s, {
        title: `$${w.s} is ${Math.abs(x.gap * 100).toFixed(2)}% under its market price`,
        body: `Market ${price(x.ref)}, on chain ${price(x.dex)}. Your line: ${(w.below * 100).toFixed(1)}%.`,
        url: `/t/${encodeURIComponent(w.s)}`,
        tag: "kestrel-" + w.s,
      });
      if (!ok) break;
    }
    if (changed) await writeJSON(f.pathname, a);
  }
  // a few at a time, each push capped at 5 s, so one slow subscription cannot hold up everyone else
  for (let i = 0; i < holders.length; i += 8) await Promise.allSettled(holders.slice(i, i + 8).map(one));
  console.log(`cron-alerts files=${files.length} holders=${holders.length} sent=${sent} gone=${gone} removed=${stale.length}`);
  return res.status(200).json({ ok: true, holders: holders.length, sent, gone, removed: stale.length });
}
