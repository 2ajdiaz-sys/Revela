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
const P = [
  { n:'Original', p:{} }, { n:'Auto', p:{} },
  { n:'Vívido', p:{ co:20, vi:40, sa:10, cl:15, sh:15, hi:-15 } },
  { n:'Cálido', p:{ te:30, ti:6, vi:12, fa:8 } },
  { n:'Frío', p:{ te:-30, ti:-4, co:10, hi:-10 } },
  { n:'Mate', p:{ fa:60, co:-15, sa:-15, sh:20 } },
  { n:'Película', p:{ fa:30, gr:35, te:12, co:12, sa:-12, vg:-20 }, cv:{ m:[[0,0],[.25,.2],[.75,.8],[1,1]] } },
  { n:'Atardecer', p:{ te:45, ti:15, vi:30, ex:.15, hi:-20, vg:-25 }, m:{ s:[10,25,10,0,0,0,0,0] } },
  { n:'Dramático', p:{ co:40, cl:50, dh:20, vg:-45, hi:-40, sh:30, sa:-15 } },
  { n:'Nórdico', p:{ te:-15, sa:-35, fa:25, ex:.2, co:-10 } },
  { n:'Verde bosque', p:{ co:10, sh:15, te:-5 }, m:{ h:[0,0,-20,15,0,0,0,0], s:[0,-10,-20,-25,0,0,0,0], l:[0,0,0,-15,0,0,0,0] } },
  { n:'Cielo azul', p:{ dh:15, vi:15 }, m:{ s:[0,0,0,0,15,30,0,0], l:[0,0,0,0,-10,-25,0,0] } },
  { n:'B/N', p:{ sa:-100, co:25, cl:20 } },
  { n:'B/N suave', p:{ sa:-100, fa:40, co:-10, gr:20 } }
];
const AR = [['Original',0],['1:1',1],['4:5',.8],['3:2',1.5],['16:9',16/9],['9:16',9/16]];
const ID = () => [[0,0],[1,1]];
const Z8 = () => Array(8).fill(0);
const fresh = () => ({ p:{...D}, cv:{ m:ID(), r:ID(), g:ID(), b:ID() }, m:{ h:Z8(), s:Z8(), l:Z8() }, c:{ k:0, f:0, th:0, ar:0 }, pre:'Original' });
const norm = s => { const f = fresh(); s = s || {}; return { p:{...f.p, ...s.p}, cv:{...f.cv, ...s.cv}, m:{...f.m, ...s.m}, c:{...f.c, ...s.c}, pre: s.pre ?? null }; };
const look = s => JSON.parse(JSON.stringify({ p:s.p, cv:s.cv, m:s.m }));
const presetLook = pr => { const f = fresh(); return { p:{...D, ...pr.p}, cv:{...f.cv, ...(pr.cv || {})}, m:{...f.m, ...(pr.m || {})} }; };
const DEFAULT = JSON.stringify({ ...look(fresh()), c: fresh().c });
const isDefault = s => JSON.stringify({ ...look(s), c: s.c }) === DEFAULT;

/* ---------- render engine (WebGL) ---------- */
const cv = $('#cv');
const gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
if (!gl) { document.body.innerHTML = '<p class="fatal">Este navegador no admite WebGL, que Revela necesita para procesar fotos. Prueba con Safari actualizado.</p>'; return; }
const VS = 'attribute vec2 a;varying vec2 o;void main(){o=a;gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,0.,1.);}';
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 o;uniform sampler2D img,blr,lut;uniform vec2 px,cs,ef;uniform vec3 vw;
uniform float th,k,fl,oa,uc,um,ex,co,hi,sh,wh,bl,te,ti,vi,sa,cl,dh,vg,gr,fa,sp,nr;
uniform float mh[8],ms[8],ml[8],mc[8];
float L(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x);}
vec3 rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
vec2 src(vec2 q){if(fl>.5)q.x=1.-q.x;vec2 p=(q-.5)*cs;float c=cos(th),s=sin(th);p=vec2(c*p.x-s*p.y,s*p.x+c*p.y);vec2 e=p/ef+.5;
 if(k>2.5)return vec2(1.-e.y,e.x);if(k>1.5)return 1.-e;if(k>.5)return vec2(e.y,1.-e.x);return e;}
