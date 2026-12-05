'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem('revela.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('revela.' + k, JSON.stringify(v)); } catch {} }
};
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cl01 = v => clamp(v, 0, 1);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------- photo store (IndexedDB) ---------- */
const DB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('revela', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('photos', mode), q = fn(t.objectStore('photos'));
      t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  return { all: () => tx('readonly', s => s.getAll()), get: id => tx('readonly', s => s.get(id)),
           put: o => tx('readwrite', s => s.put(o)), del: id => tx('readwrite', s => s.delete(id)) };
})();

/* ---------- edit model ---------- */
const D = { ex:0, co:0, hi:0, sh:0, wh:0, bl:0, te:0, ti:0, vi:0, sa:0, cl:0, dh:0, vg:0, gr:0, fa:0, sp:0, nr:0 };
const G = {
  luz: { t:'Luz', r:[['ex','Exposición',-3,3,.01],['co','Contraste'],['hi','Altas luces'],['sh','Sombras'],['wh','Blancos'],['bl','Negros']] },
  color: { t:'Color', r:[['te','Temperatura'],['ti','Matiz'],['vi','Intensidad'],['sa','Saturación']] },
  efectos: { t:'Efectos', r:[['cl','Claridad'],['dh','Quitar neblina'],['vg','Viñeta'],['gr','Grano',0],['fa','Desvanecer',0]] },
  detalle: { t:'Detalle', r:[['sp','Enfoque',0],['nr','Reducción de ruido',0]] }
};
const BANDS = [['Rojo',0,'#e5483b'],['Naranja',30,'#f08a2c'],['Amarillo',60,'#e8cf3a'],['Verde',120,'#4cbf55'],
               ['Aguamarina',180,'#33c2c0'],['Azul',225,'#3d72e0'],['Morado',270,'#8a55d8'],['Magenta',315,'#d64bb4']];
const GZ = [['s','Sombras'],['m','Medios'],['h','Luces'],['a','Global']];
const KADJ = [['ex','Exposición',-3,3,.01],['co','Contraste'],['hi','Altas luces'],['sh','Sombras'],['wh','Blancos'],['bl','Negros'],
              ['te','Temperatura'],['ti','Matiz'],['sa','Saturación'],['tx','Textura'],['cl','Claridad'],['dh','Quitar neblina']];
const KGRP = { luz: ['ex','co','hi','sh','wh','bl'], color: ['te','ti','sa'], textura: ['tx','cl','dh'] };
const KA0 = () => Object.fromEntries(KADJ.map(a => [a[0], 0]));
const KNAME = { object:'Objeto', brush:'Pincel', linear:'Lineal', radial:'Radial', sky:'Cielo', veg:'Vegetación', build:'Edificios', water:'Agua', mount:'Montañas', ground:'Suelo', person:'Personas', lum:'Luminancia' };
const P = [
  { n:'Original', p:{} }, { n:'Auto', p:{} },
  { n:'Vívido', p:{ co:20, vi:40, sa:10, cl:15, sh:15, hi:-15 } },
  { n:'Cálido', p:{ te:30, ti:6, vi:12, fa:8 } },
  { n:'Frío', p:{ te:-30, ti:-4, co:10, hi:-10 } },
  { n:'Mate', p:{ fa:60, co:-15, sa:-15, sh:20 } },
  { n:'Película', p:{ fa:30, gr:35, te:12, co:12, sa:-12, vg:-20 }, cv:{ m:[[0,0],[.25,.2],[.75,.8],[1,1]] } },
  { n:'Atardecer', p:{ te:45, ti:15, vi:30, ex:.15, hi:-20, vg:-25 }, m:{ s:[10,25,10,0,0,0,0,0] } },
  { n:'Cine', p:{ co:15, sa:-10, hi:-20 }, g:{ s:{ h:195, s:45, l:-5 }, h:{ h:35, s:40, l:5 } } },
  { n:'Dramático', p:{ co:40, cl:50, dh:20, vg:-45, hi:-40, sh:30, sa:-15 } },
  { n:'Nórdico', p:{ te:-15, sa:-35, fa:25, ex:.2, co:-10 } },
  { n:'Verde bosque', p:{ co:10, sh:15, te:-5 }, m:{ h:[0,0,-20,15,0,0,0,0], s:[0,-10,-20,-25,0,0,0,0], l:[0,0,0,-15,0,0,0,0] } },
  { n:'Cielo azul', p:{ dh:15, vi:15 }, m:{ s:[0,0,0,0,15,30,0,0], l:[0,0,0,0,-10,-25,0,0] } },
  { n:'Sepia', p:{ sa:-100, co:10, fa:20 }, g:{ a:{ h:35, s:45, l:0 } } },
  { n:'B/N', p:{ sa:-100, co:25, cl:20 } },
  { n:'B/N suave', p:{ sa:-100, fa:40, co:-10, gr:20 } }
];
const AR = [['Original',0],['1:1',1],['4:5',.8],['3:2',1.5],['16:9',16/9],['9:16',9/16]];
const ID = () => [[0,0],[1,1]];
const Z8 = () => Array(8).fill(0);
const GR0 = () => ({ s:{ h:220, s:0, l:0 }, m:{ h:30, s:0, l:0 }, h:{ h:45, s:0, l:0 }, a:{ h:30, s:0, l:0 }, b:50, ba:0 });
const fresh = () => ({ p:{...D}, cv:{ m:ID(), r:ID(), g:ID(), b:ID() }, m:{ h:Z8(), s:Z8(), l:Z8() }, g:GR0(), k:[], h:[], c:{ k:0, f:0, th:0, ar:0, pv:0, ph:0 }, pre:'Original' });
const mergeG = g => { const f = GR0(); g = g || {}; return { s:{...f.s, ...g.s}, m:{...f.m, ...g.m}, h:{...f.h, ...g.h}, a:{...f.a, ...g.a}, b: g.b ?? f.b, ba: g.ba ?? f.ba }; };
const norm = s => { const f = fresh(); s = s || {}; return { p:{...f.p, ...s.p}, cv:{...f.cv, ...s.cv}, m:{...f.m, ...s.m}, g: mergeG(s.g), k: (s.k || []).map(m => ({ ...m, a:{ ...KA0(), ...m.a } })), h: s.h || [], c:{...f.c, ...s.c}, pre: s.pre ?? null }; };
const look = s => JSON.parse(JSON.stringify({ p:s.p, cv:s.cv, m:s.m, g:s.g }));
const presetLook = pr => { const f = fresh(); return { p:{...D, ...pr.p}, cv:{...f.cv, ...(pr.cv || {})}, m:{...f.m, ...(pr.m || {})}, g: mergeG(pr.g) }; };
const DEFAULT = JSON.stringify({ ...look(fresh()), k: [], h: [], c: fresh().c });
const isDefault = s => JSON.stringify({ ...look(s), k: s.k || [], h: s.h || [], c: { ...fresh().c, ...s.c } }) === DEFAULT;

