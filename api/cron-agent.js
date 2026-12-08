// Runs the agent every few minutes. GitHub's own schedule fires only every 30 to 60 minutes in practice,
// so Vercel Cron calls this endpoint and it starts the same GitHub workflow on demand. The agent's key
// never leaves GitHub: this endpoint only asks GitHub to start a run.
//
// Needs two environment variables on Vercel:
//   CRON_SECRET          Vercel sends it as a bearer token on every cron call; anything else is refused.
//   GH_DISPATCH_TOKEN    a fine-grained GitHub token for this repository only, with Actions: read and write.
const REPO = "kestrelagent-tech/Kestrel";
const WORKFLOW = "history.yml";

async function gh(path, init = {}) {
  const r = await fetch("https://api.github.com/repos/" + REPO + path, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: "Bearer " + process.env.GH_DISPATCH_TOKEN,
      "x-github-api-version": "2022-11-28",
      "user-agent": "kestrel-cron",
      ...(init.headers || {}),
    },
  });
  return r;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const send = res.json.bind(res);
  res.json = (body) => { console.log("cron-agent", res.statusCode, JSON.stringify(body)); return send(body); };
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== "Bearer " + secret) return res.status(401).json({ ok: false, error: "unauthorized" });
  if (!process.env.GH_DISPATCH_TOKEN) return res.status(200).json({ ok: false, skipped: "GH_DISPATCH_TOKEN is not set" });

  try {
    // one run at a time: if a run is already queued or running, let it finish
    for (const status of ["in_progress", "queued"]) {
      const r = await gh(`/actions/workflows/${WORKFLOW}/runs?status=${status}&per_page=1`);
      if (r.ok && ((await r.json()).total_count || 0) > 0) return res.status(200).json({ ok: true, skipped: "a run is " + status.replace("_", " ") });
    }
    const d = await gh(`/actions/workflows/${WORKFLOW}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }), headers: { "content-type": "application/json" } });
    if (d.status !== 204) return res.status(502).json({ ok: false, error: `GitHub HTTP ${d.status}: ${(await d.text()).slice(0, 200)}` });
    return res.status(200).json({ ok: true, dispatched: new Date().toISOString() });
  } catch (e) {
    return res.status(502).json({ ok: false, error: String((e && e.message) || e) });
  }
}
