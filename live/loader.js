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
  st.textContent="#liveN{position:absolute;right:0;top:100%;margin-top:6px;font:600 11px/18px system-ui,sans-serif;letter-spacing:0;color:#fff;background:rgba(8,10,14,.6);padding:2px 8px;border-radius:999px;pointer-events:none;white-space:nowrap}#liveN:before{content:'';display:inline-block;width:6px;height:6px;margin-right:5px;border-radius:50%;background:#3ddc84}#liveN[hidden]{display:none}#liveN:not([hidden])~#cashFx{margin-top:32px}body.homeOn #liveN{display:none}";
  var n=document.createElement("div");n.id="liveN";n.hidden=true;
  /* top right, inside the money box so it follows that box on every screen size */
  var cash=document.getElementById("cash");document.head.appendChild(st);
  if(cash)cash.insertBefore(n,document.getElementById("cashFx"));else document.body.appendChild(n);
  function count(){if(document.hidden)return;
    fetch("/live/count.php",{cache:"no-store"}).then(function(r){return r.json()}).then(function(d){
      n.hidden=!(d.n>0);n.textContent=d.n+" playing now";
      document.documentElement.style.setProperty("--live",d.n>0?'"●  '+n.textContent+'"':'""')   /* the home screen shows it where the date was */}).catch(function(){n.hidden=true})}
  setTimeout(count,3000);setInterval(count,20000);   /* first ask after this visitor's own first heartbeat */
})();
