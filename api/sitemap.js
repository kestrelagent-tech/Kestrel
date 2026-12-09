// sitemap.xml: the fixed pages plus one /t/<SYM> page per stock token in the latest snapshot.
const RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/scan.json";
const ORIGIN = "https://www.kestrelfi.xyz";
export default async function handler(req, res) {
  let rows = [], at = new Date().toISOString();
  try { const r = await fetch(RAW); if (r.ok) { const j = await r.json(); rows = j.rows || []; at = j.at || at; } } catch (_) { /* fixed pages only */ }
  const urls = [["/", "hourly"], ["/docs", "weekly"], ["/stats", "hourly"], ["/trades", "hourly"], ["/status", "hourly"], ["/holders", "weekly"], ["/lab", "daily"], ["/transparency", "daily"]]
    .concat(rows.map((r) => ["/t/" + encodeURIComponent(r.symbol), "hourly"]));
  const day = at.slice(0, 10);
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600");
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(([p, f]) => `  <url><loc>${ORIGIN}${p}</loc><lastmod>${day}</lastmod><changefreq>${f}</changefreq></url>`).join("\n") + "\n</urlset>\n");
}