vec3 T(vec2 u){return texture2D(img,u).rgb;}
void main(){vec2 q=(o-.5)/vw.x+.5+vw.yz;vec2 u=src(q);vec3 c=T(u);
 if(nr>0.){vec2 d=px*1.5;vec3 a=(T(u+d)+T(u-d)+T(u+vec2(d.x,-d.y))+T(u+vec2(-d.x,d.y)))*.25;c=mix(c,a,nr*(1.-smoothstep(.03,.18,length(a-c))));}
 if(sp>0.){vec3 n=(T(u+vec2(px.x,0.))+T(u-vec2(px.x,0.))+T(u+vec2(0.,px.y))+T(u-vec2(0.,px.y)))*.25;c+=(c-n)*sp*2.;}
 vec3 b=texture2D(blr,u).rgb;float y=L(c);
 c+=(c-b)*cl*(1.-pow(abs(y*2.-1.),2.));
 c=(c-dh*.12)/(1.-dh*.12);c=mix(vec3(L(c)),c,1.+dh*.3);
 vec3 l=pow(max(c,0.),vec3(2.2))*exp2(ex);l*=vec3(1.+te*.25,1.-ti*.2,1.-te*.25);c=pow(max(l,0.),vec3(1./2.2));
 y=L(c);float ws=1.-smoothstep(0.,.6,y),hw=smoothstep(.45,1.,y);
 c=c*(1.+sh*ws*1.1)+sh*ws*.03;c*=1.+hi*hw*.35;
 float bp=-bl*.1,wp=1.-wh*.2;c=(c-bp)/(wp-bp);c=clamp(c,0.,1.);
 if(co>0.)c=mix(c,c*c*(3.-2.*c),co);else c=(c-.5)*(1.+co*.6)+.5;
 c=mix(vec3(L(c)),c,1.+sa);
 float s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(L(c)),c,1.+vi*(1.-s)*1.2);
 c=clamp(c,0.,1.);
 if(um>.5){vec3 v=hsv(c);float H=v.x*360.,g=smoothstep(.02,.2,v.y),A=0.,B=0.,C=0.,W=0.;
  for(int i=0;i<8;i++){float dd=abs(mod(H-mc[i]+180.,360.)-180.);float w=max(0.,1.-dd/45.);A+=mh[i]*w;B+=ms[i]*w;C+=ml[i]*w;W+=w;}
  W=max(W,1.);A=A/W*g;B=B/W*g;C=C/W*g;
  v.x=fract(v.x+A*30./360.);v.y=clamp(v.y*(1.+B),0.,1.);v.z=clamp(v.z*(1.+C*.5),0.,1.);c=rgb(v);}
 if(uc>.5)c=vec3(texture2D(lut,vec2(c.r*.996+.002,.5)).r,texture2D(lut,vec2(c.g*.996+.002,.5)).g,texture2D(lut,vec2(c.b*.996+.002,.5)).b);
 c=c*(1.-fa*.18)+fa*.1;
 float r=length((q-.5)*vec2(oa,1.))/length(vec2(oa,1.)*.5),w=smoothstep(.3,1.05,r);
 if(vg<0.)c*=1.+vg*w*.9;else c=mix(c,vec3(1.),vg*w*.8);
 c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*gr*.18;
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
function shd(t, s) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
const pg = gl.createProgram();
gl.attachShader(pg, shd(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, shd(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); gl.useProgram(pg);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0,1,0,0,1,0,1,1,0,1,1]), gl.STATIC_DRAW);
const al = gl.getAttribLocation(pg, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
const U = {}, un = n => U[n] || (U[n] = gl.getUniformLocation(pg, n));
function mkTex(i) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR],[gl.TEXTURE_MAG_FILTER, gl.LINEAR],[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([p, v]) => gl.texParameteri(gl.TEXTURE_2D, p, v));
  return t;
}
const tI = mkTex(0), tB = mkTex(1), tL = mkTex(2);
gl.uniform1i(un('img'), 0); gl.uniform1i(un('blr'), 1); gl.uniform1i(un('lut'), 2);
gl.uniform1fv(un('mc'), BANDS.map(b => b[1]));
const up = (i, t, s) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); };
const MAXT = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 4096);
let iw = 0, ih = 0, loaded = null, anal = null, lutKey = '';

