// Posts to X from the scheduled workflow, after the snapshot and the agent runs.
//   node scripts/notify.mjs <scan.json> <notify.json>
// Needs the secrets X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET; without them it does nothing.
//
// What it posts:
//   1. Every new live trade (buy or sell) from LIVE_TRADES, with its transaction link. Always posted.
//   2. New valid discounts (every guard passed), at most X_MAX_DIVES_PER_DAY a day (default 4) and
//      the same token at most once every COOLDOWN_H hours (default 6). Set X_DIVES=0 to turn these off.
// The X API bills each post, and a post with a link costs more, so discount posts carry no link
// unless X_DIVE_LINK=1. Trade posts always link the transaction: that link is the proof.
import fs from "node:fs";
import crypto from "node:crypto";

const [scanFile = "scan.json", stateFile = "notify.json"] = process.argv.slice(2);
const env = process.env;
const SITE = "https://www.kestrelfi.xyz";
const EXPLORER = "https://robinhoodchain.blockscout.com/tx/";
const COOLDOWN_MS = Number(env.COOLDOWN_H || 6) * 3600 * 1000;
const MAX_DIVES = Number(env.X_MAX_DIVES_PER_DAY || 4);
const DIVES_ON = env.X_DIVES !== "0";
const DIVE_LINK = env.X_DIVE_LINK === "1";
const tradesFile = env.LIVE_TRADES || "/tmp/live-trades.jsonl";
const x = env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET;
const now = Date.now();
const today = new Date(now).toISOString().slice(0, 10);

let state = {};
try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch (_) { /* first run */ }
state.sent = state.sent || {};
if (state.day !== today) { state.day = today; state.divesToday = 0; }
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));

// ---- X API v2, OAuth 1.0a user context (a JSON body is not part of the signature) ----
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
async function post(text) {
  const url = "https://api.x.com/2/tweets";
  const o = {
    oauth_consumer_key: env.X_API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: env.X_ACCESS_TOKEN,
    oauth_version: "1.0",
  };
  const params = Object.keys(o).sort().map((k) => `${enc(k)}=${enc(o[k])}`).join("&");
  const base = ["POST", enc(url), enc(params)].join("&");
  const key = `${enc(env.X_API_SECRET)}&${enc(env.X_ACCESS_SECRET)}`;
  o.oauth_signature = crypto.createHmac("sha1", key).update(base).digest("base64");
  const auth = "OAuth " + Object.keys(o).sort().map((k) => `${enc(k)}="${enc(o[k])}"`).join(", ");
  const r = await fetch(url, { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(`X HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// ---- 1. live trades ----
let trades = [];
try {
  trades = fs.readFileSync(tradesFile, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
    .filter((e) => e && e.tx && (e.type === "dive" || e.type === "climb"));
} catch (_) { /* no live trades yet */ }
// on the very first run, mark what already exists as seen instead of posting a backlog
if (state.lastTrade === undefined) state.lastTrade = trades.length ? trades[trades.length - 1].t : null;
const newTrades = trades.filter((e) => !state.lastTrade || e.t > state.lastTrade);
const swapsBefore = trades.length - newTrades.length;

function tradeText(e, n) {
  const pick = (re) => { const m = String(e.note || "").match(re); return m ? m[1] : null; };
  const tx = EXPLORER + e.tx;
  if (e.type === "dive") {
    const gap = pick(/gap (-?[\d.]+%)/), size = pick(/\| ([\d.]+) USDG/);
    const head = n === 1 ? "First live trade. " : "";
    return `${head}Kestrel's agent wallet bought $${e.symbol}${size ? " with " + size + " USDG" : ""}${gap ? ", " + gap.replace("-", "") + " under its market price" : ""}.\n\nOn chain: ${tx}`;
  }
  const why = pick(/^([^|]+?) \|/), pnl = pick(/pnl (-?[\d.]+) USDG/);
  return `Kestrel's agent wallet sold $${e.symbol}${why ? " (" + why.trim() + ")" : ""}${pnl ? ", " + (Number(pnl) >= 0 ? "+" : "") + pnl + " USDG" : ""}.\n\nOn chain: ${tx}`;
}

// ---- 2. valid discounts ----
let snap = null;
try { snap = JSON.parse(fs.readFileSync(scanFile, "utf8")); } catch (_) { /* no snapshot this run */ }
const fmt = (n) => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n >= 1 ? n.toFixed(2) : n.toPrecision(3));
const money = (n) => (n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "k" : "$" + Math.round(n));
const dives = !DIVES_ON || !snap || !snap.rows ? [] : snap.rows
  .filter((r) => r.signal === "discount" && r.gap != null)
  .filter((r) => !state.sent[r.symbol] || now - Date.parse(state.sent[r.symbol]) > COOLDOWN_MS)
  .sort((a, b) => a.gap - b.gap)
  .slice(0, Math.max(0, MAX_DIVES - state.divesToday));
function diveText(r) {
  const pct = Math.abs(r.gap * 100).toFixed(2);
  return `$${r.symbol} is trading ${pct}% below its market price on Robinhood Chain.\n` +
    `Market ${fmt(r.ref)}, on chain ${fmt(r.dex)}, pool ${money(r.tvl || 0)}.` +
    (DIVE_LINK ? `\n${SITE}/s/${encodeURIComponent(r.symbol)}` : "\nLive board on our site.");
}

if (!x) {
  console.log(`${newTrades.length} new live trade(s), ${dives.length} new discount(s); X secrets not set, nothing posted`);
  if (newTrades.length) state.lastTrade = newTrades[newTrades.length - 1].t;
  save();
  process.exit(0);
}

let n = swapsBefore;
for (const e of newTrades) {
  n++;
  try { await post(tradeText(e, n)); console.log(`x: ${e.type} ${e.symbol}`); state.lastTrade = e.t; }
  catch (err) { console.log(`::warning::${err.message}`); break; } // retry the rest next run, in order
}
for (const r of dives) {
  try { await post(diveText(r)); state.sent[r.symbol] = new Date(now).toISOString(); state.divesToday++; console.log(`x: discount ${r.symbol}`); }
  catch (err) { console.log(`::warning::${err.message}`); }
}
for (const [s, t] of Object.entries(state.sent)) if (now - Date.parse(t) > 48 * 3600 * 1000) delete state.sent[s];
save();
