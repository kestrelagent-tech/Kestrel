// Shared code for the holder features: Sign-In with Ethereum, sessions, the $KESTREL balance check
// and private storage on Vercel Blob.
//
// Signing in is a plain text signature (EIP-4361). It cannot move funds, approve a spender or send a
// transaction. Nonces and sessions are signed with SESSION_SECRET, so nothing about a visitor is stored
// until they save alerts, a score or a vote.
import crypto from "node:crypto";
import { createPublicClient, http, defineChain, getAddress, isAddress } from "viem";
import { put, get, list } from "@vercel/blob";

export const KESTREL = "0x99eEbb870f2a7BBf81610596e92370e6868Cb4b4";
export const DOMAIN = "www.kestrelfi.xyz";
export const ORIGIN = "https://" + DOMAIN;
export const CHAIN_ID = 4663;
export const HOLDER_MIN = Number(process.env.HOLDER_MIN || 1_000_000); // $KESTREL needed for holder features
const RPC = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const NONCE_TTL = 10 * 60 * 1000;
const SESSION_TTL = 7 * 24 * 3600 * 1000;

const chain = defineChain({ id: CHAIN_ID, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
export const client = createPublicClient({ chain, transport: http(RPC) });

// ---- signed tokens ----
const b64 = (s) => Buffer.from(s).toString("base64url");
const unb64 = (s) => Buffer.from(s, "base64url").toString("utf8");
function mac(s) {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  return crypto.createHmac("sha256", process.env.SESSION_SECRET).update(s).digest("base64url");
}
export function sign(obj) { const body = b64(JSON.stringify(obj)); return body + "." + mac(body); }
export function unsign(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = mac(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { return JSON.parse(unb64(body)); } catch (_) { return null; }
}

// ---- Sign-In with Ethereum ----
export function newNonce() {
  const n = crypto.randomBytes(12).toString("hex");
  const issuedAt = new Date().toISOString();
  return { nonce: n, issuedAt, token: sign({ k: "nonce", n, t: issuedAt }) };
}
export function siweMessage(address, nonce, issuedAt) {
  return `${DOMAIN} wants you to sign in with your Ethereum account:\n${address}\n\n` +
    "Sign in to Kestrel holders. This is a signature only: no transaction, no approval, and no funds move.\n\n" +
    `URI: ${ORIGIN}\nVersion: 1\nChain ID: ${CHAIN_ID}\nNonce: ${nonce}\nIssued At: ${issuedAt}`;
}
export async function verifySignIn({ address, nonceToken, signature }) {
  if (!isAddress(address || "")) throw new Error("bad address");
  const n = unsign(nonceToken);
  if (!n || n.k !== "nonce") throw new Error("bad nonce");
  if (Date.now() - Date.parse(n.t) > NONCE_TTL) throw new Error("sign-in expired, try again");
  const addr = getAddress(address);
  // verifyMessage on the public client handles plain wallets and smart-contract wallets (ERC-1271)
  const ok = await client.verifyMessage({ address: addr, message: siweMessage(addr, n.n, n.t), signature });
  if (!ok) throw new Error("signature does not match this address");
  return { address: addr, token: sign({ k: "session", a: addr, e: Date.now() + SESSION_TTL }) };
}
export function sessionAddress(req) {
  const m = String(req.headers.authorization || "").match(/^Bearer (.+)$/);
  const s = m && unsign(m[1]);
  if (!s || s.k !== "session" || Date.now() > s.e || !isAddress(s.a)) return null;
  return getAddress(s.a);
}

// ---- $KESTREL balance ----
const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];
const balCache = new Map();
export async function kestrelBalance(address) {
  const hit = balCache.get(address);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const raw = await client.readContract({ address: KESTREL, abi: erc20, functionName: "balanceOf", args: [address] });
  const v = Number(raw / 10n ** 12n) / 1e6; // 18 decimals, kept to 6
  balCache.set(address, { v, at: Date.now() });
  return v;
}
export async function kestrelBalances(addresses) {
  const res = await client.multicall({ allowFailure: true, contracts: addresses.map((a) => ({ address: KESTREL, abi: erc20, functionName: "balanceOf", args: [a] })) }).catch(() => null);
  if (!res) return Promise.all(addresses.map((a) => kestrelBalance(a).catch(() => 0)));
  return res.map((r) => (r.status === "success" ? Number(r.result / 10n ** 12n) / 1e6 : 0));
}

// who is calling: address, balance, and whether they hold enough
export async function holder(req) {
  const address = sessionAddress(req);
  if (!address) return { address: null, balance: 0, holder: false };
  const balance = await kestrelBalance(address).catch(() => 0);
  return { address, balance, holder: balance >= HOLDER_MIN };
}

// ---- private JSON storage ----
export async function readJSON(path) {
  try {
    const r = await get(path, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch (_) { return null; }
}
export async function writeJSON(path, obj) {
  await put(path, JSON.stringify(obj), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
}
export async function listPaths(prefix) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs.map((b) => b.pathname));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

// ---- tiny helpers for handlers ----
export function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
}
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}
export const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);
