// Serves a stock token logo from our own origin, so phones never hit a hotlink block.
// Tries the Robinhood CDN logo first, then a public ticker logo, then draws a monogram.
export default async function handler(req, res) {
  const sym = String(req.query.s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 8);
  const tries = [];
  try {
    const u = new URL(String(req.query.u || ""));
    if (u.protocol === "https:" && u.hostname === "cdn.robinhood.com") tries.push(u.toString());
  } catch (_) { /* no Robinhood logo given */ }
  if (sym) tries.push(`https://financialmodelingprep.com/image-stock/${sym}.png`);

  for (const url of tries) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(url, { signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 (Kestrel)", accept: "image/*" } });
      clearTimeout(t);
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !type.startsWith("image/")) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 120) continue;
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800");
      return res.status(200).send(buf);
    } catch (_) { /* try the next source */ }
  }

  const label = (sym || "?").slice(0, 3);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#DCE9E1"/><text x="32" y="40" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${label.length > 2 ? 18 : 22}" fill="#1F5A3D">${label}</text></svg>`;
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return res.status(200).send(svg);
}