function geo(st) {
  const c = st.c, W = c.k % 2 ? ih : iw, H = c.k % 2 ? iw : ih, r = c.ar || W / H;
  const t = Math.abs(c.th * Math.PI / 180), co = Math.cos(t), si = Math.sin(t);
  const h = Math.min(W / (r * co + si), H / (r * si + co));
  return { W, H, cw: r * h, ch: h };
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
// o: {cmp, v:{z,x,y}}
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
  const b = document.createElement('canvas'), bs = 160 / Math.max(iw, ih);
  b.width = Math.max(2, Math.round(iw * bs)); b.height = Math.max(2, Math.round(ih * bs));
  const bx = b.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingQuality = 'high'; bx.drawImage(c, 0, 0, b.width, b.height);
  up(1, tB, b); anal = bx.getImageData(0, 0, b.width, b.height).data;
  c.width = c.height = 1; // free memory early on iOS
}
async function ensureImage(rec) { if (loaded === rec.id) return; const im = await decode(rec.blob); setImage(im); loaded = rec.id; }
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
  await ensureImage(rec);
  const g = geo(st), s = size / Math.max(g.cw, g.ch);
  render(st, Math.max(1, Math.round(g.cw * s)), Math.max(1, Math.round(g.ch * s)));
  return toBlob(cv, 'image/jpeg', .82);
}

/* ---------- ui helpers ---------- */
let tt;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2000); }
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
  const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, added: Date.now(), w, h, blob, state: state || null, edited: false };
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
let cur = null, S = fresh(), H = [], hp = -1, tab = 'luz', ch = 'm', band = 0, cmp = false, lock = false, edOpen = false;
let V = { z: 1, x: 0, y: 0 }, thumbs = { b: [], u: [] }, dirty = true, manage = false;
const stage = $('#stage'), pn = $('#panel');
let need = 0;
const req = () => { if (!need) { need = 1; requestAnimationFrame(() => { need = 0; draw(); }); } };
function draw() {
  if (!edOpen || !iw) return;
  const g = geo(S), r = stage.getBoundingClientRect(), pad = r.width < 600 ? 16 : 40, aw = r.width - pad, ah = r.height - pad, A = g.cw / g.ch;
  let w = aw, h = w / A; if (h > ah) { h = ah; w = h * A; }
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const dpr = Math.min(devicePixelRatio || 1, 3); let pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  const m = Math.max(pw, ph); if (m > 2600) { pw = Math.round(pw * 2600 / m); ph = Math.round(ph * 2600 / m); }
  render(S, Math.max(pw, 1), Math.max(ph, 1), { cmp, v: V });
  $('#cmptag').hidden = !cmp;
  $('#zoomtag').hidden = V.z <= 1.01; $('#zoomtag').textContent = Math.round(V.z * 100) + ' %';
  histLater();
}
new ResizeObserver(req).observe(stage);
let ht;
const histLater = () => { clearTimeout(ht); ht = setTimeout(hist, 150); };
function hist() {
  if (!edOpen) return;
  const w = cv.width, h = cv.height, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const B = [0, 1, 2].map(() => new Float32Array(64)), st = Math.max(1, Math.floor(w * h / 40000)) * 4;
  for (let i = 0; i < px.length; i += st) { B[0][px[i] >> 2]++; B[1][px[i+1] >> 2]++; B[2][px[i+2] >> 2]++; }
  const hc = $('#hist'), x = hc.getContext('2d'), W = hc.width, Hh = hc.height; let mx = 1;
  B.forEach(b => { for (let i = 1; i < 63; i++) mx = Math.max(mx, b[i]); });
  x.clearRect(0, 0, W, Hh); x.globalCompositeOperation = 'lighter'; x.globalAlpha = .75;
  ['#ff4b3e', '#3ccf6e', '#3f86ff'].forEach((c, j) => { x.fillStyle = c; x.beginPath(); x.moveTo(0, Hh); for (let i = 0; i < 64; i++) x.lineTo(i / 63 * W, Hh - Math.min(1, B[j][i] / mx) * Hh * .92); x.lineTo(W, Hh); x.fill(); });
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
}

