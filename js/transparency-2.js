(function () {
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function getJSON(url, cb) { var x = new XMLHttpRequest(); x.open("GET", url); x.onload = function () { var j = null; if (x.status === 200) { try { j = JSON.parse(x.responseText); } catch (e) {} } cb(j); }; x.onerror = function () { cb(null); }; x.send(); }
  function money(v) { if (v == null) return "-"; if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M"; if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K"; if (v >= 1) return "$" + v.toFixed(2); if (v < 1e-4) { var z = -Math.floor(Math.log(v) / Math.LN10) - 1; return "$0.0(" + z + ")" + String(Math.round(v * Math.pow(10, z + 3))); } return "$" + v.toPrecision(3); }
  function full(v) { return v == null ? "-" : Math.round(v).toLocaleString("en-US"); }
  function pct(v) { return v == null ? "" : (v * 100 < 0.01 && v > 0 ? "<0.01" : (v * 100).toFixed(2)) + "%"; }
  function utc(iso) { var d = new Date(iso); return d.toISOString().slice(0, 16).replace("T", " ") + " UTC"; }
  function short(a) { return a.slice(0, 6) + "…" + a.slice(-4); }
  var EX = "https://robinhoodchain.blockscout.com/";

  getJSON("/token.json?t=" + Date.now(), function (t) {
    if (!t || !t.contract) { $("ca").textContent = "No contract yet."; return; }
    $("ca").textContent = t.contract;
    $("caCopy").onclick = function () { var b = this; if (navigator.clipboard) navigator.clipboard.writeText(t.contract).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); }); };
    var L = [];
    if (t.pons) L.push('<a href="' + esc(t.pons) + '" target="_blank" rel="noopener">Pons</a>');
    if (t.dexscreener) L.push('<a href="' + esc(t.dexscreener) + '" target="_blank" rel="noopener">DexScreener</a>');
    L.push('<a href="' + EX + "token/" + esc(t.contract) + '" target="_blank" rel="noopener">Blockscout</a>');
    $("caLinks").innerHTML = L.join("");
  });

  getJSON("/api/token", function (d) {
    if (!d || !d.contract) { $("wallets").innerHTML = $("burns").innerHTML = '<div class="row"><span class="muted">Could not read the chain right now. Try again in a minute.</span></div>'; return; }
    var m = d.market || {};
    $("sSupply").textContent = full(d.supply);
    $("sBurned").textContent = full(d.burned) + (d.burnedShare != null ? " · " + pct(d.burnedShare) : "");
    $("sPrice").textContent = money(m.priceUsd);
    var c = $("sChange"); c.textContent = m.change24h == null ? "-" : (m.change24h > 0 ? "+" : "") + (m.change24h * 100).toFixed(1) + "%"; c.className = m.change24h > 0 ? "up" : m.change24h < 0 ? "dn" : "";
    $("sMcap").textContent = money(m.marketCapUsd);
    $("sLiq").textContent = money(m.liquidityUsd);
    $("wallets").innerHTML = (d.wallets || []).map(function (w) {
      return '<div class="row"><div class="l"><b>' + esc(w.role) + "</b><p>" + esc(w.note) + '</p><a class="mono" href="' + EX + "address/" + esc(w.address) + '" target="_blank" rel="noopener">' + esc(w.address) + '</a></div><div class="r"><b>' + full(w.kestrel) + "</b><small>" + (w.share != null ? pct(w.share) + " of supply" : "") + "</small></div></div>";
    }).join("");
    $("burns").innerHTML = d.burns && d.burns.length ? d.burns.slice().reverse().map(function (b) {
      return '<div class="row"><div class="l"><b>' + full(b.amount) + ' $KESTREL</b><p>From <a href="' + EX + "address/" + esc(b.from) + '" target="_blank" rel="noopener">' + esc(short(b.from)) + "</a> to the dead address, " + esc(utc(b.at)) + '</p></div><div class="r"><a href="' + EX + "tx/" + esc(b.tx) + '" target="_blank" rel="noopener">tx ' + esc(b.tx.slice(0, 10)) + "</a></div></div>";
    }).join("") : '<div class="row"><span class="muted">No burn yet.</span></div>';
    $("asof").textContent = "Read from Robinhood Chain at " + utc(d.at) + ". Refresh for the latest.";
  });

  getJSON("/api/wallet", function (w) {
    if (!w || !w.address) return;
    $("aUsdg").textContent = w.usdg == null ? "-" : w.usdg.toFixed(2);
    $("aEth").textContent = w.eth == null ? "-" : w.eth.toFixed(4);
    $("aLink").href = EX + "address/" + w.address;
    $("aLink").target = "_blank";
  });
  var x = new XMLHttpRequest();
  x.open("GET", "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/live-trades.jsonl?t=" + Math.floor(Date.now() / 120000));
  x.onload = function () {
    var n = 0;
    if (x.status === 200) String(x.responseText || "").split("\n").forEach(function (l) { try { var e = JSON.parse(l); if ((e.type === "dive" || e.type === "climb") && e.tx) n++; } catch (err) {} });
    $("aSwaps").textContent = n === 0 ? "None yet" : String(n);
  };
  x.onerror = function () { $("aSwaps").textContent = "None yet"; };
  x.send();
})();
