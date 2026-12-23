// ================= APP BUILD: HIGHEST GRAPHICS (put into index.html by max.mjs) =================
// 2K surfaces (Poly Haven, CC0) laid over the game's own colours by position in the world, with real bumps: road paint, tints and
// lane marks stay, the surface under them gets its grain. name: [metres one picture covers, colour strength, bump strength]
const HD={k:{asphalt:[7,.6,.7],paving:[2.4,1,1],dirt:[3.5,1,1],grass:[2.6,1,1],plaster:[3,.55,.7],concrete:[3,.8,.8]},t:{}};
function hdTex(n){if(HD.t[n])return HD.t[n];const L=new T.TextureLoader(),q=(f,srgb)=>{const t=L.load('hd/'+f+'.jpg');t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=ANISO;if(srgb)t.encoding=T.sRGBEncoding;return t};
  return HD.t[n]={d:q(n,true),n:q(n+'_n',false)}}
const HD_BUMP=`vec3 hdN(sampler2D s,vec3 w,vec2 uv,vec3 a,vec3 N,float k){vec2 q=(texture2D(s,uv).xy*2.-1.)*k;vec3 t=a.y>.5?vec3(q.x,0.,-q.y):a.x>.5?vec3(0.,q.y,q.x):vec3(q.x,q.y,0.);return normalize(N+(viewMatrix*vec4(t,0.)).xyz);}\n`;
const hdOf=m=>PHONE_GFX||!m.isMeshStandardMaterial?'':m.hd||(m.map&&m.map.hd)||'';
T.Material.prototype.customProgramCacheKey=function(){return this.onBeforeCompile.toString()+hdOf(this)};
T.Material.prototype.onBeforeCompile=function(sh){const n=hdOf(this);if(!n)return;const [size,kc,kb]=HD.k[n],t=hdTex(n);sh.uniforms.hdD={value:t.d};sh.uniforms.hdB={value:t.n};
  // east-west is counted from the river, so the numbers stay small enough to be exact
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vHD;').replace('#include <project_vertex>',`#include <project_vertex>
{vec4 hw=vec4(transformed,1.);
#ifdef USE_INSTANCING
hw=instanceMatrix*hw;
#endif
vHD=(modelMatrix*hw).xyz+vec3(11920.,0.,0.);}`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vHD;uniform sampler2D hdD,hdB;\n'+HD_BUMP)
    .replace('#include <map_fragment>',`#include <map_fragment>
vec3 hdA=abs(normalize(cross(dFdx(vHD),dFdy(vHD))));hdA=hdA.y>.6?vec3(0.,1.,0.):hdA.x>hdA.z?vec3(1.,0.,0.):vec3(0.,0.,1.);
vec2 hdU=(hdA.y>.5?vec2(vHD.x,-vHD.z):hdA.x>.5?vHD.zy:vHD.xy)/${size.toFixed(2)};
{vec3 av=max(textureLod(hdD,vec2(.5),12.).rgb,vec3(.02)),d1=texture2D(hdD,hdU).rgb/av,d2=texture2D(hdD,hdU*.23+.37).rgb/av;
diffuseColor.rgb*=mix(vec3(1.),d1*mix(vec3(1.),d2,.45),${kc.toFixed(2)})${n==='asphalt'?'*vec3(1.35,1.27,1.1)':''};}`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>\nnormal=hdN(hdB,vHD,hdU,hdA,normal,${kb.toFixed(2)});`)};
// one sharp road picture for every road. The later drawings still run, small, because the city's layout comes from the same row of random numbers
const hdOnce=f=>{let c0=null;return ()=>{if(PHONE_GFX)return f();if(!c0)return c0=f();HD_LOW=true;f();HD_LOW=false;return c0}};
roadTexCanvas=hdOnce(roadTexCanvas);streetCanvas=hdOnce(streetCanvas);
// which of the game's drawn or loaded pictures is what
const hdTag=(f,n)=>(...a)=>{const c=f(...a);c.hd=n;return c};
roadTexCanvas=hdTag(roadTexCanvas,'asphalt');streetCanvas=hdTag(streetCanvas,'asphalt');pavingCanvas=hdTag(pavingCanvas,'paving');tileCanvas=hdTag(tileCanvas,'concrete');
concreteCanvas=hdTag(concreteCanvas,'concrete');groundCanvas=hdTag(groundCanvas,'dirt');grassCanvas=hdTag(grassCanvas,'grass');stoneCanvas=hdTag(stoneCanvas,'concrete');
const tex0=tex;tex=(c,...a)=>{const t=tex0(c,...a);if(c.hd)t.hd=c.hd;if(!PHONE_GFX&&(c.width>=1024||c.height>=1024)&&c.hd){if(c.hdS)t.source=c.hdS;else c.hdS=t.source}return t};
const rot0=rot90;rot90=c=>{if(c.hdR)return c.hdR;const r=rot0(c);r.hd=c.hd;if(!PHONE_GFX)c.hdR=r;return r};
function hdKit(){const N={road_2lane:'asphalt',road_3lane:'asphalt',road_4lane:'asphalt',road_asphalt:'asphalt',road_lane:'asphalt',road_dirt:'dirt',footpath:'paving',stone_paving:'paving',kerb:'concrete',concrete:'concrete',stone_wall:'concrete',grass:'grass',plaster:'plaster',
    fac_apartment:'plaster',fac_apartment_b:'plaster',fac_plain:'plaster',fac_old:'plaster',fac_panel:'plaster',roof_terrace:'concrete'};
  for(const n in N)for(const m of ENV.mats[n]||[]){m.hd=N[n];if(m.map)m.map.hd=N[n];m.needsUpdate=true}}