async function openEditor(id) {
  const rec = await DB.get(id); if (!rec) return;
  try { await ensureImage(rec); } catch { toast('No se pudo abrir esta foto'); return; }
  cur = rec; S = norm(rec.state); P[1].p = autoP();
  V = { z: 1, x: 0, y: 0 }; cmp = lock = false; $('#cmpb').setAttribute('aria-pressed', 'false');
  H = []; hp = -1; commit(true); dirty = true; manage = false;
  edOpen = true; $('#lib').hidden = true; $('#ed').hidden = false;
  panel(); req();
}
async function closeEditor() {
  await saveNow(); edOpen = false; cur = null;
  $('#ed').hidden = true; $('#lib').hidden = false; await loadLib();
}
$('#back').onclick = closeEditor;

const snap = () => JSON.stringify(S);
function commit(noSave) {
  const s = snap(); if (s === H[hp]) return;
  H = H.slice(0, hp + 1); H.push(s); if (H.length > 120) H.shift(); hp = H.length - 1; btns();
  if (!noSave) saveLater();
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
    rec.thumb = await glThumb(rec, st); await DB.put(rec); if (edOpen) req();
  }).catch(() => toast('No se pudo guardar la edición'));
  return saving;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

/* sliders */
const MK = { mh: 'h', ms: 's', ml: 'l' };
const getV = k => k === 'th' ? S.c.th : MK[k] ? S.m[MK[k]][band] : S.p[k];
function setV(k, v) { if (k === 'th') { S.c.th = v; dirty = true; } else { if (MK[k]) S.m[MK[k]][band] = v; else S.p[k] = v; S.pre = null; } }
const fmt = (k, v) => k === 'th' ? v.toFixed(1) + '°' : (v > 0 ? '+' : '') + (k === 'ex' ? v.toFixed(2) : Math.round(v));
function fill(i) {
  const mn = +i.min, mx = +i.max, v = +i.value, z = (Math.max(mn, 0) - mn) / (mx - mn) * 100, p = (v - mn) / (mx - mn) * 100;
  i.style.setProperty('--a', Math.min(z, p) + '%'); i.style.setProperty('--b', Math.max(z, p) + '%');
}
const row = (k, l, mn = -100, mx = 100, st = 1) => `<div class="row${k === 'te' ? ' tt' : k === 'ti' ? ' tn' : ''}"><label for="s-${k}">${l}</label><button class="val" id="o-${k}" aria-label="Poner ${l} a cero"></button><input type="range" id="s-${k}" min="${mn}" max="${mx}" step="${st}"></div>`;
function sync() { pn.querySelectorAll('input[type=range]').forEach(i => { const k = i.id.slice(2), v = getV(k); i.value = v; fill(i); $('#o-' + k).textContent = fmt(k, v); }); }

