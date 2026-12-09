(function () {
  var RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust = "?t=" + Date.now();
  var results = {};
  function $(id) { return document.getElementById(id); }
  function ago(ms) { var m = Math.round(ms / 60000); if (m < 1) return "just now"; if (m < 60) return m + " min ago"; var h = Math.floor(m / 60); return h < 48 ? h + " h " + (m % 60) + " min ago" : Math.round(h / 24) + " days ago"; }
  function set(id, level, text) { var e = $(id); e.className = "check " + level; e.querySelector("span:last-child").textContent = text; results[id] = level; summary(); }
  function json(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }
  function summary() {
    var ids = ["cRun", "cSnap", "cChain", "cQuotes", "cLive"], done = ids.filter(function (i) { return results[i]; });
    if (done.length < ids.length) return;
    var bad = ids.filter(function (i) { return results[i] === "bad"; }).length, warn = ids.filter(function (i) { return results[i] === "warn"; }).length;
    var b = $("banner");
    if (bad) { b.className = "banner bad"; $("bTitle").textContent = "Something is down"; $("bText").textContent = bad + " check" + (bad > 1 ? "s" : "") + " failed. Details below."; }
    else if (warn) { b.className = "banner warn"; $("bTitle").textContent = "Running, with a delay"; $("bText").textContent = "Everything answers, but something is slower or older than usual."; }
    else { b.className = "banner ok"; $("bTitle").textContent = "All systems running"; $("bText").textContent = "The agent ran recently and every data source answered."; }
  }

  json("https://api.github.com/repos/kestrelagent-tech/Kestrel/actions/workflows/history.yml/runs?per_page=40").then(function (d) {
    var runs = (d.workflow_runs || []).slice().reverse();
    $("runs").innerHTML = runs.map(function (r) { return '<a class="' + (r.conclusion || "running") + '" href="' + r.html_url + '" target="_blank" rel="noopener" title="' + r.created_at.slice(0, 16).replace("T", " ") + " UTC, " + (r.conclusion || r.status) + '"></a>'; }).join("");
    var fin = runs.filter(function (r) { return r.conclusion; }), ok = fin.filter(function (r) { return r.conclusion === "success"; }).length;
    var last = runs.length ? runs[runs.length - 1] : null, age = last ? Date.now() - new Date(last.created_at).getTime() : Infinity;
    $("runsTxt").textContent = fin.length ? ok + " of the last " + fin.length + " finished runs succeeded." : "";
    var level = age > 60 * 60000 || (fin.length && ok / fin.length < 0.7) ? "bad" : age > 20 * 60000 || (fin.length && ok / fin.length < 0.95) ? "warn" : "ok";
    set("cRun", level, last ? "Last run started " + ago(age) + ". " + ok + " of " + fin.length + " recent runs succeeded." : "No runs found.");
  }).catch(function () { set("cRun", "warn", "GitHub did not answer from this browser (it limits anonymous requests). The other checks still count."); });

  json(RAW + "scan.json" + bust).then(function (s) {
    var age = Date.now() - new Date(s.at).getTime(), priced = (s.rows || []).filter(function (r) { return r.gap != null; }).length;
    set("cSnap", age > 60 * 60000 ? "bad" : age > 20 * 60000 ? "warn" : "ok", "Taken " + ago(age) + ", " + (s.session && s.session.label || "") + ". " + priced + " stock tokens with a pool priced (" + (s.rows || []).length + " listed by Robinhood).");
    var withRef = (s.rows || []).filter(function (r) { return r.ref != null; }).length;
    var closed = s.session && !s.session.open;
    set("cQuotes", withRef === 0 && !closed ? "bad" : withRef < (s.rows || []).length * 0.5 && !closed ? "warn" : "ok", closed ? "The market is closed for the weekend, so the reference prices are frozen." : withRef + " stock tokens have a live market quote.");
  }).catch(function () { set("cSnap", "bad", "The latest snapshot could not be read."); set("cQuotes", "warn", "Unknown: no snapshot."); });

  json("/api/token").then(function (t) {
    set("cChain", t && t.supply ? "ok" : "bad", t && t.supply ? "Answering. Read $KESTREL's supply and burns from the contract just now." : "The chain did not answer.");
  }).catch(function () { set("cChain", "bad", "The chain could not be read through the site."); });

  Promise.all([json("/api/wallet").catch(function () { return null; }), json(RAW + "live-state.json" + bust).catch(function () { return null; })]).then(function (r) {
    var w = r[0], st = r[1];
    if (!w || !w.address) return set("cLive", "warn", "The wallet balance could not be read right now.");
    var last = st && st.lastRun ? Date.now() - new Date(st.lastRun).getTime() : null;
    var open = st ? Object.keys(st.positions || {}).length : 0;
    var lowGas = w.eth != null && w.eth < 0.0005;
    set("cLive", lowGas || (last != null && last > 60 * 60000) ? "warn" : "ok",
      w.usdg.toFixed(2) + " USDG, " + w.eth.toFixed(4) + " ETH for gas" + (lowGas ? " (running low)" : "") + ". " + open + " open position" + (open === 1 ? "" : "s") + (last != null ? ". Last checked " + ago(last) + "." : "."));
  });
})();
