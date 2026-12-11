/* ======================================================================== */
/*  SHADERS                                                                 */
/* ======================================================================== */
boot('compiling shaders…', 68);

const GLSL_COMMON = `
precision highp float;
uniform vec3 uEye, uSunDir, uSunCol, uSkyCol, uGroundCol, uFogCol;
uniform float uFogDens, uNight, uGold, uTime, uShadowOn, uShadowTexel;
uniform mat4 uShadowVP;
uniform sampler2D uShadowTex;

float hs1(float n){
  float p = fract(n*0.1031);
  p *= p + 33.33; p *= p + p;
  return fract(p);
}
float hs2(vec2 p){
  vec3 q = fract(vec3(p.xyx)*0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y)*q.z);
}
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hs2(i), b=hs2(i+vec2(1,0)), c=hs2(i+vec2(0,1)), d=hs2(i+vec2(1,1));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float shadowAt(vec3 w, float ndl){
  if(uShadowOn < 0.5) return 1.0;
  vec4 sp = uShadowVP * vec4(w,1.0);
  vec3 c = sp.xyz/sp.w*0.5+0.5;
  if(c.x<0.004||c.x>0.996||c.y<0.004||c.y>0.996||c.z>=1.0) return 1.0;
  float bias = 0.0008 + 0.0034*(1.0-ndl);
  float s = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    float d = texture(uShadowTex, c.xy + vec2(float(x),float(y))*uShadowTexel).r;
    s += (c.z - bias > d) ? 0.0 : 1.0;
  }
  return s/9.0;
}
vec3 shade(vec3 albedo, vec3 n, vec3 w, float ao){
  float ndl = max(dot(n, uSunDir), 0.0);
  float sh = shadowAt(w, ndl);
  vec3 sun = uSunCol * ndl * sh;
  vec3 amb = mix(uGroundCol, uSkyCol, 0.5+0.5*n.y) * ao;
  return albedo * (sun + amb);
}
vec3 fogIt(vec3 col, vec3 w){
  vec3 dv = w - uEye;
  float d = length(dv);
  float f = 1.0 - exp(-d * uFogDens);
  f *= exp(-max(w.y - 8.0, 0.0) * 0.0019);
  vec3 fc = uFogCol + uSunCol * pow(max(dot(normalize(dv), uSunDir), 0.0), 7.0) * 0.26;
  return mix(col, fc, clamp(f, 0.0, 0.97));
}`;

