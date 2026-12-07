import { scan } from "../lib/core.js";

let last = null;
let lastAt = 0;

export default async function handler(req, res) {
  try {
    if (!last || Date.now() - lastAt > 12000) {
      last = await scan();
      lastAt = Date.now();
    }
    res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=30");
    res.status(200).json(last);
  } catch (e) {
    res.status(502).json({ error: String(e && e.message || e) });
  }
}
