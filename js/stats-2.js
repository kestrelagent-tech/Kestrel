(function () {
  var RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust = "?t=" + Math.floor(Date.now() / 120000);
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function get(name, cb, text) { var x = new XMLHttpRequest(); x.open("GET", RAW + name + bust); x.onload = function () { if (x.status !== 200) return cb(null); if (text) return cb(x.responseText); try { cb(JSON.parse(x.responseText)); } catch (e) { cb(null); } }; x.onerror = function () { cb(null); }; x.send(); }
  function pct(g) { return g == null ? "-" : (g * 100).toFixed(2) + "%"; }
  function utc(iso) { return iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "-"; }
  function dur(m) { if (m == null) return "-"; if (m < 60) return m + " min"; var h = m / 60; return h < 48 ? h.toFixed(1) + " h" : (h / 24).toFixed(1) + " days"; }
  function lines(t) { return String(t || "").split("\n").filter(Boolean).map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean); }
  var entries = { paper: null, live: null };
  function traded() { if (entries.paper == null || entries.live == null) return; $("fTraded").textContent = (entries.paper + entries.live).toLocaleString("en-US"); }

  get("stats.json", function (st) {
    if (!st || !st.tokens) {
      ["fRaw", "fValid", "eCount", "eMedian", "eDeep", "eTokens"].forEach(function (id) { $(id).textContent = "-"; });
      $("episodes").innerHTML = $("tokens").innerHTML = '<tr><td colspan="5" class="muted">Tracking starts with the next scheduled run.</td></tr>';
      return;
    }
    var T = st.tokens, raw = 0, valid = 0, deep = null, deepSym = "", rows = [];
    Object.keys(T).forEach(function (s) {
      var k = T[s]; raw += k.rawDips; valid += k.flagged;
      if (k.deepest != null && (deep == null || k.deepest < deep)) { deep = k.deepest; deepSym = s; }
      if (k.rawDips || k.flagged) rows.push([s, k]);
    });
    $("fRaw").textContent = raw.toLocaleString("en-US");
    $("fValid").textContent = valid.toLocaleString("en-US");
    $("fValidPct").textContent = raw ? Math.round(valid / raw * 100) + "% of the raw dips" : "valid discount signals";
    if (st.why) {
      var NAMES = { "wide-quote": "market quote too wide", thin: "pool too thin", suspect: "gap too deep to trust", none: "other" };
      var w = Object.keys(st.why).sort(function (a, b) { return st.why[b] - st.why[a]; });
      var tot = w.reduce(function (n, k) { return n + st.why[k]; }, 0);
      $("fWhyTop").textContent = tot ? Math.round(st.why[w[0]] / tot * 100) + "% " + (NAMES[w[0]] || w[0]) : "-";
      $("fWhy").textContent = w.map(function (k) { return st.why[k] + " " + (NAMES[k] || k); }).join(", ") + " (since " + utc(st.whySince) + ")";
      $("fWhyBox").hidden = false;
    }
    var ep = st.episodes || [], mins = ep.map(function (e) { return e.min; }).sort(function (a, b) { return a - b; });
    $("eCount").textContent = ep.length;
    $("eMedian").textContent = mins.length ? dur(mins[Math.floor(mins.length / 2)]) : "None yet";
    $("eDeep").textContent = deep == null ? "None yet" : pct(deep);
    $("eDeepSym").textContent = deep == null ? "" : "$" + deepSym;
    $("eTokens").textContent = Object.keys(T).filter(function (s) { return T[s].flagged; }).length;
    $("episodes").innerHTML = ep.length ? ep.slice(-15).reverse().map(function (e) {
      return "<tr><td><b>$" + esc(e.s) + '</b></td><td class="n up">' + pct(e.deepest) + '</td><td class="n">' + dur(e.min) + "</td><td>" + esc(utc(e.end)) + "</td></tr>";
    }).join("") : '<tr><td colspan="4" class="muted">No discount has opened and closed since tracking began.</td></tr>';
    rows.sort(function (a, b) { return (b[1].flagged - a[1].flagged) || (b[1].rawDips - a[1].rawDips); });
    $("tokens").innerHTML = rows.length ? rows.slice(0, 40).map(function (r) {
      var k = r[1];
      return "<tr><td><b>$" + esc(r[0]) + '</b></td><td class="n">' + k.rawDips + '</td><td class="n">' + k.flagged + '</td><td class="n ' + (k.deepest != null ? "up" : "muted") + '">' + pct(k.deepest) + "</td><td>" + (k.lastFlagged ? esc(utc(k.lastFlagged)) : '<span class="muted">never</span>') + "</td></tr>";
    }).join("") : '<tr><td colspan="5" class="muted">No token has dipped below -2% during market hours yet.</td></tr>';
    $("sRuns").textContent = st.runs.toLocaleString("en-US");
    $("sSince").textContent = "since " + utc(st.since);
    $("asof").textContent = "Last run " + utc(st.updated) + ". Runs start about every 5 minutes.";
  });

  get("history.json", function (h) {
    if (!h || !h.points) return;
    var byT = {};
    Object.keys(h.points).forEach(function (s) { h.points[s].forEach(function (p) { (byT[p[0]] = byT[p[0]] || []).push(p[1]); }); });
    var ts = Object.keys(byT).map(Number).sort(function (a, b) { return a - b; });
    if (!ts.length) return;
    var W = 960, H = 220, pad = 10, t0 = ts[0], t1 = ts[ts.length - 1] || t0 + 1;
    var counts = ts.map(function (t) { return byT[t].filter(function (g) { return g <= -0.02; }).length; });
    var meds = ts.map(function (t) { var a = byT[t].slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; });
    var maxC = Math.max(1, Math.max.apply(null, counts));
    var bw = Math.max(2, (W - 2 * pad) / ts.length - 1), svg = "";
    ts.forEach(function (t, i) {
      var x = pad + (t - t0) / Math.max(1, t1 - t0) * (W - 2 * pad - bw), bh = counts[i] / maxC * (H - 2 * pad);
      svg += '<rect x="' + x.toFixed(1) + '" y="' + (H - pad - bh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1.5" fill="var(--moss)" opacity=".8"/>';
    });
    var lo = Math.min.apply(null, meds), hi = Math.max.apply(null, meds); if (hi - lo < 0.002) { lo -= 0.001; hi += 0.001; }
    var path = ts.map(function (t, i) { var x = pad + (t - t0) / Math.max(1, t1 - t0) * (W - 2 * pad), y = pad + (hi - meds[i]) / (hi - lo) * (H - 2 * pad); return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }).join(" ");
    svg += '<path d="' + path + '" fill="none" stroke="var(--wing)" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    $("chart").innerHTML = svg;
    $("cMax").textContent = "Peak: " + maxC + " token" + (maxC === 1 ? "" : "s") + " below -2% in one snapshot";
  });

  get("state.json", function (s) {
    var c = (s && s.closed) || [];
    $("pClosed").textContent = c.length;
    var wins = c.filter(function (t) { return t.pnl > 0; }).length;
    $("pWins").textContent = c.length ? wins + " in profit, " + (c.length - wins) + " at a loss" : "";
    var p = (s && s.realizedUsdg) || 0;
    $("pPnl").textContent = (p > 0 ? "+" : "") + p.toFixed(2);
    $("pPnl").className = p > 0 ? "up" : p < 0 ? "dn" : "";
  });
  get("dives.jsonl", function (t) { entries.paper = lines(t).filter(function (e) { return e.type === "dive"; }).length; traded(); }, true);
  get("live-trades.jsonl", function (t) {
    var all = lines(t), sw = all.filter(function (e) { return (e.type === "dive" || e.type === "climb") && e.tx; });
    entries.live = all.filter(function (e) { return e.type === "dive" && e.tx; }).length;
    $("lSwaps").textContent = sw.length ? sw.length : "None yet";
    traded();
  }, true);
})();