/* ------------------------------------------------------------------ sky -- */
const SKY_VS = `#version 300 es
layout(location=0) in vec2 aP;
uniform mat4 uInvVP; uniform vec3 uEyeS;
out vec3 vRay;
void main(){
  gl_Position = vec4(aP, 1.0, 1.0);
  vec4 a = uInvVP * vec4(aP, -1.0, 1.0);
  vec4 b = uInvVP * vec4(aP,  1.0, 1.0);
  vRay = normalize(b.xyz/b.w - a.xyz/a.w);
}`;
const SKY_FS = `#version 300 es
${GLSL_COMMON}
uniform vec3 uZenith, uHoriz;
uniform float uMoonUp;
in vec3 vRay;
out vec4 o;
void main(){
  vec3 d = normalize(vRay);
  float h = max(d.y, -0.08);
  vec3 col = mix(uHoriz, uZenith, pow(clamp(h,0.0,1.0), 0.52));
  float sd = max(dot(d, uSunDir), 0.0);
  /* sun glow, then the disc */
  col += uSunCol * pow(sd, 7.0) * 0.42 * (1.0-uNight);
  col += uSunCol * pow(sd, 260.0) * 1.1;
  col += vec3(1.0,0.93,0.82) * smoothstep(0.99955, 0.99985, sd) * 26.0 * (1.0-uNight*0.8);
  /* haze thickening toward the horizon */
  col = mix(col, uHoriz*1.04, pow(1.0-clamp(h,0.0,1.0), 7.0)*0.85);
  /* moon */
  vec3 md = normalize(vec3(-uSunDir.x, uMoonUp, -uSunDir.z));
  float mdot = max(dot(d, md), 0.0);
  col += vec3(0.80,0.86,1.0) * smoothstep(0.9990, 0.99965, mdot) * 7.0 * uNight;
  col += vec3(0.42,0.52,0.78) * pow(mdot, 180.0) * 0.5 * uNight;
  /* stars, only where the sky is dark */
  if(uNight > 0.02 && d.y > -0.02){
    vec2 sc = d.xz / (abs(d.y)+0.22);
    vec2 g = floor(sc*78.0);
    float r = hs2(g);
    if(r > 0.9955){
      vec2 f = fract(sc*78.0) - 0.5 - (vec2(hs2(g+11.0), hs2(g+23.0))-0.5)*0.6;
      float s = exp(-dot(f,f)*110.0);
      float tw = 0.65 + 0.35*sin(uTime*1.7 + r*300.0);
      col += vec3(0.86,0.9,1.0) * s * tw * uNight * 2.2 * smoothstep(0.0,0.18,d.y);
    }
  }
  /* soft cloud band */
  float cl = vnoise(d.xz/(abs(d.y)+0.30)*1.4 + vec2(uTime*0.004, uTime*0.002));
  cl = smoothstep(0.52, 0.92, cl) * smoothstep(0.015, 0.33, d.y);
  vec3 ccol = mix(uHoriz*1.25, vec3(1.0,0.96,0.92), 0.45) * (1.0-uNight*0.84);
  ccol = mix(ccol, uSunCol*0.9+ccol*0.4, uGold*0.55);
  col = mix(col, ccol, cl*0.52);
  o = vec4(col, 1.0);
}`;

/* ------------------------------------------------------------ buildings -- */
const BLD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iA;   /* x z height rot   */
layout(location=3) in vec4 iB;   /* w d type seed    */
layout(location=4) in vec4 iC;   /* roofKind roofH lit grime */
uniform mat4 uVP;
out vec3 vW; out vec3 vN; out vec2 vUV; out vec2 vLoc;
flat out vec4 vI; flat out float vFace; flat out vec2 vWD;
void main(){
  float s = sin(iA.w), c = cos(iA.w);
  vec3 q = vec3(aPos.x*iB.x, aPos.y*iA.z, aPos.z*iB.y);
  vec3 r = vec3(q.x*c - q.z*s, q.y, q.x*s + q.z*c);
  vec3 w = r + vec3(iA.x, 0.0, iA.y);
  gl_Position = uVP * vec4(w, 1.0);
  vN = normalize(vec3(aNrm.x*c - aNrm.z*s, aNrm.y, aNrm.x*s + aNrm.z*c));
  vW = w;
  float face = aNrm.y > 0.5 ? 2.0 : (abs(aNrm.x) > 0.5 ? 1.0 : 0.0);
  vFace = face;
  vUV = vec2(face == 1.0 ? (aPos.z+0.5)*iB.y : (aPos.x+0.5)*iB.x, w.y);
  vLoc = aPos.xz;
  vWD = iB.xy;
  vI = vec4(iB.z, iB.w, iC.z, iC.w);
}`;

const BLD_FS = `#version 300 es
${GLSL_COMMON}
uniform vec3 uTypeCol[16];
uniform float uDetail;      /* 0 switches the facade detail off entirely */
in vec3 vW; in vec3 vN; in vec2 vUV; in vec2 vLoc;
flat in vec4 vI; flat in float vFace; flat in vec2 vWD;
out vec4 o;

