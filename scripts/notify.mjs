// Posts new dives to Telegram and/or X. Run by the 15-minute workflow after a snapshot.
//   node scripts/notify.mjs <scan.json> <notify.json>
// Posts only when the matching secrets are set; otherwise it does nothing.
//   Telegram: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
//   X:        X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET
// The same token is announced at most once every COOLDOWN_H hours (default 6).
import fs from "node:fs";
import crypto from "node:crypto";

const [scanFile = "scan.json", stateFile = "notify.json"] = process.argv.slice(2);
const SITE = "https://www.kestrelfi.xyz";
const COOLDOWN_MS = Number(process.env.COOLDOWN_H || 6) * 3600 * 1000;
const MAX_POSTS = Number(process.env.MAX_POSTS || 3);

const env = process.env;
const tg = env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID;
const x = env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET;

let state = { sent: {} };
try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch (_) { /* first run */ }
state.sent = state.sent || {};
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));

let snap = null;
try { snap = JSON.parse(fs.readFileSync(scanFile, "utf8")); } catch (_) { /* no snapshot this run */ }
if (!snap || !snap.rows) { console.log("no snapshot, nothing to announce"); save(); process.exit(0); }

const fmt = (n) => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n >= 1 ? n.toFixed(2) : n.toPrecision(3));
const money = (n) => (n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "k" : "$" + Math.round(n));
const now = Date.now();

const fresh = snap.rows
  .filter((r) => r.signal === "discount" && r.gap != null)
  .filter((r) => !state.sent[r.symbol] || now - Date.parse(state.sent[r.symbol]) > COOLDOWN_MS)
  .sort((a, b) => a.gap - b.gap)
  .slice(0, MAX_POSTS);

function message(r) {
  const pct = Math.abs(r.gap * 100).toFixed(2);
  return `Kestrel spotted $${r.symbol} trading ${pct}% below its real market price on Robinhood Chain.\n` +
    `Reference ${fmt(r.ref)}, on-chain ${fmt(r.dex)}, pool ${money(r.tvl || 0)}.\n` +
    `${SITE}/s/${encodeURIComponent(r.symbol)}?g=${r.gap.toFixed(4)}`;
}

async function toTelegram(text) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
  });
  if (!r.ok) throw new Error(`Telegram HTTP ${r.status}`);
}

// X API v2 with OAuth 1.0a user context. A JSON body is not part of the signature.
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
async function toX(text) {
  const url = "https://api.x.com/2/tweets";
  const o = {
    oauth_consumer_key: env.X_API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(now / 1000)),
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

if (!fresh.length) { console.log("no new dives"); save(); process.exit(0); }
if (!tg && !x) { console.log(`${fresh.length} new dive(s), but no Telegram or X secrets are set`); save(); process.exit(0); }

for (const r of fresh) {
  const text = message(r);
  let ok = false;
  if (tg) { try { await toTelegram(text); ok = true; console.log(`telegram: ${r.symbol}`); } catch (e) { console.log(`::warning::${e.message}`); } }
  if (x) { try { await toX(text); ok = true; console.log(`x: ${r.symbol}`); } catch (e) { console.log(`::warning::${e.message}`); } }
  if (ok) state.sent[r.symbol] = new Date(now).toISOString();
}
// forget tokens announced more than two days ago
for (const [s, t] of Object.entries(state.sent)) if (now - Date.parse(t) > 48 * 3600 * 1000) delete state.sent[s];
save();
