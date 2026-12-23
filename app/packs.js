// ================= APP BUILD: OPTIONAL DOWNLOADS (put into index.html by max.mjs; the list is made by packs.mjs) =================
// Files are kept in the app's own cache under their hash, and fetch() hands them out under their normal names, so the game loads them
// as if they had come with the app. PK_HAVE (localStorage) is the same list without waiting, for the garage and the story.
const PACKS=/*PACKS*/[],PK_SITE='https://amdavad.life/',PK_GIT='https://raw.githubusercontent.com/MPS-EXPLORER/amdavad.live/android-app-mehul/app/';   // shortcut: files from the app branch on GitHub until /packs is on the site
const pkKey=f=>'/packs/'+f.sha.slice(0,16)+f.path.slice(f.path.lastIndexOf('.'));
let PK_HAVE=[];try{PK_HAVE=JSON.parse(localStorage.getItem('packs'))||[]}catch(e){}
const pkSave=()=>{try{localStorage.setItem('packs',JSON.stringify(PK_HAVE))}catch(e){}};
const packOn=id=>{const p=PACKS.find(q=>q.id===id);return !!p&&(!p.need||packOn(p.need))&&p.files.every(f=>PK_HAVE.includes(pkKey(f)))};
const PK_ON=PACKS.filter(p=>packOn(p.id)).map(p=>p.id);   /* what this run of the game was started with: a new download counts after the restart */
const pkLevel=()=>Math.max(1,...PACKS.filter(p=>PK_ON.includes(p.id)).map(p=>p.lv||1)),pkNext=()=>PACKS.find(p=>p.lv&&!PK_ON.includes(p.id));
{const by=new Map();for(const p of PACKS)for(const f of p.files)by.set(new URL(f.path,location.href).href,[p.id,pkKey(f)]);const net=window.fetch.bind(window);
  window.fetch=(u,o)=>{const q=by.get(new URL(u&&u.url||u,location.href).href);if(!q)return net(u,o);
    return (PK_ON.includes(q[0])?caches.open('packs').then(c=>c.match(q[1])):Promise.resolve()).then(r=>r||new Response('',{status:404}))};
  // Android may clear the cache, and an update may bring a newer file: forget what is not there any more, and start again without it
  if(window.caches)caches.open('packs').then(async c=>{const want=new Set([...by.values()].map(v=>v[1])),there=new Set();
    for(const r of await c.keys()){const k=new URL(r.url).pathname;if(want.has(k))there.add(k);else c.delete(r)}
    const ok=PK_HAVE.filter(k=>there.has(k));if(ok.length!==PK_HAVE.length){const lost=PK_HAVE.some(k=>want.has(k)&&!there.has(k));PK_HAVE=ok;pkSave();if(lost)location.reload()}}).catch(()=>{})}
// one file: through Android itself (the website does not allow other origins), checked against its hash before it is kept
async function pkGet(f){let err;for(const url of [PK_SITE+pkKey(f).slice(1),PK_GIT+pkKey(f).slice(1),PK_SITE+f.path])try{let b;const C=window.Capacitor;
    if(C&&C.isNativePlatform&&C.isNativePlatform()){const r=await C.nativePromise('CapacitorHttp','get',{url,responseType:'blob',connectTimeout:15000,readTimeout:60000});if(r.status!==200)throw new Error('HTTP '+r.status);
      b=typeof r.data==='string'?Uint8Array.from(atob(r.data.replace(/\s/g,'')),c=>c.charCodeAt(0)):r.data}
    else{const r=await fetch(url);if(!r.ok)throw new Error('HTTP '+r.status);b=new Uint8Array(await r.arrayBuffer())}
    if(f.path.endsWith('.json'))b=new TextEncoder().encode(JSON.stringify(b instanceof Uint8Array?JSON.parse(new TextDecoder().decode(b)):b));
    const h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');if(h!==f.sha)throw new Error('wrong file');
    await (await caches.open('packs')).put(pkKey(f),new Response(b));return}catch(e){err=e}
  throw err}
const PK={busy:null,done:0,err:{},fresh:false};
async function pkDownload(p){if(PK.busy)return;PK.busy=p.id;PK.done=0;delete PK.err[p.id];pkDraw();
  try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
    for(const f of p.files){if(!PK_HAVE.includes(pkKey(f))){await pkGet(f);PK_HAVE.push(pkKey(f));pkSave()}PK.done+=f.size;pkDraw()}PK.fresh=true}
  catch(e){console.warn('download',p.id,e);PK.err[p.id]=/wrong file|HTTP/.test(e.message)?'Not available yet. Please update the app or try again later.':navigator.onLine===false?'No internet. What came so far is kept; try again when you are online.':'The download stopped. What came so far is kept; try again.'}
  PK.busy=null;pkDraw()}
function pkDraw(){const L=document.getElementById('pkList');if(!L)return;L.textContent='';const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e};
  for(const p of PACKS){const d=el('div','pkCard'),tot=p.files.reduce((n,f)=>n+f.size,0),on=packOn(p.id),busy=PK.busy===p.id,b=el('button');
    d.append(el('b','',p.name),el('small','',p.sub));
    if(busy){const bar=el('div','pkBar'),i=el('i');i.style.width=PK.done/tot*100+'%';bar.append(i);d.append(bar)}
    if(PK.err[p.id]){const e=el('small','pkErr',PK.err[p.id]);e.setAttribute('role','status');d.append(e)}
    const need=p.need&&!packOn(p.need)&&PACKS.find(q=>q.id===p.need);
    b.textContent=on?(PK_ON.includes(p.id)?'✓ Installed':'✓ Ready after restart'):busy?'Downloading '+(PK.done/1e6).toFixed(1)+' of '+(tot/1e6).toFixed(1)+' MB':need?'Needs “'+need.name+'” first':(PK.err[p.id]?'Try again · ':'Download · ')+(tot/1e6).toFixed(1)+' MB';
    b.disabled=on||!!PK.busy||!!need;b.onclick=()=>pkDownload(p);d.append(b);L.append(d)}
  document.getElementById('pkGo').hidden=!PK.fresh||!!PK.busy}
function pkOpen(){if(!document.getElementById('packs')){const d=document.createElement('div');d.id='packs';d.className='panel';d.setAttribute('role','dialog');d.setAttribute('aria-label','Downloads');
    d.innerHTML='<div class="pHead">Downloads <button id="pkX" aria-label="Close">✕</button></div><p>New areas, missions and cars. Each one is downloaded once and then works without internet.</p><div id="pkList"></div><button id="pkGo" class="pri" hidden>Restart the game to use it</button>';
    $('#hud').append(d);$('#pkX').onclick=()=>{d.hidden=true};$('#pkGo').onclick=()=>{stSave();location.reload()}}
  if(!G.paused)pausePanel(true);$('#packs').hidden=false;pkDraw()}
