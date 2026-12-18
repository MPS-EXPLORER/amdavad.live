// Preview-only: ad strip v2, in the title screen's own look (pills, saffron mono label, saffron glow button).
(() => {
  document.getElementById('adStrip')?.remove(); document.getElementById('adStripCss')?.remove();
  const css = document.createElement('style'); css.id = 'adStripCss';
  css.textContent = `
  #adStrip{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:45;
    display:flex;align-items:center;gap:12px;height:50px;width:min(620px,calc(100vw - 420px));padding:0 7px 0 8px;box-sizing:border-box;
    background:rgba(11,13,17,.78);backdrop-filter:blur(12px) saturate(1.3);-webkit-backdrop-filter:blur(12px) saturate(1.3);
    border:1px solid rgba(255,244,228,.2);border-radius:999px;color:#f6efe3;text-decoration:none;cursor:pointer;
    font-family:'Bricolage Grotesque','Segoe UI',system-ui,sans-serif}
  #adBand{display:none}
  #adStrip .adLogo{flex:none;width:34px;height:34px;border-radius:50%;background:#f6efe3;color:#14110c;display:grid;place-items:center;font-weight:800;font-size:13px;letter-spacing:-.02em}
  #adStrip .adText{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px;white-space:nowrap;overflow:hidden}
  #adStrip .adTag{font:600 9px/1 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.16em;color:#ff9f1c;text-transform:uppercase}
  #adStrip .adRow{display:flex;align-items:baseline;gap:8px;min-width:0}
  #adStrip .adName{flex:none;font-weight:800;font-size:15.5px;line-height:1.1;letter-spacing:-.01em}
  #adStrip .adLine{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:13.5px;line-height:1.1;color:rgba(246,239,227,.74)}
  #adStrip .adGo{flex:none;display:flex;align-items:center;gap:5px;height:36px;padding:0 16px;border-radius:999px;background:#ff9f1c;color:#1b1205;
    font-weight:800;font-size:14px;letter-spacing:-.01em;box-shadow:0 6px 22px rgba(255,159,28,.35)}
  #adStrip .adGo svg{width:12px;height:12px}
  /* title screen: bottom right, clear of the menu column on the left */
  #adStrip.onTitle{left:auto;right:calc(28px + env(safe-area-inset-right,0px));transform:none;bottom:calc(24px + env(safe-area-inset-bottom,0px));width:min(520px,calc(100vw - 56px))}
  /* desktop play: the vehicle bar and messages move up to make room */
  body:not(.touch) #modes{bottom:calc(76px + env(safe-area-inset-bottom,0px))!important}
  body:not(.touch) #toast{bottom:calc(142px + env(safe-area-inset-bottom,0px))!important}
  body:not(.touch) #prompt{bottom:calc(190px + env(safe-area-inset-bottom,0px))!important}
  /* phone, landscape: slimmer, between the stick and the buttons */
  body.touch #adStrip{bottom:calc(8px + env(safe-area-inset-bottom,0px));height:38px;width:min(400px,calc(100vw - 316px));gap:8px;padding:0 5px 0 5px}
  body.touch #adStrip .adLogo{width:28px;height:28px;font-size:11px}
  body.touch #adStrip .adText{gap:2px}
  body.touch #adStrip .adTag{font-size:7.5px}
  body.touch #adStrip .adName{font-size:13px}
  body.touch #adStrip .adLine{font-size:12px}
  body.touch #adStrip .adGo{height:28px;width:28px;padding:0;justify-content:center;box-shadow:0 4px 14px rgba(255,159,28,.3)}
  body.touch #adStrip .adGo span{display:none}
  body.touch #adStrip.onTitle{right:calc(10px + env(safe-area-inset-right,0px));bottom:calc(8px + env(safe-area-inset-bottom,0px));width:min(330px,calc(100vw - 20px))}
  /* phone, portrait: full width along the bottom edge; the controls move up above it */
  @media (orientation:portrait){
    body.touch #adStrip{width:calc(100vw - 20px);height:44px;gap:10px;padding:0 6px}
    body.touch #adStrip .adLogo{width:32px;height:32px;font-size:12px}
    body.touch #adStrip .adTag{font-size:8px}
    body.touch #adStrip .adName{font-size:14px}
    body.touch #adStrip .adLine{font-size:12.5px}
    body.touch #adStrip .adGo{width:auto;height:32px;padding:0 13px;font-size:13px}
    body.touch #adStrip .adGo span{display:inline}
    body.touch #adStrip.onTitle{left:10px;right:10px;width:auto}
    /* portrait title scrolls, so the strip gets a dark band behind it and the page gets room to scroll clear */
    body.touch #adBand{display:block;position:fixed;left:0;right:0;bottom:0;height:calc(84px + env(safe-area-inset-bottom,0px));z-index:44;pointer-events:none;background:linear-gradient(rgba(7,8,10,0),#07080a 52%)}
    body.touch #title{padding-bottom:96px!important}
    body.touch.adOnTitle a[href="/privacy.html"]{display:none}
    body.touch #joy,body.touch #tbtns,body.touch #tMenu,body.touch #speedo{translate:0 -52px}
    body.touch a[href="/privacy.html"]{translate:0 -50px}
  }`;
  document.head.appendChild(css);
  const a = document.createElement('a'); a.id = 'adStrip';
  a.innerHTML = `<span class="adLogo">YB</span>
    <span class="adText"><span class="adTag">Sponsored</span><span class="adRow"><span class="adName">Your Brand</span><span class="adLine">Your short message goes here</span></span></span>
    <span class="adGo"><span>Visit</span><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2l4 4-4 4"/></svg></span>`;
  const t = document.getElementById('title'), tc = t && getComputedStyle(t);
  document.getElementById('adBand')?.remove(); document.body.classList.remove('adOnTitle');
  if (t && tc.display !== 'none' && tc.visibility !== 'hidden' && +tc.opacity > 0.5 && t.getBoundingClientRect().height > 50) { a.classList.add('onTitle'); document.body.classList.add('adOnTitle'); const b = document.createElement('div'); b.id = 'adBand'; document.body.appendChild(b); }
  document.body.appendChild(a);
  const r = a.getBoundingClientRect();
  return a.className+' '+JSON.stringify([Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
})()
