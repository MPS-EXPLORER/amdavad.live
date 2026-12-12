/* Live visitor tracker: loads for every visitor, no prompt. Also adds a small Privacy link. */
(function(){
  var s=document.createElement("script");s.src="/live/tracker.js";s.dataset.consent="granted";document.head.appendChild(s);
  var a=document.createElement("a");a.href="/privacy.html";a.textContent="Privacy";
  a.style.cssText="position:fixed;left:8px;bottom:6px;z-index:99998;font:11px system-ui,sans-serif;color:#fff;opacity:.55;text-decoration:none";
  document.body.appendChild(a);
})();