/* ---------- render engine (WebGL) ---------- */
const cv = $('#cv');
const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
if (!gl) { document.body.innerHTML = '<p class="fatal">Este navegador no admite WebGL, que Revela necesita para procesar fotos. Prueba con Safari actualizado.</p>'; return; }
const VS = 'attribute vec2 a;varying vec2 o;void main(){o=a;gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,0.,1.);}';
const MAXV = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) || 224, NS = clamp(Math.floor((MAXV - 150) / 3), 1, 24);
const FS = `#define NS ${NS}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 o;uniform sampler2D img,blr,lut,mtx;uniform vec2 px,cs,ef,isz,gB;uniform vec3 vw;
uniform float th,k,fl,oa,uc,um,ug,kn,ov,ex,co,hi,sh,wh,bl,te,ti,vi,sa,cl,dh,vg,gr,fa,sp,nr;
uniform float mh[8],ms[8],ml[8],mc[8];
uniform vec4 gS,gM,gH,gG,kG1[8],kG2[8],kA1[8],kA2[8],kA3[8];
uniform vec2 gP;uniform float hn;uniform vec4 hP[NS],hQ[NS],hC[NS];
float L(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}
vec3 rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
vec2 src(vec2 q){if(fl>.5)q.x=1.-q.x;vec2 p=(q-.5)*cs;p/=1.+dot(gP,p)/max(ef.x,ef.y);float c=cos(th),s=sin(th);p=vec2(c*p.x-s*p.y,s*p.x+c*p.y);vec2 e=p/ef+.5;
 if(k>2.5)return vec2(1.-e.y,e.x);if(k>1.5)return 1.-e;if(k>.5)return vec2(e.y,1.-e.x);return e;}
vec3 T(vec2 u){vec3 c=texture2D(img,u).rgb;if(hn<.5)return c;float M=max(isz.x,isz.y);
 for(int i=0;i<NS;i++){if(float(i)>=hn)break;vec4 a=hP[i];float r=length((u-a.xy)*isz)/(a.z*M);
  if(r<1.){vec3 s=texture2D(img,u+hQ[i].xy-a.xy).rgb+hC[i].rgb;c=mix(c,s,1.-smoothstep(a.w,1.,r));}}
 return c;}
vec3 tone(vec3 c,vec3 b,float E,float Co,float Hi,float Sh,float Wh,float Bl,float Te,float Ti,float Cl,float Dh){
 float y=L(c);c+=(c-b)*Cl*(1.-pow(abs(y*2.-1.),2.));
 c=(c-Dh*.12)/(1.-Dh*.12);c=mix(vec3(L(c)),c,1.+Dh*.3);
 vec3 l=pow(max(c,0.),vec3(2.2))*exp2(E);l*=vec3(1.+Te*.25,1.-Ti*.2,1.-Te*.25);c=pow(max(l,0.),vec3(1./2.2));
 y=L(c);float ws=1.-smoothstep(0.,.6,y),hw=smoothstep(.45,1.,y);
 c=c*(1.+Sh*ws*1.1)+Sh*ws*.03;c*=1.+Hi*hw*.35;
 float bp=-Bl*.1,wp=1.-Wh*.2;c=(c-bp)/(wp-bp);c=clamp(c,0.,1.);
 if(Co>0.)c=mix(c,c*c*(3.-2.*c),Co);else c=(c-.5)*(1.+Co*.6)+.5;
 return c;}
void main(){vec2 q=(o-.5)/vw.x+.5+vw.yz;vec2 u=src(q);vec3 c=T(u);
 if(nr>0.){vec2 d=px*1.5;vec3 a=(T(u+d)+T(u-d)+T(u+vec2(d.x,-d.y))+T(u+vec2(-d.x,d.y)))*.25;c=mix(c,a,nr*(1.-smoothstep(.03,.18,length(a-c))));}
 if(sp>0.){vec3 n=(T(u+vec2(px.x,0.))+T(u-vec2(px.x,0.))+T(u+vec2(0.,px.y))+T(u-vec2(0.,px.y)))*.25;c+=(c-n)*sp*2.;}
 vec3 b=texture2D(blr,u).rgb;float y0=L(c);
 c=tone(c,b,ex,co,hi,sh,wh,bl,te,ti,cl,dh);
 float ow=0.;
 if(kn>.5){vec4 rm=texture2D(mtx,u);vec2 P=u*isz;float M=max(isz.x,isz.y);vec4 A=vec4(0.),B=vec4(0.),C=vec4(0.);
  for(int i=0;i<8;i++){if(float(i)>=kn)break;vec4 a=kG1[i],g=kG2[i];float w=0.;
   if(a.x<1.5){vec2 p0=g.xy*isz,dd=g.zw*isz-p0;w=1.-smoothstep(0.,1.,dot(P-p0,dd)/max(dot(dd,dd),1.));}
   else if(a.x<2.5){vec2 r=max(g.zw*M,vec2(1.));float d=length((P-vec2(g.x,g.y)*isz)/r);w=1.-smoothstep(1.-max(a.z,.01),1.,d);}
   else if(a.x<3.5){w=dot(rm,g);}
   else{w=smoothstep(g.x-g.z,g.x,y0)*(1.-smoothstep(g.y,g.y+g.z,y0));}
   w=mix(w,1.-w,a.y);A+=kA1[i]*w;B+=kA2[i]*w;C+=kA3[i]*w;if(abs(float(i)-ov)<.5)ow=w;}
  if(abs(C.w)>.001){vec2 d=px*2.;vec3 n=(T(u+vec2(d.x,0.))+T(u-vec2(d.x,0.))+T(u+vec2(0.,d.y))+T(u-vec2(0.,d.y)))*.25;c+=(T(u)-n)*clamp(C.w,-1.,1.)*(C.w>0.?2.5:1.);}
  c=tone(c,b,A.x,clamp(A.y,-1.,1.),A.z,A.w,C.y,C.z,B.x,B.y,B.w,C.x);
  c=mix(vec3(L(c)),c,1.+B.z);}
 c=mix(vec3(L(c)),c,1.+sa);
 float s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(L(c)),c,1.+vi*(1.-s)*1.2);
 c=clamp(c,0.,1.);
 if(um>.5){vec3 v=hsv(c);float H=v.x*360.,g=smoothstep(.02,.2,v.y),A=0.,B=0.,C=0.,W=0.;
  for(int i=0;i<8;i++){float dd=abs(mod(H-mc[i]+180.,360.)-180.);float w=max(0.,1.-dd/45.);A+=mh[i]*w;B+=ms[i]*w;C+=ml[i]*w;W+=w;}
  W=max(W,1.);A=A/W*g;B=B/W*g;C=C/W*g;
  v.x=fract(v.x+A*30./360.);v.y=clamp(v.y*(1.+B),0.,1.);v.z=clamp(v.z*(1.+C*.5),0.,1.);c=rgb(v);}
 if(ug>.5){float y=L(c),t=y-(.5-gB.y*.3),sw=.12+.3*gB.x,ws=1.-smoothstep(-sw,sw,t+.25),wh2=smoothstep(-sw,sw,t-.25),wm=clamp(1.-ws-wh2,0.,1.);
  c+=gS.rgb*ws+gM.rgb*wm+gH.rgb*wh2+gG.rgb+vec3(gS.w*ws+gM.w*wm+gH.w*wh2+gG.w);c=clamp(c,0.,1.);}
 if(uc>.5)c=vec3(texture2D(lut,vec2(c.r*.996+.002,.5)).r,texture2D(lut,vec2(c.g*.996+.002,.5)).g,texture2D(lut,vec2(c.b*.996+.002,.5)).b);
 c=c*(1.-fa*.18)+fa*.1;
 float r=length((q-.5)*vec2(oa,1.))/length(vec2(oa,1.)*.5),w=smoothstep(.3,1.05,r);
 if(vg<0.)c*=1.+vg*w*.9;else c=mix(c,vec3(1.),vg*w*.8);
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*gr*.18;
 if(ov>-.5)c=mix(c,vec3(1.,.22,.15),ow*.55);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
function shd(t, s) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
const pg = gl.createProgram();
gl.attachShader(pg, shd(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, shd(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg);
if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pg));
gl.useProgram(pg);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0,1,0,0,1,0,1,1,0,1,1]), gl.STATIC_DRAW);
const al = gl.getAttribLocation(pg, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
const U = {}, un = n => U[n] || (U[n] = gl.getUniformLocation(pg, n));
function mkTex(i) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR],[gl.TEXTURE_MAG_FILTER, gl.LINEAR],[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([p, v]) => gl.texParameteri(gl.TEXTURE_2D, p, v));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return t;
}
const tI = mkTex(0), tB = mkTex(1), tL = mkTex(2), tM = mkTex(3);
gl.uniform1i(un('img'), 0); gl.uniform1i(un('blr'), 1); gl.uniform1i(un('lut'), 2); gl.uniform1i(un('mtx'), 3);
gl.uniform1fv(un('mc'), BANDS.map(b => b[1]));
const up = (i, t, s) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); };
const MAXT = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 4096);
let smallPx = null, iw = 0, ih = 0, loaded = null, anal = null, lutKey = '', small = null, rKey = '', rver = 0;
const R = new Map(); // raster masks: rid -> {w,h,d:Uint8Array}

function geo(st) {
  const c = st.c, W = c.k % 2 ? ih : iw, H = c.k % 2 ? iw : ih, r = c.ar || W / H, M = Math.max(W, H);
  const t = c.th * Math.PI / 180, co = Math.cos(t), si = Math.sin(t), gx = (c.ph || 0) / 100 * .8, gy = (c.pv || 0) / 100 * .8;
  // largest crop of ratio r whose corners, after perspective and rotation, stay inside the photo
  const fits = h => { const w = r * h; for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { let x = sx * w / 2, y = sy * h / 2; const d = 1 + (gx * x + gy * y) / M; if (d <= .05) return false; x /= d; y /= d;
    if (Math.abs(co * x - si * y) > W / 2 + 1e-6 || Math.abs(si * x + co * y) > H / 2 + 1e-6) return false; } return true; };
  let lo = 0, hi = Math.min(H, W / r) * 1.001; for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
  return { W, H, cw: r * lo, ch: lo, M, gx, gy };
}
function mono(Pt) {
  const n = Pt.length, xs = Pt.map(p => p[0]), ys = Pt.map(p => p[1]), d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i+1] - ys[i]) / Math.max(xs[i+1] - xs[i], 1e-6);
  m[0] = d[0]; m[n-1] = d[n-2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i-1] * d[i] <= 0 ? 0 : (d[i-1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i+1] = 0; continue; }
    const a = m[i] / d[i], b = m[i+1] / d[i], q = a*a + b*b;
    if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * d[i]; m[i+1] = t * b * d[i]; }
  }
  const out = new Float32Array(256); let j = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= xs[0]) { out[i] = ys[0]; continue; }
    if (x >= xs[n-1]) { out[i] = ys[n-1]; continue; }
    while (x > xs[j+1]) j++;
    const h = xs[j+1] - xs[j], t = (x - xs[j]) / h, t2 = t*t, t3 = t2*t;
    out[i] = (2*t3 - 3*t2 + 1) * ys[j] + (t3 - 2*t2 + t) * h * m[j] + (-2*t3 + 3*t2) * ys[j+1] + (t3 - t2) * h * m[j+1];
  }
  return out;
}
function setLUT(cvv) {
  const key = JSON.stringify(cvv); if (key === lutKey) return; lutKey = key;
  const M = mono(cvv.m), C = ['r','g','b'].map(c => mono(cvv[c])), u8 = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) { const mi = Math.round(cl01(M[i]) * 255); C.forEach((A, j) => u8[i*4 + j] = Math.round(cl01(A[mi]) * 255)); u8[i*4 + 3] = 255; }
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tL);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, u8);
}
function setRaster(rids) {
  const key = rids.join(',') + '#' + rver; if (key === rKey) return; rKey = key;
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tM);
  const first = rids.map(r => R.get(r)).find(Boolean);
  if (!first) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return; }
  const { w, h } = first, out = new Uint8Array(w * h * 4);
  rids.forEach((rid, c) => { const r = R.get(rid); if (!r || r.w !== w || r.h !== h) return; const d = r.d; for (let i = 0, j = c; i < d.length; i++, j += 4) out[j] = d[i]; });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
}
function hueRGB(h) { const f = n => { const k = (n + h / 30) % 12; return .5 - .5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
function gradeVec(z) { const c = hueRGB(z.h), y = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], s = z.s / 100 * .3; return [(c[0] - y) * s, (c[1] - y) * s, (c[2] - y) * s, z.l / 100 * .15]; }
const gradeOn = g => ['s','m','h','a'].some(z => g[z].s || g[z].l);
function setMasks(k, ovIdx) {
  const n = Math.min(k.length, 8), G1 = new Float32Array(32), G2 = new Float32Array(32), A1 = new Float32Array(32), A2 = new Float32Array(32), A3 = new Float32Array(32), rids = [];
  k.slice(0, 8).forEach((m, i) => {
    let type = 3, g = [0, 0, 0, 0];
    if (m.t === 'linear') { type = 1; g = m.g; }
    else if (m.t === 'radial') { type = 2; g = m.g; }
    else if (m.t === 'lum') { type = 4; g = [m.g[0], m.g[1], Math.max(m.g[2], .005), 0]; }
    else { let c = rids.indexOf(m.rid); if (c < 0 && rids.length < 4) { rids.push(m.rid); c = rids.length - 1; } if (c >= 0) g[c] = 1; }
    const a = m.a;
    G1.set([type, m.inv ? 1 : 0, (m.f ?? 50) / 100, 0], i * 4); G2.set(g, i * 4);
    A1.set([a.ex, a.co / 100, a.hi / 100, a.sh / 100], i * 4); A2.set([a.te / 100, a.ti / 100, a.sa / 100, a.cl / 100], i * 4); A3.set([a.dh / 100, a.wh / 100, a.bl / 100, (a.tx || 0) / 100], i * 4);
  });
  gl.uniform1f(un('kn'), n); gl.uniform1f(un('ov'), ovIdx); gl.uniform2f(un('isz'), iw, ih);
  if (n) { gl.uniform4fv(un('kG1'), G1); gl.uniform4fv(un('kG2'), G2); gl.uniform4fv(un('kA1'), A1); gl.uniform4fv(un('kA2'), A2); gl.uniform4fv(un('kA3'), A3); }
  setRaster(rids);
}
function setSpots(h) {
  const n = Math.min(h.length, NS), A = new Float32Array(NS * 4), Bq = new Float32Array(NS * 4), C = new Float32Array(NS * 4);
  h.slice(0, n).forEach((p, i) => { A.set([p.x, p.y, p.r, 1 - p.f * .9], i * 4); Bq.set([p.sx, p.sy, 0, 0], i * 4); C.set(p.m === 'clone' ? [0, 0, 0, 0] : [...(p.dc || [0, 0, 0]), 0], i * 4); });
  gl.uniform1f(un('hn'), n); if (n) { gl.uniform4fv(un('hP'), A); gl.uniform4fv(un('hQ'), Bq); gl.uniform4fv(un('hC'), C); }
}
// o: {cmp, v:{z,x,y}, ov}
function render(st, w, h, o = {}) {
  if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h;
  gl.viewport(0, 0, w, h);
  const g = geo(st), p = o.cmp ? D : st.p, m = st.m, v = o.v || { z:1, x:0, y:0 };
  gl.uniform2f(un('px'), 1 / iw, 1 / ih); gl.uniform2f(un('cs'), g.cw, g.ch); gl.uniform2f(un('ef'), g.W, g.H);
  gl.uniform3f(un('vw'), v.z, v.x, v.y);
  gl.uniform1f(un('th'), st.c.th * Math.PI / 180); gl.uniform1f(un('k'), st.c.k); gl.uniform1f(un('fl'), st.c.f); gl.uniform1f(un('oa'), w / h);
  gl.uniform1f(un('uc'), o.cmp ? 0 : 1); if (!o.cmp) setLUT(st.cv);
  const mixOn = !o.cmp && [...m.h, ...m.s, ...m.l].some(x => x);
  gl.uniform1f(un('um'), mixOn ? 1 : 0);
  if (mixOn) { gl.uniform1fv(un('mh'), m.h.map(x => x / 100)); gl.uniform1fv(un('ms'), m.s.map(x => x / 100)); gl.uniform1fv(un('ml'), m.l.map(x => x / 100)); }
  const gr = st.g || GR0(), gOn = !o.cmp && gradeOn(gr);
  gl.uniform1f(un('ug'), gOn ? 1 : 0);
  if (gOn) { gl.uniform4fv(un('gS'), gradeVec(gr.s)); gl.uniform4fv(un('gM'), gradeVec(gr.m)); gl.uniform4fv(un('gH'), gradeVec(gr.h)); gl.uniform4fv(un('gG'), gradeVec(gr.a)); gl.uniform2f(un('gB'), gr.b / 100, gr.ba / 100); }
  setMasks(o.cmp ? [] : (st.k || []), o.ov ?? -1);
  gl.uniform2f(un('gP'), g.gx, g.gy); setSpots(st.h || []);
  for (const k in D) gl.uniform1f(un(k), k === 'ex' ? (p[k] || 0) : (p[k] || 0) / 100);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}
const decode = blob => new Promise((res, rej) => {
  const u = URL.createObjectURL(blob), im = new Image();
  im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('decode')); };
  im.src = u;
});
function setImage(src) {
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height, sc = Math.min(1, MAXT / Math.max(sw, sh));
  iw = Math.round(sw * sc); ih = Math.round(sh * sc);
  let c = src;
  if (sc < 1 || !(src instanceof HTMLCanvasElement)) { c = document.createElement('canvas'); c.width = iw; c.height = ih; c.getContext('2d').drawImage(src, 0, 0, iw, ih); }
  up(0, tI, c);
  const ms = Math.min(1, 1024 / Math.max(iw, ih));
  small = document.createElement('canvas'); small.width = Math.max(2, Math.round(iw * ms)); small.height = Math.max(2, Math.round(ih * ms));
  const sx = small.getContext('2d', { willReadFrequently: true }); sx.imageSmoothingQuality = 'high'; sx.drawImage(c, 0, 0, small.width, small.height);
  const b = document.createElement('canvas'), bs = 160 / Math.max(iw, ih);
  b.width = Math.max(2, Math.round(iw * bs)); b.height = Math.max(2, Math.round(ih * bs));
  const bx = b.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingQuality = 'high'; bx.drawImage(small, 0, 0, b.width, b.height);
  up(1, tB, b); anal = bx.getImageData(0, 0, b.width, b.height).data; smallPx = sx.getImageData(0, 0, small.width, small.height).data;
  if (c !== src) c.width = c.height = 1; // free memory early on iOS
}
async function ensureImage(rec) { if (loaded === rec.id) return; const im = await decode(rec.blob); setImage(im); loaded = rec.id; }
function loadMasks(rec) { if (rec.masks) for (const [k, v] of Object.entries(rec.masks)) if (!R.has(k)) R.set(k, v); }
function autoP() {
  if (!anal) return {};
  let s = 0; const lv = [];
  for (let i = 0; i < anal.length; i += 4) { const l = (.2126 * anal[i] + .7152 * anal[i+1] + .0722 * anal[i+2]) / 255; lv.push(l); s += l ** 2.2; }
  lv.sort((a, b) => a - b);
  const n = lv.length, m = s / n, lo = lv[Math.floor(n * .01)], hq = lv[Math.floor(n * .99)], c = v => clamp(Math.round(v), -100, 100);
  return { ex: +clamp(Math.log2(.18 / Math.max(m, .001)) * .7, -2, 2).toFixed(2), co: 12, hi: c(-10 - Math.max(0, hq - .85) * 150),
           sh: c(10 + Math.max(0, .25 - lo) * 100), wh: c((.97 - hq) * 100), bl: c(-Math.max(0, lo - .02) * 120), vi: 18 };
}
async function glThumb(rec, st, size = 480) {
  await ensureImage(rec); loadMasks(rec);
  const g = geo(st), s = size / Math.max(g.cw, g.ch);
  render(st, Math.max(1, Math.round(g.cw * s)), Math.max(1, Math.round(g.ch * s)));
  return toBlob(cv, 'image/jpeg', .82);
}

/* ---------- automatic masks ---------- */
function boxBlur(a, w, h, r, passes) {
  const t = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { t[o + x] = s / (2 * r + 1); s += a[o + Math.min(x + r + 1, w - 1)] - a[o + Math.max(x - r, 0)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += t[Math.min(y + r + 1, h - 1) * w + x] - t[Math.max(y - r, 0) * w + x]; } }
  }
  return a;
}
function upscale(m, w, h, W, H) {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const fy = (y + .5) * h / H - .5, y0 = clamp(Math.floor(fy), 0, h - 1), y1 = Math.min(y0 + 1, h - 1), ty = cl01(fy - y0);
    for (let x = 0; x < W; x++) { const fx = (x + .5) * w / W - .5, x0 = clamp(Math.floor(fx), 0, w - 1), x1 = Math.min(x0 + 1, w - 1), tx = cl01(fx - x0);
      const v = (m[y0 * w + x0] * (1 - tx) + m[y0 * w + x1] * tx) * (1 - ty) + (m[y1 * w + x0] * (1 - tx) + m[y1 * w + x1] * tx) * ty;
      out[y * W + x] = Math.round(cl01(v) * 255); } }
  return out;
}
function skyMask() {
  const W = small.width, H = small.height, s = 320 / Math.max(W, H), w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(small, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data, n = w * h, Rr = new Float32Array(n), Gg = new Float32Array(n), Bb = new Float32Array(n), Lm = new Float32Array(n);
  for (let i = 0; i < n; i++) { Rr[i] = px[i*4] / 255; Gg[i] = px[i*4+1] / 255; Bb[i] = px[i*4+2] / 255; Lm[i] = .2126 * Rr[i] + .7152 * Gg[i] + .0722 * Bb[i]; }
  boxBlur(Rr, w, h, 1, 1); boxBlur(Gg, w, h, 1, 1); boxBlur(Bb, w, h, 1, 1);
  // per column, walk down from the top and stop at the first sharp edge where something darker begins
  // (land, mountains, trees, buildings) unless what lies below looks like sky already seen (cloud edges)
  const top = new Float32Array(w), at = (X, y) => { const i = clamp(y, 0, h - 1) * w + X; return [Rr[i], Gg[i], Bb[i], Lm[i]]; };
  for (let X = 0; X < w; X++) {
    const seen = []; let y = 1;
    for (; y < h - 3; y++) {
      const a = at(X, y - 2), c = at(X, y + 2);
      if (y % 2 === 0 && y < h * .3) seen.push(at(X, y - 1));
      if (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > .09 && c[3] < a[3] - .04) {
        const d = at(X, y + 3);
        if (seen.some(s => Math.hypot(s[0] - d[0], s[1] - d[1], s[2] - d[2]) < .06)) { y += 2; continue; }
        break;
      }
    }
    top[X] = y;
  }
  const med = Float32Array.from(top, (v, X) => { const a = []; for (let k = -4; k <= 4; k++) a.push(top[clamp(X + k, 0, w - 1)]); a.sort((p, q) => p - q); return a[4]; });
  const seen = new Uint8Array(n); for (let X = 0; X < w; X++) for (let y = 0; y < med[X]; y++) seen[y * w + X] = 1;
  const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = seen[i];
  // close small holes (clouds, specks), then soften the edge
  boxBlur(m, w, h, 2, 1); for (let i = 0; i < n; i++) m[i] = m[i] > .35 ? 1 : 0;
  boxBlur(m, w, h, 1, 2);
  return upscale(m, w, h, W, H);
}
let visP = null, segP = null, isegP = null;
function vision() {
  if (!visP) {
    visP = (async () => { const base = new URL('vendor/mediapipe/', location.href).href, v = await import(base + 'vision_bundle.mjs'); return { v, fs: await v.FilesetResolver.forVisionTasks(base + 'wasm') }; })();
    visP.catch(() => { visP = null; });
  }
  return visP;
}
function isegmenter() {
  if (!isegP) {
    isegP = vision().then(({ v, fs }) => v.InteractiveSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('models/magic_touch.tflite', location.href).href, delegate: 'CPU' }, outputCategoryMask: false, outputConfidenceMasks: true }));
    isegP.catch(() => { isegP = null; });
  }
  return isegP;
}
async function tapProb(ux, uy) { // probability map of the region under a point, from the on-device AI
  const seg = await isegmenter(); let out = null;
  seg.segment(small, { keypoint: { x: ux, y: uy } }, r => {
    const ms = r.confidenceMasks || []; if (!ms.length) return;
    const w = ms[0].width, h = ms[0].height, at = Math.min(w * h - 1, Math.round(uy * (h - 1)) * w + Math.round(ux * (w - 1)));
    let a = ms[ms.length - 1].getAsFloat32Array(); if (a[at] < .5 && ms.length > 1) a = ms[0].getAsFloat32Array();
    out = { w, h, a: a[at] < .5 ? Float32Array.from(a, v => 1 - v) : Float32Array.from(a) };
  });
  if (!out) throw new Error('segment');
  return out;
}
const toMask = ({ a, w, h }) => w === small.width && h === small.height ? Uint8Array.from(a, v => Math.round(cl01(v) * 255)) : upscale(a, w, h, small.width, small.height);
async function objectMask(ux, uy) { return toMask(await tapProb(ux, uy)); }
async function skyMaskAI() {
  // the AI "taps" several sky-looking points near the top; we keep their union, only where it touches the top edge
  const W = small.width, H = small.height, px = smallPx, seeds = [];
  const look = (fx, fy) => { const x = Math.round(fx * (W - 1)), y = Math.round(fy * (H - 1)); let mu = [0, 0, 0], v = 0; const ps = [];
    for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) { const i = (clamp(y + dy, 0, H - 1) * W + clamp(x + dx, 0, W - 1)) * 4; ps.push([px[i], px[i + 1], px[i + 2]]); }
    ps.forEach(p => p.forEach((c, k) => mu[k] += c / ps.length)); ps.forEach(p => p.forEach((c, k) => v += (c - mu[k]) ** 2 / ps.length));
    const l = (.2126 * mu[0] + .7152 * mu[1] + .0722 * mu[2]) / 255, blue = (mu[2] - (mu[0] + mu[1]) / 2) / 255;
    return { fx, fy, l, v, score: l + blue * .8 - Math.sqrt(v) / 40 }; };
  for (const fy of [.02, .07, .13]) for (const fx of [.06, .2, .35, .5, .65, .8, .94]) { const c = look(fx, fy); if (c.l > .04 && c.v < 1200) seeds.push(c); }
  // spread the taps out and favour different colours, so blue sky and clouds both get picked
  const use = [];
  while (use.length < 6 && seeds.length) {
    let bi = -1, bs = -1e9;
    seeds.forEach((c, i) => { const far = use.length ? Math.min(...use.map(u => Math.hypot(u.fx - c.fx, (u.fy - c.fy) * 3))) : 1; const sc = far - Math.sqrt(c.v) / 60 + c.score * .2; if (sc > bs) { bs = sc; bi = i; } });
    use.push(seeds.splice(bi, 1)[0]);
  }
  if (!use.length) return null;
  let U = null;
  for (const c of use) {
    const m = await tapProb(c.fx, c.fy);
    let top = 0; for (let x = 0; x < m.w; x++) if (m.a[x] > .5) top++;
    let area = 0; for (let i = 0; i < m.a.length; i += 7) if (m.a[i] > .5) area++;
    if (top < m.w * .03 || area * 7 > m.a.length * .85) continue; // must reach the top edge and not be the whole photo
    if (!U) U = { w: m.w, h: m.h, a: Float32Array.from(m.a) }; else for (let i = 0; i < U.a.length; i++) U.a[i] = Math.max(U.a[i], m.a[i]);
  }
  if (!U) return null;
  // keep only regions connected to the top edge (drops water reflections and isolated look-alikes)
  const { w, h, a } = U, seen = new Uint8Array(w * h), q = [];
  for (let x = 0; x < w; x++) if (a[x] > .5) { seen[x] = 1; q.push(x); }
  while (q.length) { const i = q.pop(), x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < a.length && !seen[j] && a[j] > .5) { seen[j] = 1; q.push(j); } }
  const gate = boxBlur(Float32Array.from(seen), w, h, 3, 1); // keep soft edges next to the kept region
  for (let i = 0; i < a.length; i++) a[i] *= cl01(gate[i] * 2.5);
  return toMask(U);
}
/* scene understanding (DeepLab v3 trained on ADE20K, 150 kinds of things) for sky, plants, buildings, water... */
const SCENE = {
  sky:    { n: 'Cielo', c: [3] },
  veg:    { n: 'Vegetación', c: [5, 10, 18, 30, 67, 73] },
  build:  { n: 'Edificios', c: [2, 26, 49] },
  water:  { n: 'Agua', c: [22, 27, 61, 129] },
  mount:  { n: 'Montañas', c: [17, 35, 69] },
  ground: { n: 'Suelo', c: [4, 7, 12, 14, 47, 53] }
};
let sceneP = null; const sceneMemo = new WeakMap();
function sceneNet() {
  if (!sceneP) {
    sceneP = (async () => {
      const base = new URL('vendor/ort/', location.href).href, ort = await import(base + 'ort.wasm.min.mjs');
      ort.env.wasm.wasmPaths = base; ort.env.wasm.numThreads = 1;
      const s = await ort.InferenceSession.create(new URL('models/scene_ade20k.onnx', location.href).href, { executionProviders: ['wasm'] });
      return { ort, s };
    })();
    sceneP.catch(() => { sceneP = null; });
  }
  return sceneP;
}
async function sceneRun() { // class scores for the current photo, computed once per photo
  if (sceneMemo.has(small)) return sceneMemo.get(small);
  const { ort, s } = await sceneNet(), N = 513, W = small.width, H = small.height, k = N / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(small, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data, inp = new Float32Array(N * N * 3); // zeros = mid-grey padding
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const i = (y * w + X) * 4, o = (y * N + X) * 3; inp[o] = px[i] / 127.5 - 1; inp[o + 1] = px[i + 1] / 127.5 - 1; inp[o + 2] = px[i + 2] / 127.5 - 1; }
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', inp, [1, N, N, 3]) }), t = out[s.outputNames[0]];
  const G = t.dims[1], C = t.dims[3], r = { d: t.data, G, C, w: Math.min(G, Math.round((w - 1) * (G - 1) / (N - 1)) + 1), h: Math.min(G, Math.round((h - 1) * (G - 1) / (N - 1)) + 1) };
  sceneMemo.set(small, r); return r;
}
function guided(p, W, H, r, eps) { // edge-aware refinement: the mask follows the photo's own edges
  const n = W * H, I = new Float32Array(n);
  for (let i = 0; i < n; i++) I[i] = (.299 * smallPx[i * 4] + .587 * smallPx[i * 4 + 1] + .114 * smallPx[i * 4 + 2]) / 255;
  const II = Float32Array.from(I, v => v * v), Ip = Float32Array.from(I, (v, i) => v * p[i]), mI = boxBlur(Float32Array.from(I), W, H, r, 1), mp = boxBlur(Float32Array.from(p), W, H, r, 1);
  boxBlur(II, W, H, r, 1); boxBlur(Ip, W, H, r, 1);
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = II[i] - mI[i] * mI[i]; A[i] = (Ip[i] - mI[i] * mp[i]) / (v + eps); B[i] = mp[i] - A[i] * mI[i]; }
  boxBlur(A, W, H, r, 1); boxBlur(B, W, H, r, 1);
  for (let i = 0; i < n; i++) I[i] = A[i] * I[i] + B[i];
  return I;
}
async function sceneMask(t) {
  const { d, G, C, w, h } = await sceneRun(), want = SCENE[t].c, pr = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * G + x) * C; let mx = -1e9; for (let k = 0; k < C; k++) if (d[o + k] > mx) mx = d[o + k];
    let s = 0, a = 0; for (let k = 0; k < C; k++) { const e = Math.exp(d[o + k] - mx); s += e; if (want.includes(k)) a += e; }
    pr[y * w + x] = a / s;
  }
  const W = small.width, H = small.height, up = upscale(pr, w, h, W, H), p = Float32Array.from(up, v => v / 255);
  const q = guided(p, W, H, Math.max(4, Math.round(Math.max(W, H) / 110)), 4e-4);
  return Uint8Array.from(q, v => Math.round(cl01((v - .5) * 1.6 + .5) * 255));
}
function segmenter() {
  if (!segP) {
    segP = (async () => {
      const { v, fs } = await vision();
      return v.ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: new URL('models/selfie_multiclass_256x256.tflite', location.href).href, delegate: 'CPU' },
        runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
    })();
    segP.catch(() => { segP = null; });
  }
  return segP;
}
async function personMask() {
  const seg = await segmenter(), W = small.width, H = small.height;
  let out = null;
  seg.segment(small, r => {
    const mk = r.confidenceMasks && r.confidenceMasks[0]; if (!mk) return;
    const bg = mk.getAsFloat32Array(), mw = mk.width, mh = mk.height, fg = new Float32Array(mw * mh);
    for (let i = 0; i < fg.length; i++) fg[i] = 1 - bg[i];
    out = mw === W && mh === H ? Uint8Array.from(fg, v => Math.round(cl01(v) * 255)) : upscale(fg, mw, mh, W, H);
  });
  if (!out) throw new Error('segment');
  return out;
}

/* ---------- ui helpers ---------- */
let tt;
function toast(t, ms = 2200) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), ms); }
const modal = $('#modal'), sh = $('#sheet');
let onClose = null;
function openSheet(html, label) {
  sh.innerHTML = html; sh.setAttribute('aria-label', label || ''); modal.hidden = false;
  const f = sh.querySelector('input:not([type=range]),.big,.act'); if (f) f.focus({ preventScroll: true });
}
function closeSheet() { modal.hidden = true; sh.innerHTML = ''; sh.onclick = sh.oninput = sh.onchange = null; const c = onClose; onClose = null; if (c) c(); }
modal.addEventListener('click', e => { if (e.target === modal) closeSheet(); });
function actions(list, title) {
  openSheet((title ? `<h2>${esc(title)}</h2>` : '') + list.map(([t, , cls], i) => `<button class="act ${cls || ''}" data-a="${i}">${esc(t)}</button>`).join('') +
    '<button class="act cancel" data-a="x">Cancelar</button>', title || 'Opciones');
  sh.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; closeSheet(); if (b.dataset.a !== 'x') list[+b.dataset.a][1](); };
}
function ask(text, ok) {
  return new Promise(r => {
    let done = false;
    openSheet(`<p class="q">${esc(text)}</p><button class="big danger" data-k="1">${esc(ok)}</button><button class="act cancel" data-k="0">Cancelar</button>`, 'Confirmar');
    onClose = () => { if (!done) r(false); };
    sh.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; done = true; r(b.dataset.k === '1'); closeSheet(); };
  });
}
function nameSheet(title, def) {
  return new Promise(r => {
    let done = false;
    openSheet(`<h2>${esc(title)}</h2><form id="nf"><label class="sub" for="nm">Nombre</label><input class="inp" id="nm" maxlength="30" value="${esc(def)}" autocomplete="off" enterkeyhint="done"><button class="big" type="submit">Guardar</button></form><button class="act cancel" data-k="0">Cancelar</button>`, title);
    onClose = () => { if (!done) r(null); };
    $('#nf').onsubmit = e => { e.preventDefault(); const v = $('#nm').value.trim(); if (!v) return; done = true; r(v); closeSheet(); };
    sh.onclick = e => { if (e.target.closest('[data-k]')) closeSheet(); };
  });
}

/* ---------- library ---------- */
let photos = [], selMode = false;
const sel = new Set(), urls = new Map();
const EDICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ff5a36" stroke-width="3" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';
function thumbURL(r) {
  const o = urls.get(r.id); if (o && o.b === r.thumb) return o.u;
  if (o) URL.revokeObjectURL(o.u);
  const u = URL.createObjectURL(r.thumb); urls.set(r.id, { b: r.thumb, u }); return u;
}
async function loadLib() {
  try { photos = (await DB.all()).sort((a, b) => b.added - a.added); }
  catch { photos = []; toast('No se puede acceder al almacenamiento'); }
  renderGrid();
}
function renderGrid() {
  const n = photos.length;
  $('#count').textContent = n ? n + (n === 1 ? ' foto' : ' fotos') : '';
  $('#empty').hidden = n > 0; $('#selb').hidden = n === 0;
  $('#grid').innerHTML = photos.map(r => `<button class="tile${sel.has(r.id) ? ' sel' : ''}" data-id="${esc(r.id)}" aria-label="${esc(r.name)}${r.edited ? ', editada' : ''}"><img alt="" loading="lazy" src="${thumbURL(r)}">${r.edited ? `<span class="ed">${EDICON}</span>` : ''}${selMode ? '<span class="ck"></span>' : ''}</button>`).join('');
  $('#selbar').hidden = !selMode;
  $('#selc').textContent = sel.size + (sel.size === 1 ? ' seleccionada' : ' seleccionadas');
  $('#selpaste').disabled = $('#seldel').disabled = !sel.size;
  $('#selb').textContent = selMode ? 'Cancelar' : 'Seleccionar';
}
$('#grid').addEventListener('click', e => {
  const t = e.target.closest('.tile'); if (!t) return;
  const id = t.dataset.id;
  if (selMode) { sel.has(id) ? sel.delete(id) : sel.add(id); renderGrid(); } else openEditor(id);
});
$('#selb').onclick = () => { selMode = !selMode; sel.clear(); renderGrid(); };
$('#seldel').onclick = async () => {
  if (!(await ask(`¿Eliminar ${sel.size === 1 ? 'esta foto' : sel.size + ' fotos'} de Revela? Las originales de tu carrete no se tocan.`, 'Eliminar'))) return;
  for (const id of sel) await DB.del(id);
  sel.clear(); selMode = false; await loadLib(); toast('Eliminadas');
};
$('#selpaste').onclick = async () => {
  const c = ls.get('clip', null); if (!c) { toast('Primero copia ajustes desde una foto'); return; }
  const ids = [...sel]; let i = 0;
  for (const id of ids) {
    toast(`Aplicando ajustes ${++i} de ${ids.length}`);
    const rec = await DB.get(id); if (!rec) continue;
    const st = norm(rec.state); Object.assign(st, look(norm(c))); st.pre = null;
    try { rec.state = st; rec.edited = !isDefault(st); rec.thumb = await glThumb(rec, st); await DB.put(rec); } catch { toast('No se pudo editar ' + rec.name); }
  }
  sel.clear(); selMode = false; await loadLib(); toast(`Ajustes pegados en ${ids.length} ${ids.length === 1 ? 'foto' : 'fotos'}`);
};

async function importBlob(blob, name, state) {
  const im = await decode(blob), w = im.naturalWidth, h = im.naturalHeight;
  const rec = { id: uid(), name, added: Date.now(), w, h, blob, state: state || null, edited: false };
  if (state && !isDefault(norm(state))) { rec.state = norm(state); rec.edited = true; rec.thumb = await glThumb(rec, rec.state); }
  else { const s = Math.min(1, 480 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); rec.thumb = await toBlob(c, 'image/jpeg', .82); }
  await DB.put(rec); return rec;
}
async function importFiles(files) {
  files = [...files].filter(f => !f.type || f.type.startsWith('image/'));
  if (!files.length) { toast('Elige una o varias imágenes'); return; }
  let ok = 0;
  for (const [i, f] of files.entries()) {
    toast(files.length > 1 ? `Importando ${i + 1} de ${files.length}` : 'Importando…');
    try { const blob = new Blob([await f.arrayBuffer()], { type: f.type || 'image/jpeg' }); await importBlob(blob, f.name || 'Foto'); ok++; }
    catch (e) { toast(e && e.name === 'QuotaExceededError' ? 'No queda espacio para más fotos' : 'No se pudo abrir ' + (f.name || 'una foto')); }
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
  await loadLib();
  if (ok) toast(ok === 1 ? 'Foto añadida' : ok + ' fotos añadidas');
  if (ok === 1 && files.length === 1) openEditor(photos[0].id);
}
$('#imp').onchange = e => { const f = e.target.files; if (f && f.length) importFiles(f); e.target.value = ''; };
document.querySelectorAll('label[for=imp]').forEach(l => l.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#imp').click(); } });
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files); });

function sample() {
  const W = 1800, H = 1200, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); let sd = 11; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, hz = H * .64;
  let g = x.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, '#1c2850'); g.addColorStop(.45, '#734d79'); g.addColorStop(.82, '#e48857'); g.addColorStop(1, '#f4c27c'); x.fillStyle = g; x.fillRect(0, 0, W, hz);
  const sx = W * .63, sy = hz - 60; g = x.createRadialGradient(sx, sy, 0, sx, sy, 460); g.addColorStop(0, '#fff3d2'); g.addColorStop(.07, 'rgba(255,222,160,.95)'); g.addColorStop(.3, 'rgba(255,165,105,.35)'); g.addColorStop(1, 'rgba(255,140,90,0)'); x.fillStyle = g; x.fillRect(0, 0, W, hz);
  for (let i = 0; i < 16; i++) { x.fillStyle = `rgba(${130 + rnd() * 70 | 0},${70 + rnd() * 40 | 0},${100 + rnd() * 50 | 0},${.25 + rnd() * .3})`; x.beginPath(); x.ellipse(rnd() * W, H * (.06 + rnd() * .32), 140 + rnd() * 280, 8 + rnd() * 16, 0, 0, 7); x.fill(); }
  [['#7a5574', .47, 120], ['#523a5c', .53, 90], ['#2f2542', .58, 60]].forEach(([col, base, amp]) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, hz); let y = H * base, v = 0;
    for (let X = 0; X <= W; X += 16) { v = v * .86 + (rnd() - .5) * amp * .18; y = Math.min(hz - 8, Math.max(H * base - amp, y + v)); x.lineTo(X, y); }
    x.lineTo(W, hz); x.fill();
  });
  g = x.createLinearGradient(0, hz, 0, H); g.addColorStop(0, '#d98a5e'); g.addColorStop(.35, '#5b4466'); g.addColorStop(1, '#141a33'); x.fillStyle = g; x.fillRect(0, hz, W, H - hz);
  for (let i = 0; i < 70; i++) { const y = hz + 6 + i ** 1.35 * 1.1, w = (90 - i) * 2.2 + rnd() * 60; x.fillStyle = `rgba(255,${200 + rnd() * 40 | 0},150,${.55 - i * .007})`; x.fillRect(sx - w / 2 + (rnd() - .5) * 30, y, w, 2 + rnd() * 2); }
  x.fillStyle = '#0d0c17'; x.beginPath(); x.moveTo(0, H * .8); x.quadraticCurveTo(W * .18, H * .74, W * .36, H * .86); x.lineTo(W * .36, H); x.lineTo(0, H); x.fill();
  for (let i = 0; i < 9; i++) { const tx = W * .02 + i * W * .035 + rnd() * 20, base = H * (.82 + rnd() * .04), h = 220 + rnd() * 200; for (let j = 0; j < 5; j++) { const w = (5 - j) * 16 + 20, y = base - j * h / 5.5; x.beginPath(); x.moveTo(tx - w, y); x.lineTo(tx, y - h / 3.2); x.lineTo(tx + w, y); x.fill(); } x.fillRect(tx - 4, base - 10, 8, 40); }
  x.fillStyle = 'rgba(16,14,34,.3)'; x.fillRect(0, 0, W, H);
  const im = x.getImageData(0, 0, W, H), dt = im.data; for (let i = 0; i < dt.length; i += 4) { const n = (rnd() - .5) * 10; dt[i] += n; dt[i+1] += n; dt[i+2] += n; } x.putImageData(im, 0, 0);
  return c;
}
async function addSample() {
  const blob = await toBlob(sample(), 'image/jpeg', .92);
  await importBlob(blob, 'Lago al atardecer (muestra)', { p: { ...D, ex: .4, sh: 28, hi: -22, vi: 22, co: 10, te: 8 } });
}
$('#sampleb').onclick = async () => { await addSample(); await loadLib(); };

/* install prompts */
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
if (isIOS && !standalone && !ls.get('iosHint', false)) $('#iosb').hidden = false;
$('#iosx').onclick = () => { $('#iosb').hidden = true; ls.set('iosHint', true); };
let bip = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; $('#installb').hidden = false; });
$('#installb').onclick = async () => { if (!bip) return; bip.prompt(); await bip.userChoice.catch(() => {}); bip = null; $('#installb').hidden = true; };

/* ---------- editor ---------- */
let cur = null, S = fresh(), H = [], hp = -1, tab = 'luz', ch = 'm', band = 0, gz = 's', cmp = false, lock = false, edOpen = false;
let V = { z: 1, x: 0, y: 0 }, thumbs = { b: [], u: [] }, dirty = true, manage = false, ksel = null, showOv = false;
const B = { s: 60, h: 50, f: 70, e: 0, ...ls.get('brush', {}) };
const HT = { s: 40, f: 40, m: 'heal', ...ls.get('heal', {}) };
let hsel = null, pick = null, kgrp = 'luz'; // pick: {add: mask} while waiting for a tap on the object
const selSpot = () => S.h.find(p => p.id === hsel);
const stage = $('#stage'), pn = $('#panel'), ovl = $('#ovl');
const selMask = () => S.k.find(m => m.id === ksel);
let need = 0;
const req = () => { if (!need) { need = 1; requestAnimationFrame(() => { need = 0; draw(); }); } };
function draw() {
  if (!edOpen || !iw) return;
  const g = geo(S), r = stage.getBoundingClientRect(), pad = r.width < 600 ? 16 : 40, aw = r.width - pad, ah = r.height - pad, A = g.cw / g.ch;
  let w = aw, h = w / A; if (h > ah) { h = ah; w = h * A; }
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const dpr = Math.min(devicePixelRatio || 1, 3); let pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  const m = Math.max(pw, ph); if (m > 2600) { pw = Math.round(pw * 2600 / m); ph = Math.round(ph * 2600 / m); }
  const ovIdx = tab === 'mascaras' && showOv ? S.k.findIndex(k => k.id === ksel) : -1;
  render(S, Math.max(pw, 1), Math.max(ph, 1), { cmp, v: V, ov: ovIdx });
  $('#cmptag').hidden = !cmp;
  $('#zoomtag').hidden = V.z <= 1.01; $('#zoomtag').textContent = Math.round(V.z * 100) + ' %';
  drawOvl(); histLater();
}
new ResizeObserver(req).observe(stage);
let ht;
const histLater = () => { clearTimeout(ht); ht = setTimeout(hist, 150); };
function hist() {
  if (!edOpen) return;
  const w = cv.width, h = cv.height, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const Bn = [0, 1, 2].map(() => new Float32Array(64)), st = Math.max(1, Math.floor(w * h / 40000)) * 4;
  for (let i = 0; i < px.length; i += st) { Bn[0][px[i] >> 2]++; Bn[1][px[i+1] >> 2]++; Bn[2][px[i+2] >> 2]++; }
  const hc = $('#hist'), x = hc.getContext('2d'), W = hc.width, Hh = hc.height; let mx = 1;
  Bn.forEach(b => { for (let i = 1; i < 63; i++) mx = Math.max(mx, b[i]); });
  x.clearRect(0, 0, W, Hh); x.globalCompositeOperation = 'lighter'; x.globalAlpha = .75;
  ['#ff4b3e', '#3ccf6e', '#3f86ff'].forEach((c, j) => { x.fillStyle = c; x.beginPath(); x.moveTo(0, Hh); for (let i = 0; i < 64; i++) x.lineTo(i / 63 * W, Hh - Math.min(1, Bn[j][i] / mx) * Hh * .92); x.lineTo(W, Hh); x.fill(); });
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
}

/* screen <-> image coordinates (same maths as the shader) */
function o2u(ox, oy) {
  let qx = (ox - .5) / V.z + .5 + V.x, qy = (oy - .5) / V.z + .5 + V.y;
  if (S.c.f) qx = 1 - qx;
  const g = geo(S), t = S.c.th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  let px = (qx - .5) * g.cw, py = (qy - .5) * g.ch; const dd = 1 + (g.gx * px + g.gy * py) / g.M; px /= dd; py /= dd;
  const ex = (c * px - s * py) / g.W + .5, ey = (s * px + c * py) / g.H + .5, k = S.c.k;
  return k === 3 ? [1 - ey, ex] : k === 2 ? [1 - ex, 1 - ey] : k === 1 ? [ey, 1 - ex] : [ex, ey];
}
function u2o(ux, uy) {
  const k = S.c.k, [ex, ey] = k === 1 ? [1 - uy, ux] : k === 2 ? [1 - ux, 1 - uy] : k === 3 ? [uy, 1 - ux] : [ux, uy];
  const g = geo(S), px = (ex - .5) * g.W, py = (ey - .5) * g.H, t = S.c.th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  let rx = c * px + s * py, ry = -s * px + c * py; const aa = (g.gx * rx + g.gy * ry) / g.M; rx /= 1 - aa; ry /= 1 - aa;
  let qx = rx / g.cw + .5; const qy = ry / g.ch + .5;
  if (S.c.f) qx = 1 - qx;
  return [(qx - .5 - V.x) * V.z + .5, (qy - .5 - V.y) * V.z + .5];
}
const clientToO = (x, y) => { const r = cv.getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height]; };
function u2stage(ux, uy) { const sr = stage.getBoundingClientRect(), r = cv.getBoundingClientRect(), [ox, oy] = u2o(ux, uy); return [r.left - sr.left + ox * r.width, r.top - sr.top + oy * r.height]; }

/* on-photo handles for linear and radial masks, brush cursor */
let bcur = null;
function drawOvl() {
  const m = selMask(); let h = '';
  if (edOpen && tab === 'mascaras' && m && !cmp && (m.t === 'linear' || m.t === 'radial')) {
    const line = (a, b, dash) => `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="#000" stroke-opacity=".5" stroke-width="3" fill="none"/><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="#fff" stroke-width="1.5" fill="none"${dash ? ' stroke-dasharray="6 5"' : ''}/>`;
    const hd = (p, id, fillc) => `<circle cx="${p[0]}" cy="${p[1]}" r="11" fill="${fillc}" stroke="#fff" stroke-width="2.5"/><circle class="hd" data-h="${id}" cx="${p[0]}" cy="${p[1]}" r="24" fill="transparent"/>`;
    if (m.t === 'linear') {
      const a = u2stage(m.g[0], m.g[1]), b = u2stage(m.g[2], m.g[3]), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * 3000, ny = dx / L * 3000;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      h = line([a[0] - nx, a[1] - ny], [a[0] + nx, a[1] + ny]) + line([b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], 1) + line(a, b, 1) + hd(a, 'a', '#ff5a36') + hd(b, 'b', 'transparent') + hd(mid, 'm', '#fff');
    } else {
      const M = Math.max(iw, ih), rx = m.g[2] * M / iw, ry = m.g[3] * M / ih, pts = [];
      for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push(u2stage(m.g[0] + rx * Math.cos(a), m.g[1] + ry * Math.sin(a))); }
      const d = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
      h = `<path d="${d}" stroke="#000" stroke-opacity=".5" stroke-width="3" fill="none"/><path d="${d}" stroke="#fff" stroke-width="1.5" fill="none"/>` +
        hd(u2stage(m.g[0], m.g[1]), 'c', '#ff5a36') + hd(u2stage(m.g[0] + rx, m.g[1]), 'x', '#fff') + hd(u2stage(m.g[0], m.g[1] - ry), 'y', '#fff');
    }
  }
  if (edOpen && !cmp && tab === 'retoque') {
    const M = Math.max(iw, ih), rad = (x, y, r) => { const a = u2stage(x, y), b = u2stage(x + r * M / iw, y); return [a, Math.hypot(b[0] - a[0], b[1] - a[1])]; };
    const circ = (c, r, col, dash, w = 2) => `<circle cx="${c[0]}" cy="${c[1]}" r="${r}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${w + 2}"/><circle cx="${c[0]}" cy="${c[1]}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    for (const sp of S.h) {
      const [d, r] = rad(sp.x, sp.y, sp.r);
      if (sp.id === hsel) {
        const [o] = rad(sp.sx, sp.sy, sp.r), L = Math.hypot(o[0] - d[0], o[1] - d[1]) || 1, ux = (o[0] - d[0]) / L, uy = (o[1] - d[1]) / L;
        if (L > 2 * r) h += `<path d="M${d[0] + ux * r} ${d[1] + uy * r}L${o[0] - ux * r} ${o[1] - uy * r}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 4"/>`;
        h += circ(d, r, '#ff5a36', 0, 2.5) + circ(o, r, '#fff', 1) +
          `<circle class="hd" data-h="hd" cx="${d[0]}" cy="${d[1]}" r="${Math.max(r, 22)}" fill="transparent"/><circle class="hd" data-h="hs" cx="${o[0]}" cy="${o[1]}" r="${Math.max(r, 22)}" fill="transparent"/>`;
      } else h += circ(d, r, '#fff', 0, 1.5) + `<circle class="hd" data-h="s:${esc(sp.id)}" cx="${d[0]}" cy="${d[1]}" r="${Math.max(r, 18)}" fill="transparent"/>`;
    }
  }
  if (edOpen && !cmp && tab === 'recorte') {
    const sr = stage.getBoundingClientRect(), r = cv.getBoundingClientRect(), x0 = r.left - sr.left, y0 = r.top - sr.top;
    for (let i = 1; i < 6; i++) { const x = x0 + r.width * i / 6, y = y0 + r.height * i / 6; h += `<path d="M${x} ${y0}V${y0 + r.height}M${x0} ${y}H${x0 + r.width}" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>`; }
  }
  if (bcur) h += `<circle cx="${bcur[0]}" cy="${bcur[1]}" r="${bcur[2]}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="3"/><circle cx="${bcur[0]}" cy="${bcur[1]}" r="${bcur[2]}" fill="none" stroke="#fff" stroke-width="1.5"${B.e ? ' stroke-dasharray="5 4"' : ''}/>`;
  ovl.innerHTML = h;
}
let hdrag = null;
ovl.addEventListener('pointerdown', e => {
  const t = e.target.closest('[data-h]'); if (!t) return;
  if (tab === 'retoque') {
    e.stopPropagation(); const id = t.dataset.h;
    if (id.startsWith('s:')) { hsel = id.slice(2); panel(); return; }
    const sp = selSpot(); if (!sp) return; ovl.setPointerCapture(e.pointerId);
    hdrag = { id, sp, start: o2u(...clientToO(e.clientX, e.clientY)), g0: [sp.x, sp.y, sp.sx, sp.sy] }; return;
  }
  const m = selMask(); if (!m) return;
  e.stopPropagation(); ovl.setPointerCapture(e.pointerId);
  hdrag = { id: t.dataset.h, m, start: o2u(...clientToO(e.clientX, e.clientY)), g0: [...m.g] }; showOv = false; syncOvChip();
});
ovl.addEventListener('pointermove', e => {
  if (hdrag && hdrag.sp) { const { id, sp, start, g0 } = hdrag, [ux, uy] = o2u(...clientToO(e.clientX, e.clientY)), dx = ux - start[0], dy = uy - start[1];
    if (id === 'hd') { sp.x = g0[0] + dx; sp.y = g0[1] + dy; } else { sp.sx = g0[2] + dx; sp.sy = g0[3] + dy; } spotFix(sp); req(); return; }
  if (!hdrag) return; const { id, m, start, g0 } = hdrag, [ux, uy] = o2u(...clientToO(e.clientX, e.clientY)), M = Math.max(iw, ih);
  if (id === 'a') { m.g[0] = ux; m.g[1] = uy; }
  else if (id === 'b') { m.g[2] = ux; m.g[3] = uy; }
  else if (id === 'm') { const dx = ux - start[0], dy = uy - start[1]; m.g = [g0[0] + dx, g0[1] + dy, g0[2] + dx, g0[3] + dy]; }
  else if (id === 'c') { m.g[0] = g0[0] + ux - start[0]; m.g[1] = g0[1] + uy - start[1]; }
  else if (id === 'x') m.g[2] = Math.max(.01, Math.abs(ux - m.g[0]) * iw / M);
  else if (id === 'y') m.g[3] = Math.max(.01, Math.abs(uy - m.g[1]) * ih / M);
  req();
});
const hEnd = () => { if (hdrag) { hdrag = null; commit(); req(); } };
ovl.addEventListener('pointerup', hEnd); ovl.addEventListener('pointercancel', hEnd);
function syncOvChip() { const c = $('#kov'); if (c) c.classList.toggle('on', showOv); }

