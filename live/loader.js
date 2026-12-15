/* Live visitor tracker: loads for every visitor, no prompt. Also adds a small Privacy link.
   Not on a local test server (localhost, 127.0.0.1, a file): it has no PHP for event.php, so every
   heartbeat (one each 5 s) failed there with a console error, and test runs are not visits anyway. */
(function(){
  var h=location.hostname,local=location.protocol==="file:"||h==="localhost"||h==="127.0.0.1"||h==="[::1]"||h==="::1"||/\.localhost$/.test(h);
  if(!local){var s=document.createElement("script");s.src="/live/tracker.js";s.dataset.consent="granted";document.head.appendChild(s)}
  var a=document.createElement("a");a.href="/privacy.html";a.textContent="Privacy";
  a.style.cssText="position:fixed;left:8px;bottom:6px;z-index:99998;font:11px system-ui,sans-serif;color:#fff;opacity:.55;text-decoration:none";
  document.body.appendChild(a);
  /* how many are playing now (real count from count.php); stays hidden if the server does not answer */
  var st=document.createElement("style");
  st.textContent="#liveN{position:absolute;right:0;top:100%;margin-top:6px;font:600 11px/16px system-ui,sans-serif;letter-spacing:0;color:#fff;background:rgba(8,10,14,.6);padding:3px 9px;border-radius:12px;pointer-events:none;white-space:pre;text-align:right}#liveN:not([hidden])~#cashFx{margin-top:52px}body.homeOn #liveN{display:none}#home .hm-tag{white-space:pre}";
  var n=document.createElement("div");n.id="liveN";n.hidden=true;
  /* top right, inside the money box so it follows that box on every screen size */
  var cash=document.getElementById("cash");document.head.appendChild(st);
  if(cash)cash.insertBefore(n,document.getElementById("cashFx"));else document.body.appendChild(n);
  /* PLAYED is the owner's figure for visits from before the tracker existed; only the second line is live */
  var PLAYED="500+ have played";
  function show(c){var live=c>0?"● "+c+" playing now":"";n.hidden=false;n.textContent=PLAYED+(live&&"\n"+live);
    document.documentElement.style.setProperty("--live",'"'+PLAYED+(live&&"\\A "+live)+'"')}   /* the home screen shows it where the date was */
  function count(){if(document.hidden)return;
    fetch("/live/count.php",{cache:"no-store"}).then(function(r){return r.json()}).then(function(d){show(d.n)}).catch(function(){show(0)})}
  show(0);
  setTimeout(count,3000);setInterval(count,20000);   /* first ask after this visitor's own first heartbeat */
})();
