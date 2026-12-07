// Serves a stock token logo from our own origin, so phones never hit a hotlink block.
// Order: real company logo by ticker, then the Robinhood token logo (skipping Robinhood's
// generic feather placeholder), then a drawn monogram.
import { createHash } from "node:crypto";

// sha1 of Robinhood's generic placeholder logos, which carry no company identity
const PLACEHOLDERS = new Set(["109faeb23cf9c26488787b900a71c1f195bf5dd4"].concat((process.env.LOGO_PLACEHOLDERS || "").split(",").filter(Boolean)));

async function grab(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 (Kestrel)", accept: "image/*" } });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !type.startsWith("image/")) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 120) return null;
    return { buf, type, sha: createHash("sha1").update(buf).digest("hex") };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export default async function handler(req, res) {
  const sym = String(req.query.s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 8);
  const tries = [];
  if (sym) {
    tries.push(["fmp", `https://financialmodelingprep.com/image-stock/${sym}.png`]);
    tries.push(["parqet", `https://assets.parqet.com/logos/symbol/${sym}?format=png`]);
  }
  try {
    const u = new URL(String(req.query.u || ""));
    if (u.protocol === "https:" && u.hostname === "cdn.robinhood.com") tries.push(["robinhood", u.toString()]);
  } catch (_) { /* no Robinhood logo given */ }

  const seen = [];
  for (const [source, url] of tries) {
    const img = await grab(url);
    if (!img) { seen.push(source + ":miss"); continue; }
    if (source === "robinhood" && PLACEHOLDERS.has(img.sha)) { seen.push("robinhood:placeholder"); continue; }
    res.setHeader("Content-Type", img.type);
    res.setHeader("X-Logo-Source", source);
    res.setHeader("X-Logo-Sha1", img.sha);
    res.setHeader("X-Logo-Tried", seen.join(","));
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800");
    return res.status(200).send(img.buf);
  }

  const label = (sym || "?").slice(0, 4);
  const size = label.length > 3 ? 15 : label.length > 2 ? 18 : 22;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#1F5A3D"/><text x="32" y="${32 + size * 0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${size}" fill="#F4EFE3">${label}</text></svg>`;
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("X-Logo-Source", "monogram");
  res.setHeader("X-Logo-Tried", seen.join(","));
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return res.status(200).send(svg);
}