function makeThumbs() {
  const g = geo(S), A = g.cw / g.ch, tw = A > 1 ? Math.round(180 * A) : 180, th = A > 1 ? 180 : Math.round(180 / A);
  const one = pr => { render({ ...presetLook(pr), c: S.c }, tw, th); return cv.toDataURL('image/jpeg', .8); };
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
      '<button class="chip" id="savep" style="margin-top:6px">Guardar ajustes actuales como filtro</button><p class="hint">Un filtro sustituye luz, color, mezcla, efectos y curva. Después puedes retocarlos.</p>';
  }
  else if (tab === 'mezcla') {
    const [bn, hue, col] = BANDS[band];
    pn.innerHTML = '<h2>Mezcla de color</h2><div class="bands">' + BANDS.map(([n, , c], i) => `<button class="band${i === band ? ' on' : ''}${S.m.h[i] || S.m.s[i] || S.m.l[i] ? ' mod' : ''}" data-band="${i}" style="--c:${c}" aria-label="${n}" title="${n}"></button>`).join('') +
      `</div><div class="sub">${bn}</div>` + row('mh', 'Tono') + row('ms', 'Saturación') + row('ml', 'Luminancia') + '<p class="hint">Ajusta solo los tonos de un color: aclara el cielo, apaga los verdes o calienta la piel.</p>';
    $('#s-mh').style.setProperty('--tr', `linear-gradient(90deg,hsl(${hue - 35} 75% 55%),${col},hsl(${hue + 35} 75% 55%))`);
    $('#s-ms').style.setProperty('--tr', `linear-gradient(90deg,#8a8d93,${col})`);
    $('#s-ml').style.setProperty('--tr', `linear-gradient(90deg,#111,${col},#fff)`);
  }
  else if (tab === 'curva') {
    pn.innerHTML = '<h2>Curva de tonos</h2><div class="chips">' + [['m', 'RGB'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul']].map(([c, n]) => `<button class="chip${ch === c ? ' on' : ''}" data-ch="${c}">${n}</button>`).join('') +
      '</div><div class="cbox"><canvas id="cc"></canvas><div class="cside"><p class="hint" style="margin-top:0">Toca para añadir un punto y arrástralo para moverlo. Toca un punto sin moverlo para quitarlo.</p><button class="chip" id="creset">Restablecer curva</button></div></div>';
    curveUI();
  }
  else pn.innerHTML = '<h2>Recortar y girar</h2><div class="sub">Proporción</div><div class="chips">' + AR.map(([n, v]) => `<button class="chip${Math.abs(S.c.ar - v) < 1e-6 ? ' on' : ''}" data-ar="${v}">${n}</button>`).join('') +
    '</div><div class="sub">Orientación</div><div class="chips"><button class="chip" id="rot">Girar 90°</button><button class="chip" id="flip">Voltear</button></div>' + row('th', 'Enderezar', -45, 45, .1);
  sync();
}
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; manage = false; panel(); pn.scrollTop = 0; b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); };
pn.addEventListener('input', e => {
  const i = e.target; if (i.type !== 'range') return;
  const k = i.id.slice(2), v = +i.value; setV(k, v); fill(i); $('#o-' + k).textContent = fmt(k, v); req();
});
pn.addEventListener('change', e => { if (e.target.type === 'range') { commit(); if (tab === 'mezcla') panel(); } });
pn.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('val')) { const k = b.id.slice(2); setV(k, 0); commit(); if (tab === 'mezcla') panel(); else sync(); req(); return; }
  if (b.dataset.i != null) { const pr = P[+b.dataset.i]; Object.assign(S, presetLook(pr)); S.pre = pr.n; commit(); panel(); req(); return; }
  if (b.dataset.u != null) {
    const mine = ls.get('presets', []), pr = mine[+b.dataset.u]; if (!pr) return;
    if (manage) { if (await ask(`¿Eliminar el filtro «${pr.n}»?`, 'Eliminar')) { mine.splice(+b.dataset.u, 1); ls.set('presets', mine); if (!mine.length) manage = false; dirty = true; panel(); } return; }
    Object.assign(S, presetLook(pr)); S.pre = 'u:' + pr.n; commit(); panel(); req(); return;
  }
  if (b.id === 'manage') { manage = !manage; panel(); return; }
  if (b.id === 'savep') { savePreset(); return; }
  if (b.dataset.band != null) { band = +b.dataset.band; panel(); return; }
  if (b.dataset.ch) { ch = b.dataset.ch; panel(); return; }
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

