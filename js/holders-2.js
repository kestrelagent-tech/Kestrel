(function () {
  var S_KEY = "kestrel-session", A_KEY = "kestrel-address";
  var session = null, me = null, watch = [], providers = [];
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
  function num(v) { return Math.round(v).toLocaleString("en-US"); }
  function msg(id, text, kind) { var e = $(id); e.textContent = text || ""; e.className = "msg" + (kind ? " " + kind : ""); }
  try { session = localStorage.getItem(S_KEY); } catch (e) {}
  function api(path, opts) {
    opts = opts || {};
    var h = { "content-type": "application/json" };
    if (session) h.authorization = "Bearer " + session;
    return fetch("/api/h/" + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Something went wrong."); return j; }); });
  }

  /* ---- wallets: EIP-6963 discovery, with window.ethereum as a fallback ---- */
  window.addEventListener("eip6963:announceProvider", function (e) {
    if (!e.detail || !e.detail.provider) return;
    if (providers.some(function (p) { return p.info.uuid === e.detail.info.uuid; })) return;
    providers.push(e.detail); drawWallets();
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  function drawWallets() {
    if (!providers.length) return;
    $("walletBtns").innerHTML = providers.map(function (p, i) {
      return '<button class="btn" type="button" data-w="' + i + '">' + (p.info.icon ? '<img src="' + esc(p.info.icon) + '" alt="" width="20" height="20" style="margin-right:8px;border-radius:5px">' : "") + "Sign in with " + esc(p.info.name) + "</button>";
    }).join("");
  }
  $("walletBtns").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var p = b.hasAttribute("data-w") ? providers[Number(b.getAttribute("data-w"))].provider : window.ethereum;
    if (!p) { $("noWallet").hidden = false; return; }
    signIn(p, b);
  });
  function signIn(p, btn) {
    btn.disabled = true; msg("signMsg", "Open your wallet to connect.");
    var address;
    p.request({ method: "eth_requestAccounts" }).then(function (acc) {
      address = acc && acc[0]; if (!address) throw new Error("No account was shared.");
      return api("nonce?address=" + address);
    }).then(function (n) {
      msg("signMsg", "Check the message in your wallet, then sign. It is plain text, not a transaction.");
      var hex = "0x" + Array.prototype.map.call(new TextEncoder().encode(n.message), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
      return p.request({ method: "personal_sign", params: [hex, address] }).then(function (sig) { return api("signin", { method: "POST", body: { address: address, nonce: n.token, signature: sig } }); });
    }).then(function (s) {
      session = s.session; try { localStorage.setItem(S_KEY, session); localStorage.setItem(A_KEY, s.address); } catch (e) {}
      msg("signMsg", ""); load();
    }).catch(function (e) {
      msg("signMsg", (e && (e.code === 4001 || /reject|denied/i.test(e.message))) ? "Cancelled in the wallet." : (e.message || "Sign-in failed."), "err");
    }).then(function () { btn.disabled = false; });
  }
  $("connect").addEventListener("click", function () { if (!window.ethereum && !providers.length) $("noWallet").hidden = false; });
  setTimeout(function () { if (!window.ethereum && !providers.length) $("noWallet").hidden = false; }, 800);
  $("signout").addEventListener("click", function () { session = null; me = null; try { localStorage.removeItem(S_KEY); localStorage.removeItem(A_KEY); } catch (e) {} draw(); polls(); });

  /* ---- who am I ---- */
  function load() {
    if (!session) { draw(); return; }
    api("me").then(function (m) {
      me = m.address ? m : null;
      if (!me) { session = null; try { localStorage.removeItem(S_KEY); } catch (e) {} }
      watch = me && me.alerts ? me.alerts.watch.slice() : [];
      $("aAll").checked = !!(me && me.alerts && me.alerts.all);
      draw(); polls(); boardLoad();
    }).catch(function () { draw(); });
  }
  function draw() {
    var on = !!me;
    $("outView").hidden = on; $("inView").hidden = !on;
    var min = (me && me.min) || 2000000;
    $("minTxt").textContent = num(min);
    if (on) {
      $("addr").textContent = short(me.address);
      $("holderPill").textContent = me.holder ? "Holder" : "Not a holder yet";
      $("holderPill").className = "pill" + (me.holder ? "" : " no");
      $("balTxt").textContent = num(me.balance) + " $KESTREL" + (me.holder ? "" : " · " + num(min) + " needed");
    }
    var ok = on && me.holder;
    $("alertsCard").className = "card" + (ok ? "" : " ");
    Array.prototype.forEach.call($("alertsCard").querySelectorAll("select,button,input"), function (b) { b.disabled = !ok; });
    $("alertsGate").textContent = ok ? "" : on ? "Alerts need " + num(min) + " $KESTREL in the signed-in wallet." : "Sign in with a holder wallet to set alerts.";
    $("alertsGate").hidden = ok;
    drawWatch();
    $("aPush").textContent = me && me.alerts && me.alerts.push ? "Notifications on (this or another device)" : "Turn on notifications";
    $("aTest").hidden = !(me && me.alerts && me.alerts.push);
    var team = !!(me && me.team);
    $("teamCard").hidden = !team;
    if (team) { $("wPush").textContent = me.watch && me.watch.push ? "Team alarms on (this or another device)" : "Turn on team alarms"; $("wTest").hidden = !(me.watch && me.watch.push); }
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) && !(window.navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches));
    $("iosNote").style.display = ios ? "block" : "none";
  }

  /* ---- alerts ---- */
  fetch("https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/scan.json?t=" + Math.floor(Date.now() / 300000)).then(function (r) { return r.json(); }).then(function (s) {
    var syms = (s.rows || []).filter(function (r) { return r.gap != null; }).map(function (r) { return r.symbol; }).sort();
    $("aSym").innerHTML = '<option value="">Stock token</option>' + syms.map(function (x) { return '<option value="' + esc(x) + '">$' + esc(x) + "</option>"; }).join("");
  }).catch(function () {});
  function drawWatch() {
    $("watch").innerHTML = watch.length ? watch.map(function (w, i) {
      return '<li><span><b>$' + esc(w.s) + '</b> <span class="muted">' + (Math.abs(w.below) * 100).toFixed(1) + '% under market</span></span><button class="x" type="button" data-i="' + i + '" aria-label="Remove">Remove</button></li>';
    }).join("") : '<li class="muted">No stocks on your watchlist yet.</li>';
  }
  $("watch").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (!b) return; watch.splice(Number(b.getAttribute("data-i")), 1); drawWatch(); msg("aMsg", "Not saved yet.", ""); });
  $("aAdd").addEventListener("click", function () {
    var s = $("aSym").value, below = Number($("aBelow").value);
    if (!s) return msg("aMsg", "Pick a stock token first.", "err");
    watch = watch.filter(function (w) { return w.s !== s; }); watch.push({ s: s, below: below });
    if (watch.length > 12) { watch.shift(); }
    drawWatch(); msg("aMsg", "Not saved yet.", "");
  });
  function saveAlerts(sub) {
    var b = { watch: watch, all: $("aAll").checked }; if (sub !== undefined) b.sub = sub;
    return api("alerts", { method: "PUT", body: b }).then(function (r) { me.alerts = { watch: r.watch, all: r.all, push: r.push }; watch = r.watch.slice(); $("aAll").checked = !!r.all; draw(); return r; });
  }
  $("aAll").addEventListener("change", function () { msg("aMsg", "Not saved yet.", ""); });
  $("aSave").addEventListener("click", function () { saveAlerts().then(function () { msg("aMsg", "Alerts saved.", "ok"); }).catch(function (e) { msg("aMsg", e.message, "err"); }); });
  function b64ToBytes(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); var p = "=".repeat((4 - s.length % 4) % 4), raw = atob(s + p), out = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; }
  $("aPush").addEventListener("click", function () {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return msg("aMsg", "This browser cannot receive push notifications. On iPhone, add Kestrel to your home screen first.", "err");
    if (!me || !me.vapid) return msg("aMsg", "Notifications are not available right now.", "err");
    msg("aMsg", "Allow notifications when your browser asks.");
    navigator.serviceWorker.register("/sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
      return Notification.requestPermission().then(function (perm) {
        if (perm !== "granted") throw new Error("Notifications were not allowed. You can allow them in your browser settings.");
        return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(me.vapid) }); });
      });
    }).then(function (sub) { return saveAlerts(sub.toJSON()); })
      .then(function () { msg("aMsg", "Notifications are on for this device. Your watchlist is saved.", "ok"); })
      .catch(function (e) { msg("aMsg", e.message || "Could not turn on notifications.", "err"); });
  });
  function pushSub() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return Promise.reject(new Error("This browser cannot receive push notifications. On iPhone, add Kestrel to your home screen first."));
    if (!me || !me.vapid) return Promise.reject(new Error("Notifications are not available right now."));
    return navigator.serviceWorker.register("/sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
      return Notification.requestPermission().then(function (perm) {
        if (perm !== "granted") throw new Error("Notifications were not allowed. You can allow them in your browser settings.");
        return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(me.vapid) }); });
      });
    });
  }
  $("wPush").addEventListener("click", function () {
    var m = $("wMsg"); m.textContent = "Allow notifications when your browser asks."; m.className = "msg";
    pushSub().then(function (sub) { return api("watch", { method: "PUT", body: { sub: sub.toJSON() } }); })
      .then(function () { me.watch = { push: true }; draw(); m.textContent = "Team alarms are on for this device."; m.className = "msg ok"; })
      .catch(function (e) { m.textContent = e.message || "Could not turn on alarms."; m.className = "msg err"; });
  });
  $("wTest").addEventListener("click", function () { var m = $("wMsg"); api("watch-test", { method: "POST" }).then(function () { m.textContent = "Test sent. It should arrive in a few seconds."; m.className = "msg ok"; }).catch(function (e) { m.textContent = e.message; m.className = "msg err"; }); });
  $("aTest").addEventListener("click", function () { api("alerts-test", { method: "POST" }).then(function () { msg("aMsg", "Test sent. It should arrive in a few seconds.", "ok"); }).catch(function (e) { msg("aMsg", e.message, "err"); }); });

  /* ---- leaderboard ---- */
  function boardLoad() {
    api("dive-board").then(function (b) {
      $("weekTxt").textContent = "Week " + b.week.split("-W")[1] + ", " + b.week.split("-W")[0];
      var mine = me && me.address;
      $("board").innerHTML = b.rows.length ? b.rows.map(function (r, i) {
        return '<tr' + (mine && r.address === mine ? ' class="me"' : "") + "><td>" + (i + 1) + '</td><td><a href="https://robinhoodchain.blockscout.com/address/' + esc(r.address) + '" target="_blank" rel="noopener">' + esc(r.short) + "</a>" + (r.holder ? "" : ' <span class="small muted">below the line</span>') + '</td><td class="n"><b>' + r.score + "</b></td></tr>";
      }).join("") : '<tr><td colspan="3" class="muted">No scores this week yet. Be the first.</td></tr>';
    }).catch(function () { $("board").innerHTML = '<tr><td colspan="3" class="muted">Could not load the leaderboard.</td></tr>'; });
  }

  /* ---- polls ---- */
  function polls() {
    api("polls").then(function (d) {
      var can = me && me.holder;
      $("polls").innerHTML = d.polls.length ? d.polls.map(function (p) {
        var total = Math.max(1, p.total);
        return '<div class="card poll"><h3>' + esc(p.question) + '</h3><p class="small muted" style="margin:4px 0 0">' + (p.open ? "Open until " + new Date(p.closes).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "Closed") + " · " + p.total + " vote" + (p.total === 1 ? "" : "s") + "</p>" +
          p.options.map(function (o) {
            var c = p.counts[o.id] || 0, pct = Math.round(c / total * 100);
            return '<button type="button" class="opt' + (p.mine === o.id ? " mine" : "") + '" data-p="' + esc(p.id) + '" data-o="' + esc(o.id) + '"' + (can && p.open ? "" : " disabled") + '><i class="bar" style="width:' + (p.total ? pct : 0) + '%"></i><span><span>' + esc(o.label) + (p.mine === o.id ? " · your vote" : "") + "</span><b>" + (p.total ? pct + "%" : "") + "</b></span></button>";
          }).join("") + (p.note ? '<p class="small muted" style="margin:10px 0 0">' + esc(p.note) + "</p>" : "") + (can ? "" : '<p class="small muted" style="margin:8px 0 0">Sign in with a holder wallet to vote.</p>') + '<p class="msg" data-m="' + esc(p.id) + '"></p></div>';
      }).join("") : '<div class="card muted">No polls right now.</div>';
    }).catch(function () { $("polls").innerHTML = '<div class="card muted">Could not load the polls.</div>'; });
  }
  $("polls").addEventListener("click", function (e) {
    var b = e.target.closest(".opt"); if (!b || b.disabled) return;
    var pid = b.getAttribute("data-p"), m = document.querySelector('[data-m="' + pid + '"]');
    api("vote", { method: "POST", body: { poll: pid, option: b.getAttribute("data-o") } }).then(function () { polls(); }).catch(function (err) { if (m) { m.textContent = err.message; m.className = "msg err"; } });
  });

  load(); boardLoad(); polls();
})();
