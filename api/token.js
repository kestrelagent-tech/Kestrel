// $KESTREL facts, read live: market numbers from DexScreener, supply, burns and wallet
// balances straight from Robinhood Chain. Every burn listed in token.json is checked against
// its own transaction receipt, so the page never shows a burn the chain does not.
import fs from "node:fs";

const RPC = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const DEAD = "0x000000000000000000000000000000000000dead";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}
const word = (a) => a.slice(2).toLowerCase().padStart(64, "0");
const call = (to, data) => rpc("eth_call", [{ to, data }, "latest"]);
const balanceOf = (token, who) => call(token, "0x70a08231" + word(who));
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")); } catch (_) { return {}; } };

async function market(contract) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch("https://api.dexscreener.com/latest/dex/tokens/" + contract, { signal: ctrl.signal });
    clearTimeout(t);
    const pairs = ((await r.json()).pairs || []).filter((p) => p.baseToken && p.baseToken.address.toLowerCase() === contract.toLowerCase());
    if (!pairs.length) return null;
    const p = pairs.sort((a, b) => ((b.liquidity || {}).usd || 0) - ((a.liquidity || {}).usd || 0))[0];
    return {
      priceUsd: Number(p.priceUsd) || null,
      change24h: p.priceChange && p.priceChange.h24 != null ? p.priceChange.h24 / 100 : null,
      liquidityUsd: (p.liquidity || {}).usd || null,
      volume24hUsd: (p.volume || {}).h24 || null,
      marketCapUsd: p.marketCap || p.fdv || null,
      url: p.url,
    };
  } catch (_) {
    return null;
  }
}

export default async function handler(req, res) {
  const tk = readJSON("token.json"), live = readJSON("live.json");
  const C = tk.contract;
  if (!/^0x[0-9a-fA-F]{40}$/.test(C || "")) {
    res.setHeader("Cache-Control", "public, s-maxage=300");
    return res.status(200).json({ contract: null });
  }
  try {
    const [decRaw, supRaw, deadRaw, mk] = await Promise.all([call(C, "0x313ce567"), call(C, "0x18160ddd"), balanceOf(C, DEAD), market(C)]);
    const dec = Number(BigInt(decRaw));
    const units = (raw) => Number(BigInt(raw)) / 10 ** dec;
    const supply = units(supRaw);

    // each listed burn, verified from its receipt: a Transfer of this token to the dead address
    const burns = [];
    for (const b of tk.burns || []) {
      try {
        const rc = await rpc("eth_getTransactionReceipt", [b.tx]);
        if (!rc || rc.status !== "0x1") continue;
        const log = rc.logs.find((l) => l.address.toLowerCase() === C.toLowerCase() && l.topics[0] === TRANSFER && "0x" + l.topics[2].slice(26) === DEAD);
        if (!log) continue;
        const blk = await rpc("eth_getBlockByNumber", [rc.blockNumber, false]);
        burns.push({ tx: b.tx, from: "0x" + log.topics[1].slice(26), amount: units(log.data), at: new Date(Number(BigInt(blk.timestamp)) * 1000).toISOString() });
      } catch (_) { /* skip a burn the chain cannot confirm */ }
    }

    // wallets the team publishes, with their live $KESTREL balance
    const list = [];
    const team = (tk.wallets || {}).team || (burns[0] && burns[0].from);
    if (team) list.push({ role: "Team wallet", note: "Holds the team's $KESTREL; it sent the burns listed here.", address: team });
    if (/^0x[0-9a-fA-F]{40}$/.test(live.address || "")) list.push({ role: "Agent wallet", note: "Trades Robinhood Stock Tokens with USDG. Never holds $KESTREL on purpose.", address: live.address });
    list.push({ role: "Dead address", note: "Burned tokens. No key exists for it, so nothing here can move.", address: DEAD });
    const bal = await Promise.all(list.map((w) => balanceOf(C, w.address).then(units).catch(() => null)));
    list.forEach((w, i) => { w.kestrel = bal[i]; w.share = bal[i] != null && supply ? bal[i] / supply : null; });

    const burned = units(deadRaw);
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    res.status(200).json({
      contract: C,
      supply,
      burned,
      burnedShare: supply ? burned / supply : null,
      market: mk,
      burns,
      wallets: list,
      at: new Date().toISOString(),
    });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ contract: C, error: String((e && e.message) || e) });
  }
}