void main(){
  int ti = int(vI.x + 0.5);
  float seed = vI.y, litFrac = vI.z, grime = vI.w;
  vec3 base = uTypeCol[ti];
  /* per-building tint so a street is never one flat colour */
  float t1 = hs1(seed*0.013), t2 = hs1(seed*0.029+4.0), t3 = hs1(seed*0.041+9.0);
  base *= 0.80 + 0.34*t1;
  base = mix(base, base*vec3(1.06,1.00,0.93), t2*0.55);
  base = mix(base, base*vec3(0.92,0.98,1.08), t3*0.40);

  float dist = length(vW - uEye);
  float det = uDetail * (1.0 - smoothstep(150.0, 430.0, dist));
  vec3 albedo = base;
  vec3 emis = vec3(0.0);
  float ao = 1.0, gloss = 0.0;

  if(vFace > 1.5){
    /* ------------------------------------------------- roof ------------- */
    vec2 mw = vec2((0.5-abs(vLoc.x))*vWD.x, (0.5-abs(vLoc.y))*vWD.y);
    float edge = min(mw.x, mw.y);
    albedo = mix(base*0.52, base*0.60, vnoise(vW.xz*0.35));
    albedo = mix(albedo, base*0.80, 1.0-smoothstep(0.30, 0.85, edge));   /* parapet cap */
    if(det > 0.01){
      /* plant, tanks and stains, as 2.6 m cells of clutter */
      vec2 g = floor(vW.xz/2.6);
      float r = hs2(g);
      if(r > 0.80) albedo = mix(albedo, vec3(0.42,0.45,0.48), det*0.85);
      else if(r > 0.72) albedo = mix(albedo, vec3(0.30,0.33,0.31), det*0.7);
      albedo *= 1.0 - 0.14*det*vnoise(vW.xz*0.55);
    }
    ao = 1.0;
  } else {
    /* ------------------------------------------------- facade ----------- */
    float u = vUV.x, v = vUV.y;
    float shopH = 3.7 + 1.4*hs1(seed*0.07+3.0);
    float floorH = 2.95 + 0.80*hs1(seed*0.137);
    float winW = 1.25 + 1.10*hs1(seed*0.251+7.0);
    /* soft street-canyon occlusion, and corner darkening */
    ao = mix(0.60, 1.0, smoothstep(0.0, 16.0, v));
    albedo *= 1.0 - 0.13*smoothstep(0.9, 0.0, min(u, abs(u - (vFace>0.5?vWD.y:vWD.x))));

    if(det > 0.01){
      float aaU = max(fwidth(u/winW), 0.002)*1.1;
      float aaV = max(fwidth(v/floorH), 0.002)*1.1;
      if(v > shopH){
        float fy = (v - shopH)/floorH, fl = floor(fy), wy = fy - fl;
        float fx = u/winW, wi = floor(fx), wx = fx - wi;
        float mx = 0.225, my = 0.265;
        float win = smoothstep(mx-aaU, mx+aaU, wx) * (1.0 - smoothstep(1.0-mx-aaU, 1.0-mx+aaU, wx))
                  * smoothstep(my-aaV, my+aaV, wy) * (1.0 - smoothstep(0.84-aaV, 0.84+aaV, wy));
        win *= det;
        /* slab line between storeys */
        float slab = (1.0 - smoothstep(0.0, 0.055, wy)) * det;
        albedo *= 1.0 - 0.22*slab;
        /* glass by day: a dark sheet picking up the sky */
        float gt = hs1(seed*0.37+17.0);
        vec3 gTint = gt < 0.42 ? vec3(1.00,1.00,1.00)          /* plain */
                   : gt < 0.68 ? vec3(0.86,0.96,0.92)          /* green glass */
                   : gt < 0.86 ? vec3(1.06,0.94,0.76)          /* bronze */
                               : vec3(0.84,0.90,1.06);         /* blue */
        vec3 glass = mix(vec3(0.105,0.110,0.118), uSkyCol*0.95*gTint, 0.42);
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(uEye - vW))), 3.0);
        glass += uSkyCol*fres*0.85;
        albedo = mix(albedo, glass, win*0.92);
        gloss = win*0.9;
        /* night: the lights go on, one window at a time */
        if(uNight > 0.01){
          float r = hs2(vec2(wi*1.7 + seed, fl*2.3 + seed*0.37));
          float on = step(1.0 - litFrac, r);
          float warm = hs1(seed*0.3 + fl*0.11);
          vec3 lc = mix(vec3(1.00,0.80,0.52), vec3(0.80,0.95,0.92), step(0.55, warm));
          float br = 0.55 + 0.75*hs1(r*53.0);
          /* a few flicker, a few go dark for a moment */
          br *= 0.85 + 0.15*sin(uTime*(1.0+r*5.0) + r*90.0);
          emis += lc * win * on * br * uNight * 2.5;
        }
      } else {
        /* ---- ground floor: shopfront, awning, signage ---- */
        float glassBand = smoothstep(0.55, 0.85, v) * (1.0 - smoothstep(shopH-1.05, shopH-0.72, v));
        vec3 fcol = mix(vec3(0.135,0.145,0.165), uSkyCol*0.95, 0.38);
        albedo = mix(albedo*0.86, fcol, glassBand*0.85*det);
        gloss = glassBand*det*0.7;
        /* awning / fascia strip under the first floor */
        bool shoppy = (ti == 9 || ti == 4 || ti == 5 || ti == 2 || ti == 0);
        float hasAw = (shoppy ? step(0.30, hs1(seed*0.11+31.0)) : step(0.84, hs1(seed*0.11+31.0)));
        float awTop = shopH - 0.10 - 0.55*hs1(seed*0.23+8.0);
        float aw = hasAw * smoothstep(awTop-0.60, awTop-0.48, v) * (1.0 - smoothstep(awTop-0.10, awTop, v));
        float ah = hs1(seed*0.19+13.0);
        vec3 awc = ah < 0.3 ? vec3(0.70,0.12,0.10) : ah < 0.55 ? vec3(0.08,0.22,0.46)
                 : ah < 0.78 ? vec3(0.92,0.90,0.86) : vec3(0.10,0.34,0.22);
        float stripe = step(0.5, fract(u*0.9 + 0.25));
        awc = mix(awc, vec3(0.95), stripe*0.35);
        albedo = mix(albedo, awc, aw*det*0.95);
        if(uNight > 0.01){
          /* shop interiors spilling onto the pavement */
          float open = step(0.42, hs1(seed*0.57+2.0));
          emis += mix(vec3(1.0,0.86,0.62), vec3(0.86,0.98,0.95), hs1(seed*0.91))
                  * glassBand * det * open * uNight * 2.2 * litFrac;
        }
      }
      /* ---- vertical neon sign, Tokyo-style, on about a third of frontages ---- */
      float wantSign = step(0.66, hs1(seed*0.077+21.0));
      if(wantSign > 0.5){
        float sU = 1.2 + hs1(seed*0.33)* (max(vWD.x, vWD.y) - 2.4);
        float top = min(shopH + 9.0, 58.0);
        float band = (1.0 - smoothstep(0.34, 0.46, abs(u - sU))) *
                     smoothstep(shopH+0.1, shopH+0.6, v) * (1.0 - smoothstep(top-1.2, top, v));
        float sc = hs1(seed*0.61+5.0);
        vec3 nc = sc<0.25?vec3(1.0,0.22,0.28): sc<0.5?vec3(0.22,0.85,1.0)
                : sc<0.72?vec3(1.0,0.72,0.14): sc<0.88?vec3(0.45,1.0,0.45):vec3(0.95,0.35,1.0);
        /* the glyph rows on the sign */
        float rows = step(0.26, fract(v*0.78));
        albedo = mix(albedo, vec3(0.06), band*det*0.9);
        emis += nc * band * rows * det * (0.35 + 1.95*uNight) *
                (0.8 + 0.2*sin(uTime*2.3 + sc*40.0));
      }
      /* weathering: vertical streaks and a dirty plinth */
      float streak = vnoise(vec2(u*0.55, v*0.045)) * vnoise(vec2(u*2.3, v*0.012));
      albedo *= 1.0 - det*grime*0.30*smoothstep(0.35, 0.95, streak);
      albedo *= mix(0.88, 1.0, smoothstep(0.0, 2.6, v));
    } else {
      /* far away: no grid, just a hint of lit windows so the skyline twinkles */
      if(uNight > 0.01){
        float r = hs2(floor(vec2(u*0.42, v*0.34)) + seed);
        emis += mix(vec3(1.0,0.84,0.58), vec3(0.82,0.95,0.93), step(0.5, hs1(seed)))
                * step(1.0-litFrac*0.85, r) * uNight * 1.25;
      }
      ao = mix(0.70, 1.0, smoothstep(0.0, 16.0, vUV.y));
    }
  }

  vec3 col = shade(albedo, vN, vW, ao);
  if(gloss > 0.01){
    vec3 vd = normalize(uEye - vW);
    vec3 hv = normalize(vd + uSunDir);
    col += uSunCol * pow(max(dot(normalize(vN), hv), 0.0), 60.0) * gloss * 0.55
           * shadowAt(vW, 1.0);
  }
  col += emis;
  o = vec4(fogIt(col, vW), 1.0);
}`;

/* --------------------------------------------------------- gable roofs --- */
const ROOF_VS = `#version 300 es
layout(location=0) in vec3 aPos;      /* prism: x,z in [-.5,.5], y in [0,1] */
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iA;
layout(location=3) in vec4 iB;
layout(location=4) in vec4 iC;
uniform mat4 uVP;
out vec3 vW; out vec3 vN; out vec2 vUV; flat out vec4 vI;
void main(){
  float kind = iC.x;
  if(kind < 0.5){ gl_Position = vec4(2.0,2.0,2.0,1.0); vW=vec3(0); vN=vec3(0,1,0); vUV=vec2(0); vI=vec4(0); return; }
  float over = kind > 2.5 ? 1.34 : 1.14;            /* temples overhang more */
  float sw = iB.x*over, sd = iB.y*over;
  /* kind 2 turns the ridge 90 degrees */
  vec3 lp = aPos;
  if(kind > 1.5 && kind < 2.5) lp = vec3(aPos.z, aPos.y, aPos.x);
  vec3 ln = aNrm;
  if(kind > 1.5 && kind < 2.5) ln = vec3(aNrm.z, aNrm.y, aNrm.x);
  vec3 q = vec3(lp.x*sw, lp.y*iC.y, lp.z*sd);
  float s = sin(iA.w), c = cos(iA.w);
  vec3 r = vec3(q.x*c - q.z*s, q.y + iA.z, q.x*s + q.z*c);
  vec3 w = r + vec3(iA.x, 0.0, iA.y);
  gl_Position = uVP*vec4(w,1.0);
  vec3 n2 = normalize(vec3(ln.x/max(sw,0.001), ln.y/max(iC.y,0.001), ln.z/max(sd,0.001)));
  vN = normalize(vec3(n2.x*c - n2.z*s, n2.y, n2.x*s + n2.z*c));
  vW = w; vUV = vec2(lp.x*sw, lp.z*sd); vI = vec4(iB.z, iB.w, iC.x, iC.y);
}`;
const ROOF_FS = `#version 300 es
${GLSL_COMMON}
uniform float uDetail;
in vec3 vW; in vec3 vN; in vec2 vUV; flat in vec4 vI;
out vec4 o;
void main(){
  float seed = vI.y, kind = vI.z;
  float t = hs1(seed*0.023);
  /* kawara tile: blue-grey, brown, or dark green */
  vec3 c = t<0.46 ? vec3(0.185,0.205,0.235) : t<0.72 ? vec3(0.235,0.190,0.160)
         : t<0.88 ? vec3(0.150,0.185,0.165) : vec3(0.300,0.300,0.310);
  if(kind > 2.5) c = vec3(0.120,0.135,0.150);
  float det = uDetail*(1.0 - smoothstep(70.0, 190.0, length(vW-uEye)));
  /* tile courses running down the slope */
  float rows = sin(vUV.y*7.4)*0.5+0.5;
  c *= 1.0 - det*0.16*smoothstep(0.55,1.0,rows);
  c *= 0.92 + 0.16*vnoise(vW.xz*0.30);
  vec3 col = shade(c, vN, vW, 1.0);
  o = vec4(fogIt(col, vW), 1.0);
}`;

/* ------------------------------------------------------- roads + ground -- */
const ROAD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;      /* s along the road, lateral -1..1 */
layout(location=2) in vec3 aMeta;    /* halfWidth, tier, kind */
uniform mat4 uVP;
out vec3 vW; out vec2 vUV; flat out vec3 vM;
void main(){ gl_Position = uVP*vec4(aPos,1.0); vW=aPos; vUV=aUV; vM=aMeta; }`;
const ROAD_FS = `#version 300 es
${GLSL_COMMON}
uniform float uDetail;
in vec3 vW; in vec2 vUV; flat in vec3 vM;
out vec4 o;
void main(){
  float hw = vM.x, tier = vM.y, kind = vM.z;
  float dist = length(vW - uEye);
  float det = uDetail*(1.0 - smoothstep(170.0, 480.0, dist));
  vec3 c;
  float ao = 1.0;
  if(kind > 2.5){
    /* bare ground between the buildings */
    float n = vnoise(vW.xz*0.035)*0.65 + vnoise(vW.xz*0.12)*0.35;
    c = mix(vec3(0.150,0.146,0.136), vec3(0.205,0.198,0.182), n);
    ao = 0.88;
  } else if(kind > 0.5 && kind < 1.5){
    /* pavement: pale concrete slabs with a kerb edge */
    c = vec3(0.206,0.203,0.192);
    if(det > 0.01){
      vec2 g = floor(vec2(vUV.x*0.55, vUV.y*2.0));
      c *= 0.93 + 0.14*hs2(g);
      float joint = smoothstep(0.03,0.0,abs(fract(vUV.x*0.55)-0.5)-0.47);
      c *= 1.0 - 0.3*joint*det;
      c *= 1.0 - 0.22*det*smoothstep(0.72, 1.0, abs(vUV.y));
    }
    ao = 0.80;
  } else {
    /* carriageway */
    float lat = vUV.y*hw;
    float n = vnoise(vW.xz*0.22)*0.5 + vnoise(vW.xz*0.055)*0.5;
    c = mix(vec3(0.062,0.063,0.068), vec3(0.108,0.108,0.114), n);
    if(tier <= 2.5) c *= 1.06;
    if(det > 0.01 && kind < 0.5){
      float aa = max(fwidth(vUV.x), 0.02);
      /* centre line: dashed white, Japanese style */
      float centre = (1.0 - smoothstep(0.10, 0.22, abs(lat))) *
                     step(0.45, fract(vUV.x/9.0)) * step(2.5, 7.0-tier);
      /* solid edge lines */
      float edge = 1.0 - smoothstep(0.08, 0.20, abs(abs(lat) - (hw-0.55)));
      float paint = clamp(centre + edge*0.85, 0.0, 1.0) * det;
      c = mix(c, vec3(0.62,0.61,0.57), paint*0.85);
      /* tyre polish in the wheel tracks */
      float tr = exp(-pow((abs(lat)-hw*0.45)*2.2, 2.0));
      c *= 1.0 + 0.055*tr*det;
      c *= 1.0 + 0.05*det*(vnoise(vec2(vUV.x*0.35, lat*0.45)) - 0.5);
    }
    ao = 0.86;
  }
  vec3 col = shade(c, vec3(0,1,0), vW, ao);
  /* wet sheen after dark — the asphalt picks up the sky */
  col += uSkyCol * 0.05 * uNight * (kind < 0.5 ? 1.0 : 0.4);
  o = vec4(fogIt(col, vW), 1.0);
}`;

