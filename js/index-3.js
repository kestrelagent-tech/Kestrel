(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var BIRD = "M-60,-4 C-40,-14 -18,-12 -6,-6 L-3,-12 L0,-14 L3,-12 L6,-6 C18,-12 40,-14 60,-4 C40,-6 22,-2 8,4 L6,18 L10,30 L0,27 L-10,30 L-6,18 L-8,4 C-22,-2 -40,-6 -60,-4 Z";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function $(id) { return document.getElementById(id); }

  /* sections ease in once; without IntersectionObserver they simply show */
  (function () {
    var els = document.querySelectorAll(".reveal");
    function show(e) { e.className += " in"; }
    if (!window.IntersectionObserver || reduceMotion) { for (var i = 0; i < els.length; i++) show(els[i]); return; }
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (x) { if (x.isIntersecting) { show(x.target); io.unobserve(x.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    for (var j = 0; j < els.length; j++) io.observe(els[j]);
  })();
  (function () {
    var top = document.querySelector(".top"), on = false;
    function check() {
      var y = window.pageYOffset || document.documentElement.scrollTop;
      if ((y > 8) !== on) { on = y > 8; top.className = "top" + (on ? " scrolled" : ""); }
    }
    window.addEventListener("scroll", check, { passive: true });
    check();
  })();

  /* one bird: body plus two wings that beat around the shoulders */
  var WING = "M0,-1 C-7,-8 -20,-11 -38,-6 C-33,-5 -29,-3 -27,-1 C-18,0 -9,3 0,5 Z";
  function birdSvg(size, beat) {
    var up = 26, dn = -22, v = up + ";" + dn + ";" + up;
    var spl = ' calcMode="spline" keyTimes="0;0.45;1" keySplines=".45 0 .55 1;.45 0 .55 1"';
    var anim = '<animateTransform attributeName="transform" type="rotate" values="' + v + '" dur="' + beat.toFixed(2) + 's" repeatCount="indefinite"' + spl + "/>";
    return '<svg viewBox="-40 -22 80 40" width="' + Math.round(size) + '" height="' + Math.round(size / 2) + '">' +
      '<g><path d="' + WING + '">' + anim + "</path></g>" +
      '<g transform="scale(-1,1)"><path d="' + WING + '">' + anim + "</path></g>" +
      '<path d="M-3.2,1 C-3,-3 -1.5,-5 0,-5.4 C1.5,-5 3,-3 3.2,1 L2,9 L0,7.6 L-2,9 Z"/></svg>';
  }

  /* ---------- navbar: active section, sliding pill, phone menu ---------- */
  (function () {
    var nav = $("nav"), ind = $("navInd"), links = nav.querySelectorAll("a[data-s]");
    var mlinks = document.querySelectorAll(".menu-links a[data-s]");
    var rlinks = document.querySelectorAll(".rail a[data-s]"), rind = $("railInd");
    function placeRail(a) {
      if (!a) { rind.className = "rail-ind"; return; }
      rind.style.transform = rind.style.webkitTransform = "translateY(" + (a.offsetTop + a.offsetHeight / 2 - 15) + "px)";
      rind.className = "rail-ind show";
    }
    var current = null;
    function place(a) {
      if (!a) { ind.className = "nav-ind"; return; }
      var vertical = window.innerWidth >= 1100;
      if (vertical) { ind.style.width = ""; ind.style.transform = ind.style.webkitTransform = "translateY(" + (a.offsetTop + a.offsetHeight / 2 - 7) + "px)"; }
      else { ind.style.width = a.offsetWidth + "px"; ind.style.transform = ind.style.webkitTransform = "translateX(" + a.offsetLeft + "px)"; }
      ind.className = "nav-ind show";
    }
    function setActive(id) {
      if (id === current) return;
      current = id;
      var hit = null;
      for (var i = 0; i < links.length; i++) { var on = links[i].getAttribute("data-s") === id; links[i].className = on ? "on" : ""; if (on) hit = links[i]; }
      for (var k = 0; k < mlinks.length; k++) mlinks[k].className = mlinks[k].getAttribute("data-s") === id ? "on" : "";
      var rhit = null;
      for (var r = 0; r < rlinks.length; r++) { var ron = rlinks[r].getAttribute("data-s") === id; rlinks[r].className = ron ? "on" : ""; if (ron) rhit = rlinks[r]; }
      placeRail(rhit);
      place(hit);
    }
    var ids = ["board", "gaplog", "method", "paper", "live", "token", "agent", "verify", "play"];
    function check() {
      var mid = window.innerHeight * 0.35, best = null;
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (!el) continue;
        var r = el.getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) best = ids[i];
      }
      if (best === "agent" || best === "live") best = "paper";
      setActive(best);
    }
    var raf = null;
    window.addEventListener("scroll", function () { if (raf) return; raf = (window.requestAnimationFrame || setTimeout)(function () { raf = null; check(); }); }, { passive: true });
    window.addEventListener("resize", function () { place(nav.querySelector("a.on")); placeRail(document.querySelector(".rail a.on")); });
    check();

    var burger = $("burger"), menu = $("menu"), bg = $("menuBg");
    bg.addEventListener("click", function () { closeMenu(); });
    function openMenu() {
      menu.hidden = false; bg.hidden = false; void menu.offsetWidth;
      menu.className = "menu open"; bg.className = "menu-bg open";
      burger.setAttribute("aria-expanded", "true"); burger.setAttribute("aria-label", "Close menu");
      document.documentElement.className += " menu-open";
    }
    function closeMenu() {
      if (burger.getAttribute("aria-expanded") !== "true") return;
      menu.className = "menu"; bg.className = "menu-bg";
      burger.setAttribute("aria-expanded", "false"); burger.setAttribute("aria-label", "Open menu");
      document.documentElement.className = document.documentElement.className.replace(/\s*menu-open/g, "");
      setTimeout(function () { if (burger.getAttribute("aria-expanded") !== "true") { menu.hidden = true; bg.hidden = true; } }, reduceMotion ? 0 : 420);
    }
    burger.addEventListener("click", function () { burger.getAttribute("aria-expanded") === "true" ? closeMenu() : openMenu(); });
    menu.addEventListener("click", function (e) { var t = e.target; while (t && t !== menu) { if (t.tagName === "A") { closeMenu(); return; } t = t.parentNode; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" || e.keyCode === 27) closeMenu(); });
    window.addEventListener("resize", function () { if (window.innerWidth >= 1100) closeMenu(); });
    document.querySelector(".rail").addEventListener("click", function (e) { var t = e.target; while (t && t !== this) { if (t.tagName === "A") { closeMenu(); return; } t = t.parentNode; } });
  })();


  /* open and close the navigation; the choice is remembered */
  (function () {
    var root = document.documentElement, btns = document.querySelectorAll("[data-navtoggle]");
    var navLinks = document.querySelectorAll(".nav a[data-s]");
    for (var n = 0; n < navLinks.length; n++) { var t = navLinks[n].querySelector(".nl"); if (t) navLinks[n].title = t.textContent; }
    function sync() {
      var closed = root.className.indexOf("nav-collapsed") >= 0;
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        if (b.className.indexOf("nav-tab") >= 0) { b.tabIndex = closed ? 0 : -1; continue; }
        b.setAttribute("aria-expanded", closed ? "false" : "true");
        b.setAttribute("aria-label", closed ? "Show navigation" : (b.className.indexOf("side") >= 0 ? "Collapse navigation" : "Hide navigation"));
      }
    }
    function toggle() {
      var closed = root.className.indexOf("nav-collapsed") >= 0;
      root.className = closed ? root.className.replace(/\s*nav-collapsed/g, "") : root.className + " nav-collapsed";
      try { localStorage.setItem("kestrel-nav", closed ? "open" : "closed"); } catch (e) {}
      sync();
      setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 380);
    }
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener("click", toggle);
    sync();
  })();

  $("toTop").addEventListener("click", function () { window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }); });


  /* ---------- Kestrel Dive: a small game made of the live tickers ---------- */
  (function () {
    var cv = $("game"), ctx = cv.getContext && cv.getContext("2d");
    if (!ctx || !window.Path2D) return;
    var over = $("gOver"), W = 0, H = 0, dpr = 1, C = {};
    var WING = new Path2D("M0,-1 C-7,-8 -20,-11 -38,-6 C-33,-5 -29,-3 -27,-1 C-18,0 -9,3 0,5 Z");
    var BODY = new Path2D("M-3.2,1 C-3,-3 -1.5,-5 0,-5.4 C1.5,-5 3,-3 3.2,1 L2,9 L0,7.6 L-2,9 Z");
    var best = 0; try { best = Number(localStorage.getItem("kestrel-dive-best")) || 0; } catch (e) {}
    $("gBest").textContent = "Best: " + best;
    var st = null, running = false, visible = true, last = 0, raf = 0;

    function colors() {
      var cs = getComputedStyle(document.documentElement);
      ["sky", "cloud", "haze", "wing", "ink", "moss", "moss-soft"].forEach(function (k) { C[k] = cs.getPropertyValue("--" + k).trim(); });
    }
    function size() {
      var r = cv.getBoundingClientRect();
      if (!r.width) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      colors();
      if (!running) draw();
    }
    function pool(discount) {
      var rows = (data && data.rows) ? data.rows.filter(function (r) { return r.gap != null && (discount ? r.gap < 0 : r.gap > 0); }) : [];
      if (rows.length) return rows[Math.floor(Math.random() * rows.length)].symbol;
      var fb = discount ? ["NVDA", "TSLA", "AAPL", "AMD", "META", "COIN"] : ["SPY", "QQQ", "MSFT", "AMZN", "NFLX", "HOOD"];
      return fb[Math.floor(Math.random() * fb.length)];
    }
    function reset() {
      st = { y: H * 0.45, vy: 0, t: 0, score: 0, lives: 3, orbs: [], fx: [], spawn: 0.6, speed: 170, hurt: 0, flap: 0, streak: 0, lines: [] };
      for (var i = 0; i < 7; i++) st.lines.push({ x: Math.random() * W, y: 40 + Math.random() * (H - 80), w: 30 + Math.random() * 90 });
    }
    function flap() {
      if (!running) return;
      st.vy = -Math.max(300, H * 0.95);
      st.flap = 1;
    }
    // signed-in holders get a run token, so the score can go on the weekly leaderboard (/holders)
    var runTok = null, sess = null;
    try { sess = localStorage.getItem("kestrel-session"); } catch (e) {}
    function holderApi(path, body) {
      return fetch("/api/h/" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + sess }, body: JSON.stringify(body || {}) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "error"); return j; }); });
    }
    function start() {
      size(); reset(); running = true; over.className = "g-over hide";
      runTok = null;
      if (sess) holderApi("dive-start").then(function (j) { runTok = j.run; }).catch(function () {});
      try { track("Play Kestrel Dive", "-"); } catch (e) {}
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    }
    function end() {
      running = false;
      var sc = st.score, isBest = sc > best;
      if (isBest) { best = sc; try { localStorage.setItem("kestrel-dive-best", String(best)); } catch (e) {} }
      $("gTitle").textContent = (isBest && sc > 0 ? "New best: " : "Score: ") + sc;
      $("gText").textContent = sc >= 25 ? "A real kestrel. The market never saw you coming." : sc >= 10 ? "Sharp eyes. Fly again and beat it." : "Catch the green, dodge the grey. Try again.";
      $("gBest").textContent = "Best: " + best;
      if (runTok && sc > 0) {
        var t = runTok; runTok = null;
        holderApi("dive-score", { run: t, score: sc }).then(function (j) {
          $("gBest").innerHTML = "Best: " + best + ' &middot; <a href="/holders#dive">' + (j.improved ? "New weekly best on the holder board" : "Your weekly best: " + j.best) + "</a>";
        }).catch(function (err) { $("gBest").innerHTML = "Best: " + best + ' &middot; <a href="/holders#dive">' + String(err.message).replace(/[<>&]/g, "") + "</a>"; });
      } else if (!sess) {
        $("gBest").innerHTML = "Best: " + best + ' &middot; <a href="/holders">Holders: sign in to join the weekly board</a>';
      }
      $("gStart").textContent = "Play again";
      var sh = $("gShare");
      sh.hidden = false;
      sh.href = "https://x.com/intent/post?text=" + encodeURIComponent("I caught " + sc + " discounts in Kestrel Dive, the mini game on the Robinhood Stock Token gap hunter. Beat me:") + "&url=" + encodeURIComponent(location.origin + "/#play");
      over.className = "g-over";
    }
    function loop(now) {
      var dt = Math.min((now - last) / 1000, 0.05); last = now;
      if (running && visible && !document.hidden) { step(dt); if (running) draw(); }
      if (running) raf = requestAnimationFrame(loop);
    }
    function step(dt) {
      var g = H * 2.3, bx = W * 0.22, br = 13;
      st.t += dt; st.speed = Math.min(170 + st.t * 7, 420);
      st.vy += g * dt; st.y += st.vy * dt;
      if (st.y < 18) { st.y = 18; st.vy = 0; }
      if (st.y > H - 18) { st.y = H - 18; st.vy = -H * 0.6; }
      st.flap = Math.max(0, st.flap - dt * 4);
      st.hurt = Math.max(0, st.hurt - dt);
      st.spawn -= dt;
      if (st.spawn <= 0) {
        var disc = Math.random() < 0.62;
        var gap = disc ? -(0.02 + Math.random() * 0.04) : (0.02 + Math.random() * 0.04);
        st.orbs.push({ x: W + 30, y: 34 + Math.random() * (H - 68), r: 17, d: disc, s: pool(disc), g: gap, wob: Math.random() * 6 });
        st.spawn = Math.max(0.42, 0.95 - st.t * 0.012) * (0.75 + Math.random() * 0.5);
      }
      for (var i = st.orbs.length - 1; i >= 0; i--) {
        var o = st.orbs[i];
        o.x -= st.speed * dt; o.wob += dt * 3;
        var oy = o.y + Math.sin(o.wob) * 6;
        var dx = o.x - bx, dy = oy - st.y;
        if (dx * dx + dy * dy < (o.r + br) * (o.r + br)) {
          st.orbs.splice(i, 1);
          if (o.d) { st.streak++; var pts = st.streak >= 5 ? 2 : 1; st.score += pts; st.fx.push({ x: bx, y: st.y - 20, txt: "+" + pts + " " + o.s, life: 1, good: true }); }
          else if (st.hurt <= 0) { st.lives--; st.streak = 0; st.hurt = 1.1; st.fx.push({ x: bx, y: st.y - 20, txt: o.s + " premium", life: 1, good: false }); if (st.lives <= 0) { end(); return; } }
          continue;
        }
        if (o.x < -40) { if (o.d) st.streak = 0; st.orbs.splice(i, 1); }
      }
      for (var k = st.fx.length - 1; k >= 0; k--) { st.fx[k].life -= dt * 1.4; st.fx[k].y -= dt * 30; if (st.fx[k].life <= 0) st.fx.splice(k, 1); }
      st.lines.forEach(function (l) { l.x -= st.speed * 0.35 * dt; if (l.x + l.w < 0) { l.x = W + Math.random() * 60; l.y = 40 + Math.random() * (H - 80); } });
    }
    function bird(x, y, tilt, wing, alpha) {
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(0.9, 0.9);
      ctx.fillStyle = C.moss;
      ctx.save(); ctx.rotate(wing * Math.PI / 180); ctx.fill(WING); ctx.restore();
      ctx.save(); ctx.scale(-1, 1); ctx.rotate(wing * Math.PI / 180); ctx.fill(WING); ctx.restore();
      ctx.fill(BODY);
      ctx.restore();
    }
    function draw() {
      if (!W) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = C.sky; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = C.haze; ctx.lineWidth = 2; ctx.lineCap = "round";
      (st ? st.lines : []).forEach(function (l) { ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + l.w, l.y); ctx.stroke(); });
      ctx.setLineDash([6, 6]); ctx.strokeStyle = C.moss; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, H * 0.62); ctx.lineTo(W, H * 0.62); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.textAlign = "left"; ctx.font = "700 10px Schibsted Grotesk, sans-serif"; ctx.fillStyle = C.moss; ctx.globalAlpha = 0.6; ctx.fillText("-2% LINE", W - 70, H * 0.62 - 6); ctx.globalAlpha = 1;
      if (!st) return;
      st.orbs.forEach(function (o) {
        var oy = o.y + Math.sin(o.wob) * 6;
        ctx.beginPath(); ctx.arc(o.x, oy, o.r, 0, Math.PI * 2);
        ctx.fillStyle = o.d ? C.moss : C.cloud; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = o.d ? C.moss : C.wing; ctx.stroke();
        ctx.textAlign = "center"; ctx.fillStyle = o.d ? C.cloud : C.wing;
        ctx.font = "900 9px Schibsted Grotesk, sans-serif"; ctx.fillText(o.s.slice(0, 5), o.x, oy - 1);
        ctx.font = "700 8px Schibsted Grotesk, sans-serif"; ctx.fillText((o.g > 0 ? "+" : "") + (o.g * 100).toFixed(1) + "%", o.x, oy + 9);
      });
      var wing = st.flap > 0 ? -22 + (1 - st.flap) * 48 : 14 * Math.sin(st.t * 9);
      var blink = st.hurt > 0 && Math.floor(st.hurt * 10) % 2 === 0;
      bird(W * 0.22, st.y, Math.max(-0.5, Math.min(0.6, st.vy / 900)), wing, blink ? 0.3 : 1);
      ctx.textAlign = "center";
      st.fx.forEach(function (f) { ctx.globalAlpha = Math.max(f.life, 0); ctx.fillStyle = f.good ? C.moss : C.wing; ctx.font = "900 13px Schibsted Grotesk, sans-serif"; ctx.fillText(f.txt, f.x, f.y); });
      ctx.globalAlpha = 1;
      ctx.textAlign = "left"; ctx.fillStyle = C.ink; ctx.font = "900 26px Schibsted Grotesk, sans-serif"; ctx.fillText(st.score, 18, 38);
      ctx.font = "700 10px Schibsted Grotesk, sans-serif"; ctx.fillStyle = C.wing; ctx.fillText("DISCOUNTS" + (st.streak >= 5 ? "  x2 STREAK" : ""), 18, 54);
      for (var i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(W - 22 - i * 18, 26, 6, 0, Math.PI * 2); ctx.fillStyle = i < st.lives ? C.moss : C.haze; ctx.fill(); }
    }
    cv.addEventListener("pointerdown", function (e) { if (!running) return; e.preventDefault(); flap(); });
    document.addEventListener("keydown", function (e) {
      if (!running || !visible) return;
      if (e.code === "Space" || e.key === " " || e.key === "ArrowUp") { e.preventDefault(); flap(); }
    });
    $("gStart").addEventListener("click", start);
    if (window.IntersectionObserver) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) last = performance.now(); }, { threshold: 0.3 }).observe(cv);
    window.addEventListener("resize", function () { if (!running) size(); });
    document.addEventListener("visibilitychange", function () { last = performance.now(); });
    setTimeout(size, 50);
    try { new MutationObserver(function () { colors(); if (!running) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); } catch (e) {}
  })();

  /* a loose flock crossing the sky behind the page */
  (function () {
    var box = $("flock");
    if (!box || reduceMotion) return;
    var narrow = window.innerWidth < 600;
    var n = narrow ? 5 : 8;
    var html = "";
    for (var i = 0; i < n; i++) {
      var far = i % 3 === 2;
      var size = far ? 22 + Math.random() * 12 : 36 + Math.random() * 30;
      var dur = (far ? 46 : 26) + Math.random() * 20;
      var delay = -Math.random() * dur;
      var top = 6 + Math.random() * 80;
      var op = far ? 0.8 : 0.2 + Math.random() * 0.15;
      html += '<div class="fb' + (far ? " far" : "") + '" style="top:' + top.toFixed(1) + "%;opacity:" + op.toFixed(2) +
        ";-webkit-animation-duration:" + dur.toFixed(1) + "s;animation-duration:" + dur.toFixed(1) + "s;-webkit-animation-delay:" + delay.toFixed(1) + "s;animation-delay:" + delay.toFixed(1) + 's">' +
        '<div class="wv" style="-webkit-animation-duration:' + (2.5 + Math.random() * 2).toFixed(1) + "s;animation-duration:" + (2.5 + Math.random() * 2).toFixed(1) + 's">' +
        birdSvg(size, 0.55 + Math.random() * 0.35) + "</div></div>";
    }
    box.innerHTML = html;
  })();

  /* numbers glide to their new value */
  function countTo(node, to) {
    var from = Number(node.getAttribute("data-v"));
    node.setAttribute("data-v", to);
    if (reduceMotion || isNaN(from) || node.textContent === "--" || from === to || !window.requestAnimationFrame) { node.textContent = to; return; }
    var t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min((t - t0) / 700, 1), e = 1 - Math.pow(1 - p, 3);
      node.textContent = Math.round(from + (to - from) * e);
      if (p < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }
  function restartScanbar() {
    var b = $("scanbar");
    if (!b || reduceMotion) return;
    // a transform runs on the compositor; animating width re-laid the page out every frame for 15 s
    var from = window.innerWidth >= 1100 ? "scaleY(0)" : "scaleX(0)";
    b.style.transition = "none"; b.style.webkitTransform = from; b.style.transform = from;
    void b.offsetWidth;
    b.style.transition = "transform 15s linear"; b.style.webkitTransform = "none"; b.style.transform = "none";
  }
  var tickerKey = "";
  function renderTicker() {
    var rows = data.rows.filter(function (r) { return r.gap != null; }).slice().sort(function (a, b) { return a.symbol < b.symbol ? -1 : 1; });
    var key = rows.map(function (r) { return r.symbol; }).join(",");
    var inner = $("tickerIn");
    function item(r) {
      var c = clsOf(r.gap, r);
      return '<span data-sym="' + esc(r.symbol) + '"><b>' + esc(r.symbol) + '</b><em class="num ' + (r.gap < 0 ? "below " : "") + (c === "dive" ? "dive" : "") + '">' + pct(r.gap) + "</em></span>";
    }
    if (key !== tickerKey) {
      var one = rows.map(item).join("");
      inner.innerHTML = one + one;
      var secs = Math.max(40, rows.length * 2.6);
      inner.style.webkitAnimationDuration = secs + "s"; inner.style.animationDuration = secs + "s";
      tickerKey = key;
      return;
    }
    var bySym = {};
    rows.forEach(function (r) { bySym[r.symbol] = r; });
    var spans = inner.querySelectorAll("span[data-sym]");
    for (var i = 0; i < spans.length; i++) {
      var r = bySym[spans[i].getAttribute("data-sym")];
      if (!r) continue;
      var em = spans[i].lastChild, c = clsOf(r.gap, r);
      em.textContent = pct(r.gap);
      em.className = "num " + (r.gap < 0 ? "below " : "") + (c === "dive" ? "dive" : "");
    }
  }

  var data = null, filter = "all", showAll = false, birdX = null, selected = null, drawnOnce = false, prevGap = {};
  var log = [], seen = {};
  try { log = JSON.parse(localStorage.getItem("kestrel-log") || "[]"); } catch (e) { log = []; }

  function fmt(n) {
    if (n == null || isNaN(n)) return "-";
    if (n >= 1000) return Math.round(n).toLocaleString("en-US");
    if (n >= 1) return n.toFixed(2);
    return n.toPrecision(3);
  }
  function pct(g) { return g == null ? "-" : (g > 0 ? "+" : "") + (g * 100).toFixed(2) + "%"; }
  function cleanName(s) { return String(s || "").replace(/\s*•\s*Robinhood Token$/, ""); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function clsOf(g, r) { if (r && (r.thin || r.skip) && g != null && (g <= -0.02 || g >= 0.02)) return "thin"; return g == null ? "" : g <= -0.02 ? "dive" : g >= 0.02 ? "prem" : ""; }
  function money(n) { if (n == null) return "-"; return n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "k" : "$" + Math.round(n); }
  function shareUrl(sym, g) { return location.origin + "/s/" + encodeURIComponent(sym) + (g != null ? "?g=" + g.toFixed(4) : ""); }
  function shareLink(sym, g) {
    var where = g < 0 ? "below" : "above";
    var text = "Kestrel spotted $" + sym + " trading " + Math.abs(g * 100).toFixed(2) + "% " + where + " its real market price on Robinhood Chain.";
    return "https://x.com/intent/post?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(shareUrl(sym, g));
  }

  /* ---------- 48h gap history, recorded on every agent run ---------- */
  var history = null;
  function loadHistory() {
    var x = new XMLHttpRequest();
    x.open("GET", "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/history.json?t=" + Math.floor(Date.now() / 300000));
    x.onload = function () { try { var h = JSON.parse(x.responseText); if (h && h.points) { history = h; renderHistStats(); renderLog(); if (data) { renderBoard(); renderFocus(); if (sheetSym) renderSheet(); } } } catch (e) {} };
    x.send();
  }
  function spark(sym) {
    var pts = history && history.points[sym];
    if (!pts || pts.length < 3) return "";
    var W = 84, H = 22, n = pts.length, lim = 0.06;
    var d = pts.map(function (p, i) {
      var g = Math.max(-lim, Math.min(lim, p[1]));
      return (i ? "L" : "M") + (i / (n - 1) * W).toFixed(1) + "," + (H / 2 - g / lim * (H / 2)).toFixed(1);
    }).join("");
    var last = pts[n - 1][1];
    return '<svg class="spark" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true"><line class="z" x1="0" x2="' + W + '" y1="' + H / 2 + '" y2="' + H / 2 + '"/><path class="l ' + (last < 0 ? "below" : "above") + '" d="' + d + '"/></svg>';
  }
  function diveCount(sym) {
    var pts = history && history.points[sym];
    if (!pts) return null;
    var c = 0; pts.forEach(function (p) { if (p[1] <= -0.02) c++; });
    return { hit: c, of: pts.length };
  }
  var STATUS = { "wide-quote": ["Wide quote", "thin"], suspect: ["Unverified", "thin"], thin: ["Thin pool", "thin"], discount: ["Discount", "dive"], premium: ["Above", "prem"], "market-closed": ["Closed", "closed"], halted: ["Halted", "closed"], "no-ref": ["No reference", ""], none: ["Watching", ""] };

  // broken logos: show the ticker's letters, or hide the image (no inline handlers, so a strict CSP can apply)
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (!img || img.tagName !== "IMG") return;
    if (img.hasAttribute("data-fallback") && img.parentNode) img.parentNode.textContent = img.getAttribute("data-fallback");
    else if (img.hasAttribute("data-hide-on-error")) img.style.display = "none";
  }, true);
  function logoUrl(r) { return "/api/logo?v=3&s=" + encodeURIComponent(r.symbol) + (r.logo ? "&u=" + encodeURIComponent(r.logo) : ""); }
  function logo(r, size) {
    var letters = esc(String(r.symbol).slice(0, 2));
    return '<span class="logo"><img src="' + logoUrl(r) + '" alt="" width="' + size + '" height="' + size + '" loading="lazy" data-fallback="' + letters + '"></span>';
  }

  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function moveBird(g, from, to, y, scale) {
    function place(x) { g.setAttribute("transform", "translate(" + x + "," + y + ") scale(" + scale + ")"); }
    if (reduceMotion || from === to || !window.requestAnimationFrame) { place(to); return; }
    var t0 = null, dur = 1400;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min((t - t0) / dur, 1);
      var e = 1 - Math.pow(1 - p, 3);
      place(from + (to - from) * e);
      if (p < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }

  function niceSpan(v) {
    var steps = [0.03, 0.04, 0.05, 0.06, 0.08, 0.1];
    for (var i = 0; i < steps.length; i++) if (v <= steps[i]) return steps[i];
    return 0.1;
  }
  function drawHorizon() {
    var box = $("horizon"), svg = $("hz");
    var W = box.clientWidth, H = box.clientHeight;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var intro = !drawnOnce && !reduceMotion;
    svg.setAttribute("class", intro ? "hz-intro" : "");
    drawnOnce = true;
    var pts = data.rows.filter(function (r) { return r.gap != null; }).sort(function (a, b) { return a.gap - b.gap; });
    if (!pts.length) return;
    var narrow = W < 600;
    var padL = narrow ? 38 : 48, padR = narrow ? 6 : 10, top = narrow ? 50 : 58, bottom = 10;
    // scale to the data, but always keep the -2% dive line in view
    var up = niceSpan(Math.max(pts[pts.length - 1].gap, 0) * 1.25);
    var down = niceSpan(Math.max(-pts[0].gap, 0.02) * 1.25);
    var mid = top + (H - top - bottom) * (up / (up + down));
    function yOf(g) {
      var c = Math.max(-down, Math.min(up, g));
      return c < 0 ? mid + (-c / down) * (H - bottom - mid) : mid - (c / up) * (mid - top);
    }
    var x0 = padL, x1 = W - padR, ax = narrow ? 2 : 6;
    var zTop = yOf(-0.02), zBot = yOf(-down);
    el("rect", { x: x0, y: zTop, width: Math.max(x1 - x0, 0), height: Math.max(zBot - zTop, 0), rx: 8, "class": "hz-zone" }, svg);
    el("text", { x: x1 - 10, y: zBot - 10, "text-anchor": "end", "class": "hz-zone-l" }, svg).textContent = "Discount zone";
    el("line", { x1: x0, x2: x1, y1: zTop, y2: zTop, "class": "hz-diveline" }, svg);
    el("text", { x: ax, y: zTop + 4, "class": "hz-axis hz-axis-d num" }, svg).textContent = "-2%";
    [up, -down].forEach(function (g) {
      el("line", { x1: x0, x2: x1, y1: yOf(g), y2: yOf(g), "class": "hz-grid" }, svg);
      el("text", { x: ax, y: yOf(g) + 4, "class": "hz-axis num" }, svg).textContent = (g > 0 ? "+" : "-") + Math.round(Math.abs(g) * 100) + "%";
    });
    el("text", { x: ax, y: mid + 4, "class": "hz-axis" }, svg).textContent = "0%";

    var step = (x1 - x0) / Math.max(pts.length, 1);
    var r = Math.max(2.2, Math.min(narrow ? 3.6 : 4.6, step * 0.34));
    var sw = Math.max(1, Math.min(3, step * 0.4));
    var stems = el("g", {}, svg), dots = el("g", {}, svg);
    pts.forEach(function (p, i) {
      p._x = x0 + step * (i + 0.5); p._y = yOf(p.gap); p._cls = clsOf(p.gap, p);
      var ln = el("line", { x1: p._x, x2: p._x, y1: mid, y2: p._y, "stroke-width": sw, "class": "hz-stem " + p._cls + (p.gap < 0 ? " neg" : " pos") }, stems);
      var c = el("circle", { cx: p._x, cy: p._y, r: r, "class": "hz-dot " + p._cls + (selected === p.symbol ? " sel" : ""), tabindex: 0 }, dots);
      if (intro) { var d = (0.15 + i * Math.min(0.018, 1.2 / pts.length)).toFixed(3) + "s"; c.style.animationDelay = d; ln.style.animationDelay = d; }
      c.setAttribute("data-sym", p.symbol);
      el("rect", { x: p._x - step / 2, y: top - 10, width: step, height: H - top, fill: "transparent", "data-sym": p.symbol }, svg);
    });
    el("line", { x1: x0, x2: x1, y1: mid, y2: mid, "class": "hz-line" }, svg);

    // label the extremes without letting labels collide
    var picks = [pts[0]];
    if (pts[1] && pts[1].gap <= -0.02 && !narrow) picks.push(pts[1]);
    picks.push(pts[pts.length - 1]);
    var used = [];
    picks.forEach(function (p) {
      for (var u = 0; u < used.length; u++) if (Math.abs(used[u] - p._x) < 90) return;
      used.push(p._x);
      var left = p._x < W / 2;
      var ly = p.gap < 0 ? p._y + 18 : p._y - 10;
      el("text", { x: left ? p._x - 4 : p._x + 4, y: ly, "text-anchor": left ? "start" : "end", "class": "hz-label num " + (p._cls === "dive" ? "dive" : "") }, svg).textContent = p.symbol + " " + pct(p.gap);
    });

    var target = pts[0];
    for (var ti = 0; ti < pts.length; ti++) { if (!pts[ti].skip) { target = pts[ti]; break; } }
    var hoverY = narrow ? 20 : 24, scale = narrow ? 0.36 : 0.46;
    var tx = target._x;
    el("line", { x1: tx, x2: tx, y1: hoverY + 12, y2: target._y - r - 3, "class": "hz-drop" + (target._cls === "dive" ? "" : " calm") }, svg);
    var g = el("g", { "class": "hz-bird" }, svg);
    el("path", { d: BIRD }, g);
    moveBird(g, birdX == null ? -60 : birdX, tx, hoverY, scale);
    birdX = tx;

    var nd = pts.filter(function (p) { return p._cls === "dive"; }).length;
    $("hzSub").textContent = pts.length + " tokens, sorted by gap. " + (nd ? nd + " at 2% or more below." : "None at 2% or more below right now.");
    $("hzScale").textContent = "+" + Math.round(up * 100) + "% / -" + Math.round(down * 100) + "%";
  }

  function showTip(sym) {
    var tip = $("tip");
    if (!sym || !data) { tip.style.display = "none"; return; }
    var p = null;
    data.rows.forEach(function (r) { if (r.symbol === sym) p = r; });
    if (!p || p._x == null) { tip.style.display = "none"; return; }
    var box = $("horizon"), svg = $("hz");
    var sx = svg.clientWidth / box.clientWidth || 1;
    tip.textContent = p.symbol + "  " + pct(p.gap) + "  (ref " + fmt(p.ref) + ", chain " + fmt(p.dex) + ")";
    tip.style.display = "block";
    var half = tip.offsetWidth / 2 + 4;
    var left = Math.max(half, Math.min(box.clientWidth - half, p._x * sx));
    tip.style.left = left + "px";
    tip.style.top = p._y + "px";
  }

  function bindTips() {
    var box = $("horizon");
    function symFrom(e) { var t = e.target; return t && t.getAttribute ? t.getAttribute("data-sym") : null; }
    box.addEventListener("mouseover", function (e) { var s = symFrom(e); if (s) showTip(s); });
    box.addEventListener("mouseleave", function () { if (!selected) showTip(null); });
    box.addEventListener("click", function (e) {
      var s = symFrom(e);
      selected = s && s !== selected ? s : null;
      showTip(selected);
      if (data) {
        var dots = $("hz").querySelectorAll(".hz-dot");
        for (var i = 0; i < dots.length; i++) {
          var c = dots[i].getAttribute("class").replace(/\s*sel/g, "");
          dots[i].setAttribute("class", c + (dots[i].getAttribute("data-sym") === selected ? " sel" : ""));
        }
      }
    });
    box.addEventListener("focusin", function (e) { var s = symFrom(e); if (s) showTip(s); });
  }

  function renderFocus() {
    var pts = data.rows.filter(function (r) { return r.gap != null && !r.skip; }).sort(function (a, b) { return a.gap - b.gap; });
    var f = $("focus");
    if (!pts.length) return;
    var p = pts[0], diving = p.gap <= -0.02;
    var dc = diveCount(p.symbol);
    var scaleMax = Math.max(0.04, -p.gap * 1.25);
    var depth = Math.min(Math.max(-p.gap, 0) / scaleMax, 1) * 100;
    var linePos = 0.02 / scaleMax * 100;
    var need = (0.02 + p.gap) * 100;
    f.className = "focus v2" + (diving ? "" : " calm");
    f.innerHTML =
      '<div class="f-top">' + logo(p, 56) +
        '<div class="what"><small><i class="f-dot"></i>' + (diving ? "Widest discount right now" : "Closest to the 2% line") + "</small><b>" + esc(p.symbol) + "</b><span>" + esc(cleanName(p.name)) + "</span></div>" +
        '<div class="big num"><small>Gap</small>' + pct(p.gap) + "</div></div>" +
      '<div class="f-stats num">' +
        "<div><small>Reference</small><b>" + fmt(p.ref) + "</b></div>" +
        "<div><small>On-chain</small><b>" + fmt(p.dex) + "</b></div>" +
        "<div><small>Pool</small><b>" + money(p.tvl) + "</b></div>" +
        "<div><small>2%+ below, 48h</small><b>" + (dc ? dc.hit + "<em>/" + dc.of + "</em>" : "-") + "</b></div></div>" +
      '<div class="f-meter"><div class="f-track"><i style="width:' + depth.toFixed(1) + '%"></i><span class="f-line" style="left:' + linePos.toFixed(1) + '%"><em>-2% line</em></span></div>' +
        '<p class="num">' + (diving ? Math.abs(need).toFixed(2) + "% past the 2% line" : need.toFixed(2) + "% more to reach the 2% line") + "</p></div>" +
      '<div class="f-acts">' +
        '<a class="btn ghost sm" href="/t/' + encodeURIComponent(p.symbol) + '">Full page</a>' +
        (p.pool ? '<a class="btn ghost sm" href="https://robinhoodchain.blockscout.com/address/' + p.pool + '" target="_blank" rel="noopener">View pool</a>' : "") +
        (diving ? '<a class="btn main sm" href="' + shareLink(p.symbol, p.gap) + '" target="_blank" rel="noopener">Share on X</a>' : "") + "</div>";
  }

  function meter(g) {
    var w = Math.min(Math.abs(g) / 0.1, 1) * 50;
    return '<span class="meter"><i style="left:' + (g < 0 ? 50 - w : 50) + "%;width:" + w + "%;background:" + (g < 0 ? "var(--moss)" : "var(--wing)") + '"></i></span>';
  }

  function renderBoard() {
    var q = $("q").value.replace(/^\s+|\s+$/g, "").toLowerCase();
    var rows = data.rows.filter(function (r) {
      return r.signal !== "no-pool" && (filter === "all" || r.signal === filter) &&
        (!q || r.symbol.toLowerCase().indexOf(q) >= 0 || String(r.name || "").toLowerCase().indexOf(q) >= 0);
    });
    var total = rows.length;
    var LIMIT = 8;
    if (!showAll && !q) rows = rows.slice(0, LIMIT);
    var html = '<div class="row head"><span>Token</span><span class="r">Reference</span><span class="r">On-chain</span><span class="r">Gap</span><span class="r">Status</span></div>';
    rows.forEach(function (r) {
      var st = STATUS[r.signal] || [r.signal, ""];
      var dir = r.gap < 0 ? "below" : r.gap > 0 ? "above" : "";
      var dex = r.pool ? '<a href="https://robinhoodchain.blockscout.com/address/' + r.pool + '" target="_blank" rel="noopener">' + fmt(r.dex) + "</a>" : "-";
      var moved = prevGap[r.symbol] != null && r.gap != null && Math.abs(prevGap[r.symbol] - r.gap) >= 0.0005;
      html += '<div class="row' + (moved && !reduceMotion ? " flash" : "") + '" data-sym="' + esc(r.symbol) + '" tabindex="0" role="button" aria-label="' + esc(r.symbol) + ' details">' +
        '<span class="tk">' + logo(r, 32) + "<div><b>" + esc(r.symbol) + "</b><span>" + esc(cleanName(r.name)) + '</span><span class="pair num">ref ' + fmt(r.ref) + " / chain " + fmt(r.dex) + " / pool " + money(r.tvl) + "</span></div></span>" +
        '<span class="r num ref">' + fmt(r.ref) + "</span>" +
        '<span class="r num dex">' + dex + '<span class="tvl">pool ' + money(r.tvl) + "</span></span>" +
        '<span class="gap num ' + dir + '">' + (r.gap != null ? (spark(r.symbol) || meter(r.gap)) : "") + pct(r.gap) + "</span>" +
        '<span class="st ' + st[1] + '">' + st[0] + "</span></div>";
    });
    if (!rows.length) html += '<div class="empty">No token matches that search. Try a ticker like NVDA or TSLA.</div>';
    if (!q && total > LIMIT) html += '<button class="more" id="more" aria-expanded="' + showAll + '">' + (showAll ? "Show less" : "Show " + (total - LIMIT) + " more") + "</button>";
    $("rows").innerHTML = html;
    data.rows.forEach(function (r) { prevGap[r.symbol] = r.gap; });
    var more = $("more");
    if (more) more.onclick = function () {
      var wasOpen = showAll;
      showAll = !showAll;
      renderBoard();
      if (wasOpen) $("boardTitle").scrollIntoView();
    };
  }

  /* gap episodes of 2% or more, read from the 48h history the GitHub Action records */
  function historyEpisodes() {
    var out = [];
    if (!history || !history.points) return out;
    Object.keys(history.points).forEach(function (sym) {
      var pts = history.points[sym], ep = null;
      function close() { if (ep) { out.push(ep); ep = null; } }
      for (var i = 0; i < pts.length; i++) {
        var t = pts[i][0], g = pts[i][1], side = g <= -0.02 ? -1 : g >= 0.02 ? 1 : 0;
        if (ep && (side !== ep.side || t - ep.last > 25)) close();
        if (!side) continue;
        if (!ep) ep = { s: sym, side: side, start: t, last: t, g: g, n: 0 };
        ep.last = t; ep.n++;
        if (Math.abs(g) > Math.abs(ep.g)) ep.g = g;
      }
      close();
    });
    return out.map(function (e) {
      return { h: 1, s: e.s, g: e.g, t: new Date(e.start * 60000).toISOString(), mins: Math.max(15, e.last - e.start + 15), live: Date.now() / 60000 - e.last < 20 };
    });
  }
  function when(iso) {
    var d = new Date(iso), now = new Date();
    var hh = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    if (d.toDateString() === now.toDateString()) return hh;
    var y = new Date(now.getTime() - 864e5);
    return (d.toDateString() === y.toDateString() ? "Yday " : d.toLocaleDateString("en-US", { weekday: "short" }) + " ") + hh;
  }
  function renderLog() {
    if (data) data.rows.forEach(function (r) {
      if (r.signal !== "discount" && r.signal !== "premium") return;
      var key = r.symbol + r.signal + Math.round(r.gap * 200);
      if (seen[key]) return;
      seen[key] = 1;
      var recent = log.some(function (l) { return l.k === key && Date.now() - new Date(l.t).getTime() < 3600e3; });
      if (!recent) log.unshift({ k: key, t: data.at, s: r.symbol, g: r.gap, ref: r.ref, dex: r.dex });
    });
    log = log.slice(0, 150);
    try { localStorage.setItem("kestrel-log", JSON.stringify(log)); } catch (e) {}
    var eps = historyEpisodes().filter(function (e) {
      var t0 = new Date(e.t).getTime(), t1 = t0 + e.mins * 60000;
      return !log.some(function (l) { var lt = new Date(l.t).getTime(); return l.s === e.s && lt >= t0 - 9e5 && lt <= t1 + 9e5; });
    });
    var all = log.concat(eps).sort(function (a, b) { return new Date(b.t) - new Date(a.t); }).slice(0, 60);
    if (!all.length) { $("log").innerHTML = '<li class="note">No gap of 2% or more in the last 48 hours. Kestrel keeps watching.</li>'; return; }
    $("log").innerHTML = all.map(function (l) {
      var detail = l.h
        ? (l.live ? "still open" : "lasted " + (l.mins >= 60 ? Math.round(l.mins / 60) + " h" : l.mins + " min")) + ", peak"
        : "ref " + fmt(l.ref) + ", chain " + fmt(l.dex);
      return '<li data-sym="' + esc(l.s) + '"><time class="num" datetime="' + esc(l.t) + '">' + when(l.t) + "</time>" +
        "<span><b>" + esc(l.s) + '</b> <span class="muted num">' + detail + "</span></span>" +
        '<span class="g num ' + (l.g < 0 ? "below" : "above") + '">' + pct(l.g) + '<a class="share" href="' + shareLink(l.s, l.g) + '" target="_blank" rel="noopener" aria-label="Share ' + esc(l.s) + ' on X">Share</a></span></li>';
    }).join("");
  }

  /* facts from the 48h history for the paper agent section */
  function renderHistStats() {
    if (!history || !history.points) return;
    var deep = null, near = 0, checks = 0, best = null;
    Object.keys(history.points).forEach(function (sym) {
      var pts = history.points[sym], below = 0;
      pts.forEach(function (p) {
        checks++;
        if (!deep || p[1] < deep.g) deep = { s: sym, g: p[1] };
        if (p[1] <= -0.01 && p[1] > -0.02) near++;
        if (p[1] < 0) below++;
      });
      var share = pts.length >= 3 ? below / pts.length : 0;
      if (!best || share > best.v) best = { s: sym, v: share };
    });
    if (deep) $("hDeep").innerHTML = pct(deep.g) + "<em>" + esc(deep.s) + "</em>";
    $("hNear").innerHTML = near + "<em>checks at -1% to -2%</em>";
    if (best) $("hOften").innerHTML = esc(best.s) + "<em>" + Math.round(best.v * 100) + "% of checks</em>";
    $("hChecks").innerHTML = checks.toLocaleString("en-US") + "<em>by the GitHub Action, last 48 h</em>";
  }

  /* ---------- token detail sheet ---------- */
  var sheetSym = null, lastFocus = null;
  function rowOf(sym) { var p = null; if (data) data.rows.forEach(function (r) { if (r.symbol === sym) p = r; }); return p; }
  function bigSpark(sym) {
    var pts = history && history.points[sym];
    if (!pts || pts.length < 2) return '<div class="sh-nochart">The 48 hour chart fills in as each run of the GitHub Action records a check.</div>';
    var W = 600, H = 170, pad = 8, n = pts.length;
    var lim = 0.03; pts.forEach(function (p) { lim = Math.max(lim, Math.abs(p[1]) * 1.2); });
    var t0 = pts[0][0], t1 = pts[n - 1][0] || t0 + 1;
    function X(t) { return pad + (t - t0) / Math.max(t1 - t0, 1) * (W - pad * 2); }
    function Y(g) { return H / 2 - g / lim * (H / 2 - pad); }
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join("");
    var area = d + "L" + X(pts[n - 1][0]).toFixed(1) + "," + (H / 2) + "L" + X(t0).toFixed(1) + "," + (H / 2) + "Z";
    var last = pts[n - 1];
    var hours = Math.max(1, Math.round((t1 - t0) / 60));
    return '<svg class="sh-chart" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<rect class="z" x="0" y="' + Y(-0.02).toFixed(1) + '" width="' + W + '" height="' + (H - Y(-0.02)).toFixed(1) + '"/>' +
      '<line class="m" x1="0" x2="' + W + '" y1="' + H / 2 + '" y2="' + H / 2 + '"/>' +
      '<line class="dl" x1="0" x2="' + W + '" y1="' + Y(-0.02).toFixed(1) + '" y2="' + Y(-0.02).toFixed(1) + '"/>' +
      '<path class="a ' + (last[1] < 0 ? "below" : "") + '" d="' + area + '"/>' +
      '<path class="l ' + (last[1] < 0 ? "below" : "") + '" d="' + d + '" vector-effect="non-scaling-stroke"/></svg>' +
      '<div class="sh-axis"><span>' + hours + " h ago</span><span>-2% line</span><span>now</span></div>";
  }
  function renderSheet() {
    var p = rowOf(sheetSym);
    var body = $("shBody");
    if (!p) { body.innerHTML = '<p class="sh-miss">' + esc(sheetSym) + " is not in the latest scan.</p>"; return; }
    var st = STATUS[p.signal] || [p.signal, ""];
    var pts = (history && history.points[p.symbol]) || [];
    var lo = null, hi = null, dives = 0;
    pts.forEach(function (q) { lo = lo == null ? q[1] : Math.min(lo, q[1]); hi = hi == null ? q[1] : Math.max(hi, q[1]); if (q[1] <= -0.02) dives++; });
    var c = clsOf(p.gap, p);
    body.innerHTML =
      '<div class="sh-top">' + logo(p, 52) +
        '<div class="sh-name"><h3 id="shTitle">' + esc(p.symbol) + "</h3><span>" + esc(cleanName(p.name)) + '</span></div>' +
        '<span class="st ' + st[1] + '">' + st[0] + "</span></div>" +
      '<div class="sh-gap num ' + (c === "dive" ? "dive" : "") + '"><small>Gap to market</small>' + pct(p.gap) + "</div>" +
      '<div class="sh-grid num">' +
        "<div><small>Reference</small><b>" + fmt(p.ref) + "</b></div>" +
        "<div><small>On-chain</small><b>" + fmt(p.dex) + "</b></div>" +
        "<div><small>Pool size</small><b>" + money(p.tvl) + (p.thin ? ' <em>thin</em>' : "") + "</b></div>" +
        "<div><small>Fee tier</small><b>" + (p.fee ? (p.fee / 10000).toFixed(2) + "%" : "-") + "</b></div></div>" +
      (p.signal === "wide-quote" ? '<p class="sh-warn">The reference quote is too wide to trust right now (bid to ask ' + (p.spread * 100).toFixed(2) + '%), so this gap is not counted as a discount.</p>' :
       p.signal === "suspect" ? '<p class="sh-warn">A gap this large in a deep pool usually means a bad reference quote, so it is not counted as a discount.</p>' : "") +
      '<div class="sh-sec"><div class="sh-h"><b>Last 48 hours</b><span class="num">' + (pts.length ? "low " + pct(lo) + ", high " + pct(hi) + ", " + dives + " checks at 2%+ below" : "") + "</span></div>" + bigSpark(p.symbol) + "</div>" +
      '<div class="sh-acts">' +
        (p.gap != null ? '<a class="btn main sm" href="' + shareLink(p.symbol, p.gap) + '" target="_blank" rel="noopener">Share on X</a>' : "") +
        '<a class="btn ghost sm" href="/t/' + encodeURIComponent(p.symbol) + '">Full page</a>' +
        (p.pool ? '<a class="btn ghost sm" href="https://robinhoodchain.blockscout.com/address/' + p.pool + '" target="_blank" rel="noopener">View pool</a>' : "") +
        (p.token ? '<a class="btn ghost sm" href="https://robinhoodchain.blockscout.com/token/' + p.token + '" target="_blank" rel="noopener">Token contract</a>' : "") +
        '<button class="btn ghost sm" type="button" id="shCopy">Copy link</button></div>';
    $("shCopy").onclick = function () {
      var b = this, url = shareUrl(p.symbol, p.gap);
      track("Copy link", p.symbol);
      function done(ok) { b.textContent = ok ? "Link copied" : "Copy failed"; setTimeout(function () { b.textContent = "Copy link"; }, 1800); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      else done(false);
    };
  }
  function track(name, sym) { try { window.va("event", { name: name, data: { symbol: sym } }); } catch (e) {} }
  document.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="https://x.com/intent"]') : null;
    if (a) { var m = decodeURIComponent(a.href).match(/\$([A-Z0-9.]+)/); track("Share on X", m ? m[1] : "unknown"); }
  });
  function openSheet(sym) {
    if (!sym) return;
    sheetSym = sym;
    track("Open token", sym);
    lastFocus = document.activeElement;
    renderSheet();
    var sh = $("sheet");
    sh.hidden = false;
    void sh.offsetWidth;
    sh.className = "sheet open";
    document.documentElement.className += " locked";
    try { history_replace("?t=" + encodeURIComponent(sym)); } catch (e) {}
    setTimeout(function () { var x = sh.querySelector(".sheet-x"); if (x) x.focus(); }, 50);
  }
  function closeSheet() {
    if (!sheetSym) return;
    sheetSym = null;
    var sh = $("sheet");
    sh.className = "sheet";
    document.documentElement.className = document.documentElement.className.replace(/\s*locked/g, "");
    setTimeout(function () { if (!sheetSym) sh.hidden = true; }, reduceMotion ? 0 : 320);
    try { history_replace(location.pathname); } catch (e) {}
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function history_replace(u) { if (window.history && window.history.replaceState) window.history.replaceState(null, "", u); }
  $("sheet").addEventListener("click", function (e) {
    var t = e.target;
    while (t && t !== this) { if (t.hasAttribute && t.hasAttribute("data-close")) { closeSheet(); return; } t = t.parentNode; }
  });
  document.addEventListener("keydown", function (e) { if ((e.key === "Escape" || e.keyCode === 27) && sheetSym) closeSheet(); });
  function symFromClick(e, root) {
    var t = e.target;
    while (t && t !== root) {
      if (t.tagName === "A" || t.tagName === "BUTTON") return null;
      if (t.getAttribute && t.getAttribute("data-sym")) return t.getAttribute("data-sym");
      t = t.parentNode;
    }
    return null;
  }
  ["rows", "log", "tickerIn"].forEach(function (id) {
    var root = $(id);
    root.addEventListener("click", function (e) { var s = symFromClick(e, root); if (s) openSheet(s); });
  });
  $("rows").addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var s = e.target.getAttribute && e.target.getAttribute("data-sym");
    if (s) { e.preventDefault(); openSheet(s); }
  });
  var wantSym = (location.search.match(/[?&]t=([A-Z0-9.]{1,8})/i) || [])[1];

  /* weekend: count down to Sunday 8 pm New York time */
  function reopenIn() {
    var now = new Date();
    var et = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
    var target = new Date(et.getTime());
    target.setDate(et.getDate() + ((7 - et.getDay()) % 7));
    target.setHours(20, 0, 0, 0);
    if (target <= et) target.setDate(target.getDate() + 7);
    var ms = target - et, m = Math.floor(ms / 60000);
    var d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return (d ? d + "d " : "") + (d || h ? h + "h " : "") + mm + "m";
  }
  function renderClosed() {
    var weekend = data && !data.session.open && /weekend/i.test(data.session.label);
    $("closed").hidden = !weekend;
    if (weekend) $("closedCd").textContent = reopenIn();
  }
  setInterval(function () { if (data) renderClosed(); }, 30000);

  var firstTick = true;
  function tick() {
    // first visit: if live prices take more than 4 s, show the agent's snapshot meanwhile
    if (firstTick) { firstTick = false; setTimeout(function () { if (!data) loadSnap(null, "Loading live prices. Meanwhile this is the agent's latest snapshot from {m} min ago."); }, 4000); }
    var xhr = new XMLHttpRequest();
    // one URL per 15 s window, so every visitor in that window shares the same cached scan
    xhr.open("GET", "/api/scan?b=" + Math.floor(Date.now() / 15000));
    xhr.timeout = 25000;
    xhr.onload = function () {
      var j = null;
      try { j = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status !== 200 || !j || !j.rows) return fail(j && j.error ? j.error : "the scan did not finish");
      apply(j);
    };
    xhr.onerror = function () { fail("the network request failed"); };
    xhr.ontimeout = function () { fail("the request timed out"); };
    xhr.send();
  }
  function apply(j) {
    {
      j.rows.forEach(function (r) { r.skip = !!(r.thin || r.signal === "wide-quote" || r.signal === "suspect"); });
      data = j;
      $("err").style.display = "none";
      $("pulse").className = "pulse " + (j.session.open ? "on" : "off");
      var d = new Date(j.at);
      var hm = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
      $("session").textContent = j.session.label.split(" - ")[0].replace(/ session$/, "") + " \u00b7 " + hm;
      $("footSession").textContent = j.session.label;
      countTo($("hWatch"), j.rows.filter(function (r) { return r.gap != null; }).length);
      countTo($("hDive"), j.rows.filter(function (r) { return r.signal === "discount"; }).length);
      countTo($("sAbove"), j.rows.filter(function (r) { return r.signal === "premium"; }).length);
      var wide = null;
      j.rows.forEach(function (r) { if (r.gap != null && !r.skip && (!wide || Math.abs(r.gap) > Math.abs(wide.gap))) wide = r; });
      var sw = $("sWide");
      if (wide) {
        var wideKey = wide.symbol + pct(wide.gap);
        if (sw.getAttribute("data-k") !== wideKey) {
          sw.setAttribute("data-k", wideKey); sw.innerHTML = '<i class="bump" style="font-style:normal">' + pct(wide.gap) + "</i><span>" + esc(wide.symbol) + "</span>"; }
        sw.className = "num" + (wide.gap <= -0.02 ? " below" : "");
      }
      renderTicker();
      restartScanbar();
      renderSideCard();
      $("rows").removeAttribute("aria-busy");
      lastScan = Date.now();
      if (j.build && $("vBuild").getAttribute("data-b") !== j.build) { $("vBuild").setAttribute("data-b", j.build); $("vBuild").textContent = "Commit " + j.build.slice(0, 7); $("vBuild").parentNode.href = "https://github.com/kestrelagent-tech/Kestrel/commit/" + j.build; }
      if (j.build) { var bl = $("build"); bl.textContent = "Build " + j.build.slice(0, 7); bl.href = "https://github.com/kestrelagent-tech/Kestrel/commit/" + j.build; }
      drawHorizon();
      if (selected) showTip(selected);
      buildGlobe();
      renderFocus();
      renderBoard();
      renderLog();
      renderClosed();
      if (sheetSym) renderSheet();
      if (wantSym) { var w = wantSym; wantSym = null; if (rowOf(w.toUpperCase())) openSheet(w.toUpperCase()); }
    }
  }
  function renderSideCard() {
    var rows = data.rows.filter(function (r) { return r.gap != null; });
    countTo($("scTotal"), rows.length);
    countTo($("scBelow"), rows.filter(function (r) { return r.signal === "discount"; }).length);
    var deep = null;
    rows.forEach(function (r) { if (!r.skip && (!deep || r.gap < deep.gap)) deep = r; });
    if (deep) {
      var w = $("scWide");
      w.textContent = deep.symbol + " " + pct(deep.gap);
      w.className = "num" + (deep.gap <= -0.02 ? " below" : "");
      $("scWideLink").onclick = function (e) { e.preventDefault(); openSheet(deep.symbol); };
    }
    var svg = $("scBars"), sorted = rows.slice().sort(function (a, b) { return a.gap - b.gap; });
    var n = sorted.length, W = 180, H = 44, mid = H * 0.42, lim = 0.03;
    sorted.forEach(function (r) { lim = Math.max(lim, Math.abs(r.gap)); });
    var bw = W / Math.max(n, 1), html = '<line x1="0" x2="' + W + '" y1="' + mid + '" y2="' + mid + '"/>';
    sorted.forEach(function (r, i) {
      var h = Math.max(1, Math.abs(r.gap) / lim * (r.gap < 0 ? H - mid - 2 : mid - 2));
      var y = r.gap < 0 ? mid : mid - h;
      html += '<rect class="' + (r.gap <= -0.02 && !r.skip ? "d" : "") + '" x="' + (i * bw + bw * 0.15).toFixed(2) + '" y="' + y.toFixed(1) + '" width="' + Math.max(bw * 0.7, 0.6).toFixed(2) + '" height="' + h.toFixed(1) + '" rx="0.6"/>';
    });
    svg.innerHTML = html;
  }
  var lastScan = 0;
  setInterval(function () {
    if (!lastScan) return;
    var left = Math.max(0, 15 - Math.floor((Date.now() - lastScan) / 1000));
    $("scSec").textContent = left ? left + "s" : "now";
    $("scRing").style.strokeDashoffset = (119.4 * (1 - left / 15)).toFixed(1);
    $("sNext").textContent = left ? left + "s" : "now";
  }, 1000);
  var snapTried = false;
  // the agent's latest snapshot on the data branch: shown when the live scan is slow or fails, and
  // replaced by live prices as soon as they arrive (apply() hides the note)
  function loadSnap(onFail, note) {
    if (data || snapTried) return onFail && onFail();
    snapTried = true;
    var x = new XMLHttpRequest();
    x.open("GET", "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/scan.json?b=" + Math.floor(Date.now() / 60000));
    x.timeout = 10000;
    x.onload = function () {
      var j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
      if (data) return;
      if (x.status !== 200 || !j || !j.rows) return onFail && onFail();
      apply(j);
      var mins = Math.max(1, Math.round((Date.now() - new Date(j.at).getTime()) / 60000));
      $("err").textContent = note.replace("{m}", mins);
      $("err").style.display = "block";
    };
    x.onerror = x.ontimeout = function () { if (onFail) onFail(); };
    x.send();
  }
  function fail(msg) {
    if (!data && !snapTried) return loadSnap(function () { showErr(msg); }, "Live prices are slow right now, so this is the agent's latest snapshot from {m} min ago. Live prices come back on the next scan.");
    showErr(msg);
  }
  function showErr(msg) {
    if (data) return; // keep showing the last good numbers instead of an error
    $("err").textContent = "Prices could not be read: " + msg + ". Kestrel retries every 15 seconds.";
    $("err").style.display = "block";
  }

  $("q").addEventListener("input", function () { if (data) renderBoard(); });
  var tabs = document.querySelectorAll(".tabs button");
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener("click", function () {
      filter = this.getAttribute("data-f");
      for (var k = 0; k < tabs.length; k++) tabs[k].setAttribute("aria-pressed", tabs[k] === this ? "true" : "false");
      if (data) renderBoard();
    });
  }
  var rz;
  window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { if (data) { drawHorizon(); if (selected) showTip(selected); } }, 150); });
  var CMD_TEXT = $("cmd").textContent;
  (function () {
    var pre = $("cmd"), html = pre.innerHTML, done = false;
    if (reduceMotion || !window.IntersectionObserver) return;
    var lines = CMD_TEXT.split("\n");
    function type() {
      var out = [], li = 0, ci = 0;
      function frame() {
        if (li >= lines.length) { pre.innerHTML = html + '<span class="caret"></span>'; return; }
        var line = lines[li];
        ci += line.charAt(0) === "#" ? 3 : 1;
        if (ci >= line.length) { out.push(line); li++; ci = 0; }
        var cur = li < lines.length ? lines[li].slice(0, ci) : "";
        pre.innerHTML = out.concat([cur]).map(function (l) { return l.charAt(0) === "#" ? '<span class="c">' + esc(l) + "</span>" : esc(l); }).join("\n") + '<span class="caret"></span>';
        setTimeout(frame, line.length === 0 ? 120 : 24);
      }
      frame();
    }
    new IntersectionObserver(function (en, o) { if (en[0].isIntersecting && !done) { done = true; o.disconnect(); setTimeout(type, 300); } }, { threshold: 0.4 }).observe(pre);
  })();
  /* a soft light follows the pointer across cards */
  (function () {
    if (!window.matchMedia || !window.matchMedia("(hover: hover)").matches) return;
    var cards = document.querySelectorAll(".hz-card,.pstats div,.log-card,.steps-card,.token,.rows");
    for (var i = 0; i < cards.length; i++) {
      cards[i].className += " glow";
      cards[i].addEventListener("mousemove", function (e) {
        var b = this.getBoundingClientRect();
        this.style.setProperty("--mx", (e.clientX - b.left) + "px");
        this.style.setProperty("--my", (e.clientY - b.top) + "px");
      });
    }
  })();
  $("copy").onclick = function () {
    var btn = this, text = CMD_TEXT;
    function done(ok) { btn.textContent = ok ? "Commands copied" : "Select the text to copy"; setTimeout(function () { btn.textContent = "Copy commands"; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    else done(false);
  };
  /* ---------- 3D token globe (CSS transforms, no WebGL) ---------- */
  var globe = { items: [], key: "", ay: 0, ax: -0.38, vy: 0.0035, drag: null, visible: true, sel: null };
  function buildGlobe() {
    var pts = data.rows.filter(function (r) { return r.gap != null; })
      .sort(function (a, b) { return Math.abs(b.gap) - Math.abs(a.gap); }).slice(0, window.innerWidth < 600 ? 14 : 22);
    var key = pts.map(function (p) { return p.symbol; }).join(",");
    var box = $("globe");
    if (key !== globe.key) {
      globe.items.forEach(function (it) { box.removeChild(it.el); });
      globe.items = [];
      var n = pts.length, golden = Math.PI * (3 - Math.sqrt(5));
      pts.forEach(function (p, i) {
        var y = 1 - (i + 0.5) * (2 / n), rad = Math.sqrt(1 - y * y), th = golden * i;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "chip";
        b.setAttribute("data-sym", p.symbol);
        b.setAttribute("aria-label", p.symbol + " " + pct(p.gap));
        b.innerHTML = '<img src="' + logoUrl(p) + '" alt="" data-hide-on-error="1"><b>' + esc(p.symbol) + "</b>";
        box.appendChild(b);
        globe.items.push({ el: b, sym: p.symbol, x: Math.cos(th) * rad, y: y, z: Math.sin(th) * rad });
      });
      globe.key = key;
    }
    var bySym = {};
    pts.forEach(function (p) { bySym[p.symbol] = p; });
    globe.items.forEach(function (it) {
      var p = bySym[it.sym]; it.p = p;
      it.el.className = "chip " + clsOf(p.gap, p) + (globe.sel === it.sym ? " sel" : "");
    });
    if (globe.sel && bySym[globe.sel]) caption(bySym[globe.sel]);
  }
  function caption(p) {
    var c = $("globeCap");
    if (!p) { c.innerHTML = "Drag to spin. Tap a token for its gap."; return; }
    c.innerHTML = "<b>" + esc(p.symbol) + '</b> <span class="' + (p.gap < 0 ? "below" : "") + ' num">' + pct(p.gap) + '</span> <span class="num">ref ' + fmt(p.ref) + ", chain " + fmt(p.dex) + "</span>";
  }
  // size is read once and on resize, never inside the frame: reading it after the last frame's writes
  // forced a full layout on every frame
  var gW = 0, gH = 0;
  function sizeGlobe() { var b = $("globe"); gW = b.clientWidth; gH = b.clientHeight; }
  window.addEventListener("resize", sizeGlobe);
  function frameGlobe() {
    if (!gW) sizeGlobe();
    var W = gW, H = gH;
    var R = Math.min(W, H) * 0.4, P = W < 600 ? 700 : 900;
    if (!globe.drag) globe.ay += reduceMotion ? globe.vy * 0.45 : globe.vy;   // keep a gentle spin even with Reduce Motion on
    var cy = Math.cos(globe.ay), sy = Math.sin(globe.ay), cx = Math.cos(globe.ax), sx = Math.sin(globe.ax);
    for (var i = 0; i < globe.items.length; i++) {
      var it = globe.items[i];
      var x1 = it.x * cy + it.z * sy, z1 = -it.x * sy + it.z * cy;
      var y2 = it.y * cx - z1 * sx, z2 = it.y * sx + z1 * cx;
      var s = P / (P - z2 * R);
      var tx = (x1 * R * s).toFixed(1), ty = (y2 * R * s).toFixed(1);
      var depth = (z2 + 1) / 2;
      var tr = "translate3d(" + tx + "px," + ty + "px,0) scale(" + (0.55 + 0.6 * depth).toFixed(3) + ")";
      it.el.style.webkitTransform = tr; it.el.style.transform = tr;
      it.el.style.opacity = (0.25 + 0.75 * depth).toFixed(2);
      // stacking order and the label change rarely: touch them only when they do
      var z = Math.round(depth * 20);
      if (it.z0 !== z) { it.z0 = z; it.el.style.zIndex = z; }
      var lab = depth > 0.62 ? 1 : 0;
      if (it.l0 !== lab) { it.l0 = lab; it.el.firstChild.nextSibling.style.opacity = lab; }
    }
  }
  // 30 frames a second is plenty for a slow spin, and halves the work on phones
  var gLast = 0;
  function loopGlobe(ts) {
    if (globe.visible && !document.hidden && globe.items.length && (globe.drag || !ts || ts - gLast > 32)) { gLast = ts || 0; frameGlobe(); }
    if (window.requestAnimationFrame) window.requestAnimationFrame(loopGlobe);
  }
  function bindGlobe() {
    var box = $("globe"), lastX = 0, moved = 0;
    function start(x) { globe.drag = true; lastX = x; moved = 0; }
    function move(x) { if (!globe.drag) return; var dx = x - lastX; lastX = x; moved += Math.abs(dx); globe.ay += dx * 0.008; globe.vy = Math.max(-0.02, Math.min(0.02, dx * 0.0016)) || globe.vy; }
    function end() { globe.drag = null; if (Math.abs(globe.vy) < 0.0025) globe.vy = 0.0035 * (globe.vy < 0 ? -1 : 1); }
    box.addEventListener("touchstart", function (e) { start(e.touches[0].clientX); }, { passive: true });
    box.addEventListener("touchmove", function (e) { move(e.touches[0].clientX); }, { passive: true });
    box.addEventListener("touchend", end);
    box.addEventListener("mousedown", function (e) { start(e.clientX); });
    window.addEventListener("mousemove", function (e) { move(e.clientX); });
    window.addEventListener("mouseup", end);
    box.addEventListener("click", function (e) {
      if (moved > 6) return;
      var t = e.target.closest ? e.target.closest(".chip") : null;
      if (!t) return;
      var sym = t.getAttribute("data-sym");
      globe.sel = globe.sel === sym ? null : sym;
      var p = null;
      globe.items.forEach(function (it) { it.el.className = it.el.className.replace(/\s*sel/g, "") + (it.sym === globe.sel ? " sel" : ""); if (it.sym === globe.sel) p = it.p; });
      caption(p);
    });
    if (window.IntersectionObserver) new IntersectionObserver(function (en) { globe.visible = en[0].isIntersecting; }).observe(box);
    // start spinning once the page has painted, so the first view is not competing with it
    var go = function () { sizeGlobe(); loopGlobe(); };
    if (document.readyState === "complete") setTimeout(go, 300); else window.addEventListener("load", function () { setTimeout(go, 300); });
  }

  // the footer wordmark repaints for its shimmer, so it only shimmers while it is on screen
  (function () {
    var bm = document.querySelector(".bigmark");
    if (bm && window.IntersectionObserver) new IntersectionObserver(function (en) { bm.classList.toggle("on", en[0].isIntersecting); }).observe(bm);
  })();

  function applyThemeUi() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    $("theme").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    $("themeColor").setAttribute("content", dark ? "#0A0F0C" : "#F4EFE3");
  }
  $("theme").onclick = function () {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("kestrel-theme", next); } catch (e) {}
    applyThemeUi();
  };
  applyThemeUi();

  /* live $KESTREL numbers: market from DexScreener, supply and burns from the chain */
  function money(v) { if (v == null) return "-"; if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M"; if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K"; if (v >= 1) return "$" + v.toFixed(2); var s = v.toPrecision(3); if (v < 1e-4) { var z = -Math.floor(Math.log(v) / Math.LN10) - 1; return "$0.0(" + z + ")" + String(Math.round(v * Math.pow(10, z + 3))); } return "$" + s; }
  function big(v) { if (v == null) return "-"; if (v >= 1e9) return (v / 1e9).toFixed(2) + "B"; if (v >= 1e6) return (v / 1e6).toFixed(2) + "M"; if (v >= 1e3) return (v / 1e3).toFixed(1) + "K"; return String(Math.round(v)); }
  function loadTokenLive() {
    getJSON("/api/token", function (d) {
      if (!d || !d.contract) return;
      $("tStats").hidden = false;
      var m = d.market || {};
      $("tsPrice").textContent = money(m.priceUsd);
      var c = $("tsChange"); c.textContent = m.change24h == null ? "-" : (m.change24h > 0 ? "+" : "") + (m.change24h * 100).toFixed(1) + "%"; c.className = "num " + (m.change24h > 0 ? "up" : m.change24h < 0 ? "dn" : "");
      $("tsLiq").textContent = money(m.liquidityUsd);
      $("tsBurn").textContent = d.burned == null ? "-" : big(d.burned) + (d.burnedShare != null ? " · " + (d.burnedShare * 100).toFixed(2) + "%" : "");
      if (d.burns && d.burns.length) {
        var b = d.burns[d.burns.length - 1];
        $("tBurnTx").innerHTML = "Last burn: " + esc(Math.round(b.amount).toLocaleString("en-US")) + " $KESTREL to the dead address, " + when(b.at) + '<a href="https://robinhoodchain.blockscout.com/tx/' + esc(b.tx) + '" target="_blank" rel="noopener">tx ' + esc(b.tx.slice(0, 10)) + "</a>";
        $("tBurn").hidden = false;
      }
    });
  }
  function loadToken() {
    var x = new XMLHttpRequest();
    x.open("GET", "/token.json?t=" + Date.now());
    x.onload = function () {
      var t; try { t = JSON.parse(x.responseText); } catch (e) { return; }
      if (t.symbol) $("tokenTitle").textContent = "$" + t.symbol;
      if (t.status) $("tokenStatus").textContent = t.status;
      function on(id, url) { var a = $(id); if (url) { a.href = url; a.className = a.className.replace(/\s*off/g, ""); } }
      on("tbBuy", t.pons); on("tbChart", t.dexscreener); on("tbX", t.x);
      $("tokenSoon").hidden = !!t.contract;
      if (!t.pons && !t.dexscreener && !t.x) $("tokenBtns").hidden = true;
      if (t.contract) {
        $("tokenCaBox").className = "ca";
        $("tokenCa").textContent = t.contract;
        var b = $("tokenCopy"); b.hidden = false;
        b.onclick = function () {
          function done(ok) { b.textContent = ok ? "Copied" : "Select to copy"; setTimeout(function () { b.textContent = "Copy"; }, 1800); }
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.contract).then(function () { done(true); }, function () { done(false); });
          else done(false);
        };
      }
    };
    x.send();
  }
  function ago(iso) {
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    return m < 1 ? "just now" : m < 60 ? m + " min ago" : Math.round(m / 60) + " h ago";
  }
  function loadPaper() {
    var base = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust = "?t=" + Math.floor(Date.now() / 120000);
    var a = new XMLHttpRequest();
    a.open("GET", base + "state.json" + bust);
    a.onload = function () {
      var st; try { st = JSON.parse(a.responseText); } catch (e) { return; }
      $("pRuns").textContent = st.runs || 0;
      $("pLast").textContent = st.lastRun ? ago(st.lastRun) : "-";
      $("pOpen").textContent = st.positions ? Object.keys(st.positions).length : 0;
      var p = st.realizedUsdg || 0;
      $("pPnl").textContent = (p > 0 ? "+" : "") + p.toFixed(2);
    };
    a.send();
    var b = new XMLHttpRequest();
    b.open("GET", base + "dives.jsonl" + bust);
    b.onload = function () {
      var lines = String(b.responseText || "").split("\n").filter(Boolean).slice(-12).reverse();
      var ev = [];
      lines.forEach(function (l) { try { ev.push(JSON.parse(l)); } catch (e) {} });
      if (!ev.length) { $("pLog").innerHTML = '<li class="note">No entries yet. The agent only opens a paper position when a token in a deep enough pool sits 2% or more below its market price.</li>'; return; }
      $("pLog").innerHTML = ev.map(function (e) {
        var d = new Date(e.t), when = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
        var kind = e.type === "dive" ? "Entry" : e.type === "climb" ? "Exit" : "Error";
        return '<li><time class="num" datetime="' + esc(e.t) + '">' + when + "</time><span><b>" + kind + " " + esc(e.symbol || "") + '</b> <span class="muted">' + esc(e.note || "") + "</span></span><span></span></li>";
      }).join("");
    };
    b.send();
  }
  loadPaper();
  setInterval(loadPaper, 120000);
  /* live run: shown only once live.json names a wallet */
  function loadLive() {
    getJSON("/live.json?t=" + Math.floor(Date.now() / 60000), function (cfg) {
      if (!cfg || !/^0x[0-9a-fA-F]{40}$/.test(cfg.address || "")) return;
      var addr = cfg.address, sec = $("live");
      sec.hidden = false;
      if (sec.className.indexOf(" in") < 0) sec.className += " in";
      var a = $("lAddr"); a.textContent = addr; a.href = "https://robinhoodchain.blockscout.com/address/" + addr;
      $("lCopy").onclick = function () { var b = this; if (navigator.clipboard) navigator.clipboard.writeText(addr).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); }); };
      getJSON("/api/wallet", function (w) {
        if (!w || w.usdg == null) return;
        $("lUsdg").textContent = w.usdg.toFixed(2);
        $("lEth").textContent = w.eth < 0.0001 ? w.eth.toExponential(1) : w.eth.toFixed(4);
      });
      var base = "https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust = "?t=" + Math.floor(Date.now() / 120000);
      getJSON(base + "live-state.json" + bust, function (st) {
        if (!st) return;
        $("lOpen").textContent = st.positions ? Object.keys(st.positions).length : 0;
        var p = st.realizedUsdg || 0; $("lPnl").textContent = (p > 0 ? "+" : "") + p.toFixed(2);
      });
      var x = new XMLHttpRequest();
      x.open("GET", base + "live-trades.jsonl" + bust);
      function swapCount(n) {
        var t = n === 0 ? "No on-chain swap yet: it waits for a discount that passes every guard." : n + " on-chain swap" + (n === 1 ? "" : "s") + " so far, each linked below.";
        $("lSwaps").textContent = t;
        $("heroSwaps").textContent = n === 0 ? "On-chain swaps so far: none yet." : "On-chain swaps so far: " + n + ".";
        $("vSwaps").textContent = n === 0 ? "No swap yet; any it makes shows up on the explorer." : n + " swap" + (n === 1 ? "" : "s") + " so far, all on the explorer.";
      }
      x.onerror = function () { };
      x.onload = function () {
        var all = [], ev = [];
        if (x.status === 200) String(x.responseText || "").split("\n").filter(Boolean).forEach(function (l) { try { all.push(JSON.parse(l)); } catch (e) {} });
        var swaps = all.filter(function (e) { return (e.type === "dive" || e.type === "climb") && e.tx; });
        swapCount(swaps.length);
        if (swaps.length) {
          var last = swaps[swaps.length - 1], hrs = (Date.now() - new Date(last.t).getTime()) / 3600e3;
          var label = swaps.length === 1 ? "First live trade" : "Latest live trade";
          var ago = hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + " min ago" : hrs < 48 ? Math.round(hrs) + " h ago" : Math.round(hrs / 24) + " days ago";
          $("tradeBannerText").textContent = label + ": " + (last.type === "dive" ? "bought" : "sold") + " $" + (last.symbol || "") + ", " + ago + ". Open the transaction";
          var tb = $("tradeBanner"); tb.href = "https://robinhoodchain.blockscout.com/tx/" + last.tx; tb.target = "_blank"; tb.rel = "noopener"; tb.hidden = false;
        }
        ev = all.slice(-20).reverse();
        if (!ev.length) return;
        $("lLog").innerHTML = ev.map(function (e) {
          var kind = e.type === "dive" ? "Buy" : e.type === "climb" ? "Sell" : e.type === "halt" ? "Paused" : "Error";
          var tx = e.tx ? '<a class="tx" href="https://robinhoodchain.blockscout.com/tx/' + esc(e.tx) + '" target="_blank" rel="noopener">tx ' + esc(String(e.tx).slice(0, 10)) + "</a>" : "";
          return '<li><time class="num" datetime="' + esc(e.t) + '">' + when(e.t) + "</time><span><b>" + kind + " " + esc(e.symbol || "") + '</b> <span class="muted">' + esc(e.note || "") + "</span>" + tx + "</span><span></span></li>";
        }).join("");
      };
      x.send();
    });
  }
  function getJSON(url, cb) {
    var x = new XMLHttpRequest();
    x.open("GET", url);
    x.onload = function () { var j = null; if (x.status === 200) { try { j = JSON.parse(x.responseText); } catch (e) {} } cb(j); };
    x.onerror = function () { cb(null); };
    x.send();
  }
  loadLive();
  setInterval(loadLive, 120000);

  loadToken();
  loadTokenLive();
  setInterval(loadTokenLive, 60000);
  // the 48-hour history (sparklines, gap log) is a large file: fetch it after the first view has painted
  (function () {
    var go = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(loadHistory, { timeout: 2500 }); };
    if (document.readyState === "complete") setTimeout(go, 800); else window.addEventListener("load", function () { setTimeout(go, 800); });
  })();
  setInterval(loadHistory, 300000);

  bindGlobe();
  bindTips();
  tick();
  setInterval(tick, 15000);
})();
