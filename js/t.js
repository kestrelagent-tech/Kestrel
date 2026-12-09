(function(){
  var SYM=document.body.getAttribute("data-sym"), RAW="https://raw.githubusercontent.com/kestrelagent-tech/Kestrel/data/", bust="?t="+Math.floor(Date.now()/120000);
  function $(id){return document.getElementById(id)}
  function get(n,cb,text){var x=new XMLHttpRequest();x.open("GET",RAW+n+bust);x.onload=function(){if(x.status!==200)return cb(null);if(text)return cb(x.responseText);try{cb(JSON.parse(x.responseText))}catch(e){cb(null)}};x.onerror=function(){cb(null)};x.send()}
  function lines(t){return String(t||"").split("\n").filter(Boolean).map(function(l){try{return JSON.parse(l)}catch(e){return null}}).filter(Boolean)}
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
