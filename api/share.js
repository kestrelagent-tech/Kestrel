// /s/NVDA?g=-0.047 -> a tiny page whose preview card shows that token's gap,
// then sends the visitor straight to the dashboard with the token open.
export default function handler(req, res) {
  const sym = String(req.query.s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 8);
  let g = Number(req.query.g);
  const hasGap = isFinite(g) && req.query.g !== undefined && req.query.g !== "";
  g = hasGap ? Math.max(-0.99, Math.min(0.99, g)) : null;

  const origin = "https://www.kestrelfi.xyz";
  const target = sym ? `/?t=${encodeURIComponent(sym)}` : "/";
  const pct = g == null ? "" : Math.abs(g * 100).toFixed(2) + "%";
  const title = sym
    ? g == null ? `$${sym} on Kestrel` : `Kestrel spotted $${sym} ${pct} ${g < 0 ? "below" : "above"} its market price`
    : "Kestrel - stock token gap hunter on Robinhood Chain";
  const desc = "Live gaps between every Robinhood Stock Token's on-chain price and its real market price.";
  const img = `${origin}/api/og?s=${encodeURIComponent(sym)}${g == null ? "" : "&g=" + g.toFixed(4)}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=86400");
  res.status(200).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Kestrel">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(origin + "/s/" + sym)}"><meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<link rel="canonical" href="${esc(origin + target)}">
</head><body style="background:#F4EFE3;font-family:sans-serif"><a href="${esc(target)}">Open Kestrel</a>
<script>location.replace(${JSON.stringify(target)})</script></body></html>`);
}
