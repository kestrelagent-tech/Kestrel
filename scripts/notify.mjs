// Posts to X from the scheduled workflow, after the snapshot and the agent runs.
//   node scripts/notify.mjs <scan.json> <notify.json>
// Needs X_CLIENT_ID, X_CLIENT_SECRET and X_REFRESH_TOKEN (OAuth 2.0); without X secrets it does nothing.
//
// What it posts:
//   1. Every new live trade (buy or sell) from LIVE_TRADES, with its transaction link. Always posted.
//   2. New valid discounts (every guard passed), at most X_MAX_DIVES_PER_DAY a day (default 4) and
//      the same token at most once every COOLDOWN_H hours (default 6). Set X_DIVES=0 to turn these off.
//      A discount reaches X only after it has stayed valid for HOLDER_HEAD_START_MIN minutes (default
//      15); holders who turned on "every valid discount" got it by push the moment it was found.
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
const now = Date.now();
const today = new Date(now).toISOString().slice(0, 10);

let state = {};
try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch (_) { /* first run */ }
state.sent = state.sent || {};
if (state.day !== today) { state.day = today; state.divesToday = 0; }
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));

// ---- X API v2 authentication ----
// Apps created from December 2026 on must post with OAuth 2.0. Its access tokens last two hours, and
// every refresh returns a new refresh token while the old one stops working. So the newest refresh
// token is kept between runs in x-token.enc on the data branch, encrypted (AES-256-GCM) with a key
// derived from X_CLIENT_SECRET, which only the workflow knows. X_REFRESH_TOKEN seeds it once; put a
// new one there at any time and the next run starts from it.
// Older apps can still use OAuth 1.0a with X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET.
const TOKEN_FILE = env.X_TOKEN_FILE || "/tmp/x-token.enc";
const oauth2 = env.X_CLIENT_ID && env.X_CLIENT_SECRET;
const oauth1 = env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET;
const sha = (s) => crypto.createHash("sha256").update(s).digest();
const tokenKey = () => crypto.createHash("sha256").update("kestrel-x-token|" + env.X_CLIENT_SECRET).digest();
function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", tokenKey(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  fs.writeFileSync(TOKEN_FILE, Buffer.concat([iv, c.getAuthTag(), body]).toString("base64"));
}
function unseal() {
  try {
    const buf = Buffer.from(fs.readFileSync(TOKEN_FILE, "utf8"), "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", tokenKey(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"));
  } catch (_) { return null; }
}
let bearer = null;
async function accessToken() {
  if (bearer) return bearer;
  const kept = unseal();
  const seed = env.X_REFRESH_TOKEN ? sha(env.X_REFRESH_TOKEN).toString("hex") : null;
  // a new seed in the secret wins over the kept token; otherwise keep rotating the stored one
  const refresh = kept && (!seed || kept.seed === seed) ? kept.refresh : env.X_REFRESH_TOKEN;
  if (!refresh) throw new Error("no X refresh token: set the X_REFRESH_TOKEN secret");
  const r = await fetch("https://api.x.com/2/oauth2/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: "Basic " + Buffer.from(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`).toString("base64"),
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: env.X_CLIENT_ID }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`X token refresh failed, HTTP ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  // save the rotated refresh token at once, so a later failure in this run cannot lose it
  seal({ refresh: j.refresh_token || refresh, seed, at: new Date().toISOString() });
  bearer = j.access_token;
  return bearer;
}

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
function oauth1Header(url) {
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
  o.oauth_signature = crypto.createHmac("sha1", `${enc(env.X_API_SECRET)}&${enc(env.X_ACCESS_SECRET)}`).update(base).digest("base64");
  return "OAuth " + Object.keys(o).sort().map((k) => `${enc(k)}="${enc(o[k])}"`).join(", ");
}
async function post(text) {
  const url = "https://api.x.com/2/tweets";
  const auth = oauth2 ? "Bearer " + (await accessToken()) : oauth1Header(url);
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
// Holders get every valid discount by push first (api/cron-alerts.js). X gets it only once it has
// stayed valid for HOLDER_HEAD_START_MIN minutes (default 15): a discount that closes sooner was the
// holders' alone. state.seen keeps when each live discount was first seen and is cleared when it closes.
const HEAD_START_MS = Number(env.HOLDER_HEAD_START_MIN ?? 15) * 60 * 1000;
state.seen = state.seen || {};
const validNow = new Set(!snap || !snap.rows ? [] : snap.rows.filter((r) => r.signal === "discount" && r.gap != null).map((r) => r.symbol));
if (snap && snap.rows) {
  for (const s of Object.keys(state.seen)) if (!validNow.has(s)) delete state.seen[s];
  for (const s of validNow) if (!state.seen[s]) state.seen[s] = new Date(now).toISOString();
}
const dives = !DIVES_ON || !snap || !snap.rows ? [] : snap.rows
  .filter((r) => r.signal === "discount" && r.gap != null)
  .filter((r) => now - Date.parse(state.seen[r.symbol]) >= HEAD_START_MS)
  .filter((r) => !state.sent[r.symbol] || now - Date.parse(state.sent[r.symbol]) > COOLDOWN_MS)
  .sort((a, b) => a.gap - b.gap)
  .slice(0, Math.max(0, MAX_DIVES - state.divesToday));
function diveText(r) {
  const pct = Math.abs(r.gap * 100).toFixed(2);
  return `$${r.symbol} is trading ${pct}% below its market price on Robinhood Chain.\n` +
    `Market ${fmt(r.ref)}, on chain ${fmt(r.dex)}, pool ${money(r.tvl || 0)}.` +
    (DIVE_LINK ? `\n${SITE}/s/${encodeURIComponent(r.symbol)}` : "\nLive board on our site.");
}

const x = oauth2 || oauth1;
// a new refresh token in the secret: exchange it right away, so a bad token shows up in this run's log
// (and the rotated one is stored) instead of on the day of the first trade
if (oauth2) {
  const kept = unseal();
  const seed = env.X_REFRESH_TOKEN ? sha(env.X_REFRESH_TOKEN).toString("hex") : null;
  if (!kept || (seed && kept.seed !== seed)) {
    try { await accessToken(); console.log("X connected: OAuth 2.0 token refreshed and stored"); }
    catch (e) { console.log(`::warning::${e.message}`); }
  } else console.log("X connected earlier; using the stored token");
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
