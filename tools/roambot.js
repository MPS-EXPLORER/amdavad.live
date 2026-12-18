// Roam bot: drives the game in a headless browser, visits roundabouts, signal junctions and named places, checks each spot for
// known kinds of bug, takes a photo of each, and writes a report.
//
//   node tools/roambot.js                      serve this folder on port 8770 and test it
//   node tools/roambot.js --url http://localhost:8765/   test a server that is already running
//   options: --out <folder> (default tools/roambot-out)  --rab <n> roundabouts (12)  --sig <n> signals (10)  --places <n> (8)
//            --roads <n> random city streets (10)  --metro <n> metro stations (3)  --edge <path to msedge/chrome>
//
// Needs Node 22+ (global fetch and WebSocket) and Edge or Chrome. Without Node, VS Code's own runtime works:
//   ELECTRON_RUN_AS_NODE=1 "%LOCALAPPDATA%/Programs/Microsoft VS Code/Code.exe" tools/roambot.js
//
// What it checks:
//   whole map: signal poles or petrol pumps standing on a carriageway, two signals on one spot, roundabouts no road runs into
//   each spot: script errors, player under or above the ground or stuck in a wall, vehicles stuck or driving through each
//              other, walkers out in the middle of a main road, flicker (two surfaces at one depth: share of the screen,
//              a picture with them in red, and which meshes they are)
//   metro stations: 15 game minutes of trains and station crowd run fast, then: people walking in from the street, waiting on the
//              platform, getting on and off each train that stopped, leaving; nobody off the platform, under the ground or in a wall;
//              a photo from the street and one from the platform
const fs = require('fs'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d };
const REPO = path.resolve(__dirname, '..'), OUT = path.resolve(opt('out', path.join(__dirname, 'roambot-out')));
const N_MET = +opt('metro', 3), N_RAB = +opt('rab', 12), N_SIG = +opt('sig', 10), N_PL = +opt('places', 8), N_ROAD = +opt('roads', 10);
const EDGE = opt('edge', ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p)));
fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) if (/\.(jpg|png|md|json)$/.test(f)) fs.unlinkSync(path.join(OUT, f));
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (...a) => console.log(...a);

let srv = null, URL = opt('url', null);
if (!URL) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
  srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(REPO, p);
    if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(r) }).listen(8770);
  URL = 'http://localhost:8770/';
}