async function openEditor(id) {
  const rec = await DB.get(id); if (!rec) return;
  try { await ensureImage(rec); } catch { toast('No se pudo abrir esta foto'); return; }
  loadMasks(rec);
  cur = rec; S = norm(rec.state); P[1].p = autoP();
  V = { z: 1, x: 0, y: 0 }; cmp = lock = false; $('#cmpb').setAttribute('aria-pressed', 'false');
  H = []; hp = -1; commit(true); dirty = true; manage = false; ksel = S.k.length ? S.k[S.k.length - 1].id : null; showOv = false;
  edOpen = true; $('#lib').hidden = true; $('#ed').hidden = false;
  panel(); req();
}
async function closeEditor() {
  await saveNow(); edOpen = false; cur = null; ovl.innerHTML = '';
  $('#ed').hidden = true; $('#lib').hidden = false; await loadLib();
}
$('#back').onclick = closeEditor;

const snap = () => JSON.stringify(S);
function commit(noSave) {
  const s = snap(); if (s === H[hp]) return;
  H = H.slice(0, hp + 1); H.push(s); if (H.length > 80) H.shift(); hp = H.length - 1; btns(); gcR();
  if (!noSave) saveLater();
}
function gcR() {
  if (R.size < 24) return;
  const used = new Set(); for (const s of H) for (const m of JSON.parse(s).k) if (m.rid) used.add(m.rid);
  for (const k of [...R.keys()]) if (!used.has(k)) R.delete(k);
}
function btns() { $('#undo').disabled = hp <= 0; $('#redo').disabled = hp >= H.length - 1; }
function go(d) { const n = hp + d; if (n < 0 || n >= H.length) return; hp = n; S = JSON.parse(H[hp]); dirty = true; V = { z: 1, x: 0, y: 0 }; panel(); btns(); req(); saveLater(); }
$('#undo').onclick = () => go(-1); $('#redo').onclick = () => go(1);

