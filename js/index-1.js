  (function () {
    var t = null;
    try { t = localStorage.getItem("kestrel-theme"); } catch (e) {}
    if (t !== "dark" && t !== "light") t = (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.className += " js";
    try { if (localStorage.getItem("kestrel-nav") === "closed") document.documentElement.className += " nav-collapsed"; } catch (e) {}
  })();
