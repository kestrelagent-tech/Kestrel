(function () {
  function full(v) { return v == null ? "-" : Math.round(v).toLocaleString("en-US"); }
  var x = new XMLHttpRequest();
  x.open("GET", "/api/token");
  x.onload = function () {
    var d; try { d = JSON.parse(x.responseText); } catch (e) { return; }
    if (!d || !d.contract) return;
    document.getElementById("kSupply").textContent = full(d.supply) + " $KESTREL, fixed";
    document.getElementById("kBurned").textContent = full(d.burned) + " $KESTREL (" + (d.burnedShare * 100).toFixed(2) + "% of supply)";
    var team = (d.wallets || []).filter(function (w) { return w.role === "Team wallet"; })[0];
    if (team) document.getElementById("kTeam").textContent = full(team.kestrel) + " $KESTREL (" + (team.share * 100).toFixed(2) + "% of supply)";
  };
  x.send();
})();
