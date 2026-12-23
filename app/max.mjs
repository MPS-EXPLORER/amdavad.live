// The app's own version of the game: highest graphics on a phone, first area and its three missions, the rest as downloads (packs.mjs). The website is not touched.
import {readFileSync, rmSync, cpSync} from 'node:fs';
import {packs} from './packs.mjs';
import {join} from 'node:path';
import assert from 'node:assert';

// lines where IS_PHONE is about touch, screen shape or start-up pauses, not about how good the picture is
const KEEP = [/^const IS_PHONE=/, /b\.add\('phone'\)/, /orientation\.lock/, /setTimeout\(next,IS_PHONE/, /setTimeout\(loadShowroom,IS_PHONE/, /orientation:portrait/, /^const FPS_CAP=/, /CITY\.dl=performance/, /G\.mapT=IS_PHONE/, /RDR\.gen\.next/];

export function max(html, swap, www, app) {
  cpSync(join(app, 'hd'), join(www, 'hd'), {recursive: true, filter: f => !f.endsWith('.js')});
  const list = packs(www, app), LATER = list.flatMap(p => p.files.map(f => f.path));

  // ---- the name
  html = html.replaceAll('Ahmedabad · One Day', 'amdavad.life').replaceAll('AMDAVAD ONE DAY', 'AMDAVAD.LIFE').replaceAll('<h1>Ahmedabad</h1>', '<h1>amdavad.life</h1>').replaceAll('અમદાવાદ · એક દિવસ', 'અમદાવાદ');
  html = html.replace(/<link rel="preload" href="(map\/\w+\.json)"[^>]*>/g, (s, n) => LATER.includes(n) ? '' : s);

  html = swap(html, 'NEW BUILD · 18 Dec 2026 · Season 6 Kaali Raat, east Ahmedabad, and Suraksha Posts you can walk into', 'NEW BUILD · 22 Dec 2026 · Level 1: Bullet Gang, on the Jamalpur riverfront');
  {const i = html.indexOf("What's new in this build</summary>"), a = html.indexOf('<li>', i), b = html.indexOf('</ul>', i);assert(i > 0 && a > i && b > a, "what's new list");
    html = html.slice(0, a) + '<li><b>First area:</b> the Crime Branch station and the Jamalpur riverfront, with three missions</li><li><b>Menu, then Downloads:</b> the whole city, more areas and missions, and sports cars</li>' + html.slice(b)}

  html = swap(html, '<canvas id="c"', '<style>' + readFileSync(join(app, 'layout.css'), 'utf8') + '</style>\n<canvas id="c"');

  // ---- a phone gets the computer's picture
  let cuts = 0;
  html = html.split('\n').map(l => KEEP.some(k => k.test(l)) ? l : l.replace(/\bIS_PHONE\b/g, () => (cuts++, 'PHONE_GFX'))).join('\n');
  assert(cuts > 100, `only ${cuts} phone cuts found`);
  const S = (a, b) => { html = swap(html, a, b); };
  S('const STANDALONE=', `const PHONE_GFX=IS_PHONE&&(()=>{try{const L=localStorage;if(L.getItem('gfxRun')){L.removeItem('gfxRun');const n=+(L.getItem('gfxCr')||0)+1;L.setItem('gfxCr',n);if(n>=2)L.setItem('gfxSafe','1')}if(L.getItem('gfxSafe'))return true;if(L.getItem('gfxHi'))return false;return (navigator.deviceMemory||4)<4||Math.min(screen.width,screen.height)*(devicePixelRatio||1)<720}catch(e){return false}})();   /* true: the light picture. Light on phones under 4 GB or under 720 px, or after 2 crashes in a row; Menu High overrides */\nconst STANDALONE=`);
  S('if(PHONE_GFX&&CAN_FS)goFullscreen()', 'if(IS_PHONE&&CAN_FS)goFullscreen()');
  S('if(!isTouch&&window.NPC)mpfbCrowd();', 'if(!PHONE_GFX&&window.NPC)mpfbCrowd();');
  S('{if(isTouch)mpForHero(sex);', '{if(PHONE_GFX)mpForHero(sex);');
  S('const NEWP=!isTouch&&', 'const NEWP=!PHONE_GFX&&');
  // the full character files need about 1 GB of memory more than their light versions (same bodies and sharpness, fewer clothes): too much for a phone
  S("NPC.load({female:'characters_vehicles_web/mpfb_female.glb',male:'characters_vehicles_web/mpfb_male.glb'})", "NPC.load({female:'characters_vehicles_web/mpfb_female_lite.glb',male:'characters_vehicles_web/mpfb_male_lite.glb'})");
  for (const s of ['female', 'male']) rmSync(join(www, `characters_vehicles_web/mpfb_${s}.glb`));
  // ---- and more than the computer's: every pixel of the screen, 4096 shadows, sharper slanted surfaces
  S('const ANISO=Math.min(8,', 'const ANISO=Math.min(16,');
  S('if(r>=2)return Math.min(DPR,2);', 'if(r>=2)return Math.min(DPR,PHONE_GFX?2:3);');
  S("var GFX=Object.assign({q:'auto',res:1,sh:PHONE_GFX?1024:2048,", "var GFX=Object.assign(PHONE_GFX?{q:'auto',res:1,sh:1024,view:1,bloom:1,ar:1}:{q:'high',res:2,sh:4096,");
  html = html.replaceAll("localStorage.getItem('gfx')", "localStorage.getItem('gfxApp')").replaceAll("localStorage.setItem('gfx',", "localStorage.setItem('gfxApp',");
  S("const want=q==='high'?(PHONE_GFX?1024:2048)", "const want=q==='high'?(PHONE_GFX?1024:+GFX.sh||4096)");
  S('<option value="2048">2,048 px</option>', '<option value="2048">2,048 px</option><option value="4096">4,096 px</option>');
  // adaptive resolution: only below about 35 frames a second, and never softer than 1.5 pixels to a point
  S('slow=FT_TARGET*1.32,fast=FT_TARGET*.84;', 'slow=PHONE_GFX?FT_TARGET*1.32:28,fast=PHONE_GFX?FT_TARGET*.84:20;');
  S('lo=Math.min(PHONE_GFX?.85:1,top);', 'lo=Math.min(PHONE_GFX?.85:1.5,top);');
  // asked for High by hand: try the full picture again at the next start
  S("GFX[k]=k==='q'?el.value:+el.value;applyGfx(true);", "GFX[k]=k==='q'?el.value:+el.value;applyGfx(true);if(PHONE_GFX&&GFX.q==='high')try{localStorage.removeItem('gfxSafe');localStorage.removeItem('gfxCr');localStorage.setItem('gfxHi','1');toast('High graphics from the next start')}catch(e){}");
  S('Saved for next time. Phones: Low + 75% + shadows off is the fastest.', 'Saved for next time. If the phone gets hot or slow: Low, 75% and shadows off. If the light picture was switched on by itself, choose High and reopen the app.');

  // the headlight stays on, dark, while you walk: switching it on at the first ride rebuilt 80 shaders, a freeze of seconds as the chase began
  S('headSpot.intensity=n2*8;', 'headSpot.n2=n2;headSpot.intensity=headBeam.visible?n2*8:0;');
  S("headSpot.visible=headBeam.visible=m!=='walk'&&m!=='cycle';", "headBeam.visible=m!=='walk'&&m!=='cycle';headSpot.visible=true;headSpot.intensity=headBeam.visible?(headSpot.n2||0)*8:0;");
  // ---- the 2K surfaces
  S('function asphalt(w,h){', 'let HD_LOW=false;\nfunction asphalt(w,h){');
  S("function asphalt(w,h){const c=mk(w,h),g=c.getContext('2d');", "function asphalt(w,h){const u=PHONE_GFX||HD_LOW?1:4,c=mk(w*u,h*u),g=c.getContext('2d');g.scale(u,u);");   // sharp lane paint
  S('// ================= SKY, LIGHTS, WATER', readFileSync(join(app, 'hd/hd.js'), 'utf8') + '\n// ================= SKY, LIGHTS, WATER');
  S('c1Facades();KIT.on=true;done()', 'c1Facades();KIT.on=true;hdKit();done()');
  S("const gT=ENV.texture('grass'),dT=ENV.texture('mud');", "const hd=!PHONE_GFX,gT=hd?hdTex('grass').d:ENV.texture('grass'),dT=hd?hdTex('dirt').d:ENV.texture('mud');");
  S('sh.uniforms.gT={value:gT};', "sh.uniforms.gT={value:gT};if(hd){sh.uniforms.gB={value:hdTex('grass').n};sh.uniforms.dB={value:hdTex('dirt').n};sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\\nuniform sampler2D gB,dB;\\n'+HD_BUMP).replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\\n{vec3 up=vec3(0.,1.,0.),w=vec3(0.);normal=normalize(mix(hdN(dB,w,gw/3.5,up,normal,1.),hdN(gB,w,gw/2.6,up,normal,1.),k));}')}");
  S('gC=texture2D(gT,gw/5.);', "gC=texture2D(gT,gw/'+(hd?'2.6':'5.')+');'+(hd?'gC.rgb*=mix(vec3(1.),texture2D(gT,gw/11.).rgb/max(textureLod(gT,vec2(.5),12.).rgb,vec3(.02)),.5)*vec3(.85,1.05,.6);':'')+'");
  S("'vec4 dC=texture2D(map,gw/7.);", "'vec4 dC=texture2D(map,gw/'+(hd?'3.5':'7.')+');'+(hd?'dC.rgb*=mix(vec3(1.),texture2D(map,gw/15.).rgb/max(textureLod(map,vec2(.5),12.).rgb,vec3(.02)),.5)*vec3(.9,.97,1.12);':'')+'");
  S("for(const [k,mat] of [['c',VC],['g',VCG],['l',LAMPM],['f',VCF],['m',VCL]]){", "const hdM=(m,n)=>{m=m.clone();m.hd=n;return m};for(const [k,mat] of [['c',hdM(VC,'plaster')],['g',VCG],['l',LAMPM],['f',hdM(VCF,'paving')],['m',VCL]]){");

  // ---- richer first area: real trees and bushes at the station and on the open ground, full bodies for the people of Level 1
  S("sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.05;", "sun.shadow.bias=PHONE_GFX?-0.0004:-0.00008; sun.shadow.normalBias=PHONE_GFX?.05:.03;");
  S("tube(.24*s,3.2*s,'#5b4631',x,1.6*s,z,8,.16*s);box(1.5,.24,1.5,STONE,x,.12,z);", "box(1.5,.24,1.5,STONE,x,.12,z);if(!PHONE_GFX&&kitTrees([[x-CX,0,z-CZ,s,0]],g)){stCol(x-.4,x+.4,z-.4,z+.4,3);continue}tube(.24*s,3.2*s,'#5b4631',x,1.6*s,z,8,.16*s);");
  S("bd.add('c',new T.IcosahedronGeometry(.66,1),'#3f7d3a',M4(x-CX,1.22,z-CZ));", "if(!PHONE_GFX&&KIT.on){ENV.place('tree_bush_green_a',x-CX,.3,z-CZ,x+z,1.5/ENV.info('tree_bush_green_a').height,g);stCol(x-.6,x+.6,z-.6,z+.6,1.2);continue}bd.add('c',new T.IcosahedronGeometry(.66,1),'#3f7d3a',M4(x-CX,1.22,z-CZ));");
  S("new T.MeshStandardMaterial({color:C('#c9b48e'),roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4}));", "(m=>PHONE_GFX?m:kitGround(m))(new T.MeshStandardMaterial({color:C('#c9b48e'),roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4})));");
  S('sp.receiveShadow=true;scene.add(sp)}', `sp.receiveShadow=true;scene.add(sp)}
  if(!PHONE_GFX&&KIT.on){const tr=[],bu=[],b=ENV.info('tree_bush_green_a').height,clear=[[192,820.6],[192,1040.5],[198.5,1046.5],[272.8,1027.3]];
   for(let i=0;i<420;i++){const h=k=>{const v=Math.sin(i*12.9898+k*78.233)*43758.5453;return v-Math.floor(v)},x=168+h(1)*190,z=745+h(2)*420,tree=i%7===0,r=tree?2.5:1.2;
    if(clear.some(c=>Math.hypot(x-c[0],z-c[1])<(tree?16:9))||rfRoadHit(x,z,-1,tree?5:2.5)||probe(x,z,100,0).ground>W.CITY_Y+.5||[[-r,0],[r,0],[0,-r],[0,r]].some(q=>probe(x+q[0],z+q[1],100,0).ground>W.CITY_Y+.5))continue;
    if(tree){tr.push([x,W.CITY_Y,z,.8+h(3)*.5,1]);addCol({x0:x-.3,x1:x+.3,z0:z-.3,z1:z+.3,top:W.CITY_Y+3})}else bu.push({name:'tree_bush_green_a',x,y:W.CITY_Y-.05,z,ry:h(4)*6.28,s:(.45+h(3)*.8)/b})}
   kitTrees(tr);scene.add(ENV.scatter(bu,{dists:[0,40,90],far:420,shadowLevels:1}))}`);
  S("SA.bazaar.npc='rasik';", "copMark(NP.chhotu,{seed:21,civ:{face:'Round',skin:'Brown',hair:'short01',hair_color:'Black',outfit:null,top:'white_tee',bottom:'cortu_cargo_pants',shoes:'shoes02',hat:null}});copMark(NP.bablu,{seed:33,civ:{face:'Square',skin:'Brown',hair:'short02',hair_color:'Black',outfit:null,top:'long_sleeve_tee',bottom:'jeans',shoes:'shoes05',hat:null}});SA.bazaar.npc='rasik';");
  S("function copBody(H){const c=H.cop;try{", "function copBody(H){const c=H.cop;if(c.civ)try{const mp=MPLIB.create({sex:'male',seed:c.seed,look:Object.assign({brows:'eyebrow004',eyes:'brown',lashes:'eyelashes01'},c.civ)});mp.ai=false;mp.root.traverse(o=>{if(o.isMesh)o.castShadow=!/brows|lashes|eyes/.test(o.name)});c.old=[];H.root.traverse(o=>{if(o.isMesh)c.old.push(o)});mp.root.scale.setScalar(1/(H.root.scale.x||1));H.root.add(mp.root);c.mp=mp;return}catch(e){c.bad=true;console.warn('story body failed',e);return}try{");

  // ---- the first area, and the downloads that open the rest
  S('const GARAGE=[', readFileSync(join(app, 'packs.js'), 'utf8').replace('/*PACKS*/[]', () => JSON.stringify(list)) + 'const GARAGE=[');
  S('.filter(c=>FANART||!c.nc);', ".filter(c=>(FANART||!c.nc)&&(!c.pack||PK_ON.includes(c.pack)));");
  S('<button id="pMap">', '<button id="pPacks"><i class="pe">⬇ </i>Downloads</button><button id="pMap">');
  S("$('#pLook').addEventListener('click',", "$('#pPacks').addEventListener('click',pkOpen);$('#pLook').addEventListener('click',");
  S('function probe(x,z,y,step){if(RF){', "function probe(x,z,y,step){if(G.phase==='play'&&areaOut(x,z)&&Math.abs(x-P.x)<9&&Math.abs(z-P.z)<9){PB.ground=y;PB.blocked=true;return PB}if(RF){");
  S('if(!G.paused){updateWorld(dt);', 'if(!G.paused){areaTick(dt);updateWorld(dt);');
  S('function travelTo(q){', "function travelTo(q){if(areaPack(q.x,q.z)){toast((q.name||'This area')+' is a download');pkOpen();return}");
  S('const n0=MISS.length;try{buildSeasons()}', "if(!PK_ON.includes('city')){MISS.length=3;delete LV[2];delete LV[3]}const n0=MISS.length;try{if(PK_ON.includes('city'))buildSeasons()}");
  S('  buildSeason5(A,Lz,off,T0,CALL,M,marks);', "  if(PK_ON.includes('south'))buildSeason5(A,Lz,off,T0,CALL,M,marks);");
  S('  buildSeason6(A,Lz,off,T0,CALL,M,marks)}', "  if(PK_ON.includes('east'))buildSeason6(A,Lz,off,T0,CALL,M,marks)}");
  // started without a download it had before (cleared by Android): the place in the story is kept for when it is back
  S("if(d){SY.i=clamp(d.i|0,0,MISS.length);", "if(d){let far=JSON.parse(localStorage.getItem('storyFar')||'null');if(far&&far.n===d.i)d.i=far.i;if(d.i>MISS.length)localStorage.setItem('storyFar',JSON.stringify({n:MISS.length,i:d.i}));else localStorage.removeItem('storyFar');SY.i=clamp(d.i|0,0,MISS.length);");
  S("last?'All cases closed':fin?", "last?(pkNext()?'Case closed':'All cases closed'):fin?");
  S("$('#cNext').textContent=last?'Keep roaming':", "$('#cNext').textContent=last?(pkNext()?'More cases · Downloads':'Keep roaming'):");
  S("else if(SY.phase==='done')reveal('All cases closed','Khabri No. 1','Free roam · Amdavad is yours')}", "else if(SY.phase==='done'){if(pkNext())pkOpen();else reveal('All cases closed','Khabri No. 1','Free roam · Amdavad is yours')}}");
  S("reveal('Crime Branch · ક્રાઇમ બ્રાન્ચ','All cases closed','Free roam · Amdavad is yours')", "reveal('Crime Branch · ક્રાઇમ બ્રાન્ચ',pkNext()?'More cases to solve':'All cases closed',pkNext()?'Menu → Downloads: '+pkNext().name:'Free roam · Amdavad is yours')");
  return html;
}
