// /t/NVDA: one page per Robinhood Stock Token, rendered on the server from the latest snapshot on the
// data branch, so search engines and link previews see the real numbers. The 48-hour chart, the
// long-running stats and the agent's trades for the token load in the browser from the same branch.
const RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/";
const ORIGIN = "https://www.kestrelfi.xyz";
const EXPLORER = "https://robinhoodchain.blockscout.com/";

const LABEL = {
  discount: ["Discount", "Trading 2% or more below its market price, and every guard passed. This is the only signal the agent buys on."],
  premium: ["Premium", "Trading 2% or more above its market price. Shown only: a wallet cannot short."],
  none: ["In line", "On-chain and market prices are within 2% of each other."],
  thin: ["Thin pool", "The gap is 2% or more, but the pool holds under $5,000, so a small trade would move the price."],
  "wide-quote": ["Wide quote", "The gap is 2% or more, but the market quote is wider than 1% from bid to ask, so the market price itself is not reliable."],
  suspect: ["Unverified", "The gap is deeper than 8% in a deep pool, which almost always means a bad quote."],
  "market-closed": ["Market closed", "The reference price is frozen for the weekend, so no signal is given."],
  halted: ["Halted", "Robinhood marks this stock as halted."],
  "no-pool": ["No pool", "There is no Uniswap pool for this token against USDG."],
  "no-ref": ["No market quote", "Robinhood is not quoting this token right now."],
};

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const price = (n) => (n == null ? "-" : n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(2) : n.toPrecision(4));
const pct = (g) => (g == null ? "-" : (g > 0 ? "+" : "") + (g * 100).toFixed(2) + "%");
const money = (n) => (n == null ? "-" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Math.round(n));

async function snapshot() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(RAW + "scan.json", { signal: ctrl.signal });
    return r.ok ? await r.json() : null;
  } catch (_) { return null; } finally { clearTimeout(t); }
}