let saveT, saving = Promise.resolve();
function saveLater() { clearTimeout(saveT); saveT = setTimeout(saveNow, 800); }
function saveNow() {
  clearTimeout(saveT); if (!cur) return saving;
  const rec = cur, st = JSON.parse(snap());
  if (JSON.stringify(rec.state) === JSON.stringify(st)) return saving;
  saving = saving.then(async () => {
    rec.state = st; rec.edited = !isDefault(st);
    rec.masks = Object.fromEntries(st.k.filter(m => m.rid && R.has(m.rid)).map(m => [m.rid, R.get(m.rid)]));
    rec.thumb = await glThumb(rec, st); await DB.put(rec); if (edOpen) req();
  }).catch(() => toast('No se pudo guardar la edición'));
  return saving;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

/* sliders */
const MK = { mh: 'h', ms: 's', ml: 'l' };
const UNSIGNED = new Set(['bs', 'bh', 'bf', 'kf', 'klo', 'khi', 'kft', 'gb', 'hs', 'hf']);
function getV(k) {
  const m = selMask();
  if (k === 'th') return S.c.th;
  if (k === 'pv' || k === 'ph') return S.c[k] || 0;
  if (k === 'hs' || k === 'hf') return HT[k[1]];
  if (MK[k]) return S.m[MK[k]][band];
  if (k.startsWith('k_')) return m ? m.a[k.slice(2)] : 0;
  if (k === 'kf') return m ? m.f : 0;
  if (k === 'klo' || k === 'khi' || k === 'kft') return m ? Math.round(m.g[{ klo: 0, khi: 1, kft: 2 }[k]] * 100) : 0;
  if (k === 'bs' || k === 'bh' || k === 'bf') return B[k[1]];
  if (k === 'gl') return S.g[gz].l;
  if (k === 'gb') return S.g.b;
  if (k === 'gba') return S.g.ba;
  return S.p[k];
}
function setV(k, v) {
  const m = selMask();
  if (k === 'th') { S.c.th = v; dirty = true; return; }
  if (k === 'pv' || k === 'ph') { S.c[k] = v; dirty = true; V = { z: 1, x: 0, y: 0 }; return; }
  if (k === 'hs' || k === 'hf') { HT[k[1]] = v; ls.set('heal', HT); const sp = selSpot(); if (sp) { if (k === 'hf') sp.f = v / 100; else { sp.r = spotR(); spotFix(sp); } } return; }
  if (k === 'bs' || k === 'bh' || k === 'bf') { B[k[1]] = v; ls.set('brush', B); return; }
  if (k.startsWith('k_') || k === 'kf' || k === 'klo' || k === 'khi' || k === 'kft') {
    if (!m) return;
    if (k === 'kf') m.f = v; else if (k.startsWith('k_')) m.a[k.slice(2)] = v; else m.g[{ klo: 0, khi: 1, kft: 2 }[k]] = v / 100;
    if (k.startsWith('k_') && showOv) { showOv = false; syncOvChip(); }
    return;
  }
  if (MK[k]) S.m[MK[k]][band] = v;
  else if (k === 'gl') S.g[gz].l = v; else if (k === 'gb') S.g.b = v; else if (k === 'gba') S.g.ba = v;
  else S.p[k] = v;
  S.pre = null;
}
const fmt = (k, v) => k === 'th' ? v.toFixed(1) + '°' : k === 'bs' || k === 'hs' ? Math.round(v) + ' px' : UNSIGNED.has(k) ? String(Math.round(v)) : (v > 0 ? '+' : '') + (k === 'ex' || k === 'k_ex' ? v.toFixed(2) : Math.round(v));
function fill(i) {
  const mn = +i.min, mx = +i.max, v = +i.value, z = (Math.max(mn, 0) - mn) / (mx - mn) * 100, p = (v - mn) / (mx - mn) * 100;
  i.style.setProperty('--a', Math.min(z, p) + '%'); i.style.setProperty('--b', Math.max(z, p) + '%');
}
const row = (k, l, mn = -100, mx = 100, st = 1) => `<div class="row${k === 'te' || k === 'k_te' ? ' tt' : k === 'ti' || k === 'k_ti' ? ' tn' : ''}"><label for="s-${k}">${l}</label><button class="val" id="o-${k}" aria-label="Restablecer ${l}"></button><input type="range" id="s-${k}" min="${mn}" max="${mx}" step="${st}"></div>`;
const RESET = { bs: 60, bh: 50, bf: 70, kf: 50, klo: 65, khi: 100, kft: 10, gb: 50, hs: 40, hf: 40 };
function sync() { pn.querySelectorAll('input[type=range]').forEach(i => { const k = i.id.slice(2), v = getV(k); i.value = v; fill(i); $('#o-' + k).textContent = fmt(k, v); }); }

function makeThumbs() {
  const g = geo(S), A = g.cw / g.ch, tw = A > 1 ? Math.round(180 * A) : 180, th = A > 1 ? 180 : Math.round(180 / A);
  const one = pr => { render({ ...presetLook(pr), k: S.k, c: S.c }, tw, th); return cv.toDataURL('image/jpeg', .8); };
  P[1].p = autoP();
  thumbs = { b: P.map(one), u: ls.get('presets', []).map(one) }; dirty = false; req();
}
function panel() {
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
  const hint = '<p class="hint">Toca un valor para volver a cero. Mantén pulsada la foto para ver el original y pellizca para ampliar.</p>';
  if (G[tab]) pn.innerHTML = `<h2>${G[tab].t}</h2>` + G[tab].r.map(r => row(...r)).join('') + hint;
  else if (tab === 'pre') {
    if (dirty) makeThumbs();
    const mine = ls.get('presets', []);
    const tile = (pr, url, attr, on) => `<button class="pr${on ? ' on' : ''}" ${attr}><img alt="" src="${url}"><span>${esc(pr.n)}</span>${attr.startsWith('data-u') && manage ? '<span class="x" aria-hidden="true">×</span>' : ''}</button>`;
    pn.innerHTML = '<h2>Filtros</h2>' +
      (mine.length ? `<div class="sub">Mis filtros<button id="manage">${manage ? 'Listo' : 'Gestionar'}</button></div><div class="pres">` + mine.map((pr, i) => tile(pr, thumbs.u[i], `data-u="${i}" aria-label="${manage ? 'Eliminar ' : ''}${esc(pr.n)}"`, S.pre === 'u:' + pr.n)).join('') + '</div>' : '') +
      '<div class="sub">Revela</div><div class="pres">' + P.map((pr, i) => tile(pr, thumbs.b[i], `data-i="${i}"`, S.pre === pr.n)).join('') + '</div>' +
      '<button class="chip" id="savep" style="margin-top:6px">Guardar ajustes actuales como filtro</button><p class="hint">Un filtro sustituye luz, color, mezcla, gradación, efectos y curva. Las máscaras se conservan.</p>';
  }
  else if (tab === 'mezcla') {
    const [bn, hue, col] = BANDS[band];
    pn.innerHTML = '<h2>Mezcla de color</h2><div class="bands">' + BANDS.map(([n, , c], i) => `<button class="band${i === band ? ' on' : ''}${S.m.h[i] || S.m.s[i] || S.m.l[i] ? ' mod' : ''}" data-band="${i}" style="--c:${c}" aria-label="${n}" title="${n}"></button>`).join('') +
      `</div><div class="sub">${bn}</div>` + row('mh', 'Tono') + row('ms', 'Saturación') + row('ml', 'Luminancia') + '<p class="hint">Ajusta solo los tonos de un color: aclara el cielo, apaga los verdes o calienta la piel.</p>';
    $('#s-mh').style.setProperty('--tr', `linear-gradient(90deg,hsl(${hue - 35} 75% 55%),${col},hsl(${hue + 35} 75% 55%))`);
    $('#s-ms').style.setProperty('--tr', `linear-gradient(90deg,#8a8d93,${col})`);
    $('#s-ml').style.setProperty('--tr', `linear-gradient(90deg,#111,${col},#fff)`);
  }
  else if (tab === 'gradacion') {
    pn.innerHTML = '<h2>Gradación de color</h2><div class="chips">' + GZ.map(([k, n]) => `<button class="chip${gz === k ? ' on' : ''}" data-gz="${k}">${n}</button>`).join('') +
      '</div><div class="cbox"><canvas id="wh" aria-label="Rueda de color: arrastra para elegir tono e intensidad"></canvas><div class="cside"><p class="info" id="gval"></p>' + row('gl', 'Luminancia') +
      '<button class="chip" id="greset" style="margin-top:8px">Restablecer</button></div></div>' + row('gb', 'Fusión', 0, 100) + row('gba', 'Equilibrio') +
      '<p class="hint">Arrastra el punto de la rueda para teñir sombras, medios tonos o luces. Fusión suaviza la transición; Equilibrio da más peso a sombras o a luces.</p>';
    wheelUI();
  }
  else if (tab === 'mascaras') maskPanel();
  else if (tab === 'retoque') {
    const sp = selSpot();
    pn.innerHTML = '<h2>Corrector</h2><div class="chips">' + [['heal', 'Corregir'], ['clone', 'Clonar']].map(([m, n]) => `<button class="chip${(sp ? sp.m : HT.m) === m ? ' on' : ''}" data-hm="${m}">${n}</button>`).join('') + '</div>' +
      row('hs', 'Tamaño', 10, 200) + row('hf', 'Suavidad', 0, 100) +
      `<p class="hint">Toca una mancha, una mota de polvo o un objeto pequeño para borrarlo. Revela elige de dónde copiar; arrastra el círculo discontinuo para cambiar el origen.${NS < 24 ? '' : ''}</p>` +
      (S.h.length ? `<div class="chips"><button class="chip" id="hdel"${sp ? '' : ' disabled'}>Quitar punto</button><button class="chip" id="hclr" style="color:var(--bad)">Quitar todos</button></div><p class="info" style="margin-top:8px">${S.h.length} de ${NS} puntos</p>` : '');
  }
  else if (tab === 'curva') {
    pn.innerHTML = '<h2>Curva de tonos</h2><div class="chips">' + [['m', 'RGB'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul']].map(([c, n]) => `<button class="chip${ch === c ? ' on' : ''}" data-ch="${c}">${n}</button>`).join('') +
      '</div><div class="cbox"><canvas id="cc"></canvas><div class="cside"><p class="hint" style="margin-top:0">Toca para añadir un punto y arrástralo para moverlo. Toca un punto sin moverlo para quitarlo.</p><button class="chip" id="creset">Restablecer curva</button></div></div>';
    curveUI();
  }
  else pn.innerHTML = '<h2>Recortar y girar</h2><div class="sub">Proporción</div><div class="chips">' + AR.map(([n, v]) => `<button class="chip${Math.abs(S.c.ar - v) < 1e-6 ? ' on' : ''}" data-ar="${v}">${n}</button>`).join('') +
    '</div><div class="sub">Orientación</div><div class="chips"><button class="chip" id="rot">Girar 90°</button><button class="chip" id="flip">Voltear</button></div>' + row('th', 'Enderezar', -45, 45, .1) +
    '<div class="sub">Perspectiva</div>' + row('pv', 'Vertical') + row('ph', 'Horizontal') + '<p class="hint">Endereza edificios que se inclinan hacia atrás o paredes fotografiadas de lado. La cuadrícula te ayuda a alinear las líneas.</p>';
  sync(); req();
}
function maskPanel() {
  const m = selMask();
  if (pick) { pn.innerHTML = '<h2>Seleccionar objeto</h2><p class="q">Toca sobre la foto el objeto que quieres seleccionar.</p><p class="hint">Funciona mejor tocando en el centro del objeto. Con dos dedos puedes ampliar antes de tocar.</p><button class="chip" id="kpickx">Cancelar</button>'; return; }
  let h = '<h2>Máscaras</h2><div class="chips">' + S.k.map(x => `<button class="chip${x.id === ksel ? ' on' : ''}" data-mk="${esc(x.id)}">${esc(x.n)}${x.inv ? ' (invertida)' : ''}</button>`).join('') + '<button class="chip add" id="kadd">+ Nueva máscara</button></div>';
  if (!S.k.length) h += '<p class="hint">Una máscara aplica ajustes solo a una zona: oscurece el cielo, ilumina una cara o da calidez al fondo. Pulsa «Nueva máscara» para empezar.</p>';
  if (m) {
    h += `<div class="chips" style="margin-top:10px"><button class="chip${showOv ? ' on' : ''}" id="kov">Ver zona</button><button class="chip${m.inv ? ' on' : ''}" id="kinv">Invertir</button><button class="chip" id="kdup">Duplicar</button><button class="chip" id="kdel" style="color:var(--bad)">Eliminar</button></div>`;
    if (m.t === 'object') h += '<div class="chips" style="margin-top:8px"><button class="chip add" id="kpick">+ Añadir otro objeto</button></div>';
    if (m.rid) h += (m.t === 'brush' ? '' : `<p class="hint">${m.t === 'person' ? 'Personas detectadas' : m.t === 'object' ? 'Objeto seleccionado' : 'Zona de «' + (SCENE[m.t] ? SCENE[m.t].n : 'máscara') + '» detectada'} automáticamente. Si sobra o falta algo, retócalo con el pincel: «Borrar» quita zona y «Pintar» la añade. Con «Invertir» editas todo lo demás.</p>`) +
      `<div class="sub">${m.t === 'brush' ? 'Pincel' : 'Retocar con pincel'}</div><div class="chips"><button class="chip${B.e ? '' : ' on'}" data-be="0">Pintar</button><button class="chip${B.e ? ' on' : ''}" data-be="1">Borrar</button></div>` +
      row('bs', 'Tamaño', 8, 300) + row('bh', 'Dureza', 0, 100) + row('bf', 'Flujo', 5, 100) + '<p class="hint">Pinta sobre la foto con un dedo. Con dos dedos amplías y te mueves.</p>';
    else if (m.t === 'linear') h += '<p class="hint">Arrastra los puntos sobre la foto: el efecto es total en la línea del punto naranja y desaparece hacia la discontinua. El punto blanco mueve todo.</p>';
    else if (m.t === 'radial') h += row('kf', 'Difuminado', 0, 100) + '<p class="hint">Arrastra el punto naranja para moverla y los blancos para cambiar su tamaño.</p>';
    else if (m.t === 'lum') h += row('klo', 'Desde', 0, 100) + row('khi', 'Hasta', 0, 100) + row('kft', 'Suavidad', 0, 50) + '<p class="hint">Selecciona las zonas de la foto según lo claras u oscuras que son.</p>';
    const mod = g => KGRP[g].some(k => m.a[k]);
    h += '<div class="sub">Ajustes de esta máscara</div><div class="chips">' + [['luz', 'Luz'], ['color', 'Color'], ['textura', 'Textura']].map(([g, n]) => `<button class="chip${kgrp === g ? ' on' : ''}" data-kg="${g}">${n}${mod(g) ? ' •' : ''}</button>`).join('') + '</div>' +
      KADJ.filter(a => KGRP[kgrp].includes(a[0])).map(a => row('k_' + a[0], ...a.slice(1))).join('') +
      '<button class="chip" id="kreset" style="margin-top:8px">Restablecer ajustes de la máscara</button>';
  }
  pn.innerHTML = h;
}
const MTYPES = [
  ['object', 'Objeto', 'Toca algo de la foto y la IA lo recorta', '<path d="M5 7l7-4 7 4v10l-7 4-7-4z"/><path d="M5 7l7 4 7-4M12 11v10"/>'],
  ['person', 'Personas', 'Detecta a las personas automáticamente', '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>'],
  ['sky', 'Cielo', 'La IA reconoce el cielo y las nubes', '<path d="M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>'],
  ['veg', 'Vegetación', 'Árboles, césped y plantas', '<path d="M12 22V12"/><path d="M12 12c-4 0-7-3-7-7 4 0 7 3 7 7zM12 14c3 0 6-2.5 6-6-3.5 0-6 2.5-6 6z"/>'],
  ['build', 'Edificios', 'Casas, fachadas y paredes', '<path d="M4 21V7l6-3v17M10 21V9l10 3v9M2 21h20"/><path d="M14 15h2M14 18h2M6 10h2M6 14h2"/>'],
  ['water', 'Agua', 'Mar, ríos y lagos', '<path d="M2 9c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.3 5 0M2 15c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.3 5 0"/>'],
  ['mount', 'Montañas', 'Montañas, colinas y rocas', '<path d="M2 20l7-12 4 6 3-4 6 10z"/>'],
  ['ground', 'Suelo', 'Caminos, arena, tierra y suelos', '<path d="M2 18h20M5 14h14M8 10h8" /><path d="M12 21v-3"/>'],
  ['brush', 'Pincel', 'Pinta tú la zona con el dedo', '<path d="M18 3l3 3-9 9-3-3z"/><path d="M9 12c-3 0-5 2-5 5 0 2-1 3-2 4 4 0 9-1 9-6"/>'],
  ['linear', 'Degradado lineal', 'Efecto que se desvanece en línea recta', '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18" stroke-dasharray="3 3"/>'],
  ['radial', 'Degradado circular', 'Óvalo que puedes mover y difuminar', '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="4"/>'],
  ['lum', 'Rango de luminancia', 'Zonas claras u oscuras', '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>']
];
function maskChooser() {
  openSheet('<h2>Nueva máscara</h2><div class="mgrid">' + MTYPES.map(([t, n, d, ic]) => `<button class="mtype" data-nt="${t}"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ic}</svg><b>${n}</b><span>${d}</span></button>`).join('') +
    '</div><button class="act cancel" data-nt="x">Cancelar</button>', 'Nueva máscara');
  sh.onclick = e => { const b = e.target.closest('[data-nt]'); if (!b) return; closeSheet(); if (b.dataset.nt !== 'x') addMask(b.dataset.nt); };
}
async function addMask(t) {
  if (S.k.length >= 8) { toast('Máximo 8 máscaras por foto'); return; }
  const raster = t === 'brush' || t === 'person' || t === 'object' || t in SCENE;
  if (raster && S.k.filter(m => m.rid).length >= 4) { toast('Máximo 4 máscaras de pincel, objeto, persona o elemento detectado'); return; }
  if (t === 'object') { pick = { add: null }; panel(); toast('Toca el objeto que quieres seleccionar', 3500); isegmenter().catch(() => {}); return; }
  const cnt = S.k.filter(m => m.t === t).length + 1;
  const m = { id: uid(), t, n: KNAME[t] + (cnt > 1 ? ' ' + cnt : ''), inv: 0, f: 50, g: [0, 0, 0, 0], a: KA0() };
  if (t === 'linear') { const [a, b] = [o2u(.5, .12), o2u(.5, .55)]; m.g = [...a, ...b]; }
  else if (t === 'radial') { const c = o2u(.5, .5); m.g = [c[0], c[1], .2 / V.z, .2 / V.z]; }
  else if (t === 'lum') m.g = [.65, 1, .1, 0];
  if (raster) {
    const w = small.width, hh = small.height; let d;
    if (t === 'brush') d = new Uint8Array(w * hh);
    else if (t in SCENE) {
      const nm = SCENE[t].n.toLowerCase();
      toast(`Analizando la escena (${nm})… La primera vez se descarga el detector (20 MB).`, 15000); await frame();
      try { d = await sceneMask(t); }
      catch (err) {
        console.warn(err); d = null;
        if (t !== 'sky') { toast('No se pudo cargar el detector de escenas. La primera vez necesita conexión.', 4000); return; }
        try { d = await skyMaskAI(); } catch { d = skyMask(); }
      }
      if (!d || d.filter(v => v > 128).length < d.length * .005) { toast(`No he encontrado ${nm} en esta foto. Prueba con «Objeto» tocándolo, o píntalo con el pincel.`, 4500); return; }
    }
    else {
      toast('Buscando personas… La primera vez se descarga el detector (35 MB).', 6000); await frame();
      try { d = await personMask(); } catch { toast('No se pudo cargar el detector de personas. La primera vez necesita conexión.', 4000); return; }
      if (d.filter(v => v > 128).length < d.length * .02) { toast('No he encontrado personas en esta foto.', 3500); return; }
    }
    m.rid = uid(); R.set(m.rid, { w, h: hh, d });
  }
  S.k.push(m); ksel = m.id; showOv = true; commit(); panel(); req();
  if (raster && t !== 'brush') toast('Zona detectada (en rojo)');
}

async function doPick(e) {
  const [ox, oy] = clientToO(e.clientX, e.clientY); if (ox < 0 || oy < 0 || ox > 1 || oy > 1) return;
  const [ux, uy] = o2u(ox, oy); if (ux < 0 || uy < 0 || ux > 1 || uy > 1) return;
  const job = pick; toast('Seleccionando… La primera vez se descarga el detector.', 8000); await frame();
  let d; try { d = await objectMask(ux, uy); } catch { toast('No se pudo cargar el detector de objetos. La primera vez necesita conexión.', 4000); return; }
  if (d.filter(v => v > 128).length < 20) { toast('No he podido separar ese objeto. Toca más cerca de su centro.', 3500); return; }
  pick = null; const w = small.width, hh = small.height;
  if (job.add && S.k.includes(job.add)) { // add this object to the existing mask
    const old = R.get(job.add.rid), nd = new Uint8Array(old.d); for (let i = 0; i < nd.length; i++) nd[i] = Math.max(nd[i], d[i]);
    job.add.rid = uid(); R.set(job.add.rid, { w, h: hh, d: nd }); ksel = job.add.id;
  } else {
    if (S.k.length >= 8 || S.k.filter(m => m.rid).length >= 4) { toast('Has llegado al máximo de máscaras'); return; }
    const cnt = S.k.filter(m => m.t === 'object').length + 1, m = { id: uid(), t: 'object', n: 'Objeto' + (cnt > 1 ? ' ' + cnt : ''), inv: 0, f: 50, g: [0, 0, 0, 0], a: KA0(), rid: uid() };
    R.set(m.rid, { w, h: hh, d }); S.k.push(m); ksel = m.id;
  }
  showOv = true; commit(); panel(); req(); toast('Objeto seleccionado (en rojo)');
}

/* colour wheel for grading */
function wheelUI() {
  const c = $('#wh'); if (!c) return;
  const set = e => { const r = c.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, R0 = r.width / 2 - 10;
    const z = S.g[gz]; z.h = Math.round((Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360); z.s = Math.round(Math.min(1, Math.hypot(dx, dy) / R0) * 100); S.pre = null; wdraw(); req(); };
  let on = false;
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); on = true; set(e); };
  c.onpointermove = e => { if (on) set(e); };
  c.onpointerup = c.onpointercancel = () => { if (on) { on = false; commit(); } };
  wdraw();
}
function wdraw() {
  const c = $('#wh'); if (!c) return;
  const d = Math.min(devicePixelRatio || 1, 3), s = Math.round(c.clientWidth * d) || 200; c.width = c.height = s;
  const x = c.getContext('2d'), cx = s / 2, R0 = s / 2 - 10 * d;
  for (let a = 0; a < 360; a++) { x.beginPath(); x.moveTo(cx, cx); x.arc(cx, cx, R0, (-a - 1.5) * Math.PI / 180, (-a + .5) * Math.PI / 180); x.closePath(); x.fillStyle = `hsl(${a} 80% 55%)`; x.fill(); }
  const g = x.createRadialGradient(cx, cx, 0, cx, cx, R0); g.addColorStop(0, 'rgba(128,128,128,1)'); g.addColorStop(1, 'rgba(128,128,128,0)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cx, R0, 0, 7); x.fill();
  const z = S.g[gz], hx = cx + Math.cos(z.h * Math.PI / 180) * z.s / 100 * R0, hy = cx - Math.sin(z.h * Math.PI / 180) * z.s / 100 * R0;
  x.lineWidth = 3 * d; x.strokeStyle = '#fff'; x.fillStyle = z.s ? `hsl(${z.h} 80% 55%)` : '#808080'; x.beginPath(); x.arc(hx, hy, 9 * d, 0, 7); x.fill(); x.stroke();
  const gv = $('#gval'); if (gv) gv.textContent = z.s ? `Tono ${z.h}° · Intensidad ${z.s}` : 'Sin color';
}

$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; pick = null; manage = false; panel(); pn.scrollTop = 0; b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); };
pn.addEventListener('input', e => {
  const i = e.target; if (i.type !== 'range') return;
  const k = i.id.slice(2), v = +i.value; setV(k, v); fill(i); $('#o-' + k).textContent = fmt(k, v); if (k !== 'bs' && k !== 'bh' && k !== 'bf' && !((k === 'hs' || k === 'hf') && !selSpot())) req();
});
pn.addEventListener('change', e => { if (e.target.type === 'range') { commit(); if (tab === 'mezcla') panel(); } });
pn.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('val')) { const k = b.id.slice(2); setV(k, RESET[k] ?? 0); commit(); if (tab === 'mezcla') panel(); else sync(); req(); return; }
  if (b.dataset.i != null) { const pr = P[+b.dataset.i]; Object.assign(S, presetLook(pr)); S.pre = pr.n; commit(); panel(); req(); return; }
  if (b.dataset.u != null) {
    const mine = ls.get('presets', []), pr = mine[+b.dataset.u]; if (!pr) return;
    if (manage) { if (await ask(`¿Eliminar el filtro «${pr.n}»?`, 'Eliminar')) { mine.splice(+b.dataset.u, 1); ls.set('presets', mine); if (!mine.length) manage = false; dirty = true; panel(); } return; }
    Object.assign(S, presetLook(pr)); S.pre = 'u:' + pr.n; commit(); panel(); req(); return;
  }
  if (b.id === 'manage') { manage = !manage; panel(); return; }
  if (b.id === 'savep') { savePreset(); return; }
  if (b.dataset.band != null) { band = +b.dataset.band; panel(); return; }
  if (b.dataset.gz) { gz = b.dataset.gz; panel(); return; }
  if (b.id === 'greset') { S.g[gz] = GR0()[gz]; commit(); panel(); return; }
  if (b.dataset.ch) { ch = b.dataset.ch; panel(); return; }
  if (b.dataset.mk) { ksel = b.dataset.mk; panel(); return; }
  if (b.id === 'kadd') { maskChooser(); return; }
  if (b.dataset.hm) { HT.m = b.dataset.hm; ls.set('heal', HT); const sp = selSpot(); if (sp) { sp.m = HT.m; commit(); req(); } panel(); return; }
  if (b.id === 'hdel') { S.h = S.h.filter(p => p.id !== hsel); hsel = null; commit(); panel(); return; }
  if (b.id === 'hclr') { if (await ask('¿Quitar todos los puntos corregidos?', 'Quitar todos')) { S.h = []; hsel = null; commit(); panel(); } return; }
  if (b.dataset.be != null) { B.e = +b.dataset.be; ls.set('brush', B); panel(); return; }
  const m = selMask();
  if (b.dataset.kg) { kgrp = b.dataset.kg; panel(); return; }
  if (b.id === 'kreset') { const m = selMask(); if (m) { m.a = KA0(); commit(); panel(); } return; }
  if (b.id === 'kpickx') { pick = null; panel(); return; }
  if (m && b.id === 'kpick') { pick = { add: m }; panel(); toast('Toca otro objeto para añadirlo', 3000); return; }
  if (b.id === 'kov') { showOv = !showOv; syncOvChip(); req(); return; }
  if (m && b.id === 'kinv') { m.inv = m.inv ? 0 : 1; commit(); panel(); return; }
  if (m && b.id === 'kdup') {
    if (S.k.length >= 8 || (m.rid && S.k.filter(x => x.rid).length >= 4)) { toast('Has llegado al máximo de máscaras'); return; }
    const c = JSON.parse(JSON.stringify(m)); c.id = uid(); c.n = m.n + ' (copia)';
    if (m.rid) { const r = R.get(m.rid); c.rid = uid(); R.set(c.rid, { w: r.w, h: r.h, d: new Uint8Array(r.d) }); }
    S.k.push(c); ksel = c.id; commit(); panel(); return;
  }
  if (m && b.id === 'kdel') { S.k = S.k.filter(x => x.id !== m.id); ksel = S.k.length ? S.k[S.k.length - 1].id : null; commit(); panel(); return; }
  if (b.dataset.ar != null) S.c.ar = +b.dataset.ar;
  else if (b.id === 'rot') S.c.k = (S.c.k + 1) % 4;
  else if (b.id === 'flip') S.c.f = 1 - S.c.f;
  else if (b.id === 'creset') S.cv[ch] = ID();
  else return;
  dirty = true; V = { z: 1, x: 0, y: 0 }; commit(); panel(); req();
});
async function savePreset() {
  const mine = ls.get('presets', []);
  const n = await nameSheet('Guardar como filtro', 'Mi filtro ' + (mine.length + 1)); if (!n) return;
  const i = mine.findIndex(p => p.n === n), pr = { n, ...look(S) };
  if (i >= 0) mine[i] = pr; else mine.unshift(pr);
  ls.set('presets', mine); S.pre = 'u:' + n; commit(); dirty = true; tab = 'pre'; panel(); toast('Filtro guardado');
}