/* ------------------------------------------- props: cars, people, poles -- */
const PROP_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iP;   /* x y z rotY  */
layout(location=3) in vec4 iS;   /* sx sy sz rotX */
layout(location=4) in vec4 iCol; /* r g b emissive */
uniform mat4 uVP;
out vec3 vW; out vec3 vN; flat out vec4 vC; out vec3 vL;
void main(){
  vec3 q = aPos * iS.xyz;
  vec3 n = aNrm / max(iS.xyz, vec3(0.001));
  float cx = cos(iS.w), sx = sin(iS.w);
  q = vec3(q.x, q.y*cx - q.z*sx, q.y*sx + q.z*cx);
  n = vec3(n.x, n.y*cx - n.z*sx, n.y*sx + n.z*cx);
  float cy = cos(iP.w), sy = sin(iP.w);
  q = vec3(q.x*cy + q.z*sy, q.y, -q.x*sy + q.z*cy);
  n = vec3(n.x*cy + n.z*sy, n.y, -n.x*sy + n.z*cy);
  vec3 w = q + iP.xyz;
  gl_Position = uVP*vec4(w,1.0);
  vW = w; vN = normalize(n); vC = iCol; vL = aPos;
}`;
const PROP_FS = `#version 300 es
${GLSL_COMMON}
in vec3 vW; in vec3 vN; flat in vec4 vC; in vec3 vL;
out vec4 o;
void main(){
  vec3 col = shade(vC.rgb, vN, vW, 0.92);
  vec3 vd = normalize(uEye - vW);
  vec3 hv = normalize(vd + uSunDir);
  col += uSunCol * pow(max(dot(vN, hv),0.0), 48.0) * 0.30 * shadowAt(vW, 1.0);
  col += vC.rgb * vC.a;
  o = vec4(fogIt(col, vW), 1.0);
}`;

/* ------------------------------------------------- additive light pools -- */
const POOL_VS = `#version 300 es
layout(location=0) in vec2 aP;
layout(location=1) in vec4 iP;    /* x y z radius */
layout(location=2) in vec4 iC;    /* r g b strength */
uniform mat4 uVP;
out vec2 vP; flat out vec4 vC;
void main(){
  vec3 w = vec3(iP.x + aP.x*iP.w, iP.y, iP.z + aP.y*iP.w);
  gl_Position = uVP*vec4(w,1.0);
  vP = aP; vC = iC;
}`;
const POOL_FS = `#version 300 es
precision highp float;
in vec2 vP; flat in vec4 vC; out vec4 o;
void main(){
  float r = length(vP);
  float a = pow(max(1.0-r, 0.0), 2.7);
  o = vec4(vC.rgb * a * vC.a, 1.0);
}`;

/* -------------------------------------------------------------- beacon --- */
const BEAC_VS = `#version 300 es
layout(location=0) in vec3 aP;
uniform mat4 uVP; uniform vec3 uAt; uniform float uH, uR;
out float vY; out vec3 vW;
void main(){
  vec3 w = vec3(uAt.x + aP.x*uR, aP.y*uH, uAt.z + aP.z*uR);
  gl_Position = uVP*vec4(w,1.0);
  vY = aP.y; vW = w;
}`;
const BEAC_FS = `#version 300 es
precision highp float;
uniform vec3 uCol; uniform float uFade, uTimeB;
in float vY; in vec3 vW; out vec4 o;
void main(){
  float a = pow(1.0-vY, 1.5) * 0.55;
  a *= 0.72 + 0.28*sin(uTimeB*2.6 - vY*7.0);
  o = vec4(uCol*a*uFade, 1.0);
}`;

/* -------------------------------------------------------------- shadow --- */
const SH_FS = `#version 300 es
precision highp float;
void main(){}`;
const SH_BLD_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 iA;
layout(location=3) in vec4 iB;
uniform mat4 uVP;
void main(){
  float s = sin(iA.w), c = cos(iA.w);
  vec3 q = vec3(aPos.x*iB.x, aPos.y*iA.z, aPos.z*iB.y);
  vec3 r = vec3(q.x*c - q.z*s, q.y, q.x*s + q.z*c);
  gl_Position = uVP*vec4(r + vec3(iA.x,0.0,iA.y), 1.0);
}`;
const SH_PROP_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 iP;
layout(location=3) in vec4 iS;
uniform mat4 uVP;
void main(){
  vec3 q = aPos*iS.xyz;
  float cx = cos(iS.w), sx = sin(iS.w);
  q = vec3(q.x, q.y*cx - q.z*sx, q.y*sx + q.z*cx);
  float cy = cos(iP.w), sy = sin(iP.w);
  q = vec3(q.x*cy + q.z*sy, q.y, -q.x*sy + q.z*cy);
  gl_Position = uVP*vec4(q + iP.xyz, 1.0);
}`;

/* ---------------------------------------------------------------- post --- */
const FS_QUAD_VS = `#version 300 es
layout(location=0) in vec2 aP;
out vec2 vT;
void main(){ vT = aP*0.5+0.5; gl_Position = vec4(aP,0.0,1.0); }`;

const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform float uThr, uKnee;
in vec2 vT; out vec4 o;
void main(){
  vec3 c = texture(uSrc, vT).rgb;
  if(!(c.r >= 0.0) || !(c.g >= 0.0) || !(c.b >= 0.0)){ o = vec4(0.0,0.0,0.0,1.0); return; }
  c = min(c, vec3(64.0));
  float l = max(max(c.r,c.g),c.b);
  float s = clamp((l - uThr)/max(uKnee,0.001), 0.0, 1.0);
  o = vec4(c*s*s, 1.0);
}`;
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uDir;
in vec2 vT; out vec4 o;
void main(){
  vec3 s = texture(uSrc, vT).rgb*0.2270270270;
  s += (texture(uSrc, vT + uDir*1.3846153846).rgb + texture(uSrc, vT - uDir*1.3846153846).rgb)*0.3162162162;
  s += (texture(uSrc, vT + uDir*3.2307692308).rgb + texture(uSrc, vT - uDir*3.2307692308).rgb)*0.0702702703;
  o = vec4(s, 1.0);
}`;
const COMP_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uBloom1, uBloom2;
uniform float uExposure, uBloomAmt, uLift, uGain, uVig, uNightC, uGrain, uTimeC;
uniform vec2 uPx;
in vec2 vT; out vec4 o;
vec3 aces(vec3 x){
  const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
}
void main(){
  vec3 c = texture(uSrc, vT).rgb;
  if(!(c.r >= 0.0) || !(c.g >= 0.0) || !(c.b >= 0.0)) c = vec3(0.0);
  if(uBloomAmt > 0.001){
    vec3 bl = texture(uBloom1, vT).rgb*0.62 + texture(uBloom2, vT).rgb*0.38;
    if(bl.r >= 0.0 && bl.g >= 0.0 && bl.b >= 0.0) c += bl * uBloomAmt;
  }
  c *= uExposure;
  c = max(c - uLift, 0.0) * uGain;
  /* a cool lift in the shadows at night, warm highlights by day */
  float l = dot(c, vec3(0.299,0.587,0.114));
  c = mix(c, c*vec3(0.88,0.96,1.14), uNightC*0.55*(1.0-smoothstep(0.0,0.35,l)));
  c = aces(c);
  /* saturation */
  c = mix(vec3(dot(c, vec3(0.299,0.587,0.114))), c, 1.12);
  /* vignette */
  vec2 q = vT - 0.5;
  c *= 1.0 - uVig*dot(q,q)*1.25;
  /* grain, strongest at night where it hides banding */
  vec3 gq = fract(vec3(vT.xyx + uTimeC)*vec3(443.897, 441.423, 437.195));
  gq += dot(gq, gq.yzx + 19.19);
  float g = fract((gq.x + gq.y)*gq.z);
  vec3 srgb = pow(max(c, 0.0), vec3(1.0/2.2));
  o = vec4(srgb + (g - 0.5)*uGrain, 1.0);
}`;
