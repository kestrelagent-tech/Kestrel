// Kestrel core: finds price gaps between Robinhood Stock Tokens on Uniswap v3 (vs USDG)
// and their reference price from the Robinhood RHJ pricing API. Zero dependencies.

export const CHAIN = {
  id: 4663,
  name: "Robinhood Chain",
  rpc: process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
  explorer: "https://robinhoodchain.blockscout.com",
};

export const ADDR = {
  USDG: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  WETH: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
  V3_FACTORY: "0x1f7d7550b1b028f7571e69a784071f0205fd2efa",
  QUOTER_V2: "0x33e885ed0ec9bf04ecfb19341582aadcb4c8a9e7",
  SWAP_ROUTER02: "0xcaf681a66d020601342297493863e78c959e5cb2",
};

const RHJ = "https://api.robinhood.com/rhj";
const FEES = [100, 500, 3000, 10000];
const ZERO = "0x0000000000000000000000000000000000000000";

// ---------- small helpers ----------
const pad32 = (hex) => hex.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const word = (data, i) => data.slice(2 + i * 64, 2 + (i + 1) * 64);
const lower = (a) => a.toLowerCase();

async function getJson(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

// JSON-RPC batch of eth_call, chunked. Returns array of result hex (or null on error).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// POST one JSON-RPC batch, backing off when the public RPC says "slow down" (HTTP 429)
async function rpcBatch(body) {
  let wait = 400;
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(CHAIN.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status >= 500) && attempt < 8) {
      const ra = Number(r.headers.get("retry-after"));
      await sleep(ra > 0 ? Math.min(ra * 1000, 15000) : wait + Math.random() * 300);
      wait = Math.min(wait * 2, 8000);
      continue;
    }
    throw new Error(`RPC HTTP ${r.status}`);
  }
}

async function ethCalls(calls, chunk = Number(process.env.RPC_CHUNK || 40)) {
  const out = new Array(calls.length).fill(null);
  for (let s = 0; s < calls.length; s += chunk) {
    const part = calls.slice(s, s + chunk);
    const body = part.map((c, i) => ({
      jsonrpc: "2.0",
      id: s + i,
      method: "eth_call",
      params: [{ to: c.to, data: c.data }, "latest"],
    }));
    if (s > 0) await sleep(Number(process.env.RPC_GAP_MS || 120));
    let res = await rpcBatch(body);
    if (!Array.isArray(res)) res = [res];
    for (const item of res) {
      if (item && typeof item.id === "number" && item.result && item.result !== "0x") out[item.id] = item.result;
    }
  }
  return out;
}

// ---------- market session (US equities, ET) ----------
// Reference feeds run ~24/5. Weekend: Fri 20:00 ET -> Sun 20:00 ET the reference is frozen.
export function marketSession(now = new Date()) {
  const et = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const day = et.getDay(); // 0 Sun .. 6 Sat
  const mins = et.getHours() * 60 + et.getMinutes();
  const weekendClosed = day === 6 || (day === 5 && mins >= 20 * 60) || (day === 0 && mins < 20 * 60);
  if (weekendClosed) return { open: false, label: "Weekend - reference frozen" };
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return { open: true, label: "Regular session" };
  if (mins >= 4 * 60 && mins < 9 * 60 + 30) return { open: true, label: "Pre-market" };
  if (mins >= 16 * 60 && mins < 20 * 60) return { open: true, label: "After-hours" };
  return { open: true, label: "Overnight" };
}

// ---------- reference prices ----------
export async function loadAssets() {
  const j = await getJson(`${RHJ}/assets`);
  const list = Array.isArray(j) ? j : j.results || j.assets || j.data || [];
  const assets = [];
  for (const a of list) {
    const dep = (a.deployments || []).find((d) => Number(d.chainId) === CHAIN.id && d.contractAddress);
    if (!dep) continue;
    if (a.status && !/active|live|enabled|trading/i.test(String(a.status))) continue;
    assets.push({
      symbol: a.tokenSymbol,
      name: a.tokenName || a.tokenSymbol,
      token: dep.contractAddress,
      multiplier: Number(a.currentMultiplier || 1) || 1,
      logo: a.logoUrl || null,
    });
  }
  return assets;
}

function parseQuotes(j) {
  const quotes = Array.isArray(j) ? j : j.quotes || j.results || [];
  const map = {};
  for (const q of quotes) {
    const bid = Number(q.bid), ask = Number(q.ask);
    if (!(bid > 0) || !(ask > 0)) continue;
    map[q.tokenSymbol] = {
      mid: (bid + ask) / 2,
      bid, ask,
      halted: !!q.isTradingHalt,
      at: q.generatedAt || null,
    };
  }
  return map;
}

