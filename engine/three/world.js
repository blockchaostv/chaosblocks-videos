// blockChaos 3D world: characters, rooms, camera shots and 2D overlays.
// Loaded by index.html inside headless Chromium; driven frame by frame from render.mjs.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const W = 1080, H = 1920, FPS = 30;
const FONT = '"Fira Sans", "DejaVu Sans", sans-serif';

// ------------------------------------------------------------------ helpers
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const easeBack = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const geoCache = new Map();
function rbox(w, h, d, r = 0.08) {
  const k = [w, h, d, r].map(v => v.toFixed(3)).join(',');
  if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.05, h / 2.05, d / 2.05)));
  return geoCache.get(k);
}
const matCache = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.0, ...opts }));
  return matCache.get(k);
}
function box(parent, w, h, d, color, x, y, z, r = 0.06, opts) {
  const m = new THREE.Mesh(rbox(w, h, d, r), typeof color === 'string' ? mat(color, opts) : color);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat); t.anisotropy = 4; return t;
}
const texCache = new Map();
function tex(name, ...args) {
  const k = name + JSON.stringify(args); if (texCache.has(k)) return texCache.get(k);
  const T = TEX[name](...args); texCache.set(k, T); return T;
}
const TEX = {
  planks: (a, b, rep) => canvasTex(512, 512, (x, w, h) => {
    const r = rng(3); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? a : b; x.fillRect(0, i * 64, w, 64);
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; x.fillRect(r() * w, i * 64 + r() * 64, 40 + r() * 120, 2); }
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, i * 64, w, 3); const s = (i * 173) % w; x.fillRect(s, i * 64, 3, 64); }
  }, rep),
  tiles: (a, b, rep) => canvasTex(256, 256, (x, w) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * 64, j * 64, 64, 64); }
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, w); x.moveTo(0, i * 64); x.lineTo(w, i * 64); x.stroke(); }
  }, rep),
  stripes: (a, b, rep) => canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b; for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 14, h);
    x.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.beginPath(); x.arc(i * 32 + 23, j * 32 + 16, 3, 0, 7); x.fill(); }
  }, rep),
  paint: (a, rep) => canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); const r = rng(9);
    for (let k = 0; k < 600; k++) { x.fillStyle = `rgba(${r() > .5 ? 255 : 0},${r() > .5 ? 255 : 0},${r() > .5 ? 255 : 0},0.025)`; x.fillRect(r() * w, r() * h, 6, 6); }
  }, rep),
  concrete: (a, rep) => canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); const r = rng(11);
    for (let k = 0; k < 3000; k++) { const v = r() > .5 ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${0.03 + r() * 0.04})`; x.fillRect(r() * w, r() * h, 2 + r() * 8, 2 + r() * 8); }
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 256); x.lineTo(w, 256); x.moveTo(256, 0); x.lineTo(256, h); x.stroke();
  }, rep),
  bricks: (a, rep) => canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#8a8478'; x.fillRect(0, 0, w, h); const r = rng(5);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const c = new THREE.Color(a).offsetHSL(0, 0, (r() - .5) * 0.08);
      x.fillStyle = '#' + c.getHexString(); x.fillRect(i * 64 + (j % 2) * 32 + 3, j * 32 + 3, 58, 26); }
  }, rep),
  grass: (rep) => canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#5ca845'; x.fillRect(0, 0, w, h); const r = rng(21);
    for (let k = 0; k < 5000; k++) { x.fillStyle = r() > .5 ? 'rgba(40,110,30,0.35)' : 'rgba(150,210,90,0.3)'; x.fillRect(r() * w, r() * h, 2, 5 + r() * 6); }
  }, rep),
  dirt: (rep) => canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#9a6b45'; x.fillRect(0, 0, w, h); const r = rng(22);
    for (let k = 0; k < 2500; k++) { x.fillStyle = r() > .5 ? 'rgba(70,40,20,0.3)' : 'rgba(200,160,110,0.25)'; const s = 2 + r() * 7; x.fillRect(r() * w, r() * h, s, s * 0.7); }
  }, rep),
  rug: (a, b) => canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); x.strokeStyle = b; x.lineWidth = 22; x.strokeRect(30, 30, w - 60, h - 60);
    x.lineWidth = 10; x.strokeRect(80, 80, w - 160, h - 160); x.fillStyle = b; x.beginPath(); x.moveTo(w / 2, 150); x.lineTo(w - 150, h / 2); x.lineTo(w / 2, h - 150); x.lineTo(150, h / 2); x.fill();
  }),
  board: () => canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = '#2f5d46'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 4; x.font = `bold 44px ${FONT}`; x.fillStyle = 'rgba(255,255,255,0.85)';
    x.fillText('2 + 2 = ?', 40, 80); x.fillText('A B C', 300, 80); x.beginPath(); x.moveTo(40, 140); x.bezierCurveTo(120, 100, 200, 200, 300, 140); x.stroke();
    x.fillText('TEST FRIDAY!', 40, 220);
  }),
  poster: (a, b, s) => canvasTex(256, 360, (x, w, h) => {
    x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b; x.beginPath(); x.arc(w / 2, 150, 80, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = `900 46px ${FONT}`; x.textAlign = 'center'; x.fillText(s, w / 2, 320);
  }),
  portrait: () => canvasTex(256, 320, (x, w, h) => {
    x.fillStyle = '#3b2a20'; x.fillRect(0, 0, w, h); x.fillStyle = '#c9b18a'; x.fillRect(70, 70, 116, 116);
    x.fillStyle = '#ddd'; x.fillRect(70, 50, 116, 30); x.fillStyle = '#222'; x.fillRect(95, 110, 18, 18); x.fillRect(143, 110, 18, 18);
    x.fillStyle = '#7b4f9e'; x.fillRect(50, 190, 156, 130);
  }),
  sky: (top, bot) => canvasTex(16, 512, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bot); x.fillStyle = g; x.fillRect(0, 0, w, h); }),
  windowDay: () => canvasTex(256, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6cc6ff'); g.addColorStop(1, '#d7f1ff'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,0.9)'; for (const [cx, cy] of [[60, 70], [180, 110]]) { for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(cx + k * 18, cy + (k % 2) * 6, 22, 0, 7); x.fill(); } }
    x.fillStyle = '#5cb85c'; x.fillRect(0, 200, w, 56);
  }),
  windowNight: () => canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#071233'; x.fillRect(0, 0, w, h); const r = rng(4); x.fillStyle = '#fff'; for (let k = 0; k < 40; k++) x.fillRect(r() * w, r() * h * 0.8, 2, 2);
    x.fillStyle = '#f6f2cf'; x.beginPath(); x.arc(170, 70, 34, 0, 7); x.fill(); x.fillStyle = '#071233'; x.beginPath(); x.arc(185, 62, 30, 0, 7); x.fill();
    x.fillStyle = '#0d1a3f'; x.fillRect(0, 210, w, 46);
  }),
};

// ------------------------------------------------------------------ characters
export const CAST = {
  kid:      { skin: '#c98d63', shirt: '#f77f00', pants: '#264653', hair: 'short', hairCol: '#2a1a10', name: 'YOU', col: '#ff8a1f', detail: 'stripe' },
  granny:   { skin: '#f2d0b5', shirt: '#7b4f9e', pants: '#5a3d78', hair: 'bun', hairCol: '#e6e6ee', glasses: true, name: 'GRANNY', col: '#b07fe0', detail: 'cardigan' },
  grandpa:  { skin: '#e3b58f', shirt: '#6d4c41', pants: '#3e2723', hair: 'bald', hairCol: '#d6d6d6', glasses: true, mustache: true, name: 'GRANDPA', col: '#c08a70', detail: 'vest' },
  mom:      { skin: '#f0c8a8', shirt: '#e05a7a', pants: '#3d405b', hair: 'long', hairCol: '#6b3a1f', name: 'MOM', col: '#ff6f91', detail: 'collar' },
  dad:      { skin: '#e8b98f', shirt: '#2a9d8f', pants: '#2b2d42', hair: 'short', hairCol: '#222222', name: 'DAD', col: '#34d1bf', detail: 'tie', beard: true },
  baby:     { skin: '#ffd8b8', shirt: '#ff7eb6', pants: '#ff7eb6', hair: 'curl', hairCol: '#7a4a2a', head: 1.45, scale: 0.6, crown: true, shoes: '#ffffff', name: 'BABY SISTER', col: '#ff4f9a', detail: 'bib' },
  sister:   { skin: '#f5cfae', shirt: '#9b5de5', pants: '#1d3557', hair: 'pony', hairCol: '#111111', scale: 0.88, name: 'SISTER', col: '#b98cff', detail: 'star' },
  brother:  { skin: '#d9a47a', shirt: '#00a6fb', pants: '#22223b', hair: 'spiky', hairCol: '#3b2416', scale: 0.92, name: 'BROTHER', col: '#3cc4ff', detail: 'stripe' },
  friend:   { skin: '#8d5a3b', shirt: '#2ec27e', pants: '#264653', hair: 'cap', hairCol: '#111111', capCol: '#e63946', name: 'FRIEND', col: '#3ee08f', detail: 'star' },
  teacher:  { skin: '#f1c9a5', shirt: '#e9c46a', pants: '#4a4e69', hair: 'bun', hairCol: '#5a3825', glasses: true, name: 'TEACHER', col: '#ffd24d', detail: 'collar' },
  neighbor: { skin: '#e8c39e', shirt: '#8d99ae', pants: '#2b2d42', hair: 'short', hairCol: '#7f5539', mustache: true, name: 'NEIGHBOR', col: '#aab7cc', detail: 'vest' },
  stranger: { skin: '#bfa38a', shirt: '#1b1b1b', pants: '#111111', hair: 'hood', hairCol: '#1b1b1b', evilDefault: true, name: '???', col: '#ff4d4d', detail: 'none' },
};

function drawFace(x, s, f) {
  // f: {mouth, blink, mood: 'normal'|'scared'|'evil'|'happy'|'angry', look:[-1..1], glow}
  x.clearRect(0, 0, 256, 256);
  const L = f.look || 0, eyeY = 108;
  const ey = [[78, eyeY], [178, eyeY]];
  // blush
  if (f.mood !== 'evil') { x.fillStyle = 'rgba(255,110,120,0.35)'; for (const [cx] of ey) { x.beginPath(); x.ellipse(cx + (cx < 128 ? -12 : 12), 160, 20, 12, 0, 0, 7); x.fill(); } }
  for (const [cx, cy] of ey) {
    const rx = f.mood === 'scared' ? 30 : 26, ry = f.mood === 'scared' ? 38 : (f.mood === 'evil' ? 18 : 33);
    if (f.blink) { x.strokeStyle = '#2a1a14'; x.lineWidth = 8; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - 22, cy + 4); x.quadraticCurveTo(cx, cy + 14, cx + 22, cy + 4); x.stroke(); continue; }
    x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill();
    x.strokeStyle = 'rgba(40,20,10,0.6)'; x.lineWidth = 4; x.stroke();
    const pr = f.mood === 'scared' ? 10 : 15;
    x.fillStyle = f.glow ? '#ffd23f' : (f.mood === 'evil' ? '#d00000' : '#1e1410');
    x.beginPath(); x.arc(cx + L * 9, cy + 3, pr, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx + L * 9 + 5, cy - 4, 4.5, 0, 7); x.fill();
  }
  // brows
  x.strokeStyle = s.hairDark || '#2a1a14'; x.lineWidth = 10; x.lineCap = 'round';
  for (const [cx, cy] of ey) {
    const side = cx < 128 ? -1 : 1; let a = 0, dy = -46;
    if (f.mood === 'scared') { a = -0.35 * side; dy = -56; } else if (f.mood === 'evil' || f.mood === 'angry') { a = 0.45 * side; dy = -36; } else if (f.talk) dy = -50;
    x.save(); x.translate(cx, cy + dy); x.rotate(a); x.beginPath(); x.moveTo(-20, 0); x.lineTo(20, 0); x.stroke(); x.restore();
  }
  if (s.glasses) { x.strokeStyle = '#2b2b2b'; x.lineWidth = 6; for (const [cx, cy] of ey) { x.beginPath(); x.arc(cx, cy, 38, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(116, eyeY); x.lineTo(140, eyeY); x.stroke(); }
  // mouth
  const m = clamp(f.mouth || 0, 0, 1.2), cx = 128, cy = 192;
  if (s.beard) { x.fillStyle = 'rgba(40,25,15,0.28)'; x.beginPath(); x.ellipse(cx, cy + 22, 80, 40, 0, 0, Math.PI); x.fill(); for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(40,25,15,0.4)'; x.fillRect(cx - 70 + (i * 37) % 140, cy + 8 + (i * 13) % 46, 3, 3); } }
  if (s.mustache) { x.fillStyle = s.hairCol; x.beginPath(); x.ellipse(cx - 22, cy - 18, 26, 11, 0.2, 0, 7); x.ellipse(cx + 22, cy - 18, 26, 11, -0.2, 0, 7); x.fill(); }
  if (f.mood === 'evil') {
    x.fillStyle = '#3a0808'; x.beginPath(); x.moveTo(cx - 58, cy - 12); x.quadraticCurveTo(cx, cy + 46 + m * 14, cx + 58, cy - 12); x.quadraticCurveTo(cx, cy + 8, cx - 58, cy - 12); x.fill();
    x.fillStyle = '#fff'; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(cx + i * 14 - 6, cy - 2); x.lineTo(cx + i * 14 + 6, cy - 2); x.lineTo(cx + i * 14, cy + 10); x.fill(); }
    return;
  }
  if (m > 0.08 || f.mood === 'scared') {
    const oh = f.mood === 'scared' ? 18 + m * 18 : 6 + m * 30, ow = f.mood === 'scared' ? 18 + m * 6 : 26 + m * 8;
    x.fillStyle = '#5a1414'; x.beginPath(); x.ellipse(cx, cy, ow, oh, 0, 0, 7); x.fill();
    x.fillStyle = '#ff7b8a'; x.beginPath(); x.ellipse(cx, cy + oh * 0.5, ow * 0.6, oh * 0.4, 0, 0, Math.PI); x.fill();
    x.fillStyle = '#fff'; x.fillRect(cx - ow * 0.6, cy - oh + 2, ow * 1.2, Math.min(8, oh * 0.4));
  } else {
    x.strokeStyle = '#5a1414'; x.lineWidth = 8; x.lineCap = 'round'; x.beginPath();
    if (f.mood === 'angry') { x.moveTo(cx - 24, cy + 6); x.quadraticCurveTo(cx, cy - 6, cx + 24, cy + 6); }
    else { x.moveTo(cx - 28, cy - 6); x.quadraticCurveTo(cx, cy + 20, cx + 28, cy - 6); }
    x.stroke();
  }
}
function drawGlow(x, f) {
  x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256);
  if (!(f.glow || f.mood === 'evil') || f.blink) return;
  const col = f.glow ? '255,210,60' : '255,0,0';
  for (const cx of [78, 178]) { const g = x.createRadialGradient(cx + (f.look || 0) * 9, 111, 2, cx, 111, 34); g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(cx - 40, 70, 80, 80); }
}

class Char {
  constructor(who) {
    const s = { ...CAST[who] }; this.who = who; this.s = s;
    s.hairDark = new THREE.Color(s.hairCol).multiplyScalar(0.7).getStyle();
    const root = this.root = new THREE.Group(); const body = this.body = new THREE.Group(); root.add(body);
    const sc = s.scale || 1; body.scale.setScalar(sc);
    const shoe = s.shoes || '#1c1c1c';
    // legs
    this.legs = [-1, 1].map(side => { const g = new THREE.Group(); g.position.set(side * 0.24, 0.95, 0); body.add(g);
      box(g, 0.44, 0.86, 0.48, s.pants, 0, -0.45, 0, 0.1); box(g, 0.48, 0.18, 0.6, shoe, 0, -0.86, 0.05, 0.07); return g; });
    // torso
    this.torso = new THREE.Group(); this.torso.position.y = 0.95; body.add(this.torso);
    box(this.torso, 1.04, 0.98, 0.58, s.shirt, 0, 0.5, 0, 0.14);
    const dark = new THREE.Color(s.shirt).multiplyScalar(0.72).getStyle(), light = new THREE.Color(s.shirt).lerp(new THREE.Color('#fff'), 0.55).getStyle();
    if (s.detail === 'stripe') box(this.torso, 1.06, 0.16, 0.6, light, 0, 0.42, 0, 0.05);
    if (s.detail === 'tie') { box(this.torso, 0.16, 0.6, 0.06, '#c1121f', 0, 0.62, 0.3, 0.03); box(this.torso, 0.5, 0.12, 0.62, '#fff', 0, 0.94, 0, 0.05); }
    if (s.detail === 'collar') box(this.torso, 0.62, 0.14, 0.62, light, 0, 0.94, 0, 0.06);
    if (s.detail === 'cardigan') { box(this.torso, 0.26, 0.96, 0.06, light, 0, 0.5, 0.29, 0.03); for (let i = 0; i < 3; i++) box(this.torso, 0.07, 0.07, 0.04, '#f1e3b0', 0, 0.75 - i * 0.22, 0.33, 0.02); }
    if (s.detail === 'vest') { box(this.torso, 0.34, 0.9, 0.06, '#f2efe6', 0, 0.52, 0.29, 0.03); box(this.torso, 1.06, 0.12, 0.6, dark, 0, 0.06, 0, 0.04); }
    if (s.detail === 'bib') box(this.torso, 0.6, 0.5, 0.06, '#ffffff', 0, 0.64, 0.3, 0.12);
    if (s.detail === 'star') { const st = box(this.torso, 0.3, 0.3, 0.05, '#ffe066', 0, 0.58, 0.3, 0.04); st.rotation.z = 0.785; }
    // arms (pivot at shoulder)
    this.arms = [-1, 1].map(side => { const g = new THREE.Group(); g.position.set(side * 0.7, 1.88, 0); body.add(g);
      box(g, 0.36, 0.56, 0.42, s.shirt, 0, -0.26, 0, 0.1); box(g, 0.32, 0.4, 0.38, s.skin, 0, -0.72, 0, 0.1); return g; });
    // head
    const hs = s.head || 1; this.headPivot = new THREE.Group(); this.headPivot.position.y = 1.93; body.add(this.headPivot);
    const head = this.head = new THREE.Group(); head.scale.setScalar(hs); this.headPivot.add(head);
    box(head, 1.0, 0.96, 0.92, s.skin, 0, 0.52, 0, 0.22);
    box(head, 0.16, 0.24, 0.12, s.skin, -0.54, 0.5, 0, 0.05); box(head, 0.16, 0.24, 0.12, s.skin, 0.54, 0.5, 0, 0.05); // ears
    box(head, 0.16, 0.16, 0.14, new THREE.Color(s.skin).multiplyScalar(0.92).getStyle(), 0, 0.46, 0.48, 0.07); // nose
    // face decal
    this.fc = document.createElement('canvas'); this.fc.width = this.fc.height = 256; this.fx = this.fc.getContext('2d');
    this.gc = document.createElement('canvas'); this.gc.width = this.gc.height = 256; this.gx = this.gc.getContext('2d');
    this.ft = new THREE.CanvasTexture(this.fc); this.ft.colorSpace = THREE.SRGBColorSpace; this.gt = new THREE.CanvasTexture(this.gc); this.gt.colorSpace = THREE.SRGBColorSpace;
    this.faceMat = new THREE.MeshStandardMaterial({ map: this.ft, transparent: true, roughness: 0.6, emissive: '#ffffff', emissiveMap: this.gt, emissiveIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -2 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.faceMat); face.position.set(0, 0.5, 0.465); head.add(face);
    this.hair(head, s);
        if (s.crown) { const c = new THREE.Group(); c.position.y = 1.08; head.add(c); box(c, 0.84, 0.18, 0.84, '#f2c230', 0, 0, 0, 0.04, { metalness: 0.6, roughness: 0.35 });
      for (const [px, pz] of [[-0.32, 0.32], [0, 0.32], [0.32, 0.32], [-0.32, -0.32], [0.32, -0.32]]) box(c, 0.16, 0.24, 0.16, '#f2c230', px, 0.18, pz, 0.03, { metalness: 0.6, roughness: 0.35 });
      box(c, 0.14, 0.14, 0.06, '#ff2a6d', 0, 0.02, 0.43, 0.03); }
    this.glowLight = new THREE.PointLight('#ffd23f', 0, 5, 2); this.glowLight.position.set(0, 0.2, 1.8); head.add(this.glowLight);
    this.lastFace = '';
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  }
  hair(head, s) {
    const c = s.hairCol;
    if (s.hair === 'bald') { box(head, 0.16, 0.36, 0.7, c, -0.5, 0.62, -0.08, 0.06); box(head, 0.16, 0.36, 0.7, c, 0.5, 0.62, -0.08, 0.06); return; }
    if (s.hair === 'hood') { box(head, 1.16, 1.14, 1.04, c, 0, 0.58, -0.06, 0.3); this.hoodFront = box(head, 1.18, 0.18, 0.1, '#000', 0, 1.06, 0.47, 0.05); return; }
    if (s.hair === 'cap') { box(head, 1.06, 0.28, 0.98, s.capCol, 0, 1.06, 0, 0.12); box(head, 0.9, 0.06, 0.4, s.capCol, 0, 0.95, 0.6, 0.03); box(head, 1.04, 0.3, 0.3, c, 0, 0.8, -0.36, 0.08); return; }
    box(head, 1.08, 0.3, 0.98, c, 0, 1.03, -0.01, 0.13);           // top
    box(head, 1.08, 0.66, 0.24, c, 0, 0.78, -0.39, 0.1);           // back
    if (s.hair === 'short' || s.hair === 'spiky') { box(head, 1.0, 0.16, 0.18, c, 0.05, 0.94, 0.42, 0.06); box(head, 0.14, 0.4, 0.5, c, -0.5, 0.82, -0.12, 0.05); box(head, 0.14, 0.4, 0.5, c, 0.5, 0.82, -0.12, 0.05); }
    if (s.hair === 'spiky') for (let i = 0; i < 4; i++) { const m = box(head, 0.24, 0.34, 0.24, c, -0.36 + i * 0.24, 1.22, 0.06 - (i % 2) * 0.2, 0.06); m.rotation.z = (i - 1.5) * 0.25; }
    if (s.hair === 'long') { box(head, 1.12, 1.1, 0.3, c, 0, 0.36, -0.36, 0.12); box(head, 0.18, 0.9, 0.62, c, -0.55, 0.5, -0.06, 0.07); box(head, 0.18, 0.9, 0.62, c, 0.55, 0.5, -0.06, 0.07); box(head, 1.0, 0.2, 0.16, c, 0, 0.95, 0.42, 0.07); }
    if (s.hair === 'pony') { box(head, 1.0, 0.18, 0.16, c, 0, 0.95, 0.42, 0.07); box(head, 0.36, 0.7, 0.32, c, 0, 0.6, -0.62, 0.14); box(head, 0.22, 0.14, 0.22, '#ff4d9a', 0, 0.98, -0.6, 0.05); }
    if (s.hair === 'bun') { box(head, 1.0, 0.16, 0.16, c, 0, 0.95, 0.42, 0.06); box(head, 0.5, 0.42, 0.5, c, 0, 1.32, -0.18, 0.2); box(head, 0.14, 0.5, 0.5, c, -0.5, 0.8, -0.12, 0.05); box(head, 0.14, 0.5, 0.5, c, 0.5, 0.8, -0.12, 0.05); }
    if (s.hair === 'curl') { box(head, 0.3, 0.3, 0.3, c, 0.05, 1.28, 0.12, 0.14); }
  }
  // st: {t, mouth, talking, acts:Set, scaredOther, lookX, wave, seed}
  pose(st) {
    const t = st.t, a = st.acts, seed = st.seed || 0;
    let mood = this.s.evilDefault ? 'evil' : 'normal';
    if (a.has('evil')) mood = 'evil'; else if (a.has('scared') || st.scaredOther) mood = 'scared'; else if (a.has('angry')) mood = 'angry';
    const glow = a.has('glow');
    const blink = !glow && ((t + seed * 1.37) % 3.3) < 0.11;
    const m = st.mouth || 0;
    // body motion
    const breathe = Math.sin(t * 2.2 + seed) * 0.015;
    this.torso.scale.set(1, 1 + breathe, 1);
    let y = 0, sc = 1, rotY = 0;
    if (a.has('jump')) y += Math.abs(Math.sin(t * 6)) * 0.8;
    if (a.has('float')) y += 0.9 + Math.sin(t * 2) * 0.25;
    if (a.has('grow')) sc = 1.0 + 0.45 * clamp(st.growK ?? 1);
    if (a.has('glitch')) { const r = Math.sin(t * 91.7 + seed) * Math.sin(t * 37.1); if (r > 0.6) { this.root.position.x += 0.18 * Math.sign(r - 0.8); } }
    this.body.position.y = y; this.root.scale.setScalar(sc);
    // head: talk bob + look toward speaker
    this.headPivot.rotation.y = lerp(this.headPivot.rotation.y, clamp(st.lookX * 0.5, -0.6, 0.6), 1);
    this.headPivot.rotation.x = -m * 0.07 + Math.sin(t * 9 + seed) * 0.03 * (st.talking ? 1 : 0);
    this.headPivot.rotation.z = st.talking ? Math.sin(t * 3.1 + seed) * 0.06 : Math.sin(t * 0.9 + seed) * 0.02;
    // arms
    const [L, R] = this.arms;
    let la = Math.sin(t * 2 + seed) * 0.04, ra = -Math.sin(t * 2 + seed) * 0.04, lz = 0.06, rz = -0.06;
    if (st.talking) { ra = -0.6 - Math.sin(t * 5 + seed) * 0.35 * (0.4 + m); rz = -0.2; la = -0.15 - Math.sin(t * 3.3) * 0.12; }
    if (mood === 'scared') { la = -2.6 + Math.sin(t * 30) * 0.06; ra = -2.6 - Math.sin(t * 30) * 0.06; lz = -0.5; rz = 0.5; }
    if (mood === 'evil') { la = -1.2; ra = -1.2; lz = -0.15; rz = 0.15; }
    if (a.has('float') || a.has('glow')) { lz = 0.9; rz = -0.9; la = -0.2; ra = -0.2; }
    if (st.wave) { ra = -2.7; rz = -0.3 + Math.sin(t * 9) * 0.35; }
    L.rotation.set(la, 0, lz); R.rotation.set(ra, 0, rz);
    this.legs[0].rotation.x = a.has('jump') ? -0.3 : 0; this.legs[1].rotation.x = a.has('jump') ? 0.3 : 0;
    if (mood === 'scared') this.root.rotation.z = Math.sin(t * 40) * 0.012; else this.root.rotation.z = 0;
    // face
    const f = { mouth: m, blink, mood, look: clamp(st.lookX, -1, 1), glow, talk: st.talking };
    const key = JSON.stringify([+(m.toFixed(2)), blink, mood, f.look.toFixed(1), glow]);
    if (key !== this.lastFace) { drawFace(this.fx, this.s, f); drawGlow(this.gx, f); this.ft.needsUpdate = this.gt.needsUpdate = true; this.lastFace = key; }
    this.glowLight.intensity = glow ? 2.5 : (mood === 'evil' ? 1.2 : 0); this.glowLight.color.set(glow ? '#ffd23f' : '#ff2020');
  }
  headWorld() { const v = new THREE.Vector3(0, 0.5, 0); this.head.localToWorld(v); return v; }
}

// ------------------------------------------------------------------ rooms
const SETTINGS = {
  living_room: { kind: 'room', floor: ['planks', '#9c6b3f', '#8a5d36'], wall: ['stripes', '#efdcb7', '#e5cfa3'], light: 'day', props: 'living' },
  granny_room: { kind: 'room', floor: ['planks', '#7a4e2c', '#6c4426'], wall: ['stripes', '#d9c6a0', '#cbb68e'], light: 'warm', props: 'granny' },
  bedroom_night: { kind: 'room', floor: ['planks', '#3c4a72', '#344166'], wall: ['paint', '#2a3a6a'], light: 'night', props: 'bedroom' },
  kids_room: { kind: 'room', floor: ['tiles', '#8fe3f0', '#c4f5ee'], wall: ['paint', '#ffd84a'], light: 'day', props: 'kids' },
  kitchen: { kind: 'room', floor: ['tiles', '#f1f3f5', '#c9d1d9'], wall: ['paint', '#a8dadc'], light: 'day', props: 'kitchen' },
  school: { kind: 'room', floor: ['planks', '#b08968', '#a07a5a'], wall: ['paint', '#dfe9e2'], light: 'day', props: 'school' },
  basement: { kind: 'room', floor: ['concrete', '#5a5a58'], wall: ['bricks', '#6e5a4e'], light: 'bulb', props: 'basement' },
  outside: { kind: 'outside', light: 'sun', props: 'yard' },
};

function makeSurface(spec, rep) { const [n, ...a] = spec; return new THREE.MeshStandardMaterial({ map: tex(n, ...a, rep), roughness: 0.85 }); }

function couch(g, x, z, col, ry = 0) { const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
  box(c, 3.4, 0.6, 1.3, col, 0, 0.5, 0, 0.18); box(c, 3.4, 1.0, 0.4, col, 0, 1.1, -0.48, 0.18); box(c, 0.4, 0.9, 1.3, col, -1.6, 0.75, 0, 0.16); box(c, 0.4, 0.9, 1.3, col, 1.6, 0.75, 0, 0.16);
  const cc = new THREE.Color(col).lerp(new THREE.Color('#fff'), 0.25).getStyle(); box(c, 1.4, 0.24, 1.0, cc, -0.72, 0.86, 0.05, 0.12); box(c, 1.4, 0.24, 1.0, cc, 0.72, 0.86, 0.05, 0.12); return c; }
function lamp(g, x, z, on = true) { const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c); box(c, 0.5, 0.1, 0.5, '#333', 0, 0.05, 0, 0.04); box(c, 0.08, 2.6, 0.08, '#444', 0, 1.35, 0, 0.03);
  const sh = box(c, 0.8, 0.6, 0.8, '#fff2cc', 0, 2.8, 0, 0.12, { emissive: on ? '#ffdd99' : '#000', emissiveIntensity: on ? 0.8 : 0 }); sh.castShadow = false;
  if (on) { const l = new THREE.PointLight('#ffd9a0', 8, 9, 2); l.position.set(0, 2.6, 0); c.add(l); c.userData.light = l; } return c; }
function plant(g, x, z) { const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c); box(c, 0.7, 0.7, 0.7, '#c4622d', 0, 0.35, 0, 0.1);
  for (let i = 0; i < 5; i++) { const l = box(c, 0.3, 1.0, 0.12, '#3a9a46', Math.sin(i * 1.3) * 0.2, 1.1 + (i % 2) * 0.2, Math.cos(i * 1.3) * 0.2, 0.06); l.rotation.z = (i - 2) * 0.35; l.rotation.y = i; } return c; }
function windowOn(g, x, y, z, w, h, night, ry = 0) { const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = ry; g.add(c);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex(night ? 'windowNight' : 'windowDay') })); glass.position.z = 0.02; c.add(glass);
  const fr = '#f4f1ea'; box(c, w + 0.3, 0.18, 0.2, fr, 0, h / 2, 0.06, 0.04); box(c, w + 0.3, 0.18, 0.2, fr, 0, -h / 2, 0.06, 0.04); box(c, 0.18, h, 0.2, fr, -w / 2, 0, 0.06, 0.04); box(c, 0.18, h, 0.2, fr, w / 2, 0, 0.06, 0.04);
  box(c, 0.1, h, 0.12, fr, 0, 0, 0.06, 0.02); box(c, w, 0.1, 0.12, fr, 0, 0, 0.06, 0.02); box(c, w + 0.7, 0.16, 0.5, fr, 0, -h / 2 - 0.14, 0.2, 0.04);
  const cur = night ? '#5b3d7a' : '#e76f51'; box(c, 0.6, h + 0.6, 0.12, cur, -w / 2 - 0.4, 0, 0.2, 0.06); box(c, 0.6, h + 0.6, 0.12, cur, w / 2 + 0.4, 0, 0.2, 0.06); return c; }
function frame(g, x, y, z, w, h, texture) { const c = new THREE.Group(); c.position.set(x, y, z); g.add(c); box(c, w + 0.24, h + 0.24, 0.1, '#6b4423', 0, 0, 0, 0.04);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture })); p.position.z = 0.06; c.add(p); return c; }
function tableAt(g, x, z, w, d, col, h = 1.3) { const c = new THREE.Group(); c.position.set(x, 0, z); g.add(c); box(c, w, 0.16, d, col, 0, h, 0, 0.05);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(c, 0.14, h, 0.14, col, sx * (w / 2 - 0.15), h / 2, sz * (d / 2 - 0.15), 0.03); return c; }

function buildProps(g, kind, ctx) {
  const loose = ctx.loose;
  const L = (m) => { loose.push(m); return m; };
  if (kind === 'living') {
    const cch = couch(g, -2.6, -4.6, '#3d6fb6'); ctx.chaosBig.push(cch); lamp(g, -5.4, -4.8); plant(g, 5.6, -4.8);
    box(g, 2.6, 0.9, 0.8, '#5b3b24', 3.0, 0.45, -5.2, 0.06); const tv = box(g, 2.4, 1.4, 0.14, '#111', 3.0, 1.75, -5.3, 0.06); box(g, 2.2, 1.2, 0.02, '#1d3557', 3.0, 1.75, -5.22, 0.01, { emissive: '#2a4a80', emissiveIntensity: 0.6 });
    windowOn(g, -1.2, 4.6, -5.95, 2.6, 2.0, false); frame(g, 3.0, 4.4, -5.95, 1.4, 1.0, tex('poster', '#2a9d8f', '#e9c46a', 'HOME'));
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.5), new THREE.MeshStandardMaterial({ map: tex('rug', '#b23a48', '#f2cc8f') })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.012, 0.6); rug.receiveShadow = true; g.add(rug);
    L(box(g, 0.7, 0.3, 0.7, '#f2cc8f', -4.2, 0.15, 2.5, 0.12)); L(box(g, 0.5, 0.5, 0.5, '#e63946', 4.4, 0.25, 2.0, 0.08)); L(box(g, 0.9, 0.2, 0.6, '#457b9d', 5.0, 0.1, 0.4, 0.05));
  }
  if (kind === 'granny') {
    const ch = couch(g, -3.2, -4.4, '#7b2d43'); ch.scale.set(0.6, 1.1, 1);
    const clk = new THREE.Group(); clk.position.set(4.4, 0, -5.4); g.add(clk); box(clk, 1.2, 4.6, 0.7, '#5a3414', 0, 2.3, 0, 0.08);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), mat('#f7efd9')); face.position.set(0, 3.7, 0.37); clk.add(face);
    const hand = box(clk, 0.05, 0.36, 0.03, '#111', 0, 3.85, 0.4, 0.01); ctx.tick = hand; box(clk, 0.12, 0.9, 0.04, '#d4af37', 0, 2.1, 0.37, 0.03, { metalness: 0.7, roughness: 0.3 });
    frame(g, -0.6, 4.5, -5.95, 1.3, 1.6, tex('portrait')); frame(g, 1.6, 4.9, -5.95, 0.9, 0.7, tex('poster', '#6d597a', '#b56576', ''));
    lamp(g, -5.6, -4.6); windowOn(g, -3.8, 4.8, -5.95, 1.6, 1.8, false);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 4.2), new THREE.MeshStandardMaterial({ map: tex('rug', '#6d2e46', '#d5b9b2') })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.012, 0.4); g.add(rug);
    L(box(g, 0.6, 0.6, 0.6, '#e9c46a', 4.6, 0.3, 2.2, 0.2)); L(box(g, 0.4, 0.55, 0.4, '#a8dadc', -4.6, 0.28, 2.0, 0.15)); tableAt(g, 2.0, -4.6, 1.6, 1.0, '#6b4423', 1.1);
    L(box(g, 0.36, 0.5, 0.36, '#e76f51', 2.0, 1.45, -4.6, 0.12));
  }
  if (kind === 'bedroom') {
    const bed = new THREE.Group(); bed.position.set(-3.2, 0, -3.8); g.add(bed); box(bed, 2.6, 0.7, 4.2, '#6b4423', 0, 0.35, 0, 0.06); box(bed, 2.5, 0.4, 4.0, '#e8eaf6', 0, 0.9, 0, 0.12);
    box(bed, 2.5, 0.3, 2.4, '#5e60ce', 0, 1.15, 0.7, 0.12); box(bed, 1.4, 0.36, 0.8, '#ffffff', 0, 1.22, -1.5, 0.15); box(bed, 2.7, 1.8, 0.2, '#6b4423', 0, 1.0, -2.1, 0.06);
    tableAt(g, -0.9, -5.2, 0.9, 0.8, '#6b4423', 1.0); const l = box(g, 0.5, 0.5, 0.5, '#ffe9b3', -0.9, 1.4, -5.2, 0.12, { emissive: '#ffcc66', emissiveIntensity: 1.2 });
    const pl = new THREE.PointLight('#ffb655', 10, 9, 2); pl.position.set(-0.9, 1.9, -4.8); g.add(pl); ctx.flicker = pl;
    windowOn(g, 2.6, 4.4, -5.95, 2.6, 2.2, true); frame(g, 5.0, 3.6, -5.95, 1.0, 1.3, tex('poster', '#22223b', '#9a8c98', 'ZZZ'));
    L(box(g, 0.6, 0.6, 0.6, '#ffadad', 4.0, 0.3, 1.8, 0.2)); L(box(g, 0.8, 0.15, 0.6, '#caffbf', -4.4, 0.08, 2.4, 0.05)); L(box(g, 0.5, 0.5, 0.5, '#9bf6ff', 5.0, 0.25, -1.0, 0.1));
  }
  if (kind === 'kids') {
    const bed = new THREE.Group(); bed.position.set(-4.0, 0, -4.2); g.add(bed); box(bed, 2.4, 0.6, 3.6, '#ff70a6', 0, 0.3, 0, 0.1); box(bed, 2.3, 0.4, 3.4, '#ffffff', 0, 0.8, 0, 0.12); box(bed, 2.3, 0.3, 2.0, '#70d6ff', 0, 1.05, 0.6, 0.12);
    frame(g, -0.8, 4.4, -5.95, 1.2, 1.6, tex('poster', '#ff006e', '#ffbe0b', 'WOW')); frame(g, 1.6, 4.0, -5.95, 1.2, 1.6, tex('poster', '#3a86ff', '#8338ec', 'GO!'));
    windowOn(g, 4.2, 4.6, -5.95, 2.2, 1.8, false);
    const cols = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];
    for (let i = 0; i < 8; i++) L(box(g, 0.5, 0.5, 0.5, cols[i % 5], -2 + (i % 4) * 1.4 + (i > 3 ? 0.6 : 0), 0.25 + (i > 3 ? 0.5 : 0), -4.6 + (i > 3 ? 0 : 0.2), 0.08));
    L(box(g, 0.8, 0.8, 0.8, '#ff924c', 4.6, 0.4, 2.0, 0.38)); L(box(g, 0.6, 0.6, 0.6, '#52a675', -5.0, 0.3, 1.8, 0.3));
  }
  if (kind === 'kitchen') {
    const cab = '#f8f9fa', top = '#495057';
    for (let i = 0; i < 4; i++) { box(g, 1.6, 1.5, 1.2, cab, -5.2 + i * 1.62, 0.75, -5.3, 0.05); box(g, 1.62, 0.12, 1.3, top, -5.2 + i * 1.62, 1.56, -5.25, 0.03); box(g, 0.5, 0.06, 0.06, '#adb5bd', -5.2 + i * 1.62, 1.2, -4.68, 0.02); }
    for (let i = 0; i < 3; i++) box(g, 1.5, 1.0, 0.7, cab, -4.4 + i * 1.62, 4.6, -5.6, 0.05);
    const fr = box(g, 1.8, 4.2, 1.4, '#e9ecef', 4.6, 2.1, -5.1, 0.12); box(g, 0.1, 1.2, 0.1, '#adb5bd', 3.9, 3.0, -4.36, 0.03); box(g, 1.7, 0.04, 0.02, '#ced4da', 4.6, 2.9, -4.38, 0.01);
    windowOn(g, 1.6, 4.0, -5.95, 2.0, 1.5, false);
    tableAt(g, 0, -2.6, 3.0, 1.6, '#c08552', 1.25);
    const jar = L(box(g, 0.5, 0.6, 0.5, '#f1faee', -0.6, 1.65, -2.6, 0.18, { transparent: true, opacity: 0.85 })); L(box(g, 0.56, 0.12, 0.56, '#e63946', -0.6, 2.0, -2.6, 0.05));
    L(box(g, 0.5, 0.1, 0.5, '#ffd166', 0.7, 1.4, -2.5, 0.05)); L(box(g, 0.3, 0.4, 0.3, '#06d6a0', 1.2, 1.55, -2.8, 0.1)); L(box(g, 0.34, 0.44, 0.34, '#ef476f', -4.4, 1.85, -5.2, 0.1));
  }
  if (kind === 'school') {
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.6), new THREE.MeshStandardMaterial({ map: tex('board') })); bd.position.set(0, 3.9, -5.94); g.add(bd); box(g, 6.3, 0.2, 0.3, '#8d6e63', 0, 2.55, -5.85, 0.04);
    box(g, 6.3, 0.14, 0.14, '#8d6e63', 0, 5.25, -5.92, 0.03);
    const clk = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), mat('#ffffff')); clk.position.set(4.6, 5.4, -5.93); g.add(clk); ctx.tick = box(g, 0.05, 0.4, 0.02, '#111', 4.6, 5.55, -5.9, 0.01);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) { const dx = -4.6 + i * 4.6, dz = -3.6 + r * 7.4; if (r === 1) continue; tableAt(g, dx, dz, 1.6, 1.1, '#d4a373', 1.15); L(box(g, 0.8, 0.12, 0.6, ['#e63946', '#457b9d', '#2a9d8f'][i], dx, 1.3, dz, 0.03)); }
    windowOn(g, -8.95, 4.2, -1.0, 3.0, 2.2, false, Math.PI / 2); frame(g, -4.6, 5.6, -5.95, 1.0, 0.8, tex('poster', '#ffb703', '#219ebc', 'ABC'));
    L(box(g, 0.4, 0.4, 0.4, '#f28482', 5.2, 0.2, 2.0, 0.2)); L(box(g, 0.7, 0.2, 0.5, '#84a59d', -5.4, 0.1, 2.4, 0.05));
  }
  if (kind === 'basement') {
    for (let i = 0; i < 6; i++) { const b = L(box(g, 1.1 - (i % 2) * 0.3, 0.9 - (i % 3) * 0.15, 1.0, '#a47148', -5.2 + (i % 3) * 1.2, 0.45 + (i > 2 ? 0.9 : 0), -4.8, 0.04)); }
    box(g, 0.25, 0.25, 14, '#7d7d7d', 5.6, 6.2, 0, 0.1, { metalness: 0.6, roughness: 0.4 }); box(g, 0.2, 0.2, 14, '#9a6a3a', 4.8, 6.4, 0, 0.08, { metalness: 0.6, roughness: 0.4 });
    const st = new THREE.Group(); st.position.set(4.2, 0, -3.6); g.add(st); for (let i = 0; i < 7; i++) box(st, 2.0, 0.3, 0.8, '#6b4f3a', 0, 0.15 + i * 0.55, -i * 0.6 + 1.5, 0.03);
    const door = new THREE.Group(); door.position.set(0.6, 0, -5.9); g.add(door); box(door, 2.0, 3.6, 0.2, '#3d2b1f', 0, 1.8, 0, 0.05); box(door, 0.16, 0.16, 0.16, '#c9a227', 0.7, 1.8, 0.14, 0.05, { metalness: 0.8, roughness: 0.3 });
    const glow = box(door, 1.8, 0.06, 0.05, '#000', 0, 0.04, 0.14, 0.01, { emissive: '#ff3030', emissiveIntensity: 2.0 }); ctx.doorGlow = glow;
    const bulbG = new THREE.Group(); bulbG.position.set(-0.6, 6.6, 0.6); g.add(bulbG); box(bulbG, 0.04, 1.2, 0.04, '#222', 0, -0.6, 0, 0.01);
    const bulb = box(bulbG, 0.32, 0.4, 0.32, '#fff6d5', 0, -1.3, 0, 0.14, { emissive: '#ffe8a3', emissiveIntensity: 2.0 }); bulb.castShadow = false;
    const pl = new THREE.PointLight('#ffd98a', 30, 16, 1.6); pl.position.set(0, -1.5, 0); pl.castShadow = true; pl.shadow.mapSize.set(1024, 1024); bulbG.add(pl); ctx.flicker = pl; ctx.swing = bulbG;
  }
  if (kind === 'yard') {
    const house = new THREE.Group(); house.position.set(-1.0, 0, -11); g.add(house);
    box(house, 10, 6, 5, '#f4e1c1', 0, 3, 0, 0.1); for (let k = 0; k < 4; k++) box(house, 10.8 - k * 2.3, 0.6, 5.6 - k * 1.1, '#b5442f', 0, 6.3 + k * 0.6, 0, 0.08);
    box(house, 1.6, 2.8, 0.2, '#7f4f24', 0, 1.4, 2.55, 0.05); windowOn(house, -3.0, 3.4, 2.56, 1.8, 1.4, false); windowOn(house, 3.0, 3.4, 2.56, 1.8, 1.4, false);
    for (const [x, z, s] of [[-7.5, -6, 1.1], [7.0, -5, 1.0], [10, -14, 1.4], [-11, -13, 1.3]]) { const tr = new THREE.Group(); tr.position.set(x, 0, z); tr.scale.setScalar(s); g.add(tr);
      box(tr, 0.7, 3.0, 0.7, '#6d4c41', 0, 1.5, 0, 0.08); box(tr, 3.2, 2.2, 3.2, '#2f8f3a', 0, 3.8, 0, 0.4); box(tr, 2.4, 1.6, 2.4, '#3aa346', 0, 5.2, 0, 0.35); }
    for (let i = -9; i <= 9; i += 1.5) { box(g, 0.18, 1.3, 0.18, '#ffffff', i, 0.65, -6.5, 0.04); } box(g, 19, 0.14, 0.1, '#ffffff', 0, 1.0, -6.5, 0.03); box(g, 19, 0.14, 0.1, '#ffffff', 0, 0.5, -6.5, 0.03);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 14), new THREE.MeshStandardMaterial({ map: tex('dirt', [1, 6]) })); path.rotation.x = -Math.PI / 2; path.position.set(-1.0, 0.01, -2); path.receiveShadow = true; g.add(path);
    for (let i = 0; i < 6; i++) { const cl = new THREE.Group(); cl.position.set(-16 + i * 6.5, 15 + (i % 3) * 2.4, -30 - (i % 2) * 8); g.add(cl); for (let k = 0; k < 3; k++) { const m = box(cl, 3 - k * 0.6, 1.4 - k * 0.2, 2, '#ffffff', k * 1.6 - 1.6, (k % 2) * 0.5, 0, 0.5); m.castShadow = false; } ctx.clouds.push(cl); }
    for (let i = 0; i < 7; i++) { const mtn = new THREE.Mesh(new THREE.ConeGeometry(9 + (i % 3) * 3, 14 + (i % 2) * 6, 4), mat(i % 2 ? '#8aa1b8' : '#9fb4c9', { flatShading: true })); mtn.position.set(-40 + i * 13, 6, -70); mtn.rotation.y = i; g.add(mtn); }
    L(box(g, 0.7, 0.7, 0.7, '#e63946', 4.4, 0.35, 2.0, 0.34)); L(box(g, 1.0, 0.5, 0.6, '#ffb703', -5.0, 0.25, 1.4, 0.06));
  }
}

function buildEnv(setting) {
  const S = SETTINGS[setting] || SETTINGS.living_room;
  const scene = new THREE.Scene(); const g = new THREE.Group(); scene.add(g);
  const ctx = { loose: [], chaosBig: [], clouds: [], lights: {}, setting, S };
  if (S.kind === 'room') {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), makeSurface(S.floor, [5, 5])); floor.rotation.x = -Math.PI / 2; floor.position.z = 3; floor.receiveShadow = true; g.add(floor);
    const wm = makeSurface(S.wall, [5, 2.5]);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), wm); back.position.set(0, 4.5, -6); back.receiveShadow = true; g.add(back);
    for (const side of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(18, 9), wm); w.position.set(side * 9, 4.5, 3); w.rotation.y = -side * Math.PI / 2; w.receiveShadow = true; g.add(w); }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), mat('#f5f0e6')); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 9, 3); g.add(ceil);
    const base = new THREE.Color(S.wall[1]).multiplyScalar(0.6).getStyle(); box(g, 18, 0.4, 0.12, base, 0, 0.2, -5.95, 0.03);
    scene.background = new THREE.Color('#000');
  } else {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ map: tex('grass', [40, 40]), roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
    scene.background = tex('sky', '#3d9be9', '#bfe6ff'); scene.fog = new THREE.Fog('#bfe6ff', 45, 120);
  }
  buildProps(g, S.props, ctx);
  for (const m of ctx.loose) { m.userData.base = m.position.clone(); m.userData.rot = m.rotation.clone(); }
  // lights
  const hemi = new THREE.HemisphereLight('#ffffff', '#8a6a4a', 1.0); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4); sun.position.set(6, 14, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight('#cfe3ff', 0.6); fill.position.set(-8, 6, 10); scene.add(fill);
  const red = new THREE.PointLight('#ff1a1a', 0, 30, 1.2); red.position.set(0, 5, 4); scene.add(red);
  const L = { day: [1.0, 2.4, 0.6, '#ffffff', '#fff1dc'], warm: [0.75, 1.7, 0.4, '#ffe2c0', '#ffcf99'], night: [0.22, 0.6, 0.15, '#4a62b8', '#7d95ff'], bulb: [0.12, 0.25, 0.08, '#665544', '#ffcc88'], sun: [1.15, 3.0, 0.5, '#d8ecff', '#fff3df'] }[S.light];
  hemi.intensity = L[0]; sun.intensity = L[1]; fill.intensity = L[2]; hemi.color.set(L[3]); sun.color.set(L[4]);
  ctx.lights = { hemi, sun, fill, red, base: L };
  return { scene, ctx };
}

function animateEnv(env, t, fl) {
  const c = env.ctx, L = c.lights, B = L.base;
  const dim = 1 - 0.65 * fl.dark, redk = fl.red;
  L.hemi.intensity = B[0] * dim * (1 - 0.6 * redk); L.sun.intensity = B[1] * dim * (1 - 0.7 * redk); L.fill.intensity = B[2] * dim;
  L.hemi.color.set(B[3]).lerp(new THREE.Color('#ff3030'), redk * 0.8); L.sun.color.set(B[4]).lerp(new THREE.Color('#ff2020'), redk * 0.8);
  L.red.intensity = redk * (40 + Math.sin(t * 8) * 10);
  if (c.flicker) { const base = c.S.light === 'bulb' ? 30 : 10; const fk = (Math.sin(t * 23) * Math.sin(t * 7.3) > 0.85) ? 0.25 : 1; c.flicker.intensity = base * fk * dim; }
  if (c.swing) c.swing.rotation.z = Math.sin(t * 1.3) * 0.08;
  if (c.tick) c.tick.rotation.z = -Math.floor(t * 2) * 0.2;
  if (c.doorGlow) c.doorGlow.material.emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.8;
  for (const cl of c.clouds) cl.position.x += 0; // static; camera moves give parallax
  c.loose.forEach((m, i) => { const b = m.userData.base, r = m.userData.rot, k = fl.chaos;
    m.position.set(b.x + Math.sin(t * 1.7 + i) * 0.6 * k, b.y + k * (1.8 + Math.sin(t * 2.3 + i * 1.7) * 0.7 + (i % 3) * 0.6), b.z + Math.cos(t * 1.3 + i) * 0.4 * k);
    m.rotation.set(r.x + t * 1.5 * k * (i % 2 ? 1 : -1), r.y + t * 2 * k, r.z + t * k); });
  for (const m of c.chaosBig) { if (!m.userData.base0) m.userData.base0 = m.position.clone(); const b = m.userData.base0, k = fl.chaos; m.position.y = b.y + k * (3.6 + Math.sin(t * 1.5) * 0.4); m.rotation.z = k * Math.sin(t) * 0.25; }
  if (c.S.kind === 'room') env.scene.background.set('#000');
}

// ------------------------------------------------------------------ story timeline helpers
function positions(n) { return { 1: [[0, 0.6, 0]], 2: [[-1.5, 0.6, 0.25], [1.5, 0.2, -0.25]], 3: [[-2.4, 0.9, 0.35], [0, 0.2, 0], [2.4, 0.7, -0.35]], 4: [[-3.3, 1.1, 0.4], [-1.1, 0.3, 0.12], [1.1, 0.3, -0.12], [3.3, 1.0, -0.4]] }[Math.min(Math.max(n, 1), 4)]; }
const active = (ln, t, hold = 0.35) => ln.start - 0.15 <= t && t <= ln.start + ln.dur + hold;
function mouthOf(ln, t) { const i = Math.floor((t - ln.start) * FPS); return (i >= 0 && i < ln.env.length) ? ln.env[i] : 0; }
function flagsAt(sc, t) {
  const f = { red: 0, dark: 0, chaos: 0, shake: 0, punch: 0 };
  for (const ln of sc.lines) { if (t < ln.start - 0.1) continue; const k = clamp((t - ln.start + 0.1) / 0.4);
    for (const a of ['red', 'dark', 'chaos']) if (ln.actions.includes(a)) f[a] = Math.max(f[a], k);
    if (ln.actions.includes('shake') && active(ln, t, 0.2)) f.shake = Math.max(f.shake, clamp(1 - (t - ln.start) / 1.5));
    if (ln.stamp) f.punch = Math.max(f.punch, clamp(1 - Math.abs(t - ln.start - 0.25) / 0.35)); }
  return f;
}

// ------------------------------------------------------------------ the renderer
let renderer, overlay, ox, timeline, envs = {}, chars = {};
export function setup(tl) {
  timeline = tl;
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
  overlay = document.createElement('canvas'); overlay.width = W; overlay.height = H; ox = overlay.getContext('2d');
}

function sceneSetup(i) {
  if (envs[i]) return envs[i];
  const sc = timeline.scenes[i];
  let setting = sc.setting, cast = sc.cast || [];
  if (sc.kind === 'title') { const first = timeline.scenes.find(s => s.kind === 'scene'); setting = first ? first.setting : 'outside';
    const all = []; for (const s of timeline.scenes) for (const c of (s.cast || [])) if (!all.includes(c) && CAST[c]) all.push(c);
    cast = all.slice(0, 4); if (cast.includes('kid')) { cast = cast.filter(c => c !== 'kid'); cast.splice(Math.min(1, cast.length), 0, 'kid'); } cast = cast.slice(0, 4); }
  if (sc.kind === 'outro') { setting = 'outside'; const first = timeline.scenes.find(s => s.kind === 'scene'); cast = ['kid']; const other = (first?.cast || []).find(c => c !== 'kid' && CAST[c]); if (other) cast = ['kid', other]; }
  const env = buildEnv(setting);
  const pos = positions(cast.length);
  const cs = cast.filter(c => CAST[c]).map((who, k) => { const ch = new Char(who); const [x, z, yaw] = pos[k]; ch.root.position.set(x, 0, z); ch.root.rotation.y = yaw; ch.base = { x, z, yaw }; ch.seed = k * 1.7 + 0.3; env.scene.add(ch.root); return ch; });
  envs[i] = { ...env, cast: cs, setting, sc };
  return envs[i];
}

// camera plan: a shot per line (close-up on the speaker, wide on narrator), plus an establishing wide shot
function shotAt(E, t) {
  const sc = E.sc, cs = E.cast;
  if (sc.kind === 'title') { const a = -0.35 + t * 0.09; const r = 13.5 - t * 0.6; return { pos: [Math.sin(a) * r, 2.2 + t * 0.12, Math.cos(a) * r + 1], look: [0, 2.6, 0], fov: 52 }; }
  if (sc.kind === 'outro') { const r = 9 - t * 0.35; return { pos: [1.2, 2.6, r], look: [0, 2.3, 0], fov: 50 }; }
  let cur = -1;
  for (let k = 0; k < sc.lines.length; k++) if (t >= sc.lines[k].start - 0.12) cur = k;
  if (cur < 0) { const k = t / Math.max(0.6, sc.lines[0]?.start || 0.6); return { pos: [lerp(-2.5, -1.2, k), 5.0, 17 - k * 1.2], look: [0, 2.4, 0], fov: 52 }; }
  const ln = sc.lines[cur], lt = t - ln.start;
  const ch = cs.find(c => c.who === ln.who);
  const variant = (cur * 7 + sc.lines.length) % 3;
  if (!ch || cs.length === 0) { // narrator: slow wide dolly
    const side = cur % 2 ? 1 : -1; return { pos: [side * (3.5 - lt * 0.4), 4.2, 14.5 - lt * 0.5], look: [0, 2.3, 0], fov: 50 }; }
  const hw = ch.headWorld(), side = ch.base.x >= 0 ? 1 : -1;
  if (variant === 2 && !ln.stamp) { // low-angle hero shot from the side
    return { pos: [hw.x + side * 2.2 - lt * 0.15 * side, Math.max(0.9, hw.y - 1.2), hw.z + 6.6 - lt * 0.3], look: [hw.x, hw.y - 0.35, hw.z], fov: 42 };
  }
  const hs = (CAST[ch.who].head || 1) * (CAST[ch.who].scale || 1);
  const d = ((variant === 1 ? 8.2 : 6.0) - lt * 0.3 - (ln.stamp ? 0.9 : 0)) * Math.max(0.75, hs); // push-in
  const ang = side * (variant === 1 ? 0.35 : 0.18) + (ch.base.yaw || 0) * 0.6;
  return { pos: [hw.x + Math.sin(ang) * d, hw.y + 0.3 + (variant === 1 ? 0.5 : 0), hw.z + Math.cos(ang) * d], look: [hw.x, hw.y - (variant === 1 ? 1.1 : 0.75) * Math.min(1, hs), hw.z], fov: 40 };
}

function textStroke(s, x, y, size, fill, stroke = '#111', sw = 0.16, align = 'center', weight = 900) {
  ox.font = `${weight} ${size}px ${FONT}`; ox.textAlign = align; ox.textBaseline = 'middle'; ox.lineJoin = 'round';
  ox.lineWidth = size * sw; ox.strokeStyle = stroke; ox.strokeText(s, x, y); ox.fillStyle = fill; ox.fillText(s, x, y);
}
function rrect(x, y, w, h, r) { ox.beginPath(); ox.moveTo(x + r, y); ox.arcTo(x + w, y, x + w, y + h, r); ox.arcTo(x + w, y + h, x, y + h, r); ox.arcTo(x, y + h, x, y, r); ox.arcTo(x, y, x + w, y, r); ox.closePath(); }

// word-by-word caption chunks
function chunks(text) {
  const words = text.split(/\s+/).filter(Boolean); const out = []; let cur = [];
  for (const w of words) { cur.push(w); const len = cur.join(' ').length; if (cur.length >= 3 || len >= 13 || /[.!?,]$/.test(w)) { out.push(cur); cur = []; } }
  if (cur.length) out.push(cur); return out;
}
function drawCaption(ln, t, speakerName, speakerCol) {
  if (!active(ln, t, 0.3)) return;
  const words = ln.text.split(/\s+/).filter(Boolean); const wts = words.map(w => w.length + 2); const tot = wts.reduce((a, b) => a + b, 0);
  const prog = clamp((t - ln.start) / (ln.dur * 0.96)); let acc = 0, wi = words.length - 1;
  for (let k = 0; k < words.length; k++) { acc += wts[k] / tot; if (prog < acc) { wi = k; break; } }
  const ch = chunks(ln.text); let idx = 0, c0 = 0;
  for (let k = 0; k < ch.length; k++) { if (wi < c0 + ch[k].length) { idx = k; break; } c0 += ch[k].length; }
  const chunk = ch[idx]; const chunkStart = ln.start + (words.slice(0, c0).reduce((a, w) => a + w.length + 2, 0) / tot) * ln.dur * 0.96;
  const pop = easeBack(clamp((t - chunkStart) / 0.14));
  const y = 1300, size = 104;
  ox.save(); ox.translate(W / 2, y); ox.scale(0.75 + 0.25 * pop, 0.75 + 0.25 * pop);
  ox.font = `900 ${size}px ${FONT}`; const sp = ox.measureText(' ').width; const ws = chunk.map(w => ox.measureText(w.toUpperCase()).width);
  let total = ws.reduce((a, b) => a + b, 0) + sp * (chunk.length - 1); let s = 1; if (total > W - 80) { s = (W - 80) / total; ox.scale(s, s); }
  let x = -total / 2;
  chunk.forEach((w, k) => { const on = c0 + k === wi; textStroke(w.toUpperCase(), x + ws[k] / 2, 0, size, on ? '#ffe14d' : '#ffffff', '#111', 0.2); x += ws[k] + sp; });
  ox.restore();
  if (speakerName) { ox.font = `800 44px ${FONT}`; const tw = ox.measureText(speakerName).width + 44; rrect(W / 2 - tw / 2, y - 140, tw, 64, 32); ox.fillStyle = speakerCol; ox.fill(); ox.lineWidth = 5; ox.strokeStyle = '#111'; ox.stroke();
    ox.fillStyle = '#111'; ox.textAlign = 'center'; ox.textBaseline = 'middle'; ox.fillText(speakerName, W / 2, y - 107); }
}
function drawStamp(ln, t) {
  if (!ln.stamp) return; const k = t - ln.start - 0.1; if (k < 0 || k > 1.5) return;
  const p = easeBack(clamp(k / 0.22)), out = clamp((1.5 - k) / 0.2);
  ox.save(); ox.globalAlpha = out; ox.translate(W / 2, 1590); ox.rotate(-0.08); ox.scale(p, p);
  ox.font = `900 128px ${FONT}`; const tw = Math.min(ox.measureText(ln.stamp).width, 940);
  rrect(-tw / 2 - 40, -95, tw + 80, 190, 36); ox.fillStyle = '#e5172f'; ox.fill(); ox.lineWidth = 12; ox.strokeStyle = '#fff'; ox.stroke();
  ox.font = `900 128px ${FONT}`; ox.textAlign = 'center'; ox.textBaseline = 'middle'; ox.fillStyle = '#fff'; const s = Math.min(1, 940 / ox.measureText(ln.stamp).width); ox.scale(s, s); ox.fillText(ln.stamp, 0, 6);
  ox.restore();
}
function drawHeader(sc, t) {
  const cap = (sc.caption || '').toUpperCase(); if (!cap) return;
  const big = clamp(1 - (t - 0.9) / 0.35); // big centered card for ~1s, then docks at the top
  const y = lerp(130, 560, big), size = lerp(60, 150, big);
  ox.save(); const intro = easeBack(clamp(t / 0.25)); ox.translate(W / 2, y); ox.scale(intro, intro);
  textStroke(cap, 0, 0, size, '#ffe14d', '#111', 0.2);
  textStroke((timeline.series || 'blockChaos').toUpperCase(), 0, -size * 0.85, size * 0.36, '#ffffff', '#111', 0.25, 'center', 800);
  ox.restore();
}
function drawUI(sc, t) {
  if (!sc.ui) return; const a = clamp((t - 1.0) / 0.3); if (a <= 0) return;
  ox.save(); ox.globalAlpha = a; ox.font = `800 46px ${FONT}`; const tw = ox.measureText(sc.ui).width + 56;
  rrect(40, 230, tw, 82, 22); ox.fillStyle = 'rgba(15,12,30,0.78)'; ox.fill(); ox.lineWidth = 4; ox.strokeStyle = '#ffe14d'; ox.stroke();
  ox.fillStyle = '#ffe14d'; ox.textAlign = 'left'; ox.textBaseline = 'middle'; ox.fillText(sc.ui, 68, 272); ox.restore();
}
function wrapWords(s, size, maxw) { ox.font = `900 ${size}px ${FONT}`; const out = []; let cur = '';
  for (const w of s.split(' ')) { const tr = cur ? cur + ' ' + w : w; if (ox.measureText(tr).width > maxw && cur) { out.push(cur); cur = w; } else cur = tr; } if (cur) out.push(cur); return out; }
function drawTitle(t) {
  const title = (timeline.title || '').toUpperCase(); const lines = wrapWords(title, 150, 960);
  const p = easeBack(clamp((t - 0.1) / 0.35));
  ox.save(); ox.translate(W / 2, 420); ox.scale(p, p); ox.rotate(-0.03);
  lines.forEach((l, k) => textStroke(l, 0, (k - (lines.length - 1) / 2) * 160, 150, k === lines.length - 1 ? '#ffe14d' : '#ffffff', '#1a0f2e', 0.2));
  ox.restore();
  textStroke((timeline.series || 'blockChaos').toUpperCase(), W / 2, 150, 54, '#ffffff', '#1a0f2e', 0.25, 'center', 800);
}
function drawOutro(t) {
  const p = easeBack(clamp((t - 0.2) / 0.35));
  ox.save(); ox.translate(W / 2, 430); ox.scale(p, p);
  const outroLn = timeline.scenes[timeline.scenes.length - 1].lines[0]?.text || '';
  textStroke(/part|episode/i.test(outroLn) ? 'PART 2?' : 'COMMENT!', 0, -150, 140, '#ffe14d', '#111', 0.2);
  ox.font = `900 74px ${FONT}`; const tw = ox.measureText('SUBSCRIBE').width + 120; rrect(-tw / 2, -10, tw, 130, 30); ox.fillStyle = '#e5172f'; ox.fill(); ox.lineWidth = 8; ox.strokeStyle = '#fff'; ox.stroke();
  ox.fillStyle = '#fff'; ox.textAlign = 'center'; ox.textBaseline = 'middle'; ox.fillText('SUBSCRIBE', 0, 57);
  textStroke('to ' + (timeline.series || 'blockChaos'), 0, 200, 64, '#ffffff', '#111', 0.22, 'center', 800);
  ox.restore();
}
function vignette(strength, col = '0,0,0') { const g = ox.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${strength})`); ox.fillStyle = g; ox.fillRect(0, 0, W, H); }

