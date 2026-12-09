// Holder features, one function: /api/h/<op>
//   GET  nonce?address=0x…         start a sign-in: returns the exact message to sign
//   POST signin   {address, nonce, signature}
//   GET  me                        address, $KESTREL balance, holder status, saved alerts
//   PUT  alerts   {watch, all, sub} holder price alerts (watchlist with own thresholds, every valid discount, push subscription)
//   POST alerts-test               send a test push to the saved subscription
//   POST dive-start                run token for a Kestrel Dive game
//   POST dive-score {run, score}   submit a holder's score to this week's board
//   GET  dive-board [?week=]       the week's leaderboard
//   GET  polls                     polls with live results (and the caller's vote, if signed in)
//   POST vote     {poll, option}   one vote per holder per poll; voting again changes it
//   POST lab-run  {rules}          Agent Lab: run a holder's rules over the recorded gaps (lib/lab.js)
//   POST lab-save {rules}          put a holder's rules on the Lab board (one set per wallet)
//   GET  lab-board                 saved rule sets, each re-run on the same recorded window
//   PUT  watch    {sub}            team only (TEAM_ADDRESSES): receive watchdog alarms (api/cron-watch.js)
//   POST watch-test                team only: send a test alarm
import fs from "node:fs";
import crypto from "node:crypto";
import webpush from "web-push";
import { del, put } from "@vercel/blob";
import { getAddress, isAddress } from "viem";
import {
  HOLDER_MIN, KESTREL, newNonce, siweMessage, cleanSub, verifySignIn, sessionAddress, holder, kestrelBalances,
  readJSON, writeJSON, listPaths, body, isoWeek, short, sign, unsign, TEAM,
} from "../lib/holders.js";
import { labData, simulate, cleanRules, sameRules, KESTREL as LAB_KESTREL } from "../lib/lab.js";

const json = (res, code, obj, cache = "no-store") => { res.setHeader("Cache-Control", cache); res.status(code).json(obj); };
const SYM = /^[A-Z0-9.]{1,10}$/;
const MAX_WATCH = 12;

// short in-memory caches, per function instance
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.v;
  const v = await fn();
  cache.set(key, { v, at: Date.now() });
  return v;
}
const bust = (prefix) => { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); };

function polls() {
  try { return JSON.parse(fs.readFileSync(new URL("../polls.json", import.meta.url), "utf8")).polls || []; } catch (_) { return []; }
}

async function needHolder(req, res) {
  const h = await holder(req);
  if (!h.address) { json(res, 401, { error: "Sign in first." }); return null; }
  if (!h.holder) { json(res, 403, { error: `Holder features need at least ${HOLDER_MIN.toLocaleString("en-US")} $KESTREL in the signed-in wallet.`, balance: h.balance }); return null; }
  return h;
}

// leaderboard and votes are kept in the blob pathname itself, so one list() reads them all
async function board(week) {
  return cached("board:" + week, 30_000, async () => {
    const rows = (await listPaths(`dive/${week}/`)).map((p) => {
      const m = p.match(/^dive\/[^/]+\/(0x[0-9a-fA-F]{40})__(\d+)\.json$/);
      return m && { address: m[1], score: Number(m[2]) };
    }).filter(Boolean);
    const best = new Map();
    for (const r of rows) if (!best.has(r.address) || r.score > best.get(r.address)) best.set(r.address, r.score);
    return [...best].map(([address, score]) => ({ address, short: short(address), score })).sort((a, b) => b.score - a.score).slice(0, 50);
  });
}
// A vote counts only while its wallet holds enough $KESTREL. Moving the tokens to a second wallet to vote
// again therefore drops the first wallet's vote: one stake, one counted vote at any time.
async function tally(pollId) {
  return cached("votes:" + pollId, 30_000, async () => {
    const all = {};
    for (const p of await listPaths(`votes/${pollId}/`)) {
      const m = p.match(/^votes\/[^/]+\/(0x[0-9a-fA-F]{40})__([a-z0-9-]+)\.json$/);
      if (m) all[m[1]] = m[2];
    }
    const addrs = Object.keys(all);
    const bal = addrs.length ? await kestrelBalances(addrs) : [];
    const out = {};
    addrs.forEach((a, i) => { if (bal[i] >= HOLDER_MIN) out[a] = all[a]; });
    return out; // address -> option, holders only
  });
}