export async function loadQuotes(symbols) {
  try {
    const all = parseQuotes(await getJson(`${RHJ}/prices`));
    if (Object.keys(all).length >= Math.min(5, symbols.length)) return all;
  } catch (_) { /* fall back to per-symbol */ }
  const map = {};
  const queue = [...symbols];
  const worker = async () => {
    while (queue.length) {
      const s = queue.shift();
      try { Object.assign(map, parseQuotes(await getJson(`${RHJ}/prices/${encodeURIComponent(s)}`))); } catch (_) {}
    }
  };
  await Promise.all(Array.from({ length: 10 }, worker));
  return map;
}

// ---------- DEX prices (Uniswap v3, token/USDG) ----------
let decimalsCache = {};
let poolCache = {}; // token -> {pool, fee} | null, refreshed every 10 min
let poolCacheAt = 0;
let poolHintsAt = 0;

// Seed the pool map from a previously discovered list (pools.json), so a cold start does not
// have to ask the factory about every token and fee tier again.
export function usePoolHints(hints) {
  if (!hints || !hints.pools) return;
  for (const [token, h] of Object.entries(hints.pools)) {
    if (!h) { poolCache[lower(token)] = null; continue; }
    poolCache[lower(token)] = { pool: h.pool, fee: h.fee, L: BigInt(h.L || "1") };
    if (h.dec != null) decimalsCache[lower(token)] = h.dec;
  }
  if (hints.usdgDec != null) decimalsCache[lower(ADDR.USDG)] = hints.usdgDec;
  poolCacheAt = poolHintsAt = Date.now();
}
export function exportPoolHints() {
  const pools = {};
  for (const [token, v] of Object.entries(poolCache)) {
    pools[token] = v ? { pool: v.pool, fee: v.fee, L: v.L.toString(), dec: decimalsCache[token] ?? 18 } : null;
  }
  return { at: new Date().toISOString(), usdgDec: decimalsCache[lower(ADDR.USDG)] ?? 6, pools };
}

async function ensureDecimals(tokens) {
  const need = tokens.filter((t) => decimalsCache[lower(t)] === undefined);
  if (!need.length) return;
  const res = await ethCalls(need.map((t) => ({ to: t, data: "0x313ce567" })));
  need.forEach((t, i) => { decimalsCache[lower(t)] = res[i] ? parseInt(word(res[i], 0), 16) : 18; });
}

async function findPools(tokens) {
  // re-discover every 10 minutes, or every 6 hours when the map came from pool hints
  const ttl = poolHintsAt ? 6 * 3600 * 1000 : 10 * 60 * 1000;
  if (Date.now() - poolCacheAt > ttl) { poolCache = {}; poolCacheAt = Date.now(); poolHintsAt = 0; }
  const need = tokens.filter((t) => poolCache[lower(t)] === undefined);
  if (!need.length) return;
  const calls = [];
  for (const t of need) for (const fee of FEES) {
    calls.push({ to: ADDR.V3_FACTORY, data: "0x1698ee82" + pad32(t) + pad32(ADDR.USDG) + pad32(fee.toString(16)), t, fee });
  }
  const res = await ethCalls(calls);
  const pools = [];
  res.forEach((r, i) => {
    if (!r) return;
    const addr = "0x" + word(r, 0).slice(24);
    if (lower(addr) !== ZERO) pools.push({ t: calls[i].t, fee: calls[i].fee, pool: addr });
  });
  // pick the pool with the most in-range liquidity
  const liq = await ethCalls(pools.map((p) => ({ to: p.pool, data: "0x1a686502" })));
  const best = {};
  pools.forEach((p, i) => {
    const L = liq[i] ? BigInt("0x" + word(liq[i], 0)) : 0n;
    const k = lower(p.t);
    if (L > 0n && (!best[k] || L > best[k].L)) best[k] = { pool: p.pool, fee: p.fee, L };
  });
  for (const t of need) poolCache[lower(t)] = best[lower(t)] || null;
}

// price of 1 stock token in USDG from sqrtPriceX96
function priceFromSqrt(sqrtX96, token, tokDec, usdDec) {
  const tokIsToken0 = lower(token) < lower(ADDR.USDG);
  const SCALE = 10n ** 18n;
  // raw = (sqrt^2 / 2^192) = token1 per token0 in raw units
  const num = sqrtX96 * sqrtX96 * SCALE;
  const rawX = num >> 192n; // scaled by 1e18
  let p = Number(rawX) / 1e18; // token1/token0 raw
  if (tokIsToken0) {
    // token0 = stock, token1 = USDG: USDG per stock
    p = p * 10 ** (tokDec - usdDec);
  } else {
    // token0 = USDG, token1 = stock: stock per USDG -> invert
    p = p === 0 ? 0 : (1 / p) * 10 ** (tokDec - usdDec);
  }
  return p;
}