const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 400);
export function renderFrame(i, t) {
  const E = sceneSetup(i), sc = E.sc, fl = sc.kind === 'scene' ? flagsAt(sc, t) : { red: 0, dark: 0, chaos: 0, shake: 0, punch: 0 };
  animateEnv(E, t, fl);
  // who is talking now
  const talkingLn = sc.lines.find(ln => active(ln, t, 0)) || null;
  const speaker = talkingLn ? E.cast.find(c => c.who === talkingLn.who) : null;
  const scary = new Set(); for (const ln of sc.lines) if (t >= ln.start && ln.actions.some(a => a === 'evil' || a === 'glow' || a === 'chaos' || a === 'red')) scary.add(ln.who);
  E.cast.forEach(ch => {
    ch.root.position.set(ch.base.x, 0, ch.base.z);
    const mine = sc.lines.filter(ln => ln.who === ch.who && t >= ln.start - 0.1); const last = mine[mine.length - 1];
    const acts = new Set(last ? last.actions : []);
    const talking = !!sc.lines.find(ln => ln.who === ch.who && active(ln, t, 0));
    const mouth = Math.max(0, ...sc.lines.filter(ln => ln.who === ch.who).map(ln => mouthOf(ln, t)));
    let lookX = 0; if (speaker && speaker !== ch) lookX = clamp((speaker.base.x - ch.base.x) / 2.5, -1, 1); else if (talking) lookX = -ch.base.x * 0.08;
    const scaredOther = [...scary].some(w => w !== ch.who) && ch.who !== 'baby' && !acts.has('evil') && !acts.has('glow');
    const growK = last && acts.has('grow') ? clamp((t - last.start) / 0.6) : 1;
    const wave = sc.kind === 'outro' || (sc.kind === 'title' && ch.who === 'kid' && t > 0.6);
    ch.pose({ t, mouth, talking: talking || (sc.kind === 'title' && false), acts, scaredOther, lookX, wave, seed: ch.seed, growK });
    ch.root.rotation.y = ch.base.yaw + (speaker && speaker !== ch ? (speaker.base.x - ch.base.x) * 0.06 : 0);
  });
  // camera
  const s = shotAt(E, t); const sh = fl.shake * 0.25 + fl.chaos * 0.06; const r = rng(Math.floor(t * 30) + 1);
  camera.position.set(s.pos[0] + (r() - 0.5) * sh, s.pos[1] + (r() - 0.5) * sh, s.pos[2]);
  camera.fov = s.fov * (1 - fl.punch * 0.08); camera.updateProjectionMatrix(); camera.lookAt(s.look[0], s.look[1], s.look[2]);
  if (fl.shake) camera.rotation.z += (r() - 0.5) * 0.04 * fl.shake;
  renderer.render(E.scene, camera);
  // overlay
  ox.clearRect(0, 0, W, H); ox.drawImage(renderer.domElement, 0, 0);
  if (fl.red > 0) { ox.fillStyle = `rgba(160,0,10,${0.18 * fl.red})`; ox.fillRect(0, 0, W, H); vignette(0.55 * fl.red, '60,0,0'); }
  vignette(0.35 + 0.3 * fl.dark);
  // glitch slice effect
  const glitching = sc.lines.some(ln => ln.actions.includes('glitch') && active(ln, t, 0.2));
  if (glitching && Math.sin(t * 53) > 0.4) { for (let k = 0; k < 6; k++) { const yy = r() * H, hh = 20 + r() * 80; ox.drawImage(overlay, 0, yy, W, hh, (r() - 0.5) * 60, yy, W, hh); } ox.fillStyle = 'rgba(0,255,255,0.07)'; ox.fillRect(0, 0, W, H); }
  if (sc.kind === 'title') drawTitle(t);
  if (sc.kind === 'outro') drawOutro(t);
  if (sc.kind === 'scene') { drawHeader(sc, t); drawUI(sc, t); }
  for (const ln of sc.lines) drawStamp(ln, t);
  for (const ln of sc.lines) { const c = CAST[ln.who]; drawCaption(ln, t, ln.who === 'narrator' ? null : (c ? c.name : null), c ? c.col : '#fff'); }
  // scene transition flash
  const fin = clamp(1 - t / 0.18), fout = clamp(1 - (sc.dur - t) / 0.12);
  if (fin > 0 || fout > 0) { ox.fillStyle = `rgba(255,255,255,${Math.max(fin, fout) * 0.9})`; ox.fillRect(0, 0, W, H); }
  return overlay;
}