// Lab board: every saved rule set from a wallet that still holds enough, re-run on today's window
async function labBoard() {
  return cached("lab-board", 60_000, async () => {
    const paths = (await listPaths("lab/")).map((p) => ({ p, a: (p.match(/^lab\/(0x[0-9a-fA-F]{40})\.json$/) || [])[1] })).filter((x) => x.a);
    const bal = paths.length ? await kestrelBalances(paths.map((x) => x.a)) : [];
    const keep = paths.filter((x, i) => bal[i] >= HOLDER_MIN).slice(0, 200);
    const data = await labData();
    const rows = [];
    for (const x of keep) {
      const saved = await readJSON(x.p);
      if (!saved || !saved.rules) continue;
      const r = simulate(data, saved.rules);
      rows.push({ address: x.a, short: short(x.a), rules: r.rules, saved: saved.saved, ...r.summary });
    }
    const k = simulate(data, LAB_KESTREL);
    return {
      from: data.from, to: data.to, checkedFrom: data.checkedFrom,
      kestrel: { rules: k.rules, ...k.summary },
      rows: rows.sort((a, b) => b.net - a.net || b.trades - a.trades).slice(0, 30),
    };
  });
}

export default async function handler(req, res) {
  const op = String(req.query.op || "");
  try {
    if (op === "nonce" && req.method === "GET") {
      // the server writes the exact text to sign, with the address in its checksummed form
      if (!isAddress(String(req.query.address || ""))) return json(res, 400, { error: "Connect a wallet first." });
      const n = newNonce(getAddress(req.query.address));
      return json(res, 200, { token: n.token, message: siweMessage(getAddress(req.query.address), n.nonce, n.issuedAt) });
    }

    if (op === "signin" && req.method === "POST") {
      const b = body(req);
      let s;
      try { s = await verifySignIn({ address: b.address, nonceToken: b.nonce, signature: b.signature }); }
      catch (e) { return json(res, 400, { error: /expired|another address/.test(e.message) ? e.message : "The signature could not be verified. Try signing in again." }); }
      return json(res, 200, { address: s.address, session: s.token });
    }

    if (op === "me" && req.method === "GET") {
      const h = await holder(req);
      if (!h.address) return json(res, 200, { address: null, min: HOLDER_MIN, token: KESTREL });
      const saved = h.holder ? await readJSON(`alerts/${h.address}.json`) : null;
      const team = TEAM.includes(h.address.toLowerCase());
      const w = team ? await readJSON(`watch/${h.address.toLowerCase()}.json`) : null;
      return json(res, 200, { ...h, team, watch: team ? { push: !!(w && w.sub) } : undefined, min: HOLDER_MIN, token: KESTREL, alerts: saved ? { watch: saved.watch || [], all: !!saved.all, push: !!saved.sub } : { watch: [], all: false, push: false }, vapid: process.env.VAPID_PUBLIC_KEY || null });
    }

    if (op === "alerts" && req.method === "PUT") {
      const h = await needHolder(req, res); if (!h) return;
      const b = body(req);
      const watch = (Array.isArray(b.watch) ? b.watch : []).slice(0, MAX_WATCH)
        .map((w) => ({ s: String(w.s || "").toUpperCase(), below: Math.max(-0.2, Math.min(-0.005, Number(w.below))) }))
        .filter((w) => SYM.test(w.s) && Number.isFinite(w.below));
      const all = b.all === true;
      const prev = (await readJSON(`alerts/${h.address}.json`)) || {};
      let sub = prev.sub || null;
      if (b.sub === null) sub = null;
      else if (b.sub !== undefined) {
        sub = cleanSub(b.sub);
        if (!sub) return json(res, 400, { error: "This browser's push service is not supported." });
      }
      await writeJSON(`alerts/${h.address}.json`, { address: h.address, watch, all, sub, last: prev.last || {}, lastTest: prev.lastTest || null, updated: new Date().toISOString() });
      return json(res, 200, { ok: true, watch, all, push: !!sub });
    }

    if (op === "alerts-test" && req.method === "POST") {
      const h = await needHolder(req, res); if (!h) return;
      const saved = await readJSON(`alerts/${h.address}.json`);
      const sub = saved && cleanSub(saved.sub);
      if (!sub) return json(res, 400, { error: "Turn on notifications first." });
      if (saved.lastTest && Date.now() - Date.parse(saved.lastTest) < 60_000) return json(res, 429, { error: "One test a minute, please." });
      saved.lastTest = new Date().toISOString();
      await writeJSON(`alerts/${h.address}.json`, saved);
      webpush.setVapidDetails("https://www.kestrelfi.xyz", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
      try {
        await webpush.sendNotification(sub, JSON.stringify({ title: "Kestrel alerts are on", body: "You will get a push like this when a stock on your watchlist dips past your line.", url: "/holders" }), { TTL: 600, timeout: 5000 });
      } catch (e) {
        console.log("alerts-test failed", h.address, e && e.statusCode);
        return json(res, 502, { error: "The push service did not accept the test. Turn notifications off and on again." });
      }
      return json(res, 200, { ok: true });
    }

    if (op === "dive-start" && req.method === "POST") {
      const address = sessionAddress(req);
      if (!address) return json(res, 200, { run: null }); // anyone can play; only signed-in holders are ranked
      return json(res, 200, { run: sign({ k: "run", a: address, t: Date.now(), id: crypto.randomBytes(9).toString("hex") }) });
    }

    if (op === "dive-score" && req.method === "POST") {
      const h = await needHolder(req, res); if (!h) return;
      const b = body(req);
      const run = unsign(b.run);
      const score = Math.floor(Number(b.score));
      if (!run || run.k !== "run" || run.a !== h.address || !/^[0-9a-f]{18}$/.test(run.id || "")) return json(res, 400, { error: "This game was not started while signed in." });
      const secs = (Date.now() - run.t) / 1000;
      if (secs > 1800) return json(res, 400, { error: "This game started too long ago." });
      // a real game scores well under 2 points a second on average: anything faster did not come from playing
      if (!Number.isFinite(score) || score < 1 || score > 2 * secs + 5) return json(res, 400, { error: "That score does not fit the game's length." });
      // each run token counts once: creating the marker fails if it already exists
      try { await put(`dive-runs/${run.id}.json`, "{}", { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/json" }); }
      catch (_) { return json(res, 400, { error: "This game's score was already submitted." }); }
      const week = isoWeek();
      const mine = (await listPaths(`dive/${week}/${h.address}__`));
      const prevBest = Math.max(0, ...mine.map((p) => Number((p.match(/__(\d+)\.json$/) || [])[1] || 0)));
      if (score <= prevBest) return json(res, 200, { ok: true, best: prevBest, improved: false, week });
      await writeJSON(`dive/${week}/${h.address}__${score}.json`, { address: h.address, score, at: new Date().toISOString(), secs: Math.round(secs) });
      if (mine.length) await del(mine).catch(() => {});
      bust("board:" + week);
      return json(res, 200, { ok: true, best: score, improved: true, week });
    }

    if (op === "dive-board" && req.method === "GET") {
      // only this week and the 12 before it, so random weeks cannot be used to run up storage reads
      const recent = Array.from({ length: 13 }, (_, i) => isoWeek(new Date(Date.now() - i * 7 * 864e5)));
      const week = recent.includes(String(req.query.week || "")) ? String(req.query.week) : recent[0];
      const rows = await board(week);
      // a wallet that no longer holds enough is shown but marked, and cannot win the week
      const bal = rows.length ? await kestrelBalances(rows.map((r) => r.address)) : [];
      rows.forEach((r, i) => { r.holder = bal[i] >= HOLDER_MIN; });
      return json(res, 200, { week, current: isoWeek(), min: HOLDER_MIN, rows }, "public, s-maxage=20");
    }

    if (op === "watch" && req.method === "PUT") {
      const a = await sessionAddress(req);
      if (!a || !TEAM.includes(a.toLowerCase())) return json(res, 403, { error: "Team alarms are for the team wallet." });
      const b = body(req);
      const sub = b.sub === null ? null : cleanSub(b.sub);
      if (b.sub !== null && !sub) return json(res, 400, { error: "This browser's push service is not supported." });
      await writeJSON(`watch/${a.toLowerCase()}.json`, { address: a, sub, updated: new Date().toISOString() });
      return json(res, 200, { ok: true, push: !!sub });
    }
    if (op === "watch-test" && req.method === "POST") {
      const a = await sessionAddress(req);
      if (!a || !TEAM.includes(a.toLowerCase())) return json(res, 403, { error: "Team alarms are for the team wallet." });
      const p = `watch/${a.toLowerCase()}.json`, w = await readJSON(p), sub = w && cleanSub(w.sub);
      if (!sub) return json(res, 400, { error: "Turn on team alarms first." });
      if (w.lastTest && Date.now() - Date.parse(w.lastTest) < 60_000) return json(res, 429, { error: "One test a minute, please." });
      await writeJSON(p, { ...w, lastTest: new Date().toISOString() });
      webpush.setVapidDetails("https://www.kestrelfi.xyz", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
      try { await webpush.sendNotification(sub, JSON.stringify({ title: "Kestrel team alarms are on", body: "You will get a push if the agent stops, runs fail, the live wallet runs low, or the board goes down.", url: "/status" }), { TTL: 600, timeout: 5000 }); }
      catch (e) { return json(res, 502, { error: "The push service did not accept the test. Turn alarms off and on again." }); }
      return json(res, 200, { ok: true });
    }

    if (op === "lab-run" && req.method === "POST") {
      const h = await needHolder(req, res); if (!h) return;
      const data = await labData();
      const rules = cleanRules(body(req).rules);
      const mine = simulate(data, rules);
      const k = sameRules(rules, LAB_KESTREL) ? mine : simulate(data, LAB_KESTREL);
      return json(res, 200, { ...mine, kestrel: { rules: k.rules, ...k.summary } });
    }
    if (op === "lab-save" && req.method === "POST") {
      const h = await needHolder(req, res); if (!h) return;
      const rules = cleanRules(body(req).rules);
      await writeJSON(`lab/${h.address}.json`, { address: h.address, rules, saved: new Date().toISOString() });
      bust("lab-board");
      return json(res, 200, { ok: true, rules });
    }
    if (op === "lab-board" && req.method === "GET") {
      return json(res, 200, await labBoard(), "public, max-age=30, s-maxage=60");
    }

    if (op === "polls" && req.method === "GET") {
      const me = sessionAddress(req);
      const out = [];
      for (const p of polls()) {
        const votes = await tally(p.id);
        const counts = Object.fromEntries(p.options.map((o) => [o.id, 0]));
        for (const o of Object.values(votes)) if (o in counts) counts[o]++;
        const now = Date.now();
        out.push({ ...p, open: now >= Date.parse(p.opens) && now < Date.parse(p.closes), counts, total: Object.keys(votes).length, mine: me ? votes[me] || null : null });
      }
      return json(res, 200, { min: HOLDER_MIN, polls: out });
    }

    if (op === "vote" && req.method === "POST") {
      const h = await needHolder(req, res); if (!h) return;
      const b = body(req);
      const p = polls().find((x) => x.id === b.poll);
      if (!p) return json(res, 404, { error: "No such poll." });
      const now = Date.now();
      if (now < Date.parse(p.opens) || now >= Date.parse(p.closes)) return json(res, 400, { error: "This poll is not open." });
      if (!p.options.some((o) => o.id === b.option)) return json(res, 400, { error: "No such option." });
      const prev = await listPaths(`votes/${p.id}/${h.address}__`);
      await writeJSON(`votes/${p.id}/${h.address}__${b.option}.json`, { address: h.address, option: b.option, balance: h.balance, at: new Date().toISOString() });
      const stale = prev.filter((x) => !x.endsWith(`__${b.option}.json`));
      if (stale.length) await del(stale).catch(() => {});
      bust("votes:" + p.id);
      return json(res, 200, { ok: true, poll: p.id, option: b.option });
    }

    return json(res, 404, { error: "Unknown request." });
  } catch (e) {
    // messages written for people are passed on; anything else is logged and replaced
    const m = String((e && e.message) || e);
    if (e && e.expose) return json(res, 400, { error: m.slice(0, 200) });
    console.log("h error", op, m.slice(0, 300));
    return json(res, 400, { error: "That did not work. Try again." });
  }
}
