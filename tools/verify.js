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
