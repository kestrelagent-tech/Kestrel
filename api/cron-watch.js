// Watchdog for the team. Vercel Cron calls it every 10 minutes. It checks that the agent is alive and
// able to trade, and pushes an alarm to the team's phones (watch/<address>.json, saved from /holders by
// a wallet listed in TEAM_ADDRESSES) when something goes wrong, again every 6 hours while it lasts, and
// once more when it clears. State lives in watch/state.json.
//
// Checks:
//   stale     the agent's latest snapshot (scan.json on the data branch) is older than 30 minutes
//   runs      the last 3 finished agent runs on GitHub Actions all failed
//   gas       the live wallet holds less than WATCH_MIN_ETH (default 0.0005 ETH)
//   usdg      the live wallet holds less than one trade (LIVE_SIZE_USDG, default 4 USDG)
//   halted    the live agent stopped itself after hitting its loss limit
//   board     the public board (/api/scan) failed or served an old snapshot twice in a row
import webpush from "web-push";
import { formatEther, formatUnits, erc20Abi } from "viem";
import { client, readJSON, writeJSON, listPaths, cleanSub, TEAM } from "../lib/holders.js";

const REPO = "kestrelagent-tech/Kestrel";
const RAW = `https://raw.githubusercontent.com/${REPO}/data/`;
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const AGENT = "0x6d5f670b6d124718674432d04c6a53c97792b599";
const REPEAT = 6 * 3600 * 1000;
const MIN_ETH = Number(process.env.WATCH_MIN_ETH || 0.0005);
const MIN_USDG = Number(process.env.LIVE_SIZE_USDG || 4);


const get = (url, ms = 8000, headers = {}) => fetch(url, { signal: AbortSignal.timeout(ms), headers });
const ago = (ms) => (ms < 3600e3 ? Math.round(ms / 60e3) + " min" : (ms / 3600e3).toFixed(1) + " h");

export async function checks(state) {
  const out = {};
  // 1) snapshot freshness
  try {
    const s = await (await get(RAW + "scan.json?t=" + Date.now())).json();
    const age = Date.now() - Date.parse(s.at);
    if (age > 30 * 60e3) out.stale = `The agent's last snapshot is ${ago(age)} old. Runs may have stopped.`;
  } catch (e) { out.stale = "Could not read the agent's snapshot from GitHub."; }
  // 2) workflow runs
  if (process.env.GH_DISPATCH_TOKEN) {
    try {
      const r = await get(`https://api.github.com/repos/${REPO}/actions/workflows/history.yml/runs?per_page=6&status=completed`, 8000,
        { accept: "application/vnd.github+json", authorization: "Bearer " + process.env.GH_DISPATCH_TOKEN, "x-github-api-version": "2022-11-28" });
      const runs = ((await r.json()).workflow_runs || []).slice(0, 3);
      if (runs.length === 3 && runs.every((x) => x.conclusion === "failure")) out.runs = `The last 3 agent runs failed. Latest: ${runs[0].html_url}`;
    } catch (_) { /* GitHub API down: the stale check still covers it */ }
  }
  // 3) and 4) the live wallet
  try {
    const [eth, usdg] = await Promise.all([
      client.getBalance({ address: AGENT }),
      client.readContract({ address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [AGENT] }),
    ]);
    const e = Number(formatEther(eth)), u = Number(formatUnits(usdg, 6));
    if (e < MIN_ETH) out.gas = `The live wallet has ${e.toFixed(5)} ETH for gas, under ${MIN_ETH}. Top it up so it can sell.`;
    // USDG below one trade only matters when no position is open (the money is then in the stock token)
    let open = 0;
    try { open = Object.keys((await (await get(RAW + "live-state.json?t=" + Date.now())).json()).positions || {}).length; } catch (_) {}
    if (u < MIN_USDG && !open) out.usdg = `The live wallet holds ${u.toFixed(2)} USDG, less than one ${MIN_USDG} USDG trade, and no position is open.`;
  } catch (_) { /* RPC hiccup: try again next run */ }
  // 5) the loss limit
  try {
    const ls = await (await get(RAW + "live-state.json?t=" + Date.now())).json();
    if (ls.halted) out.halted = `The live agent hit its loss limit at ${ls.halted.slice(0, 16).replace("T", " ")} UTC and opens nothing new.`;
  } catch (_) {}
  // 6) the public board, two failures in a row
  try {
    const r = await get("https://www.kestrelfi.xyz/api/scan?b=" + Math.floor(Date.now() / 15000), 25000);
    const j = r.ok ? await r.json() : null;
    state.boardFails = !j || j.stale ? (state.boardFails || 0) + 1 : 0;
  } catch (_) { state.boardFails = (state.boardFails || 0) + 1; }
  if (state.boardFails >= 2) out.board = "The live board is failing or showing an old snapshot. Visitors see the fallback.";
  return out;
}

const TITLES = { stale: "Agent stopped", runs: "Agent runs failing", gas: "Live wallet low on gas", usdg: "Live wallet low on USDG", halted: "Live agent halted", board: "Live board down" };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.CRON_SECRET || req.headers.authorization !== "Bearer " + process.env.CRON_SECRET) return res.status(401).json({ ok: false });
  const state = (await readJSON("watch/state.json")) || { active: {} };
  state.active = state.active || {};
  const now = Date.now();
  const found = await checks(state);

  const msgs = [];
  for (const [k, text] of Object.entries(found)) {
    const a = state.active[k];
    if (!a) { state.active[k] = { since: now, sent: now }; msgs.push({ title: "Kestrel: " + TITLES[k], body: text, tag: "watch-" + k }); }
    else if (now - a.sent > REPEAT) { a.sent = now; msgs.push({ title: "Still: " + TITLES[k], body: `${text} Ongoing for ${ago(now - a.since)}.`, tag: "watch-" + k }); }
  }
  for (const [k, a] of Object.entries(state.active)) {
    if (found[k]) continue;
    delete state.active[k];
    msgs.push({ title: "Fixed: " + TITLES[k], body: `Back to normal after ${ago(now - a.since)}.`, tag: "watch-" + k });
  }
  state.checked = new Date(now).toISOString();
  await writeJSON("watch/state.json", state);

  let sent = 0;
  if (msgs.length && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails("https://www.kestrelfi.xyz", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const paths = (await listPaths("watch/")).filter((p) => /^watch\/0x[0-9a-f]{40}\.json$/.test(p) && TEAM.includes(p.slice(6, 48)));
    for (const p of paths) {
      const w = await readJSON(p);
      const sub = w && cleanSub(w.sub);
      if (!sub) continue;
      for (const m of msgs) {
        try { await webpush.sendNotification(sub, JSON.stringify({ ...m, url: "/status" }), { TTL: 3600, urgency: "high", timeout: 5000 }); sent++; }
        catch (e) { if (e && (e.statusCode === 404 || e.statusCode === 410)) { await writeJSON(p, { ...w, sub: null }); break; } }
      }
    }
  }
  console.log(`cron-watch problems=${Object.keys(found).join(",") || "none"} messages=${msgs.length} sent=${sent}`);
  return res.status(200).json({ ok: true, problems: Object.keys(found), messages: msgs.length, sent });
}