/* curve editor */
const CC = { m: '#eceae6', r: '#ff5b4f', g: '#3ccf6e', b: '#4c8dff' };
function curveUI() {
  const c = $('#cc'); if (!c) return; let drag = null, start = null, moved = false;
  const pt = e => { const r = c.getBoundingClientRect(); return [cl01((e.clientX - r.left) / r.width), cl01(1 - (e.clientY - r.top) / r.height)]; };
  c.onpointerdown = e => {
    c.setPointerCapture(e.pointerId); const [x, y] = pt(e), A = S.cv[ch]; start = [e.clientX, e.clientY]; moved = false;
    let i = A.findIndex(p => Math.hypot(p[0] - x, p[1] - y) < .08);
    if (i < 0) { const q = [x, y]; A.push(q); A.sort((a, b) => a[0] - b[0]); i = A.indexOf(q); moved = true; }
    drag = i; cupd();
  };
  c.onpointermove = e => {
    if (drag == null) return; if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) moved = true; if (!moved) return;
    const [x, y] = pt(e), A = S.cv[ch], lo = drag > 0 ? A[drag - 1][0] + .01 : 0, hi = drag < A.length - 1 ? A[drag + 1][0] - .01 : 1;
    A[drag] = [clamp(x, lo, hi), y]; cupd();
  };
  c.onpointerup = c.onpointercancel = () => {
    if (drag == null) return; const A = S.cv[ch];
    if (!moved && drag > 0 && drag < A.length - 1) A.splice(drag, 1);
    drag = null; S.pre = null; cupd(); commit();
  };
  cdraw();
}
function cupd() { cdraw(); req(); }
function cdraw() {
  const c = $('#cc'); if (!c) return;
  const d = Math.min(devicePixelRatio || 1, 3), s = Math.round(c.clientWidth * d) || 200; c.width = c.height = s;
  const x = c.getContext('2d'); x.strokeStyle = '#ffffff1f'; x.lineWidth = d;
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(i * s / 4, 0); x.lineTo(i * s / 4, s); x.moveTo(0, i * s / 4); x.lineTo(s, i * s / 4); x.stroke(); }
  x.setLineDash([4 * d, 4 * d]); x.beginPath(); x.moveTo(0, s); x.lineTo(s, 0); x.stroke(); x.setLineDash([]);
  const A = S.cv[ch], m = mono(A); x.strokeStyle = CC[ch]; x.lineWidth = 2.2 * d; x.beginPath();
  for (let i = 0; i < 256; i++) { const X = i / 255 * s, Y = (1 - cl01(m[i])) * s; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
  x.stroke();
  A.forEach(p => { x.beginPath(); x.arc(p[0] * s, (1 - p[1]) * s, 6 * d, 0, 7); x.fillStyle = '#0e0f12'; x.fill(); x.stroke(); });
}

