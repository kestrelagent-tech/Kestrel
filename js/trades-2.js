(function () {
  var RAW = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust = "?t=" + Math.floor(Date.now() / 60000);
  var TX = "https://robinhoodchain.blockscout.com/tx/";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function get(n, cb, text) { var x = new XMLHttpRequest(); x.open("GET", RAW + n + bust); x.onload = function () { if (x.status !== 200) return cb(null); if (text) return cb(x.responseText); try { cb(JSON.parse(x.responseText)); } catch (e) { cb(null); } }; x.onerror = function () { cb(null); }; x.send(); }
  function utc(ms) { return new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC"; }
  function dur(ms) { var m = Math.round(ms / 60000); if (m < 60) return m + " min"; var h = Math.floor(m / 60); return h + " h " + (m % 60) + " min"; }
  function px(n) { return n == null ? "-" : n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? n.toFixed(3) : n.toPrecision(4); }
  function usd(n, sign) { return n == null ? "-" : (sign && n > 0 ? "+" : "") + n.toFixed(n !== 0 && Math.abs(n) < 0.1 ? 3 : 2); }
  function pct(g) { return g == null ? "-" : (g > 0 ? "+" : "") + (g * 100).toFixed(2) + "%"; }
  function txLink(h) { return h ? '<a href="' + TX + esc(h) + '" target="_blank" rel="noopener">' + esc(h.slice(0, 10) + "…" + h.slice(-6)) + "</a>" : '<span class="small">transaction not recorded</span>'; }

  var state = null, events = null, scan = null, left = 3;
  get("live-state.json", function (d) { state = d; done(); });
  get("live-trades.jsonl", function (t) { events = String(t || "").split("\n").filter(Boolean).map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean); done(); }, true);
  get("scan.json", function (d) { scan = d; done(); });

  // older trades did not store their transactions in the state: match them from the log by symbol and time
  function findTx(type, sym, ms) {
    var best = null, gap = 15 * 60 * 1000;
    (events || []).forEach(function (e) { if (e.type === type && e.symbol === sym && e.tx) { var d = Math.abs(new Date(e.t).getTime() - ms); if (d < gap) { gap = d; best = e.tx; } } });
    return best;
  }

  function done() {
    if (--left) return;
    if (!state) { $("open").innerHTML = $("closed").innerHTML = '<div class="empty">Could not load the live wallet\'s state.</div>'; return; }
    var closed = (state.closed || []).slice().reverse(), pos = state.positions || {};
    var fees = 0, wins = 0, hold = 0;
    closed.forEach(function (c) {
      var f = (c.fee || 3000) / 1e6;
      c._feeIn = c.cost * f; c._feeOut = (c.proceeds || 0) / (1 - f) * f;
      fees += c._feeIn + c._feeOut; if (c.pnl > 0) wins++; hold += c.closedAt - c.openedAt;
    });
    $("sTrips").textContent = closed.length;
    $("sWins").textContent = closed.length ? wins + " won, " + (closed.length - wins) + " lost" : "none closed yet";
    var p = state.realizedUsdg || 0; $("sPnl").textContent = usd(p, true); $("sPnl").className = p > 0 ? "up" : p < 0 ? "dn" : "";
    $("sFees").textContent = usd(fees);
    $("sHold").textContent = closed.length ? dur(hold / closed.length) : "-";
    var openKeys = Object.keys(pos);
    $("sOpen").textContent = openKeys.length + " open now";

    var rows = {}; ((scan && scan.rows) || []).forEach(function (r) { rows[r.symbol] = r; });
    $("open").innerHTML = openKeys.length ? openKeys.map(function (k) {
      var o = pos[k], r = rows[k], now = r && r.dex != null ? (r.dex - o.entry) / o.entry : null;
      var buy = o.buyTx || findTx("dive", k, o.openedAt);
      return '<div class="trade"><div class="t-head"><h3><a href="/t/' + encodeURIComponent(k) + '">$' + esc(k) + '</a><span class="pill">open</span></h3>' + (now == null ? "" : '<span class="pnl ' + (now >= 0 ? "up" : "dn") + '">' + pct(now) + "</span>") + "</div>" +
        '<div class="legs"><div class="leg"><small>Buy · ' + esc(utc(o.openedAt)) + "</small><b>" + usd(o.cost) + " USDG → " + px(o.qty) + " $" + esc(k) + "</b><span>Fill " + px(o.entry) + ", market " + px(o.ref) + " (" + pct(o.gapAtEntry) + " on the pool)</span>" + txLink(buy) + "</div>" +
        '<div class="leg"><small>Now</small><b>' + (r ? "On chain " + px(r.dex) + ", market " + px(r.ref) : "No price this run") + "</b><span>Held " + dur(Date.now() - o.openedAt) + ". Change from entry, before the fee out: " + pct(now) + "</span></div></div></div>";
    }).join("") : '<div class="empty">No open position. The wallet is waiting for a discount that passes every guard.</div>';

    $("closed").innerHTML = closed.length ? closed.map(function (c) {
      var buy = c.buyTx || findTx("dive", c.symbol, c.openedAt), sell = c.sellTx || findTx("climb", c.symbol, c.closedAt);
      var pctPnl = c.pnl / c.cost;
      return '<div class="trade"><div class="t-head"><h3><a href="/t/' + encodeURIComponent(c.symbol) + '">$' + esc(c.symbol) + '</a><span class="pill">' + esc(c.why) + '</span></h3><span class="pnl ' + (c.pnl >= 0 ? "up" : "dn") + '">' + usd(c.pnl, true) + ' USDG <span class="small">(' + pct(pctPnl) + ")</span></span></div>" +
        '<p class="meta">Held ' + dur(c.closedAt - c.openedAt) + " · pool fee tier " + ((c.fee || 3000) / 1e4).toFixed(2) + "% · fees ≈ " + usd(c._feeIn + c._feeOut) + " USDG</p>" +
        '<div class="legs"><div class="leg"><small>Buy · ' + esc(utc(c.openedAt)) + "</small><b>" + usd(c.cost) + " USDG → " + px(c.qty) + " $" + esc(c.symbol) + "</b><span>Fill " + px(c.entry) + ", market " + px(c.ref) + " (" + pct(c.gapAtEntry) + " on the pool)</span>" + txLink(buy) + "</div>" +
        '<div class="leg"><small>Sell · ' + esc(utc(c.closedAt)) + "</small><b>" + px(c.qty) + " $" + esc(c.symbol) + " → " + usd(c.proceeds) + " USDG</b><span>Pool price " + px(c.exit) + (c.exitRef ? ", market " + px(c.exitRef) : "") + "</span>" + txLink(sell) + "</div></div></div>";
    }).join("") : '<div class="empty">No closed trades yet.</div>';
  }
})();