/* photo gestures: hold = original, pinch / double tap = zoom, drag = pan */
const ptrs = new Map(); let g0 = null, lastTap = 0;
const clampV = () => { const m = .5 - .5 / V.z; V.x = clamp(V.x, -m, m); V.y = clamp(V.y, -m, m); };
const rel = (x, y) => { const r = cv.getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height]; };
function setCmp(on) { if (lock) return; if (cmp !== on) { cmp = on; req(); } }
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) {
    g0 = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y };
    const now = Date.now();
    if (now - lastTap < 300) {
      lastTap = 0; setCmp(false);
      if (V.z > 1.01) V = { z: 1, x: 0, y: 0 };
      else { const [ox, oy] = rel(e.clientX, e.clientY); V = { z: 3, x: (ox - .5) * (1 - 1 / 3), y: (oy - .5) * (1 - 1 / 3) }; clampV(); }
      req(); return;
    }
    lastTap = now; if (V.z <= 1.01) setCmp(true);
  } else if (ptrs.size === 2) {
    setCmp(false); const [a, b] = [...ptrs.values()];
    const m = rel((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    g0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.z, qx: (m[0] - .5) / V.z + .5 + V.x, qy: (m[1] - .5) / V.z + .5 + V.y };
  }
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2 && g0 && g0.d) {
    const [a, b] = [...ptrs.values()], m = rel((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const z = clamp(g0.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / g0.d, 1, 8);
    V = { z, x: g0.qx - .5 - (m[0] - .5) / z, y: g0.qy - .5 - (m[1] - .5) / z }; clampV(); req();
  } else if (ptrs.size === 1 && g0 && g0.vx != null && V.z > 1.01) {
    const r = cv.getBoundingClientRect();
    V.x = g0.vx - (e.clientX - g0.x) / r.width / V.z; V.y = g0.vy - (e.clientY - g0.y) / r.height / V.z; clampV(); req();
  }
});
const ptrEnd = e => { ptrs.delete(e.pointerId); if (!ptrs.size) { g0 = null; setCmp(false); } else if (ptrs.size === 1) { const [p] = [...ptrs.values()]; g0 = { x: p[0], y: p[1], vx: V.x, vy: V.y }; } };
['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, ptrEnd));
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); const [ox, oy] = rel(e.clientX, e.clientY), qx = (ox - .5) / V.z + .5 + V.x, qy = (oy - .5) / V.z + .5 + V.y, z = clamp(V.z * Math.exp(-e.deltaY * .002), 1, 8); V = { z, x: qx - .5 - (ox - .5) / z, y: qy - .5 - (oy - .5) / z }; clampV(); req(); }, { passive: false });
$('#cmpb').onclick = () => { lock = !lock; cmp = lock; $('#cmpb').setAttribute('aria-pressed', lock); req(); };

/* more menu */
$('#more').onclick = () => actions([
  ['Copiar ajustes', () => { ls.set('clip', look(S)); toast('Ajustes copiados'); }],
  ['Pegar ajustes', () => { const c = ls.get('clip', null); if (!c) { toast('Aún no has copiado ajustes'); return; } Object.assign(S, look(norm(c))); S.pre = null; dirty = true; commit(); panel(); req(); toast('Ajustes pegados'); }],
  ['Guardar como filtro', savePreset],
  ['Crear copia', async () => { await saveNow(); const r = { ...cur, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), added: Date.now(), name: cur.name + ' (copia)' }; await DB.put(r); cur = r; loaded = r.id; toast('Copia creada: ahora editas la copia'); }],
  ['Restablecer todo', () => { S = fresh(); dirty = true; V = { z: 1, x: 0, y: 0 }; commit(); panel(); req(); }],
  ['Eliminar foto', async () => { if (!(await ask('¿Eliminar esta foto de Revela? La original de tu carrete no se toca.', 'Eliminar'))) return; const id = cur.id; cur = null; await DB.del(id); edOpen = false; $('#ed').hidden = true; $('#lib').hidden = false; await loadLib(); toast('Foto eliminada'); }, 'danger']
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
