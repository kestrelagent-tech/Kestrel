// Share image for one stock token: /api/og?s=NVDA&g=-0.047
// Drawn on request with @vercel/og, in the site's own palette and font.
import fs from "node:fs";
import { ImageResponse } from "@vercel/og";

const font = (w) => fs.readFileSync(new URL(`../brand/fonts/schibsted-grotesk-latin-${w}-normal.woff`, import.meta.url));
let fonts = null;

const C = { sky: "#F4EFE3", cloud: "#FBF8F0", haze: "#D8D0BD", wing: "#5F6B60", ink: "#18231C", moss: "#1F5A3D", mossSoft: "#DDE8DD" };
const BIRD = "M-60,-4 C-40,-14 -18,-12 -6,-6 L-3,-12 L0,-14 L3,-12 L6,-6 C18,-12 40,-14 60,-4 C40,-6 22,-2 8,4 L6,18 L10,30 L0,27 L-10,30 L-6,18 L-8,4 C-22,-2 -40,-6 -60,-4 Z";
const birdSrc = (fill) =>
  "data:image/svg+xml;base64," +
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-64 -20 128 56"><path fill="${fill}" d="${BIRD}"/></svg>`).toString("base64");

const h = (type, style, children) => ({ type, props: { style: { display: "flex", ...style }, children } });

export default async function handler(req, res) {
  const sym = String(req.query.s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 8) || "KESTREL";
  let g = Number(req.query.g);
  if (!isFinite(g)) g = null;
  else g = Math.max(-0.99, Math.min(0.99, g));
  const below = g != null && g < 0;
  const pct = g == null ? "" : (g > 0 ? "+" : "") + (g * 100).toFixed(2) + "%";
  const line = g == null ? "Live price gaps on Robinhood Chain" : (below ? "below" : "above") + " its real market price on Robinhood Chain";

  fonts = fonts || [
    { name: "Schibsted", data: font(700), weight: 700, style: "normal" },
    { name: "Schibsted", data: font(900), weight: 900, style: "normal" },
  ];

  const el = h("div", { width: "100%", height: "100%", background: C.sky, flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", fontFamily: "Schibsted", color: C.ink, position: "relative" }, [
    h("div", { position: "absolute", right: -140, top: -140, width: 560, height: 560, borderRadius: 999, background: C.mossSoft }, []),
    h("div", { alignItems: "center", fontSize: 40, fontWeight: 900, letterSpacing: -1 }, [
      { type: "img", props: { src: birdSrc(C.moss), width: 96, height: 42, style: { marginRight: 18 } } },
      "Kestrel",
    ]),
    h("div", { flexDirection: "column" }, [
      h("div", { fontSize: 44, fontWeight: 700, color: C.wing }, ["Spotted $" + sym]),
      h("div", { fontSize: 200, fontWeight: 900, letterSpacing: -8, lineHeight: 1, color: below ? C.moss : C.ink, marginTop: 8 }, [pct || sym]),
      h("div", { fontSize: 40, fontWeight: 700, color: C.ink, marginTop: 18 }, [line]),
    ]),
    h("div", { justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${C.haze}`, paddingTop: 26, fontSize: 30, fontWeight: 700, color: C.wing }, [
      h("div", {}, ["kestrelfi.xyz"]),
      h("div", {}, ["Public prices only. No wallet, no funds."]),
    ]),
  ]);

  try {
    const img = new ImageResponse(el, { width: 1200, height: 630, fonts });
    const buf = Buffer.from(await img.arrayBuffer());
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
    res.status(200).send(buf);
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
}
