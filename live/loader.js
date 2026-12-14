/* Live visitor tracker: loads for every visitor, no prompt. Also adds a small Privacy link.
   Not on a local test server (localhost, 127.0.0.1, a file): it has no PHP for event.php, so every
   heartbeat (one each 5 s) failed there with a console error, and test runs are not visits anyway. */
(function(){
  var h=location.hostname,local=location.protocol==="file:"||h==="localhost"||h==="127.0.0.1"||h==="[::1]"||h==="::1"||/\.localhost$/.test(h);
  if(!local){var s=document.createElement("script");s.src="/live/tracker.js";s.dataset.consent="granted";document.head.appendChild(s)}
  var a=document.createElement("a");a.href="/privacy.html";a.textContent="Privacy";
  a.style.cssText="position:fixed;left:8px;bottom:6px;z-index:99998;font:11px system-ui,sans-serif;color:#fff;opacity:.55;text-decoration:none";
  document.body.appendChild(a);
})();