/* healing / clone spots */
function spotR() { // brush diameter in screen px -> radius as a fraction of the photo's long side
  const r = cv.getBoundingClientRect(), a = o2u(.5, .5), b = o2u(.5 + 10 / r.width, .5);
  return Math.max(.002, Math.hypot((b[0] - a[0]) * iw, (b[1] - a[1]) * ih) / 10 * HT.s / 2 / Math.max(iw, ih));
}
function ringStats(cx, cy, rr, w, h) { // colours around a circle on the small copy of the photo
  const out = [];
  for (const f of [1.15, 1.45]) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, x = clamp(Math.round(cx + Math.cos(a) * rr * f), 0, w - 1), y = clamp(Math.round(cy + Math.sin(a) * rr * f), 0, h - 1), j = (y * w + x) * 4; out.push(smallPx[j], smallPx[j + 1], smallPx[j + 2]); }
  return out;
}
function spotFix(sp) { // colour correction so the copied patch blends with its new surroundings
  if (!smallPx) return; const w = small.width, h = small.height, rr = Math.max(1.5, sp.r * Math.max(w, h));
  const a = ringStats(sp.x * w, sp.y * h, rr, w, h), b = ringStats(sp.sx * w, sp.sy * h, rr, w, h), m = [0, 0, 0];
  for (let i = 0; i < a.length; i++) m[i % 3] += (a[i] - b[i]) / 255 / (a.length / 3);
  sp.dc = m.map(v => +v.toFixed(4));
}
function findSource(sp) { // pick the nearby patch whose surroundings best match the spot's
  const w = small.width, h = small.height, rr = Math.max(1.5, sp.r * Math.max(w, h)), cx = sp.x * w, cy = sp.y * h, ref = ringStats(cx, cy, rr, w, h);
  let best = 1e18, bx = cx + 2.5 * rr, by = cy;
  for (const dist of [2.3, 3, 4]) for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = cx + Math.cos(a) * dist * rr, y = cy + Math.sin(a) * dist * rr;
    if (x - 1.5 * rr < 0 || y - 1.5 * rr < 0 || x + 1.5 * rr >= w || y + 1.5 * rr >= h) continue;
    if (S.h.some(o => Math.hypot(o.x * w - x, o.y * h - y) < (o.r * Math.max(w, h) + rr))) continue;
    const c = ringStats(x, y, rr, w, h); let e = 0; for (let k = 0; k < c.length; k++) e += (c[k] - ref[k]) ** 2;
    let inner = 0, mu = 0; const v = []; for (let k = 0; k < 9; k++) { const xx = clamp(Math.round(x + (k % 3 - 1) * rr * .5), 0, w - 1), yy = clamp(Math.round(y + ((k / 3 | 0) - 1) * rr * .5), 0, h - 1), j = (yy * w + xx) * 4, l = smallPx[j] + smallPx[j + 1] + smallPx[j + 2]; v.push(l); mu += l / 9; }
    for (const l of v) inner += (l - mu) ** 2;
    e += inner * 2 + dist * 50;
    if (e < best) { best = e; bx = x; by = y; }
  }
  sp.sx = bx / w; sp.sy = by / h;
}
function addSpot(e) {
  if (S.h.length >= NS) { toast(`Máximo ${NS} puntos por foto`); return; }
  const [ox, oy] = clientToO(e.clientX, e.clientY); if (ox < 0 || oy < 0 || ox > 1 || oy > 1) return;
  const [x, y] = o2u(ox, oy); if (x < 0 || y < 0 || x > 1 || y > 1) return;
  const sp = { id: uid(), x, y, r: spotR(), f: HT.f / 100, m: HT.m, sx: x, sy: y };
  findSource(sp); spotFix(sp); S.h.push(sp); hsel = sp.id; commit(); panel(); req();
}

