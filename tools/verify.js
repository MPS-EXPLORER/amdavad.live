// Run after every pull or merge:  node tools/verify.js
// A merge can silently drop someone's work. Each component below has a few lines that must still be in the code;
// if one is gone, this names the component so its author can look. When you add a feature, add it here too.
const fs=require('fs'),R=f=>fs.readFileSync(f,'utf8');
const C=[ // [component, file, [text that must exist]]
 ['Night street lights, flood masts, headlights','index.html',['function buildFloods','rfShiftLights','headBeam','RFLIGHTS.push(headSpot']],
 ['Metro keeps buildings off the track','index.html',['metroBox(cx+RFX,cz+RFZ,w,dp,0)']],
 ['Staged loading (maps + assets + people together, detailed traffic later)','index.html',['function loadHiTraffic','new Promise(r=>loadAssets(r))','setTimeout(bgWarm']],
 ['Mission completed / failed screen','index.html',['id="mres"','function mres(','Mission completed']],
 ['Start-up warm-up behind the home screen','index.html',['rfLightsToggle','BGSTEPS','function bgWarmSide','function canSkip']],
 ['Live player count badge','live/loader.js',['liveN','count.php']],
 ['Visitor tracker + bot blocking','live/loader.js',['window.__BOT','tracker.js']],
 ['Narol area','index.html',['areaMerge','map/narol.json','map/sabarmati.json']],
 ['Bapunagar area','index.html',['map/bapunagar.json','BAPU=areaMerge(bp)']],
 ['Roundabouts, signals off the carriageway, mid-road signals','index.html',['function buildRoundabouts','function rabFind','function sigThrough','function sigFree']],
 ['Civic sense (traffic gives way to walkers, roundabout give-way, keep the box clear; walkers make way)','index.html',['G.wkG','tr.gw','p.edge=G.time']],
 ['Roam bot (tools/roambot.js) debug hooks','index.html',['window.SG={T,NAROL,PSTNS,RAB,endScene,','get inScene(){return G.scene}']],
 ['Metro station crowds (walk in, wait, board, alight, leave)','index.html',['function metroCrowd(dt)','function metroCrowdInit()','try{metroCrowd(dt)}']],
 ['Blue lake water and joined road strips','index.html',['const WATER_BLUE=','water:WATER_BLUE','one joined strip per road, mitred at each bend']],
 ['Camera near plane moves out when nothing is close (distant wall flicker)','index.html',['function camNear(dt)','updateCamera(dt);camNear(dt)']],
 ['Facade detail near the camera (balconies, chajjas, ACs, shop boards, roof rooms, masts)','index.html',['function fdRefill(','function fdFrame(dt)','ENV.update(dt);fdFrame(dt)','for(const o of fdl)fdAdd(o)']],
 ['Road furniture: dividers (with junction and U-turn gaps, solid to cars), zebra crossings, green direction boards, unipole hoardings','index.html',['function* rdBuild(','function divBlock(','updateSignals(dt);rdFrame(dt);','divBlock(P.x,P.z,x,z,P.y)','function rdZebras(','function rdBoardSpots(','function rdAdSpots(','DIVTREES=[...treesOffRoads']],
 ['Ahmedabad GPO (the Blender India Post office) on Salapas Road, walk-in hall, its plot kept clear, boundary wall, gates, cobbled yard and trees','index.html',['assets/city/landmarks/post_office.glb','assets/city/landmarks/post_yard.glb','const POST_TREES=','function postLoad(','postFrame();','if(!po){BLD.push(o)']],
 ['SG Highway (Blender): road line, median and barrier, ISKCON flyover deck, baked landmarks, area map','index.html',['map/sg.json','function sgBuild(','sgFrame();','function sgMeshCols(','n.w&&n.w[i]']],
 ['Palladium mall (Blender) in Thaltej with its walk-in ground floor; doorways kept open in the mesh colliders','index.html',["sgLoad('palladium_in')",'function palDoor(','function sgMeshCols(o,top,skip','!(skip&&skip(v.x,v.z))']],
 ['Ahmedabad places (Blender, map/places.json) on their plots, the city buildings and trees under them left out','index.html',['map/places.json','function plLoad(','function plHiLoad(','function plHiDrop(','plMats(o);scene.add(o);PLH.o[p.k]=o;','plFrame();','function plAt(','?goto=place_<key>']],
 ['The whole city (Blender ahmedabad_city, map/city3): streamed blocks, Blender facades, outline walls, kept off the game\'s roads and plots; the game\'s own city buildings and region trees off where it reaches','index.html',["MAPD+'city3/index.json'",'function c3Frame(','c3Frame();','function* c3Segs(','function* c3TileGen(','for(const b of (C3?[]:t.b))','if(!C3)for(const A of [NAROL','if(C3){MAPR.buildings=MAPR.buildings.filter(b=>!c3In(','C3H.ready=true;','function* c3DetGen(','c3DetShow();','function c3hJ(','c3DetDrop(t);']],
 ['Kankaria in four parts with their own texture sheets; small pieces (lettering, lamps, bulbs) carry their colour in their corners and glow in it','index.html',['const KK_PARTS=','function kkVcGlow(','for(const k of KK_PARTS)','texHalf(q.map,2048)']],
 ['Cut-out leaves, grilles and jalis: alpha to coverage where there is multisampling','index.html',['window.a2cMat=function','window.__A2C=!LITE','forEach(window.a2cMat)']],
 ['Mission spots: Blender-city buildings that would stand on a case spot, clue or person are left out','index.html',['function c3StorySpots(','function c3StoryHit(','c3StoryHit(pts,cx,cz)','while(!SY.ok&&']],
 ['Story spots out of the place models: Kankaria by the road outside Kids City, the tunnel mouth beside it, Lal Darwaja on the road; chase and tail vehicles keep out of road dividers','index.html',['kank:{...AT(-9110,2457),lazy:true}','tunnel:Lz(-9190,2439)','const LD=AT(-11264,-291)','function runnerDiv(','runnerDiv(hx,hz,y,l.veh)']],
 ['Chase and tail routes that cross a road divider get a 14 m gap there (the van does not go through the railing, and you can follow it)','index.html',['function rdCut(','function rdInGap(','if(l.veh!==\'foot\')rdCut(pc.pts)','b.gap&&rdInGap(b,x,z)']],
 ['The sunrise start screen: the film, the name, the pickers and Start the story on the bar, the progress line with the MB loaded','index.html',['assets/ui/home/sunrise.mp4','hm-sun','hm-track',"'.hm-pct small'",'GROUPS.map(selHTML)']],
 ['Kankaria Lake (Blender): lake cut into the ground and city paving, water, island, causeway and bridge floors, edge wall, the model\'s trees, procedural lake and zoo off','index.html',['map/kankaria.json','function kkSetup(','kkFrame();','function kkTileGround(','if(KKM)kkSetup();else{','if(KKM)return kkHole(x,z);','if(KKM.trees)for(const t of KKM.trees)MAPR.trees.push(t)']],
 ['Corner office (the stepped Blender building) on its junction corner, the city buildings on its plot left out','index.html',['assets/city/landmarks/corner_office.glb','function cornerLoad(','if(cornerHit(b))continue;']],
 ['Blender-city facades (window bays from City 1.blend) on the kit buildings, lit at night','index.html',['function c1Facades(','.then(()=>{c1Facades();KIT.on=true;','if(m.userData.c1)m.emissiveIntensity=']],
 ['Physics: tyre friction (static/kinetic), grip-limited turning, slope gravity, mass-based impulses, wall slide','index.html',['function wallNormal(','const PMASS=','muS:2.2','fs+=9.8*P.slope*dt','m.muK*.95:m.muS']],
 ['Ads: random video screens (2 videos) and the picture ad on the roadside and rooftop hoardings, views counted','index.html',['function advFrame(','camps:[\'amdavad-life-ad\',\'amdavad-life-ad-v2\']','assets/ads/amdavad-life-ad-v2-image-1280x556.jpg','advFrame(dt);']],
 ['Birthday hoardings (Gujarati, Hindi) on random boards, kept at their own shape; walkers never wear the hero\'s clothes','index.html',['function adDraw(','assets/ads/bday-raju-gu.jpg','assets/ads/bday-chinka-hi.jpg','function heroFree(','p.look=heroFree(MPLIB.makeLook(']],
 ['About / contact / legal links, SEO','index.html',['id="legalNav"','application/ld+json','rel="canonical"']],
 ['Compressed models (meshopt decoder + loader wrapper)','index.html',['vendor/meshopt_decoder.js','setMeshoptDecoder(MeshoptDecoder)']],
 ['Opening story cannot be skipped','index.html',['introLock','SY.introT=G.time']],
 ['Opening briefing plays while loading','index.html',['function brief()','#brief{','INTRO_A_FULL']],
 ['Map chunks: LOD and tree re-packs walk only the chunks round the player','index.html',['L.grid=ENV.chunks(']],
 ['Chunk grid in the kit loader','assets/env/env.js',['ENV.chunks = function','set.grid.each(']],
 ['Only 10 tree models, sized per tree','index.html',['const TREE_VARY=']],
 ['River without mirror reflection on every device','index.html',['function phoneWater(w){if(!w)return;']],
 ['Site files for agents','robots.txt',['Sitemap:']],
];
let bad=0;for(const [name,file,need] of C){let t='';try{t=R(file)}catch(e){}
  const miss=need.filter(n=>!t.includes(n));if(miss.length){bad++;console.log('MISSING  '+name+'  ('+file+'): '+miss.join(' | '))}}
if(/^(<<<<<<<|>>>>>>>) /m.test(R('index.html')+R('live/loader.js'))){bad++;console.log('MISSING  unresolved merge markers (<<<<<<< / >>>>>>>) are still in the code')}
console.log(bad?bad+' problem(s): ask the author of each component above before you go on.':'OK: every listed component is still in place.');process.exit(bad?1:0);
