(function () {
  var S_KEY = "kestrel-session", L_KEY = "kestrel-lab-rules";
  var KESTREL = { entry: -0.02, exit: -0.003, holdH: 6, size: 4, maxPos: 2, feeRule: true, trusted: true, skipBelow: -0.08 };
  var session = null, me = null;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function num(v) { return Math.round(v).toLocaleString("en-US"); }
  function pct(g) { return (g > 0 ? "+" : "") + (g * 100).toFixed(2) + "%"; }
  function usd(v) { return (v > 0 ? "+" : "") + v.toFixed(3); }
  function when(ms) { return new Date(ms).toISOString().slice(5, 16).replace("T", " "); }
  function msg(text, kind) { var e = $("msg"); e.textContent = text || ""; e.className = "msg" + (kind ? " " + kind : ""); }
  try { session = localStorage.getItem(S_KEY); } catch (e) {}
  function api(path, opts) {
    opts = opts || {};
    var h = { "content-type": "application/json" };
    if (session) h.authorization = "Bearer " + session;
    return fetch("/api/h/" + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Something went wrong."); return j; }); });
  }

  var fields = ["entry", "exit", "holdH", "size", "maxPos", "skipBelow"];
  function setRules(r) {
    fields.forEach(function (k) { $(k).value = String(r[k]); });
    $("feeRule").checked = r.feeRule !== false; $("trusted").checked = r.trusted !== false;
  }
  function getRules() {
    var r = {}; fields.forEach(function (k) { r[k] = Number($(k).value); });
    r.feeRule = $("feeRule").checked; r.trusted = $("trusted").checked; return r;
  }
  function rulesText(r) {
    return "Buy " + Math.abs(r.entry * 100) + "% under, sell at " + (r.exit === 0 ? "market" : Math.abs(r.exit * 100) + "% " + (r.exit < 0 ? "under" : "over")) +
      ", " + r.holdH + "h max" + (r.feeRule ? ", fee rule" : "") + (r.trusted ? "" : ", no quote checks");
  }
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(L_KEY) || "null"); } catch (e) {}
  setRules(saved || KESTREL);

  function lock(on) {
    Array.prototype.forEach.call($("form").querySelectorAll("select,input,button"), function (b) { b.disabled = !on; });
  }
  function gate() {
    lock(false);
    if (!session) { $("gate").innerHTML = 'Sign in on the <a href="/holders">holders page</a> with a wallet that holds at least 2,000,000 $KESTREL, then come back here.'; return; }
    api("me").then(function (m) {
      me = m.address ? m : null;
      $("minTxt").textContent = num(m.min || 2000000);
      if (!me) { $("gate").innerHTML = 'Your sign-in has expired. Sign in again on the <a href="/holders">holders page</a>.'; return; }
      if (!me.holder) { $("gate").innerHTML = "The Lab needs " + num(m.min) + " $KESTREL in the signed-in wallet. It holds " + num(me.balance) + "."; return; }
      $("gate").hidden = true; lock(true); run();
    }).catch(function () { $("gate").textContent = "Could not check your sign-in. Reload to try again."; });
  }

  function draw(r) {
    $("result").hidden = false;
    var s = r.summary;
    $("window").textContent = "Recorded window: " + when(r.from) + " to " + when(r.to) + " UTC, " + r.tokens + " stock tokens." +
      (r.checkedFrom ? " Quote checks recorded from " + when(r.checkedFrom) + " UTC." : "");
    $("tTrades").textContent = s.trades; $("tWins").textContent = s.wins;
    $("tNet").textContent = usd(s.net); $("tNet").className = s.net > 0 ? "pos" : s.net < 0 ? "neg" : "";
    $("tFees").textContent = s.fees.toFixed(3);
    var k = r.kestrel;
    $("vsK").textContent = (s.open ? s.open + " still open at the end of the window, not counted. " : "") +
      "Kestrel's live rules on the same window: " + k.trades + " trade" + (k.trades === 1 ? "" : "s") + ", " + usd(k.net) + " USDG.";
    $("trades").innerHTML = r.trades.length ? r.trades.map(function (t) {
      return '<tr><td><a href="/t/' + encodeURIComponent(t.s) + '"><b>$' + esc(t.s) + "</b></a></td><td>" + when(t.t0) + '</td><td class="n">' + pct(t.g0) + '</td><td class="n">' + pct(t.g1) + '</td><td class="why">' + esc(t.why) + '</td><td class="n ' + (t.pnl >= 0 ? "pos" : "neg") + '">' + usd(t.pnl) + "</td></tr>";
    }).join("") : '<tr><td colspan="6" class="muted">No trades. Nothing in the window met these rules.</td></tr>';
  }
  function run() {
    var r = getRules();
    try { localStorage.setItem(L_KEY, JSON.stringify(r)); } catch (e) {}
    msg("Running…");
    api("lab-run", { method: "POST", body: { rules: r } }).then(function (d) { msg(""); draw(d); }).catch(function (e) { msg(e.message, "err"); });
  }
  $("run").addEventListener("click", run);
  $("reset").addEventListener("click", function () { setRules(KESTREL); run(); });
  $("save").addEventListener("click", function () {
    api("lab-save", { method: "POST", body: { rules: getRules() } }).then(function () { msg("Saved to the Lab board. Saving again replaces it.", "ok"); board(); }).catch(function (e) { msg(e.message, "err"); });
  });

  function board() {
    api("lab-board").then(function (d) {
      var mine = me && me.address ? me.address.toLowerCase() : "";
      var rows = d.rows.map(function (r, i) {
        return "<tr" + (r.address.toLowerCase() === mine ? ' class="me"' : "") + "><td>" + (i + 1) + "</td><td>" + esc(r.short) + '</td><td class="small">' + esc(rulesText(r.rules)) + '</td><td class="n">' + r.trades + '</td><td class="n ' + (r.net >= 0 ? "pos" : "neg") + '"><b>' + usd(r.net) + "</b></td></tr>";
      });
      rows.push('<tr><td></td><td class="muted">Kestrel</td><td class="small muted">' + esc(rulesText(d.kestrel.rules)) + ' (live)</td><td class="n muted">' + d.kestrel.trades + '</td><td class="n muted">' + usd(d.kestrel.net) + "</td></tr>");
      $("board").innerHTML = (d.rows.length ? "" : '<tr><td colspan="5" class="muted">No rule sets saved yet. Be the first.</td></tr>') + rows.join("");
    }).catch(function () { $("board").innerHTML = '<tr><td colspan="5" class="muted">Could not load the Lab board.</td></tr>'; });
  }
  gate(); board();
})();