/* brush painting */
let stroke = null;
const brushMode = () => tab === 'mascaras' && !cmp && !pick && selMask() && !!selMask().rid;
function stamp(r, cx, cy, rad, hard, flow, tgt) {
  const { w, h, d } = r, x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(w - 1, Math.ceil(cx + rad)), y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(h - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = Math.hypot(x - cx, y - cy) / rad; if (t >= 1) continue;
    let a = t <= hard ? 1 : 1 - (t - hard) / (1 - hard); a = a * a * (3 - 2 * a) * flow;
    const i = y * w + x; d[i] = d[i] + (tgt - d[i]) * a;
  }
}
function strokeAt(e) {
  const [ox, oy] = clientToO(e.clientX, e.clientY), [ux, uy] = o2u(ox, oy), r = stroke.r, mx = ux * r.w, my = uy * r.h;
  const sr = stage.getBoundingClientRect(); bcur = [e.clientX - sr.left, e.clientY - sr.top, B.s / 2];
  const pts = [];
  if (stroke.last) { const [lx, ly] = stroke.last, dd = Math.hypot(mx - lx, my - ly), stp = Math.max(1, stroke.rad * .25); for (let t = stp; t <= dd; t += stp) pts.push([lx + (mx - lx) * t / dd, ly + (my - ly) * t / dd]); if (!pts.length) { req(); return; } }
  else pts.push([mx, my]);
  for (const p of pts) stamp(r, p[0], p[1], stroke.rad, B.h / 100 * .95, B.f / 100 * .5, B.e ? 0 : 255);
  stroke.last = pts[pts.length - 1]; rver++; req();
}
function startStroke(e) {
  const m = selMask(), old = R.get(m.rid); if (!old) return;
  const nr = { w: old.w, h: old.h, d: new Uint8Array(old.d) }, rid = uid(); R.set(rid, nr); m.rid = rid;
  const [ox, oy] = clientToO(e.clientX, e.clientY), r = cv.getBoundingClientRect(), a = o2u(ox, oy), b = o2u(ox + 10 / r.width, oy);
  const perPx = Math.hypot((b[0] - a[0]) * nr.w, (b[1] - a[1]) * nr.h) / 10;
  stroke = { r: nr, rad: Math.max(1, B.s / 2 * perPx), last: null }; if (showOv) { showOv = false; syncOvChip(); }
  strokeAt(e);
}
function endStroke() { if (!stroke) return; stroke = null; bcur = null; commit(); req(); }