export async function loadDexPrices(tokens) {
  await ensureDecimals([...tokens, ADDR.USDG]);
  await findPools(tokens);
  const withPool = tokens.filter((t) => poolCache[lower(t)]);
  // per pool: slot0, USDG held by the pool, stock tokens held by the pool
  const calls = [];
  for (const t of withPool) {
    const pool = poolCache[lower(t)].pool;
    calls.push({ to: pool, data: "0x3850c7bd" });
    calls.push({ to: ADDR.USDG, data: "0x70a08231" + pad32(pool) });
    calls.push({ to: t, data: "0x70a08231" + pad32(pool) });
  }
  const res = await ethCalls(calls);
  const usdDec = decimalsCache[lower(ADDR.USDG)] ?? 6;
  const out = {};
  withPool.forEach((t, i) => {
    const s0 = res[i * 3], ub = res[i * 3 + 1], tb = res[i * 3 + 2];
    if (!s0) return;
    const sqrt = BigInt("0x" + word(s0, 0));
    const info = poolCache[lower(t)];
    const tokDec = decimalsCache[lower(t)] ?? 18;
    const price = priceFromSqrt(sqrt, t, tokDec, usdDec);
    const usdg = ub ? Number(BigInt("0x" + word(ub, 0))) / 10 ** usdDec : 0;
    const tok = tb ? Number(BigInt("0x" + word(tb, 0))) / 10 ** tokDec : 0;
    out[lower(t)] = {
      price,
      pool: info.pool,
      fee: info.fee,
      liquidity: info.L.toString(),
      tvl: usdg + tok * price, // USD value sitting in the pool
    };
  });
  return out;
}

// ---------- the scan ----------
export const DEFAULTS = {
  entryGap: Number(process.env.ENTRY_GAP || -0.02), // buy when DEX is 2% below reference
  premiumGap: Number(process.env.PREMIUM_GAP || 0.02), // flag when DEX is 2% above reference
  minTvl: Number(process.env.MIN_TVL || 5000),          // pools holding less than this (USD) are too thin to trust
  maxSpread: Number(process.env.MAX_SPREAD || 0.01),    // a reference quote wider than this (ask - bid over mid) is not trusted
  maxGap: Number(process.env.MAX_GAP || 0.08),          // a gap this large in a deep pool almost always means a bad quote
};

export async function scan(opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };
  const session = marketSession();
  const assets = await loadAssets();
  const [quotes, dex] = await Promise.all([
    loadQuotes(assets.map((a) => a.symbol)),
    loadDexPrices(assets.map((a) => a.token)),
  ]);
  const rows = assets.map((a) => {
    const q = quotes[a.symbol];
    const d = dex[lower(a.token)];
    const ref = q ? q.mid * a.multiplier : null;
    const gap = ref && d && d.price > 0 ? (d.price - ref) / ref : null;
    const spread = q ? (q.ask - q.bid) / q.mid : null;
    const beyond = gap != null && (gap <= cfg.entryGap || gap >= cfg.premiumGap);
    let signal = "none";
    if (!d) signal = "no-pool";
    else if (!q) signal = "no-ref";
    else if (!session.open) signal = "market-closed";
    else if (q.halted) signal = "halted";
    else if (beyond && spread > cfg.maxSpread) signal = "wide-quote";
    else if (beyond && d.tvl < cfg.minTvl) signal = "thin";
    else if (beyond && Math.abs(gap) > cfg.maxGap) signal = "suspect";
    else if (gap <= cfg.entryGap) signal = "discount";
    else if (gap >= cfg.premiumGap) signal = "premium";
    return {
      symbol: a.symbol, name: a.name, token: a.token, logo: a.logo,
      ref, dex: d ? d.price : null, gap, signal,
      pool: d ? d.pool : null, fee: d ? d.fee : null,
      tvl: d ? Math.round(d.tvl) : null, thin: d ? d.tvl < cfg.minTvl : null,
      refAt: q ? q.at : null,
      spread: spread != null ? Math.round(spread * 1e5) / 1e5 : null,
    };
  });
  rows.sort((x, y) => Math.abs(y.gap ?? 0) - Math.abs(x.gap ?? 0));
  return { at: new Date().toISOString(), chain: CHAIN.id, session, config: cfg, rows };
}
