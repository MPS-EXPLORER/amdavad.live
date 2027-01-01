// node tools/city3_edges.js : run after city3_export.py. The houses of a city block that stand on a street of a NEIGHBOURING block
// (blocks stream in one by one, so the game cannot see these itself) -> "edge": {"<pi>_<pj>": [building, ...]} in map/city3/index.json; c3Prep leaves them out.
const fs=require('fs'),path=require('path'),D=path.join(__dirname,'..','map','city3'),IX=path.join(D,'index.json'),p4=n=>(n+3)&~3;
const j=JSON.parse(fs.readFileSync(IX)),B=new Map(),G=new Map(),GC=40;
for(const q of j.blocks){const id=q[0]+'_'+q[1],f=fs.readFileSync(path.join(D,id+'.bin')),buf=f.buffer.slice(f.byteOffset,f.byteOffset+f.length),[,,nt,nb,nv,ntr,nr,np]=new Int32Array(buf,0,8);
  let o=32;const tab=new Int32Array(buf,o,nt*10);o+=nt*40;const bN=new Uint8Array(buf,o,nb);o+=p4(nb)+p4(nb*2)+p4(nb)+p4(nb*2);const bV=new Int16Array(buf,o,nv*2);o+=p4(nv*4)+p4(ntr*4)+p4(ntr)+p4(ntr)+p4(nr);
  const rW=new Uint8Array(buf,o,nr);o+=p4(nr);const rN=new Uint16Array(buf,o,nr);o+=p4(nr*2);const rP=new Int16Array(buf,o,np*2),H=[];let v=0;
  for(let k=0;k<nt;k++){const t=tab.subarray(k*10,k*10+10),cx=(t[0]+.5)*400,cz=(t[1]+.5)*400;
    for(let i=t[2];i<t[2]+t[3];i++){const P=[];for(let a=0;a<bN[i];a++,v++)P.push([cx+bV[v*2]/10,cz+bV[v*2+1]/10]);H.push([i,P])}
    let pp=t[9];for(let r=t[7];r<t[7]+t[8];r++){for(let a=1;a<rN[r];a++){const w=(pp+a)*2,s=[cx+rP[w-2]/10,cz+rP[w-1]/10,cx+rP[w]/10,cz+rP[w+1]/10,rW[r]/8-.15,id],e=s[4];
        for(let x=Math.floor((Math.min(s[0],s[2])-e)/GC);x<=Math.floor((Math.max(s[0],s[2])+e)/GC);x++)for(let z=Math.floor((Math.min(s[1],s[3])-e)/GC);z<=Math.floor((Math.max(s[1],s[3])+e)/GC);z++){const c=x+','+z;(G.get(c)||G.set(c,[]).get(c)).push(s)}}pp+=rN[r]}}
  B.set(id,H)}
const pd=(x,z,a,b,c,d)=>{const dx=c-a,dz=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(a+dx*t-x,b+dz*t-z)};
const side=(a,b,c,d,x,z)=>(c-a)*(z-b)-(d-b)*(x-a),inP=(P,x,z)=>{let c=false;for(let i=0,k=P.length-1;i<P.length;k=i++){const a=P[i],q=P[k];if((a[1]>z)!==(q[1]>z)&&x<(q[0]-a[0])*(z-a[1])/(q[1]-a[1])+a[0])c=!c}return c};
const on=(P,s)=>{const [a,b,c,d,e]=s;if(inP(P,a,b))return true;for(let i=0,k=P.length-1;i<P.length;k=i++){const p=P[i],q=P[k];
  if(pd(p[0],p[1],a,b,c,d)<e||pd(a,b,...p,...q)<e||pd(c,d,...p,...q)<e||(side(a,b,c,d,...p)*side(a,b,c,d,...q)<0&&side(...p,...q,a,b)*side(...p,...q,c,d)<0))return true}return false};
console.assert(on([[0,0],[4,0],[4,4],[0,4]],[-9,2,9,2,1])&&on([[0,0],[4,0],[4,4],[0,4]],[-9,-.5,9,-.5,1])&&!on([[0,0],[4,0],[4,4],[0,4]],[-9,-2,9,-2,1]),'on() is wrong');
const edge={};let n=0;for(const [id,H] of B)for(const [i,P] of H){const S=new Set(),X=P.map(p=>p[0]),Z=P.map(p=>p[1]);
  for(let x=Math.floor(Math.min(...X)/GC);x<=Math.floor(Math.max(...X)/GC);x++)for(let z=Math.floor(Math.min(...Z)/GC);z<=Math.floor(Math.max(...Z)/GC);z++)for(const s of G.get(x+','+z)||[])if(s[5]!==id)S.add(s);
  for(const s of S)if(on(P,s)){(edge[id]=edge[id]||[]).push(i);n++;break}}
j.edge=edge;fs.writeFileSync(IX,JSON.stringify(j));console.log(n,'houses on a neighbouring block\'s street, in',Object.keys(edge).length,'blocks')