/* photo gestures: hold = original, pinch / double tap = zoom, drag = pan, paint with brush masks */
const ptrs = new Map(); let g0 = null, lastTap = 0;
const clampV = () => { const m = .5 - .5 / V.z; V.x = clamp(V.x, -m, m); V.y = clamp(V.y, -m, m); };
const rel = (x, y) => clientToO(x, y);
function setCmp(on) { if (lock) return; if (cmp !== on) { cmp = on; req(); } }
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) {
    if (brushMode()) { startStroke(e); return; }
    if (tab === 'retoque' || pick) { g0 = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y, tap: true }; return; }
    g0 = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y };
    const now = Date.now();
    if (now - lastTap < 300) {
      lastTap = 0; setCmp(false);
      if (V.z > 1.01) V = { z: 1, x: 0, y: 0 };
      else { const [ox, oy] = rel(e.clientX, e.clientY); V = { z: 3, x: (ox - .5) * (1 - 1 / 3), y: (oy - .5) * (1 - 1 / 3) }; clampV(); }
      req(); return;
    }
    lastTap = now; if (V.z <= 1.01 && !(tab === 'mascaras' && selMask())) setCmp(true);
  } else if (ptrs.size === 2) {
    endStroke(); setCmp(false); if (g0) g0.tap = false; const [a, b] = [...ptrs.values()];
    const m = rel((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    g0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.z, qx: (m[0] - .5) / V.z + .5 + V.x, qy: (m[1] - .5) / V.z + .5 + V.y };
  }
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) {
    if (brushMode() && e.pointerType === 'mouse') { const sr = stage.getBoundingClientRect(); bcur = [e.clientX - sr.left, e.clientY - sr.top, B.s / 2]; drawOvl(); }
    return;
  }
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (stroke && ptrs.size === 1) { strokeAt(e); return; }
  if (g0 && g0.tap && Math.hypot(e.clientX - g0.x, e.clientY - g0.y) > 8) g0.tap = false;
  if (ptrs.size === 2 && g0 && g0.d) {
    const [a, b] = [...ptrs.values()], m = rel((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const z = clamp(g0.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / g0.d, 1, 8);
    V = { z, x: g0.qx - .5 - (m[0] - .5) / z, y: g0.qy - .5 - (m[1] - .5) / z }; clampV(); req();
  } else if (ptrs.size === 1 && g0 && g0.vx != null && V.z > 1.01) {
    const r = cv.getBoundingClientRect();
    V.x = g0.vx - (e.clientX - g0.x) / r.width / V.z; V.y = g0.vy - (e.clientY - g0.y) / r.height / V.z; clampV(); req();
  }
});
const ptrEnd = e => {
  ptrs.delete(e.pointerId); endStroke();
  if (!ptrs.size && g0 && g0.tap) { if (pick) doPick(e); else if (tab === 'retoque') addSpot(e); }
  if (!ptrs.size) { g0 = null; setCmp(false); } else if (ptrs.size === 1) { const [p] = [...ptrs.values()]; g0 = { x: p[0], y: p[1], vx: V.x, vy: V.y }; }
};
['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, ptrEnd));
cv.addEventListener('pointerleave', () => { if (bcur && !stroke) { bcur = null; drawOvl(); } });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); const [ox, oy] = rel(e.clientX, e.clientY), qx = (ox - .5) / V.z + .5 + V.x, qy = (oy - .5) / V.z + .5 + V.y, z = clamp(V.z * Math.exp(-e.deltaY * .002), 1, 8); V = { z, x: qx - .5 - (ox - .5) / z, y: qy - .5 - (oy - .5) / z }; clampV(); req(); }, { passive: false });
$('#cmpb').onclick = () => { lock = !lock; cmp = lock; $('#cmpb').setAttribute('aria-pressed', lock); req(); };

/* more menu */
$('#more').onclick = () => actions([
  ['Copiar ajustes', () => { ls.set('clip', look(S)); toast('Ajustes copiados (sin máscaras)'); }],
  ['Pegar ajustes', () => { const c = ls.get('clip', null); if (!c) { toast('Aún no has copiado ajustes'); return; } Object.assign(S, look(norm(c))); S.pre = null; dirty = true; commit(); panel(); req(); toast('Ajustes pegados'); }],
  ['Guardar como filtro', savePreset],
  ['Crear copia', async () => { await saveNow(); const r = { ...cur, id: uid(), added: Date.now(), name: cur.name + ' (copia)' }; await DB.put(r); cur = r; loaded = r.id; toast('Copia creada: ahora editas la copia'); }],
  ['Restablecer todo', () => { S = fresh(); ksel = null; dirty = true; V = { z: 1, x: 0, y: 0 }; commit(); panel(); req(); }],
  ['Eliminar foto', async () => { if (!(await ask('¿Eliminar esta foto de Revela? La original de tu carrete no se toca.', 'Eliminar'))) return; const id = cur.id; cur = null; await DB.del(id); edOpen = false; ovl.innerHTML = ''; $('#ed').hidden = true; $('#lib').hidden = false; await loadLib(); toast('Foto eliminada'); }, 'danger']
], cur ? cur.name : '');

/* export */
let X = { s: 0, f: 'jpeg', q: 92, ...ls.get('export', {}) }, xfile = null, xt;
const canShare = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] })); } catch { return false; } })();
function exportDims() {
  const g = geo(S), mx = Math.max(g.cw, g.ch);
  const lim = Math.min(MAXT / mx, Math.sqrt(16e6 / (g.cw * g.ch)), 1, X.s ? X.s / mx : 1);
  return [Math.max(1, Math.round(g.cw * lim)), Math.max(1, Math.round(g.ch * lim)), Math.round(g.cw), Math.round(g.ch)];
}
function xui() {
  const [, , fw, fh] = exportDims();
  $('#xs').innerHTML = [[0, `Completo · ${fw} × ${fh}`], [2048, '2048 px'], [1080, '1080 px']].map(([v, n]) => `<button class="chip${X.s === v ? ' on' : ''}" data-xs="${v}">${n}</button>`).join('');
  $('#xf').innerHTML = [['jpeg', 'JPEG'], ['png', 'PNG']].map(([v, n]) => `<button class="chip${X.f === v ? ' on' : ''}" data-xf="${v}">${n}</button>`).join('');
  $('#xqr').hidden = X.f !== 'jpeg'; const q = $('#xq'); q.value = X.q; fill(q); $('#xqv').textContent = X.q;
}
function prep() {
  xfile = null; $('#xgo').disabled = true; $('#xi').textContent = 'Preparando…'; clearTimeout(xt);
  xt = setTimeout(async () => {
    const [w, h] = exportDims(), type = 'image/' + X.f;
    render(S, w, h); const blob = await toBlob(cv, type, X.q / 100); req();
    if (!blob || modal.hidden) return;
    const base = (cur.name || 'foto').replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim() || 'foto';
    xfile = new File([blob], `${base}-revela.${X.f === 'jpeg' ? 'jpg' : 'png'}`, { type });
    $('#xi').textContent = `${w} × ${h} px · ${X.f.toUpperCase()} · ${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB`;
    $('#xgo').disabled = false;
  }, 40);
}
$('#exp').onclick = () => {
  openSheet(`<h2>Exportar</h2><div class="sub">Tamaño</div><div class="chips" id="xs"></div><div class="sub">Formato</div><div class="chips" id="xf"></div>
    <div class="row" id="xqr"><label for="xq">Calidad</label><span class="val" id="xqv"></span><input type="range" id="xq" min="50" max="100" step="1"></div>
    <p class="info" id="xi">Preparando…</p><button class="big" id="xgo" disabled>${canShare ? 'Guardar en Fotos o compartir' : 'Descargar'}</button>
    <div id="xfb"></div><button class="act cancel" data-k="0">Cerrar</button>`, 'Exportar');
  xui(); prep();
  sh.oninput = e => { if (e.target.id === 'xq') { X.q = +e.target.value; fill(e.target); $('#xqv').textContent = X.q; } };
  sh.onchange = e => { if (e.target.id === 'xq') { ls.set('export', X); prep(); } };
  sh.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k) { closeSheet(); return; }
    if (b.dataset.xs != null) { X.s = +b.dataset.xs; ls.set('export', X); xui(); prep(); return; }
    if (b.dataset.xf) { X.f = b.dataset.xf; ls.set('export', X); xui(); prep(); return; }
    if (b.id !== 'xgo' || !xfile) return;
    if (canShare) {
      try { await navigator.share({ files: [xfile] }); toast('Listo'); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    const u = URL.createObjectURL(xfile), a = document.createElement('a'); a.href = u; a.download = xfile.name; document.body.appendChild(a); a.click(); a.remove();
    $('#xfb').innerHTML = `<img alt="Foto exportada" src="${u}"><p class="info">Si no se ha descargado, mantén pulsada la imagen y elige «Guardar en Fotos».</p>`;
  };
};

/* keyboard */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!modal.hidden) closeSheet(); else if (edOpen) closeEditor(); return; }
  if (!edOpen || !modal.hidden || e.target.matches('input:not([type=range])')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); go(e.shiftKey ? 1 : -1); }
  else if (e.key === '\\') $('#cmpb').click();
});

/* boot */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  await loadLib();
  if (!photos.length && !ls.get('seeded', false)) { ls.set('seeded', true); try { await addSample(); await loadLib(); } catch {} }
})();
})();