if(!PHONE_GFX)for(const n in HD.k)hdTex(n);
// Without the city download: the Jamalpur side of the riverfront only, where Level 1 happens (riverfront-local metres). With it everything is open,
// and an area that is not downloaded yet is only pointed out (the metro, buses and roads of the story cross them).
const AREA={x0:-60,x1:520,z0:-700,z1:1400,t:0,in:null,told:null};
const areaOut=(x,z,m=0)=>{if(PK_ON.includes('city'))return false;const lx=x-RFX,lz=z-RFZ;return lx<AREA.x0+m||lx>AREA.x1-m||lz<AREA.z0+m||lz>AREA.z1-m};
const areaPack=(x,z)=>areaOut(x,z)?PACKS[0]:PACKS.find(p=>!PK_ON.includes(p.id)&&p.files.some(f=>f.box&&x>f.box[0]&&z>f.box[1]&&x<f.box[2]&&z<f.box[3]));
function areaTick(dt){AREA.t-=dt;if(G.phase!=='play'||G.scene)return;
  if(PK_ON.includes('city')){if(AREA.t<0){AREA.t=2;const p=areaPack(P.x,P.z);if(p&&AREA.told!==p.id)toast('This area is a download: '+p.name+' · Menu → Downloads');AREA.told=p?p.id:null}return}
  if(areaOut(P.x,P.z,5)&&AREA.t<0){AREA.t=9;toast('The rest of the city is a download · Menu → Downloads')}
  if(!areaOut(P.x,P.z)){AREA.in=[P.x,P.y,P.z,P.h];return}
  // taken out of it by a bus, the metro or a boat: back to the last place inside
  const q=AREA.in||[RFX+238,0,RFZ+727,Math.PI/2];if(METRO.ride)metroEnd();if(BUSR.riding)busEnd();BOAT.on=false;Object.assign(P,{x:q[0],y:q[1],z:q[2],h:q[3],vx:0,vz:0,vy:0,fs:0});P.safe={x:P.x,y:P.y,z:P.z,h:P.h};cityBuildAround(P.x,P.z);updateLOD(true)}
// The highest graphics can be more than a phone's memory holds. If the game was thrown out while it ran them, the next start uses the light ones.
if(PHONE_GFX)setTimeout(()=>{try{if(!localStorage.getItem('gfxTold')){localStorage.setItem('gfxTold','1');toast('Light graphics for smooth play on this phone · Menu → Graphics → High to change')}}catch(e){}},9000);
if(!PHONE_GFX){setTimeout(()=>{try{localStorage.removeItem('gfxCr')}catch(e){}},180000);const set=v=>{try{v?localStorage.setItem('gfxRun','1'):localStorage.removeItem('gfxRun')}catch(e){}};set(!document.hidden);
  document.addEventListener('visibilitychange',()=>set(!document.hidden));addEventListener('pagehide',()=>set(false));
  canvas.addEventListener('webglcontextlost',()=>{if(!document.hidden){try{localStorage.setItem('gfxSafe','1')}catch(e){}set(false);location.reload()}})}

// upright phone: the top items stand in one block, placed by app/layout.css
{const b=document.createElement('div');b.id='pTop';$('#hud').prepend(b);for(const k of ['loc','obj','navBox','mapWrap','cash','heat'])b.append($('#'+k))}