export default async function handler(req, res) {
  const sym = String(req.query.s || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 10);
  const snap = await snapshot();
  const rows = (snap && snap.rows) || [];
  const found = rows.find((r) => r.symbol === sym);
  const row = found && { ...found, name: String(found.name || found.symbol).replace(/\s*[•·-]\s*Robinhood Token$/i, "").trim() };
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  const others = rows.filter((r) => r.symbol !== sym && r.gap != null).sort((a, b) => a.gap - b.gap).slice(0, 24)
    .map((r) => `<a href="/t/${encodeURIComponent(r.symbol)}"><b>$${esc(r.symbol)}</b><span class="${r.gap < 0 ? "dn" : ""}">${pct(r.gap)}</span></a>`).join("");

  if (!row) {
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.status(snap ? 404 : 503).send(page({
      title: sym ? `$${sym} not found - Kestrel` : "Stock tokens - Kestrel",
      desc: "Live gaps between every Robinhood Stock Token's on-chain price and its market price.",
      canonical: ORIGIN + "/t/" + sym, img: ORIGIN + "/brand/og.png", sym: "",
      body: `<p class="kicker">Stock token</p><h1>${sym ? "$" + esc(sym) + " is not on the board" : "Stock tokens"}</h1>
<p class="lede">${snap ? "Kestrel tracks the Robinhood Stock Tokens that Robinhood lists. Pick one below, or open the full board." : "The latest snapshot could not be read. Try again in a minute."}</p>
<p><a class="btn" href="/">Open the board</a></p><h2>Biggest gaps right now</h2><div class="others">${others}</div>`,
    }));
  }

  const [label, meaning] = LABEL[row.signal] || [row.signal, ""];
  const g = row.gap;
  const dir = g == null ? "" : g < 0 ? `${Math.abs(g * 100).toFixed(2)}% below` : `${(g * 100).toFixed(2)}% above`;
  const title = g == null ? `$${row.symbol} (${row.name}) on-chain price vs market - Kestrel` : `$${row.symbol} is trading ${dir} its market price on Robinhood Chain - Kestrel`;
  const desc = `${row.name} stock token on Robinhood Chain: market price ${price(row.ref)}, on-chain price ${price(row.dex)}, gap ${pct(g)}. Signal: ${label}. Updated ${new Date(snap.at).toISOString().slice(0, 16).replace("T", " ")} UTC.`;
  const img = `${ORIGIN}/api/og?s=${encodeURIComponent(row.symbol)}${g == null ? "" : "&g=" + g.toFixed(4)}`;
  const share = "https://x.com/intent/post?text=" + encodeURIComponent(`$${row.symbol} is ${g == null ? "on" : dir + " its market price on"} Robinhood Chain, via Kestrel`) + "&url=" + encodeURIComponent(`${ORIGIN}/t/${row.symbol}`);
  const ld = { "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc, url: `${ORIGIN}/t/${row.symbol}`, dateModified: snap.at, isPartOf: { "@type": "WebSite", name: "Kestrel", url: ORIGIN } };

  res.setHeader("Cache-Control", "public, s-maxage=120, stale-while-revalidate=600");
  res.status(200).send(page({
    title, desc, img, canonical: `${ORIGIN}/t/${row.symbol}`, sym: row.symbol, ld,
    body: `<div class="head">${row.logo ? `<img class="logo" src="/api/logo?s=${encodeURIComponent(row.symbol)}&u=${encodeURIComponent(row.logo)}" alt="" width="64" height="64">` : ""}
<div><p class="kicker">Robinhood Stock Token</p><h1>$${esc(row.symbol)} <span class="muted">${esc(row.name)}</span></h1></div></div>
<p class="lede">${g == null ? "No gap can be measured right now." : `On Robinhood Chain, $${esc(row.symbol)} is trading <b class="${g < 0 ? "dn" : ""}">${esc(dir)}</b> the price of the stock it tracks.`} <span class="muted">Snapshot ${esc(new Date(snap.at).toISOString().slice(0, 16).replace("T", " "))} UTC, ${esc(snap.session && snap.session.label)}.</span></p>
<div class="stats">
  <div><small>Market price</small><b>${price(row.ref)}</b><span>Robinhood bid/ask midpoint</span></div>
  <div><small>On-chain price</small><b>${price(row.dex)}</b><span>Uniswap pool vs USDG</span></div>
  <div><small>Gap</small><b class="${g < 0 ? "dn" : ""}">${pct(g)}</b><span>on chain vs market</span></div>
  <div><small>Signal</small><b>${esc(label)}</b><span><a href="/docs#signals">what it means</a></span></div>
  <div><small>Pool depth</small><b>${money(row.tvl)}</b><span>${row.fee ? (row.fee / 1e4).toFixed(2) + "% fee tier" : ""}</span></div>
  <div><small>Quote spread</small><b>${row.spread == null ? "-" : (row.spread * 100).toFixed(2) + "%"}</b><span>ask minus bid, over mid</span></div>
</div>
<p class="note"><b>${esc(label)}.</b> ${esc(meaning)}</p>
<p class="links"><a class="btn" href="/?t=${encodeURIComponent(row.symbol)}">Open on the live board</a><a class="btn ghost" href="${esc(share)}" target="_blank" rel="noopener">Share on X</a></p>
<p class="small">Token <a href="${EXPLORER}token/${esc(row.token)}" target="_blank" rel="noopener"><code>${esc(row.token)}</code></a>${row.pool ? ` &middot; pool <a href="${EXPLORER}address/${esc(row.pool)}" target="_blank" rel="noopener"><code>${esc(row.pool.slice(0, 6) + "…" + row.pool.slice(-4))}</code></a>` : ""}</p>

<h2>Last 48 hours</h2>
<p class="sub">The gap at every snapshot. Below the dashed line is 2% or more under market. Grey stretches are weekends, when the market price is frozen.</p>
<div class="card"><svg id="chart" viewBox="0 0 960 240" preserveAspectRatio="none" role="img" aria-label="$${esc(row.symbol)} gap over 48 hours"></svg><p class="small" id="chartNote">Loading</p></div>

<h2>Since tracking began</h2>
<div class="stats">
  <div><small>Snapshots below -2%</small><b id="sRaw">-</b><span>before the guards</span></div>
  <div><small>Valid discounts</small><b id="sValid">-</b><span>passed every guard</span></div>
  <div><small>Deepest valid gap</small><b id="sDeep">-</b><span id="sDeepAt"></span></div>
  <div><small>Agent trades</small><b id="sTrades">-</b><span id="sTradesNote">paper and live</span></div>
</div>
<div class="card" id="tradesCard" hidden><table><thead><tr><th>When (UTC)</th><th>Run</th><th>What</th></tr></thead><tbody id="trades"></tbody></table></div>

<h2>Other stock tokens</h2><div class="others">${others}</div>`,
  }));
}

function page({ title, desc, img, canonical, sym, body, ld }) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Kestrel"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(img)}"><meta name="twitter:title" content="${esc(title)}">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}
<meta name="theme-color" content="#F4EFE3">
<script>(function(){var t=null;try{t=localStorage.getItem("kestrel-theme")}catch(e){}if(t!=="dark"&&t!=="light")t=(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";document.documentElement.setAttribute("data-theme",t)})();</script>
<link rel="icon" type="image/png" sizes="32x32" href="/brand/favicon-32.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;700;900&display=swap" rel="stylesheet">
<style>
:root{--sky:#F4EFE3;--cloud:#FBF8F0;--haze:#D8D0BD;--wing:#5F6B60;--ink:#18231C;--moss:#1F5A3D;--moss-soft:#DDE8DD;--font:"Schibsted Grotesk",-apple-system,"Segoe UI",Roboto,sans-serif}
:root[data-theme="dark"]{--sky:#0A0F0C;--cloud:#131A16;--haze:#26332B;--wing:#8EA195;--ink:#E7EEE9;--moss:#3DB37A;--moss-soft:#173022}
*{box-sizing:border-box}html{background:var(--sky);color:var(--ink);font-family:var(--font);-webkit-text-size-adjust:100%}
body{margin:0;font-size:16px;line-height:1.5;-webkit-font-smoothing:antialiased}a{color:var(--moss)}
.wrap{max-width:1000px;margin:0 auto;padding:28px 22px 80px}.top{display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;color:var(--ink);text-decoration:none;font-weight:900;font-size:20px;letter-spacing:-.02em}.brand img{width:34px;height:34px;border-radius:10px;margin-right:10px}
.nav a{font-weight:700;font-size:14px;text-decoration:none;border:1px solid var(--haze);border-radius:999px;padding:7px 14px;color:var(--ink);background:var(--cloud);margin-left:6px}
.head{display:flex;align-items:center;margin-top:48px}.logo{width:64px;height:64px;border-radius:18px;margin-right:18px;background:var(--cloud);border:1px solid var(--haze);object-fit:cover}
.kicker{margin:0;color:var(--moss);font-weight:700;font-size:13px;letter-spacing:.14em;text-transform:uppercase}
h1{font-size:44px;line-height:1.04;letter-spacing:-.035em;margin:6px 0 0;font-weight:900}h1 .muted{font-size:.5em;letter-spacing:0;font-weight:700}
.lede{color:var(--ink);margin:18px 0 0;font-size:18px;max-width:70ch}.muted{color:var(--wing)}.dn{color:var(--moss)}
h2{font-size:24px;letter-spacing:-.02em;margin:44px 0 4px;font-weight:900}.sub{color:var(--wing);margin:0 0 12px;font-size:15px}
.stats{display:flex;flex-wrap:wrap;margin:18px -10px 0 0}.stats div{flex:1 1 150px;margin:0 10px 10px 0;background:var(--cloud);border:1px solid var(--haze);border-radius:14px;padding:12px 14px;min-width:0}
.stats small{display:block;color:var(--wing);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}.stats b{display:block;font-size:22px;font-weight:900;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.stats span{display:block;color:var(--wing);font-size:13px}
.note{background:var(--moss-soft);border-radius:14px;padding:14px 18px;margin:8px 0 0}
.btn{display:inline-block;font-weight:700;text-decoration:none;border-radius:999px;padding:10px 18px;background:var(--moss);color:var(--sky);margin:0 8px 8px 0}.btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--haze)}
.links{margin:18px 0 0}.small{font-size:13px;color:var(--wing)}code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all}
.card{background:var(--cloud);border:1px solid var(--haze);border-radius:18px;padding:16px 18px;overflow-x:auto}.card[hidden]{display:none}
svg{width:100%;height:240px;display:block}table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:var(--wing);font-size:12px;text-transform:uppercase;letter-spacing:.06em;padding:0 8px 8px}td{padding:8px;border-top:1px solid var(--haze)}
.others{display:flex;flex-wrap:wrap;margin:10px -8px 0 0}.others a{display:flex;justify-content:space-between;flex:0 1 150px;margin:0 8px 8px 0;background:var(--cloud);border:1px solid var(--haze);border-radius:12px;padding:8px 12px;text-decoration:none;color:var(--ink);font-size:14px}.others a span{color:var(--wing)}.others a span.dn{color:var(--moss)}
@media (max-width:560px){h1{font-size:34px}.nav a:first-child{display:none}}
</style></head><body><div class="wrap">
<div class="top"><a class="brand" href="/"><img src="/brand/icon-512.png" alt="">Kestrel</a><span class="nav"><a href="/docs">Docs</a><a href="/">Live board</a></span></div>
${body}
</div>
${sym ? `<script>
(function(){
  var SYM=${JSON.stringify(sym)}, RAW=${JSON.stringify(RAW)}, bust="?t="+Math.floor(Date.now()/120000);
  function $(id){return document.getElementById(id)}
  function get(n,cb,text){var x=new XMLHttpRequest();x.open("GET",RAW+n+bust);x.onload=function(){if(x.status!==200)return cb(null);if(text)return cb(x.responseText);try{cb(JSON.parse(x.responseText))}catch(e){cb(null)}};x.onerror=function(){cb(null)};x.send()}
  function lines(t){return String(t||"").split("\\n").filter(Boolean).map(function(l){try{return JSON.parse(l)}catch(e){return null}}).filter(Boolean)}
  function pct(g){return g==null?"-":(g>0?"+":"")+(g*100).toFixed(2)+"%"}
  function utc(i){return i?new Date(i).toISOString().slice(0,16).replace("T"," "):"-"}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
  get("history.json",function(h){
    var p=h&&h.points&&h.points[SYM];
    if(!p||p.length<2){$("chartNote").textContent="Not enough history yet.";return}
    var W=960,H=240,pad=14,t0=p[0][0],t1=p[p.length-1][0];
    var lo=Math.min(-0.03,Math.min.apply(null,p.map(function(q){return q[1]}))),hi=Math.max(0.01,Math.max.apply(null,p.map(function(q){return q[1]})));
    function X(t){return pad+(t-t0)/Math.max(1,t1-t0)*(W-2*pad)} function Y(g){return pad+(hi-g)/(hi-lo)*(H-2*pad)}
    var s="";
    for(var i=1;i<p.length;i++)if(!p[i][2])s+='<rect x="'+X(p[i-1][0]).toFixed(1)+'" y="0" width="'+Math.max(1,X(p[i][0])-X(p[i-1][0])).toFixed(1)+'" height="'+H+'" fill="var(--haze)" opacity=".35"/>';
    s+='<line x1="0" x2="'+W+'" y1="'+Y(0).toFixed(1)+'" y2="'+Y(0).toFixed(1)+'" stroke="var(--wing)" stroke-width="1" vector-effect="non-scaling-stroke"/>';
    s+='<line x1="0" x2="'+W+'" y1="'+Y(-0.02).toFixed(1)+'" y2="'+Y(-0.02).toFixed(1)+'" stroke="var(--moss)" stroke-dasharray="6 6" stroke-width="1" vector-effect="non-scaling-stroke"/>';
    s+='<path d="'+p.map(function(q,i){return(i?"L":"M")+X(q[0]).toFixed(1)+" "+Y(q[1]).toFixed(1)}).join(" ")+'" fill="none" stroke="var(--moss)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>';
    $("chart").innerHTML=s;
    var min=Math.min.apply(null,p.map(function(q){return q[1]}));
    $("chartNote").textContent=p.length+" snapshots. Lowest: "+pct(min)+". Latest: "+pct(p[p.length-1][1])+".";
  });
  get("stats.json",function(st){
    var k=st&&st.tokens&&st.tokens[SYM]; if(!k){$("sRaw").textContent="0";$("sValid").textContent="0";$("sDeep").textContent="None yet";return}
    $("sRaw").textContent=k.rawDips;$("sValid").textContent=k.flagged;$("sDeep").textContent=k.deepest==null?"None yet":pct(k.deepest);$("sDeepAt").textContent=k.deepestAt?utc(k.deepestAt)+" UTC":"since "+utc(st.since)+" UTC";
  });
  var ev=[],left=2;
  function done(){if(--left)return;ev.sort(function(a,b){return a.t<b.t?1:-1});$("sTrades").textContent=ev.length;
    if(!ev.length){$("sTradesNote").textContent="none for this token yet";return}
    $("tradesCard").hidden=false;$("trades").innerHTML=ev.slice(0,20).map(function(e){return"<tr><td>"+esc(utc(e.t))+"</td><td>"+esc(e.mode||"paper")+"</td><td><b>"+(e.type==="dive"?"Buy":"Sell")+"</b> "+esc(e.note||"")+(e.tx?' <a href="https://robinhoodchain.blockscout.com/tx/'+esc(e.tx)+'" target="_blank" rel="noopener">tx</a>':"")+"</td></tr>"}).join("")}
  get("dives.jsonl",function(t){lines(t).forEach(function(e){if(e.symbol===SYM&&(e.type==="dive"||e.type==="climb")){e.mode="paper";ev.push(e)}});done()},true);
  get("live-trades.jsonl",function(t){lines(t).forEach(function(e){if(e.symbol===SYM&&(e.type==="dive"||e.type==="climb")&&e.tx){e.mode="live";ev.push(e)}});done()},true);
})();
</script>` : ""}
</body></html>`;
}