// Runs inside the page. Road segments of the whole map in a 50 m grid, then the checks.
const PAGE = String.raw`window.__bot=(()=>{const S=SG,G=50,grid=new Map(),key=(x,z)=>Math.floor(x/G)*100003+Math.floor(z/G);
  const add=(pts,w,tag)=>{for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],sg=[a[0],a[1],b[0],b[1],w,tag];
    for(let gx=Math.floor((Math.min(a[0],b[0])-w)/G);gx<=Math.floor((Math.max(a[0],b[0])+w)/G);gx++)for(let gz=Math.floor((Math.min(a[1],b[1])-w)/G);gz<=Math.floor((Math.max(a[1],b[1])+w)/G);gz++){const k=gx*100003+gz;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(sg)}}};
  const rab=new Set(S.RAB.skipR);
  if(S.MAPR)for(const r of S.MAPR.roads){if(rab.has(r))continue;const p=[];for(let k=2;k<r.length;k+=2)p.push([r[k],r[k+1]]);add(p,r[0],'region '+r[1])}
  if(S.CITYD)S.CITYD.r.forEach((r,ci)=>{if(S.RAB.skipC.has(ci))return;add(S.cityPts(r),S.CITYD.w&&S.CITYD.w[ci]?S.CITYD.w[ci]/10:S.CITY_RW[r[0]],'city '+r[0])});
  const onRoad=(x,z,m)=>{let best=null;for(const g of grid.get(key(x,z))||[]){const dx=g[2]-g[0],dz=g[3]-g[1],L2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-g[0])*dx+(z-g[1])*dz)/L2)),d=Math.hypot(g[0]+dx*t-x,g[1]+dz*t-z);
    if(d<g[4]/2-m&&(!best||d<best.d))best={d,w:g[4],tag:g[5]}}return best};
  const r1=v=>Math.round(v*10)/10;
  // Flicker: the same view drawn twice, only the camera's near plane changed. Nothing moves on screen, but every depth value shifts, so
  // a pixel that changes is two surfaces at one depth taking turns (what flickers as you drive). Returns the share of the screen and a
  // picture with those pixels in red.
  const zf=(img)=>{const T=THREE,r=S.renderer,c=S.camera,sc=S.scene,w=640,h=360,rt=new T.WebGLRenderTarget(w,h),A=new Uint8Array(w*h*4),B=new Uint8Array(w*h*4),n0=c.near;
    const draw=buf=>{c.updateProjectionMatrix();r.setRenderTarget(rt);r.render(sc,c);r.readRenderTargetPixels(rt,0,0,w,h,buf);r.setRenderTarget(null)};
    c.updateMatrixWorld();draw(A);c.near=n0*1.04;draw(B);c.near=n0;c.updateProjectionMatrix();rt.dispose();let n=0;const cv=img&&document.createElement('canvas'),g=cv&&(cv.width=w,cv.height=h,cv.getContext('2d')),im=g&&g.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=((h-1-y)*w+x)*4,o=(y*w+x)*4,hit=Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2])>45;if(hit)n++;
      if(im){im.data[o]=hit?255:A[i]*.7;im.data[o+1]=hit?0:A[i+1]*.7;im.data[o+2]=hit?0:A[i+2]*.7;im.data[o+3]=255}}
    if(g)g.putImageData(im,0,0);return {n,pct:+(100*n/(w*h)).toFixed(2),img:cv?cv.toDataURL('image/jpeg',.8):null}};
  const who=()=>{const T=THREE,P=S.P,base=zf().n,out=[];if(!base)return out;const me=new T.Vector3(P.x,P.y,P.z),c=[];S.scene.traverse(o=>{if(!o.isMesh||!o.visible||o.isSkinnedMesh)return;const g=o.geometry;if(!g.boundingSphere)g.computeBoundingSphere();const b=g.boundingSphere.clone().applyMatrix4(o.matrixWorld);if(b.center.distanceTo(me)<b.radius+80)c.push(o)});
    for(const o of c.slice(0,400)){o.visible=false;const n=zf().n;o.visible=true;if(base-n>base*.06){const m=[].concat(o.material)[0],bb=new T.Box3().setFromObject(o);out.push({share:Math.round(100*(base-n)/base)+'%',name:o.name||o.parent&&o.parent.name||'',y:[+bb.min.y.toFixed(3),+bb.max.y.toFixed(3)],bias:m.polygonOffset?[m.polygonOffsetFactor,m.polygonOffsetUnits]:0,tex:m.map&&m.map.image&&(m.map.image.src?m.map.image.src.split('/').pop():'canvas'),colour:m.color&&'#'+m.color.getHexString()})}}
    return out.sort((a,b)=>parseInt(b.share)-parseInt(a.share)).slice(0,5)};
  // a picture from any point (the game's own camera is left alone)
  const view=(x,y,z,lx,ly,lz)=>{const T=THREE,r=S.renderer,c=S.camera.clone(),w=960,h=540,rt=new T.WebGLRenderTarget(w,h),A=new Uint8Array(w*h*4);c.aspect=w/h;c.position.set(x,y,z);c.lookAt(lx,ly,lz);c.updateProjectionMatrix();c.updateMatrixWorld();
    r.setRenderTarget(rt);r.render(S.scene,c);r.readRenderTargetPixels(rt,0,0,w,h,A);r.setRenderTarget(null);rt.dispose();const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d'),im=g.createImageData(w,h);
    for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){const i=((h-1-yy)*w+xx)*4,o=(yy*w+xx)*4;for(let k=0;k<3;k++)im.data[o+k]=Math.min(255,Math.pow(A[i+k]/255,1/2.2)*255);im.data[o+3]=255}g.putImageData(im,0,0);return cv.toDataURL('image/jpeg',.8)};
  // a metro station: run the trains and the crowd fast for secs, watching every person on the way
  const metro=(i,secs)=>{const M=S.MCROWD,C=M.list[i],st=C.st,s0={...M.stats},seen={},bad=[],trains=new Set();let minWait=1e9,maxWait=0;
    const chk=()=>{let w=0;for(const p of C.ppl){if(p.hide)continue;seen[p.ms]=(seen[p.ms]||0)+1;if(p.ms==='wait')w++;
        if(p.lv==='plat'){const a=Math.abs(p.u);if(a<3.7||a>11.45||Math.abs(p.vv)>46)bad.push('off the platform: '+p.ms+' at u '+p.u.toFixed(1)+' v '+p.vv.toFixed(1));if(Math.abs(p.y-(st.y+1.45))>.05)bad.push('not on the platform floor: y '+p.y.toFixed(2))}
        else{const g=S.groundAt(p.x,p.z);if(p.y<g-.3)bad.push('under the ground: '+p.ms+' y '+p.y.toFixed(2)+' ground '+g.toFixed(2));try{if(S.probe(p.x,p.z,p.y+.9,.3).blocked)bad.push('inside something solid: '+p.ms)}catch(e){}}}
      minWait=Math.min(minWait,w);maxWait=Math.max(maxWait,w);for(const sd of [-1,1])if(C.dwell[sd])trains.add(C.dwell[sd])};
    for(let t=0;t<secs;t+=.1){S.updateMetro(.1);if(Math.round(t*10)%5===0)chk()}
    const d={};for(const k in M.stats)d[k]=M.stats[k]-s0[k];const out=[];
    if(!C.act)out.push({kind:'station crowd never started',detail:'camera too far?'});
    if(maxWait===0)out.push({kind:'nobody waiting on the platforms'});
    if(trains.size&&!(d.board>0))out.push({kind:'trains stopped but nobody got on',detail:trains.size+' train(s)'});
    if(trains.size&&!(d.alight>0))out.push({kind:'trains stopped but nobody got off',detail:trains.size+' train(s)'});
    if(!st.raised&&!(d.in>0)&&!seen.in)out.push({kind:'nobody walked in from the street'});
    const ub=[...new Set(bad)];if(ub.length)out.push({kind:'station people out of place',detail:ub.slice(0,4).join('; ')+(ub.length>4?' … '+ub.length+' kinds':'')});
    return {name:st.name,line:st.c,raised:!!st.raised,trains:trains.size,stats:d,states:seen,waiting:[minWait,maxWait],issues:out}};
  return {onRoad,zf,who,view,metro,
    whole(){const out={counts:{roundabouts:S.RAB.list.length,signalNodes:S.SIG.nodes.length,signalArms:S.SIG.arms.length,midRoadArms:S.SIG.mid?[...S.SIG.mid.values()].reduce((a,m)=>a+m.length,0):0,vehicles:S.TR.length,walkers:S.PED.length,deadEnds:(()=>{let n=0;if(S.JN)for(const e of S.JN.values())for(const x of e)if(!x.length)n++;return n})()},issues:[]};   /* road ends with no way on: every vehicle U-turns there */
      for(const a of S.SIG.arms){if(a.hide)continue;const h=onRoad(a.x,a.z,.3);if(h)out.issues.push({kind:'signal pole on the road',x:r1(a.x),z:r1(a.z),h:a.h,detail:'pole '+r1(h.d)+' m from the middle of a '+h.w+' m '+h.tag+' road'})}
      const A=S.SIG.arms.filter(a=>!a.hide);for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++)if(Math.hypot(A[i].x-A[j].x,A[i].z-A[j].z)<1.5)out.issues.push({kind:'two signal poles on one spot',x:r1(A[i].x),z:r1(A[i].z),h:A[i].h});
      if(S.bmStatic)for(const p of S.bmStatic())if(p.c==='petrol'){const h=onRoad(p.x,p.z,-4.5);if(h)out.issues.push({kind:'petrol pump on the road',x:r1(p.x),z:r1(p.z),h:Math.PI,detail:'forecourt '+r1(h.d)+' m from the middle of a '+h.w+' m '+h.tag+' road'})}
      for(const o of S.RAB.list)if(o.arms===0)out.issues.push({kind:'roundabout with no road into it',x:r1(o.x),z:r1(o.z),h:Math.PI,detail:'ring radius '+r1(o.R)});
      return out},
    spot(){const P=S.P,out=[],near=(x,z,R)=>(x-P.x)**2+(z-P.z)**2<R*R;
      const g=S.groundAt(P.x,P.z);if(P.y<g-.5||P.y>g+2.5)out.push({kind:P.y<g?'player under the ground':'player floating',detail:'y '+r1(P.y)+', ground '+r1(g)});
      try{if(S.probe(P.x,P.z,P.y,.5).blocked)out.push({kind:'player inside something solid'})}catch(e){}
      const T=S.TR.filter(t=>{const q=S.along(t.pl,t.s,0);t._x=q[0];t._z=q[1];return near(q[0],q[1],150)});
      const st=T.filter(t=>(t.stuck||0)>8);if(st.length)out.push({kind:'vehicles stuck',detail:st.length+' of '+T.length+' nearby, not at a signal'});
      let ov=0;for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=T[i],b=T[j];if(a.pl!==b.pl||a.dir!==b.dir||a.ut||a.tx||b.ut||b.tx)continue;if(Math.abs(a.s-b.s)<(a.len+b.len)/2*.6)ov++}
      if(ov)out.push({kind:'vehicles driving through each other',detail:ov+' pair(s)'});
      const W=S.PED.filter(p=>p.x!==undefined&&near(p.x,p.z,120)&&!p.pl.prom),onMain=W.filter(p=>{const h=onRoad(p.x,p.z,1.5);return h&&h.w>=9});
      if(onMain.length)out.push({kind:'walkers in the middle of a main road',detail:onMain.length+' of '+W.length});
      const z=zf(true);if(z.pct>=.25){const w=who();out.push({kind:'flicker',detail:z.pct+'% of the screen'+(w.length?'; caused by '+w.map(q=>(q.name||'?')+' y'+q.y.join('..')+' bias '+JSON.stringify(q.bias)+(q.tex?' '+q.tex:'')+' '+q.share).join(', '):''),who:w})}
      return {issues:out,flicker:z.pct,flickerImg:z.pct>=.25?z.img:null,vehicles:T.length,walkers:W.length,loc:S.locate?[].concat(S.locate()).slice(0,2).join(' · '):''}}}})();'ok'`;

