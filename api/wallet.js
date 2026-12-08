// Balances of the public live-agent wallet listed in live.json: USDG and ETH for gas.
import fs from "node:fs";

const RPC = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";

async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

export default async function handler(req, res) {
  let addr = "";
  try { addr = JSON.parse(fs.readFileSync(new URL("../live.json", import.meta.url), "utf8")).address || ""; } catch (_) {}
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) {
    res.setHeader("Cache-Control", "public, s-maxage=300");
    return res.status(200).json({ address: null });
  }
  try {
    const data = "0x70a08231" + addr.slice(2).toLowerCase().padStart(64, "0");
    const [usdgRaw, decRaw, ethRaw] = await Promise.all([
      rpc("eth_call", [{ to: USDG, data }, "latest"]),
      rpc("eth_call", [{ to: USDG, data: "0x313ce567" }, "latest"]),
      rpc("eth_getBalance", [addr, "latest"]),
    ]);
    const dec = Number(BigInt(decRaw));
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    res.status(200).json({
      address: addr,
      usdg: Number(BigInt(usdgRaw)) / 10 ** dec,
      eth: Number(BigInt(ethRaw)) / 1e18,
      at: new Date().toISOString(),
    });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ address: addr, error: String((e && e.message) || e) });
  }
}