(async () => {
  if (!EDGE) { say('No Edge or Chrome found: pass --edge <path>'); process.exit(2) }
  const prof = path.join(require('os').tmpdir(), 'roambot-profile'); fs.mkdirSync(prof, { recursive: true });
  const br = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9339', '--user-data-dir=' + prof, '--window-size=1280,720', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  const errors = [], report = { url: URL, when: new Date().toISOString(), spots: [], whole: null, errors };
  let ws, cur = 'loading';
  try {
    let list; for (let i = 0; i < 60; i++) { try { list = await (await fetch('http://127.0.0.1:9339/json')).json(); if (list.length) break } catch (e) { } await sleep(500) }
    ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = new Map();
    ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && pend.has(j.id)) { pend.get(j.id)(j); pend.delete(j.id); return }
      if (j.method === 'Runtime.exceptionThrown') { const d = j.params.exceptionDetails; errors.push({ at: cur, text: ((d.exception && d.exception.description) || d.text || '').split('\n').slice(0, 3).join(' | ') }) }
      else if (j.method === 'Runtime.consoleAPICalled' && j.params.type === 'error') errors.push({ at: cur, text: j.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 300) }) };
    const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) });
    const ev = async e => { const r = await cmd('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); const x = r.result; if (x && x.exceptionDetails) throw new Error(x.exceptionDetails.exception ? x.exceptionDetails.exception.description : x.exceptionDetails.text); return x && x.result ? x.result.value : undefined };
    const shot = async n => { const r = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 72 }); fs.writeFileSync(path.join(OUT, n), Buffer.from(r.result.data, 'base64')); return n };
    await cmd('Runtime.enable'); await cmd('Page.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cmd('Page.navigate', { url: URL + (URL.includes('?') ? '&' : '?') + 'debug' }); say('loading', URL);
    let ok = false; for (let i = 0; i < 400; i++) { await sleep(1000); if (await ev("!!window.SG&&!!document.querySelector('#go')&&!document.querySelector('#go').disabled").catch(() => false)) { ok = true; break } }
    if (!ok) throw new Error('the game did not finish loading in 400 s');
    await ev("document.querySelector('#go').click()"); await sleep(2500);
    for (let k = 0; k < 20 && await ev('!!SG.inScene'); k++) { await ev('SG.endScene()'); await sleep(800) }   /* the opening scene */
    await ev('SG.pump(20)'); cur = 'map'; await ev(PAGE);
    report.whole = await ev('__bot.whole()'); say('counts', JSON.stringify(report.whole.counts), 'whole-map issues', report.whole.issues.length);
    // where to go
    const D = JSON.parse(await ev(`JSON.stringify({rab:SG.RAB.list.map(o=>[o.x,o.z,o.ro]),sig:SG.SIG.nodes.map(n=>[n.x,n.z]),pl:(SG.MAPR&&SG.MAPR.places||[]).filter(p=>p.t!=='village').map(p=>[p.n,p.x,p.z]),road:(()=>{const R=SG.CITYD?SG.CITYD.r.filter(r=>r[0]<=1):[],o=[];for(let i=0;i<${N_ROAD}&&R.length;i++){const p=SG.cityPts(R[Math.floor(i*R.length/${N_ROAD})]),a=p[0],b=p[1]||p[0];o.push([(a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(b[0]-a[0],b[1]-a[1])])}return o})()})`));
    const spread = (arr, n) => arr.length <= n ? arr : Array.from({ length: n }, (_, i) => arr[Math.floor(i * arr.length / n)]);
    const spots = [];
    const seen = new Set(), polePlaces = report.whole.issues.filter(i => i.kind !== 'roundabout with no road into it');
    for (const i of polePlaces) { const k = Math.round(i.x / 60) + ',' + Math.round(i.z / 60); if (seen.has(k)) continue; seen.add(k); if (spots.length >= N_SIG) break; spots.push({ what: i.kind, x: i.x - Math.sin(i.h) * 26, z: i.z - Math.cos(i.h) * 26, h: i.h }) }
    for (const [x, z] of spread(D.sig, Math.max(2, N_SIG - spots.length))) spots.push({ what: 'signal junction', x, z: z + 34, h: Math.PI });
    for (const [x, z, ro] of spread(D.rab.slice().sort((a, b) => b[2] - a[2]), N_RAB)) spots.push({ what: 'roundabout r' + Math.round(ro), x, z: z + ro + 14, h: Math.PI });
    for (const [n, x, z] of spread(D.pl, N_PL)) spots.push({ what: 'place ' + n, x, z, h: Math.PI });
    for (const [x, z, h] of D.road) spots.push({ what: 'city road', x, z, h, drive: true });
    say(spots.length, 'spots');
    // metro stations: raised ones (the underground halls are drawn only while riding), spread along both lines
    const MS = JSON.parse(await ev('JSON.stringify(SG.MCROWD&&SG.MCROWD.on?SG.MCROWD.list.map((C,i)=>[i,C.st.name,C.st.x,C.st.z,C.st.ry,C.st.y,!!C.st.raised]):[])'));
    const metroSpots = spread(MS.filter(m => !m[6]), N_MET);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i]; cur = s.what + ' @' + Math.round(s.x) + ',' + Math.round(s.z);
      try {
        if (await ev(`SG.probe(${s.x},${s.z},1e4,0).blocked`)) { say(i + 1 + '/' + spots.length, s.what, 'skipped: outside the playable map (the west edge strip is scenery)'); continue }   /* the world's edge wall: no player gets there */
        await ev(`SG.travelTo({name:${JSON.stringify(s.what)},x:${s.x},z:${s.z},exact:true,h:${s.h}})`); await sleep(700);
        await ev(`(()=>{SG.P.h=${s.h};SG.CAM.yaw=${s.h}})()`);
        const t0 = Date.now(); for (let k = 0; k < 6; k++) { await ev('SG.pump(10)'); await ev(`(()=>{SG.P.h=${s.h};SG.CAM.yaw=${s.h}})()`) } const ms = (Date.now() - t0) / 60;
        for (let k = 0; k < 4; k++) await ev('SG.pump(15)');   /* let the streamed city tiles around the spot finish */
        const r = await ev('__bot.spot()');
        if (r.flickerImg) { const fn = String(i).padStart(2, '0') + '_flicker.jpg'; fs.writeFileSync(path.join(OUT, fn), Buffer.from(r.flickerImg.split(',')[1], 'base64')); r.flickerPhoto = fn } delete r.flickerImg; const name = String(i).padStart(2, '0') + '_' + s.what.replace(/[^a-z0-9]+/gi, '_').slice(0, 40) + '.jpg';
        await shot(name);
        report.spots.push({ ...s, x: Math.round(s.x), z: Math.round(s.z), photo: name, msPerFrame: Math.round(ms), ...r });
        say(i + 1 + '/' + spots.length, s.what, r.loc || '', r.issues.map(q => q.kind).join('; ') || 'ok');
      } catch (e) { errors.push({ at: cur, text: 'bot: ' + e.message.split('\n')[0] }) }
    }
    report.metro = [];
    for (const [mi, name, x, z, ry, y] of metroSpots) {
      cur = 'metro ' + name;
      try {
        const L = (u, v) => [x + u * Math.cos(ry) + v * Math.sin(ry), z - u * Math.sin(ry) + v * Math.cos(ry)], g = L(30, 62), tw = L(16, 32), h = Math.atan2(tw[0] - g[0], tw[1] - g[1]);
        await ev(`SG.travelTo({name:'metro',x:${g[0]},z:${g[1]},exact:true,h:${h}})`); await sleep(700);
        for (let k = 0; k < 4; k++) { await ev('SG.pump(10)'); await ev(`(()=>{SG.P.h=${h};SG.CAM.yaw=${h}})()`) }
        const r = await ev(`__bot.metro(${mi},900)`);
        for (let k = 0; k < 2; k++) { await ev('SG.pump(8)'); await ev(`(()=>{SG.P.h=${h};SG.CAM.yaw=${h}})()`) }
        const base = 'metro_' + String(report.metro.length).padStart(2, '0') + '_' + name.replace(/[^a-z0-9]+/gi, '_').slice(0, 30);
        r.photo = await shot(base + '_street.jpg');
        const a = L(10.6, -38), b = L(5, 12), img = await ev(`__bot.view(${a[0]},${y + 3.4},${a[1]},${b[0]},${y + 1.6},${b[1]})`);
        fs.writeFileSync(path.join(OUT, base + '_platform.jpg'), Buffer.from(img.split(',')[1], 'base64')); r.platformPhoto = base + '_platform.jpg';
        report.metro.push(r);
        say('metro', name, 'trains ' + r.trains, JSON.stringify(r.stats), 'waiting ' + r.waiting.join('-'), r.issues.map(q => q.kind).join('; ') || 'ok');
      } catch (e) { errors.push({ at: cur, text: 'bot: ' + e.message.split('\n')[0] }) }
    }
  } catch (e) { errors.push({ at: cur, text: 'bot: ' + e.message }) }
  // report
  const L = ['# Roam bot report', '', 'Tested ' + report.url + ' at ' + report.when, ''];
  if (report.whole) { L.push('## Whole map', '', '`' + JSON.stringify(report.whole.counts) + '`', '');
    const by = {}; for (const i of report.whole.issues) (by[i.kind] = by[i.kind] || []).push(i);
    if (!report.whole.issues.length) L.push('No whole-map issues.', '');
    for (const k in by) { L.push('- **' + k + '**: ' + by[k].length); for (const i of by[k].slice(0, 15)) L.push('  - at ' + i.x + ', ' + i.z + (i.detail ? ': ' + i.detail : '')); if (by[k].length > 15) L.push('  - … ' + (by[k].length - 15) + ' more') }
    L.push('') }
  L.push('## Script errors', ''); if (!errors.length) L.push('None.'); for (const e of errors) L.push('- ' + e.at + ': ' + e.text); L.push('');
  L.push('## Spots', '', '| # | what | where | flicker | issues | photo |', '|---|---|---|---|---|---|');
  report.spots.forEach((s, i) => L.push('| ' + i + ' | ' + s.what + ' | ' + (s.loc || s.x + ',' + s.z) + ' | ' + s.flicker + '%' + (s.flickerPhoto ? ' [map](' + s.flickerPhoto + ')' : '') + ' | ' + (s.issues.map(q => q.kind + (q.detail ? ' (' + q.detail + ')' : '')).join('; ') || 'ok') + ' | [' + s.photo + '](' + s.photo + ') |'));
  if (report.metro) { L.push('', '## Metro stations', '', '| station | trains stopped | walked in · up · got on · got off · down · away | waiting | issues | photos |', '|---|---|---|---|---|---|');
    for (const m of report.metro) { const d = m.stats; L.push('| ' + m.name + ' | ' + m.trains + ' | ' + [d.in, d.up, d.board, d.alight, d.down, d.away].join(' · ') + ' | ' + m.waiting.join('–') + ' | ' + (m.issues.map(q => q.kind + (q.detail ? ' (' + q.detail + ')' : '')).join('; ') || 'ok') + ' | [street](' + m.photo + ') [platform](' + m.platformPhoto + ') |') } }
  fs.writeFileSync(path.join(OUT, 'report.md'), L.join('\n') + '\n'); fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const n = (report.whole ? report.whole.issues.length : 0) + errors.length + report.spots.reduce((a, s) => a + s.issues.length, 0) + (report.metro || []).reduce((a, m) => a + m.issues.length, 0);
  say(n ? n + ' issue(s): see ' + path.join(OUT, 'report.md') : 'No issues found. Photos in ' + OUT);
  try { ws && ws.close() } catch (e) { } br.kill(); if (srv) srv.close(); setTimeout(() => process.exit(n ? 1 : 0), 500);
})();
