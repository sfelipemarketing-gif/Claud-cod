import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 1080, H = 1920, FPS = 30;
const V3 = THREE.Vector3;
const BLUE = '#2f8bff', BLUE_L = '#7cc0ff';

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const expoOut = t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
const backOut = t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const win = (t, a, b, fi = .3, fo = .3) => clamp(Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b)));
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const envData = await fetch('env.json').then(r => r.json());   // narration loudness per frame
const narr = await fetch('narr.json').then(r => r.json());
const amp = t => envData[clamp(Math.round(t * FPS), 0, envData.length - 1)] || 0;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(38, W / H, 0.05, 3000);

const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.55, 0.45, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- studio environment (reflections) ----------
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x000000);
function panel(w, h, color, k, pos) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
  m.position.copy(pos); m.lookAt(0, 0, 0); envScene.add(m); return m;
}
panel(9, 2.5, 0xffffff, 2.6, new V3(0, 7, 3));
panel(1.2, 10, 0x2a7bff, 6, new V3(-7, 0, 1));
panel(1.0, 10, 0xffffff, 2.0, new V3(7, 1, -2));
panel(7, 1.2, 0x1e5bff, 2.5, new V3(0, -6, 4));
panel(3, 3, 0xbfd8ff, 1.5, new V3(0, 2, -8));
const sweepPanel = panel(0.7, 14, 0xffffff, 10, new V3(-9, 0, 6));
let envRT = pmrem.fromScene(envScene, 0.015);
scene.environment = envRT.texture;
let lastSweep = -99;
function setSweep(x) {
  if (Math.abs(x - lastSweep) < 0.05) return;
  lastSweep = x;
  sweepPanel.position.set(x, 0, 6); sweepPanel.lookAt(0, 0, 0);
  const old = envRT; envRT = pmrem.fromScene(envScene, 0.015); scene.environment = envRT.texture; old.dispose();
}

// lights
const key = new THREE.SpotLight(0xffffff, 260, 40, 0.55, 0.7, 1.6); key.position.set(4, 6, 9);
const rimB = new THREE.PointLight(0x2a7bff, 110, 25, 1.8); rimB.position.set(-5, 1.5, -4);
const rimW = new THREE.PointLight(0xcfe2ff, 35, 25, 1.8); rimW.position.set(5, 3, -5);
const fill = new THREE.PointLight(0x1a4fff, 15, 20, 1.8); fill.position.set(0, -4, 5);
const amb = new THREE.AmbientLight(0x0a1428, 0.6);
scene.add(key, key.target, rimB, rimW, fill, amb);
const baseI = { key: 260, rimB: 110, rimW: 70, fill: 25 };

// sprite texture
function glowTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(120,180,255,0.5)') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, mid); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const GLOW = glowTex();

// ---------- materials ----------
const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x0c0d11, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.4 });
const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x020307, roughness: 0.02, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0, iridescence: 0.2, iridescenceIOR: 1.6, iridescenceThicknessRange: [250, 520], transparent: true, opacity: 0.93, envMapIntensity: 0.65 });
const metalMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa0aa, metalness: 1, roughness: 0.25, envMapIntensity: 1.4 });
const camGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x030308, roughness: 0.02, metalness: 0.3, iridescence: 1, iridescenceThicknessRange: [300, 700], clearcoat: 1, envMapIntensity: 3 });
const ledMat = new THREE.MeshStandardMaterial({ color: 0x222226, emissive: 0xffffff, emissiveIntensity: 0 });

// ---------- glasses model ----------
function lensPts(a, b, top = 0, lift = 0.06, N = 140) {
  const n = 3.2, pts = [];
  for (let i = 0; i < N; i++) {
    const th = i / N * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    let x = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    let y = b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    if (y > 0) y = y * 0.82 + top * (y / b);
    else x *= 1 - 0.12 * (-y / b);
    y += lift * Math.max(0, x / a) * (y > 0 ? 1 : 0.35);
    pts.push(new THREE.Vector2(x, y));
  }
  return pts;
}
const rig = new THREE.Group(); scene.add(rig);
const model = new THREE.Group(); model.position.z = 0.8; rig.add(model);
const LX = 0.79;
const temples = {};
for (const side of [1, -1]) {
  const inner = lensPts(0.6, 0.46, 0, 0.06).map(p => new THREE.Vector2(p.x * side + LX * side, p.y));
  const outer = lensPts(0.73, 0.57, 0.07, 0.08).map(p => new THREE.Vector2(p.x * side + LX * side, p.y));
  if (side < 0) { inner.reverse(); outer.reverse(); }
  const sh = new THREE.Shape(outer); sh.holes.push(new THREE.Path(inner));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.028, bevelSegments: 5, curveSegments: 8 });
  g.translate(0, 0, -0.065); g.computeVertexNormals();
  model.add(new THREE.Mesh(g, frameMat));
  const lg = new THREE.ExtrudeGeometry(new THREE.Shape(lensPts(0.62, 0.48, 0, 0.06).map(p => new THREE.Vector2(p.x * side + LX * side, p.y))), { depth: 0.02, bevelEnabled: false });
  lg.translate(0, 0, -0.01);
  model.add(new THREE.Mesh(lg, lensMat));
  // hinge housing
  const ep = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.32, 0.46, 4, 0.07), frameMat);
  ep.position.set(side * 1.47, 0.36, -0.14); model.add(ep);
  // temple (arm) – thick like the real smart-glasses arms
  const s = new THREE.Shape();
  s.moveTo(0, 0.165); s.lineTo(2.7, 0.115);
  s.quadraticCurveTo(3.35, 0.10, 3.95, -0.43);
  s.quadraticCurveTo(4.06, -0.58, 3.92, -0.60);
  s.quadraticCurveTo(3.3, -0.09, 2.7, -0.085);
  s.lineTo(0, -0.165); s.closePath();
  const tg = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 4, curveSegments: 24 });
  tg.rotateY(Math.PI / 2); tg.translate(-0.05, 0, 0);
  const temple = new THREE.Group(); temple.position.set(side * 1.5, 0.36, -0.3); temple.rotation.y = -side * 0.035;
  temple.add(new THREE.Mesh(tg, frameMat));
  // open-ear speaker grille on underside near the ear
  const grille = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.03, 0.42, 2, 0.012), new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6 }));
  grille.position.set(0, -0.1, -2.6); temple.add(grille);
  const spk = new THREE.Object3D(); spk.position.set(0, -0.14, -2.65); temple.add(spk);
  model.add(temple); temples[side] = { temple, spk };
}
// bridge
{
  const s = new THREE.Shape(); const w = 0.24, y0 = 0.1, y1 = 0.38, r = 0.06;
  s.moveTo(-w, y0 + r); s.lineTo(-w, y1 - r); s.quadraticCurveTo(-w, y1, -w + r, y1); s.lineTo(w - r, y1); s.quadraticCurveTo(w, y1, w, y1 - r);
  s.lineTo(w, y0 + r); s.quadraticCurveTo(w, y0, w - r, y0); s.quadraticCurveTo(0, y0 + 0.06, -w + r, y0); s.quadraticCurveTo(-w, y0, -w, y0 + r);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelSegments: 4 });
  g.translate(0, 0, -0.065); model.add(new THREE.Mesh(g, frameMat));
}
// camera module (wearer's left corner) + capture LED (other corner)
const camModule = new THREE.Group(); camModule.position.set(1.31, 0.42, 0.1); model.add(camModule);
{
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.03, 48), metalMat); ring.rotation.x = Math.PI / 2; camModule.add(ring);
  const gl = new THREE.Mesh(new THREE.SphereGeometry(0.058, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), camGlassMat); gl.rotation.x = Math.PI / 2; gl.scale.set(1, 0.45, 1); gl.position.z = 0.012; camModule.add(gl);
}
const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 12), ledMat); led.position.set(-1.31, 0.42, 0.1); led.scale.z = 0.4; model.add(led);
const ledGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
ledGlow.scale.set(0.5, 0.5, 1); ledGlow.position.copy(led.position).add(new V3(0, 0, 0.05)); model.add(ledGlow);
const camGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x4aa0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
camGlow.scale.set(0.28, 0.28, 1); camGlow.position.copy(camModule.position).add(new V3(0, 0, 0.06)); model.add(camGlow);

const wpos = o => { const v = new V3(); o.getWorldPosition(v); return v; };

// ---------- dust particles ----------
const R = rng(7);
const DN = 700, dustBase = [];
const dustGeo = new THREE.BufferGeometry(); const dustPos = new Float32Array(DN * 3); const dustCol = new Float32Array(DN * 3);
for (let i = 0; i < DN; i++) {
  dustBase.push([R() * 20 - 10, R() * 30 - 15, R() * 24 - 18, R() * 6.28, 0.2 + R() * 0.6]);
  const w = R() < 0.35; dustCol.set(w ? [0.8, 0.85, 1] : [0.15, 0.45, 1], i * 3);
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3)); dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
const dustMat = new THREE.PointsMaterial({ size: 0.05, map: GLOW, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
const dust = new THREE.Points(dustGeo, dustMat); scene.add(dust);
function updDust(t, op) {
  for (let i = 0; i < DN; i++) { const b = dustBase[i]; dustPos[i * 3] = b[0] + Math.sin(t * 0.2 * b[4] + b[3]) * 0.4; dustPos[i * 3 + 1] = ((b[1] + t * 0.15 * b[4] + 15) % 30) - 15; dustPos[i * 3 + 2] = b[2]; }
  dustGeo.attributes.position.needsUpdate = true; dustMat.opacity = op;
}

const addMat = (color, op = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

// scan ring (hologram ring around glasses / pulses)
const pulseRings = [];
for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.0, 96), addMat(0x3f9bff, 0)); scene.add(m); pulseRings.push(m); }
const floorRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.63, 160), addMat(0x2f8bff, 0)); floorRing.rotation.x = -Math.PI / 2; scene.add(floorRing);
const floorRing2 = new THREE.Mesh(new THREE.RingGeometry(3.3, 3.31, 160, 1, 0, Math.PI * 1.3), addMat(0x9fd0ff, 0)); floorRing2.rotation.x = -Math.PI / 2; scene.add(floorRing2);

// ---------- sound waves ----------
const waves = new THREE.Group(); scene.add(waves);
const waveArcs = [];
for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.975, 1.0, 96, 1, -Math.PI / 2 - 0.85, 1.7), addMat(0x49a3ff, 0)); waves.add(m); waveArcs.push(m); }
const SPN = 260, spBase = [];
const spGeo = new THREE.BufferGeometry(); const spPos = new Float32Array(SPN * 3);
for (let i = 0; i < SPN; i++) spBase.push([R() * 1.9 - 0.95 - Math.PI / 2, R(), 0.6 + R() * 0.8, R()]);
spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
const spMat = new THREE.PointsMaterial({ size: 0.06, map: GLOW, color: 0x8cc6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
waves.add(new THREE.Points(spGeo, spMat));
const spkGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x4aa0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
waves.add(spkGlow);

// ---------- AI orb ----------
const orb = new THREE.Group(); scene.add(orb);
const orbCoreMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uA: { value: 0 }, uP: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform float uT; uniform float uP; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ vec3 p=position; float d=sin(p.x*6.0+uT*2.0)*sin(p.y*5.0-uT*1.7)*sin(p.z*7.0+uT*1.3); p+=normal*d*(0.04+0.12*uP);
    vP=p; vec4 mv=modelViewMatrix*vec4(p,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform float uT; uniform float uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ float f=pow(1.0-abs(dot(vN,vV)),2.2); vec3 c=mix(vec3(0.05,0.25,1.0),vec3(0.75,0.9,1.0),f);
    float bands=0.5+0.5*sin(vP.y*30.0-uT*4.0); gl_FragColor=vec4(c*(f*1.6+0.12+0.15*bands*f),uA*(f+0.15)); }`
});
const orbCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 6), orbCoreMat); orb.add(orbCore);
const orbRings = [];
for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.78 + i * 0.13, 0.006, 6, 200), addMat(i == 1 ? 0xcfe5ff : 0x3f9bff, 0)); orb.add(m); orbRings.push(m); }
const ofN = 500; const ofGeo = new THREE.BufferGeometry(); const ofPos = new Float32Array(ofN * 3);
for (let i = 0; i < ofN; i++) { const y = 1 - (i / (ofN - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996; ofPos.set([Math.cos(th) * r * 1.15, y * 1.15, Math.sin(th) * r * 1.15], i * 3); }
ofGeo.setAttribute('position', new THREE.BufferAttribute(ofPos, 3));
const ofMat = new THREE.PointsMaterial({ size: 0.035, map: GLOW, color: 0x7fb8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const orbShell = new THREE.Points(ofGeo, ofMat); orb.add(orbShell);
const orbGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x2f7bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
orbGlow.scale.set(4, 4, 1); orb.add(orbGlow);

// ---------- holographic cup (object recognition) ----------
const cup = new THREE.Group(); scene.add(cup);
{
  const prof = [[0, -0.5], [0.38, -0.5], [0.42, -0.46], [0.5, 0.0], [0.56, 0.45], [0.58, 0.5], [0.54, 0.5], [0.47, 0.0], [0.36, -0.42], [0, -0.42]].map(p => new THREE.Vector2(p[0], p[1]));
  const lg = new THREE.LatheGeometry(prof, 36);
  cup.add(new THREE.Mesh(lg, addMat(0x3f9bff, 0.0)));
  const ed = new THREE.LineSegments(new THREE.WireframeGeometry(lg), new THREE.LineBasicMaterial({ color: 0x5aaeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  cup.add(ed);
  const hd = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 24, Math.PI * 1.2), addMat(0x5aaeff, 0)); hd.position.set(0.56, 0.05, 0); hd.rotation.z = -Math.PI * 0.6; cup.add(hd);
  const saucer = new THREE.LatheGeometry([[0, -0.55], [0.85, -0.53], [0.9, -0.48], [0.8, -0.5], [0, -0.52]].map(p => new THREE.Vector2(p[0], p[1])), 48);
  cup.add(new THREE.LineSegments(new THREE.WireframeGeometry(saucer), new THREE.LineBasicMaterial({ color: 0x3f8cff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })));
  // steam
  for (let i = 0; i < 3; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x9fd0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); sp.userData.i = i; cup.add(sp); }
}
const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.03), addMat(0x9fd0ff, 0)); cup.add(scanPlane);
function setCupOpacity(a, t) {
  cup.children.forEach((c, i) => {
    if (c === scanPlane) return;
    if (c.isSprite) { const k = (t * 0.6 + c.userData.i / 3) % 1; c.position.set(Math.sin(t * 2 + c.userData.i) * 0.1, 0.55 + k * 0.9, 0); c.scale.setScalar(0.3 + k * 0.4); c.material.opacity = a * 0.35 * Math.sin(k * Math.PI); return; }
    c.material.opacity = a * (c.isMesh && i === 0 ? 0.08 : c.isMesh ? 0.8 : 0.55);
  });
}

// ---------- smartphone ----------
const phone = new THREE.Group(); scene.add(phone);
const phoneBody = new THREE.Mesh(new RoundedBoxGeometry(1.55, 3.2, 0.15, 6, 0.2), new THREE.MeshPhysicalMaterial({ color: 0x0d0f14, metalness: 0.85, roughness: 0.28, clearcoat: 1, envMapIntensity: 1.3 }));
phone.add(phoneBody);
const scrCan = document.createElement('canvas'); scrCan.width = 560; scrCan.height = 1160; const scr = scrCan.getContext('2d');
const scrTex = new THREE.CanvasTexture(scrCan); scrTex.colorSpace = THREE.SRGBColorSpace; scrTex.anisotropy = 8;
const scrMat = new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false, transparent: true });
const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.43, 2.96), scrMat); screen.position.z = 0.078; phone.add(screen);
// rounded corners mask for screen
{
  const a = document.createElement('canvas'); a.width = 286; a.height = 592; const g = a.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 286, 592); g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(0, 0, 286, 592, 34); g.fill(); scrMat.alphaMap = new THREE.CanvasTexture(a);
}
const phoneSpec = new THREE.Mesh(new THREE.PlaneGeometry(1.43, 2.96), new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.25, envMapIntensity: 1.5, clearcoat: 1 }));
phoneSpec.position.z = 0.08; phone.add(phoneSpec);

// procedural "photos"
function drawPhoto(g, x, y, w, h, k) {
  const pal = [['#0b1e4a', '#3d6fd6', '#ffb36b'], ['#06122b', '#1e4fa8', '#9fd0ff'], ['#140b2e', '#6b3fd6', '#ff8a6b'], ['#04161f', '#16708a', '#d8f6ff'], ['#0c0c18', '#30407a', '#ffd38a'], ['#081a2e', '#2a8bd6', '#ffffff']][k % 6];
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, pal[0]); gr.addColorStop(0.65, pal[1]); gr.addColorStop(1, pal[2]);
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 10); g.clip(); g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = pal[2]; g.globalAlpha = 0.9; g.beginPath(); g.arc(x + w * (0.3 + 0.4 * ((k * 37) % 10) / 10), y + h * 0.62, w * 0.12, 0, 7); g.fill(); g.globalAlpha = 1;
  g.fillStyle = 'rgba(0,0,0,0.75)'; g.beginPath(); g.moveTo(x, y + h);
  for (let i = 0; i <= 8; i++) g.lineTo(x + w * i / 8, y + h * (0.68 + 0.14 * Math.sin(i * 1.7 + k * 2.1)));
  g.lineTo(x + w, y + h); g.fill(); g.restore();
}
function drawScreen(t, nPhotos, prog) {
  const g = scr; g.fillStyle = '#05070c'; g.fillRect(0, 0, 560, 1160);
  g.fillStyle = '#fff'; g.font = '600 26px Mont'; g.fillText('9:41', 46, 58);
  g.fillStyle = '#9fb3d6'; g.font = '500 22px Mono'; g.fillText('●●●  ▮', 420, 58);
  g.fillStyle = '#fff'; g.font = '800 44px Mont'; g.fillText('Galeria', 40, 160);
  // device card
  g.fillStyle = '#0d1424'; g.beginPath(); g.roundRect(32, 196, 496, 150, 22); g.fill();
  g.strokeStyle = 'rgba(80,150,255,0.5)'; g.lineWidth = 2; g.stroke();
  // tiny glasses icon
  g.strokeStyle = '#cfe3ff'; g.lineWidth = 5; g.beginPath(); g.roundRect(62, 244, 46, 34, 10); g.roundRect(118, 244, 46, 34, 10); g.moveTo(108, 252); g.lineTo(118, 252); g.stroke();
  g.fillStyle = '#fff'; g.font = '700 26px Mont'; g.fillText('Óculos conectados', 188, 256);
  const done = prog >= 1;
  g.fillStyle = done ? '#5fd38a' : BLUE_L; g.font = '500 20px Mono'; g.fillText(done ? '✓ Tudo sincronizado' : 'Sincronizando…  ' + Math.round(prog * 100) + '%', 188, 290);
  g.fillStyle = '#1a2440'; g.beginPath(); g.roundRect(62, 312, 436, 8, 4); g.fill();
  g.fillStyle = done ? '#5fd38a' : BLUE; g.beginPath(); g.roundRect(62, 312, Math.max(8, 436 * prog), 8, 4); g.fill();
  g.fillStyle = '#7f8aa3'; g.font = '600 22px Mont'; g.fillText('Recentes', 40, 400);
  const cw = 152, ch = 152, gap = 12, x0 = 40, y0 = 422;
  for (let i = 0; i < 12; i++) {
    const cx = x0 + (i % 3) * (cw + gap), cy = y0 + Math.floor(i / 3) * (ch + gap);
    if (i < nPhotos) {
      const age = nPhotos - i; const s = i === nPhotos - 1 ? clamp(prog * 99 % 1 + 0.6) : 1;
      drawPhoto(g, cx, cy, cw, ch, i);
      if (i % 3 === 1) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.roundRect(cx + 8, cy + ch - 34, 56, 26, 8); g.fill(); g.fillStyle = '#fff'; g.font = '600 16px Mono'; g.fillText('▶ 0:' + (10 + i), cx + 14, cy + ch - 15); }
    } else { g.fillStyle = '#0c1220'; g.beginPath(); g.roundRect(cx, cy, cw, ch, 10); g.fill(); }
  }
  // home bar
  g.fillStyle = '#e8eefc'; g.beginPath(); g.roundRect(200, 1128, 160, 8, 4); g.fill();
  scrTex.needsUpdate = true;
}

// connection tubes
const tubeMat = (off) => new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uA: { value: 0 }, uOff: { value: off }, uHead: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform float uT; uniform float uA; uniform float uOff; uniform float uHead; varying vec2 vUv;
    void main(){ float d=fract(vUv.x*9.0-uT*2.2+uOff); float dash=smoothstep(0.0,0.15,d)*smoothstep(0.6,0.35,d);
      float reveal=smoothstep(uHead,uHead-0.05,vUv.x); vec3 c=mix(vec3(0.1,0.45,1.0),vec3(0.85,0.95,1.0),dash);
      gl_FragColor=vec4(c*(0.3+0.8*dash),uA*reveal*(0.35+0.65*dash)); }`
});
const tubes = [0, 0.33, 0.66].map(o => { const m = new THREE.Mesh(new THREE.BufferGeometry(), tubeMat(o)); scene.add(m); return m; });
const packets = [];
for (let i = 0; i < 9; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xbfe0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); scene.add(sp); packets.push(sp); }

// ---------- POV world (first-person recording simulation) ----------
const world = new THREE.Group(); world.position.set(1000, 0, 0); scene.add(world);
{
  const grid = new THREE.GridHelper(600, 150, 0x2f7bff, 0x123a8a); grid.material.transparent = true; grid.material.opacity = 0.45; grid.material.toneMapped = false; world.add(grid);
  const WR = rng(11);
  const fillM = new THREE.MeshBasicMaterial({ color: 0x020409 });
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? 1 : -1, w = 2 + WR() * 4, h = 3 + WR() * 14, d = 2 + WR() * 5;
    const x = side * (11 + WR() * 30), z = -WR() * 160 + 10;
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, fillM); m.position.set(x, h / 2, z); world.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: WR() < 0.3 ? 0xcfe5ff : 0x3f8cff, transparent: true, opacity: 0.85, toneMapped: false }));
    e.position.copy(m.position); world.add(e);
    // windows
    for (let k = 0; k < 4; k++) { const wm = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, toneMapped: false })); wm.position.set(x - side * (w / 2 + 0.01), 1 + WR() * (h - 2), z + (WR() - 0.5) * d * 0.8); wm.rotation.y = side * Math.PI / 2; world.add(wm); }
  }
  const sunM = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: {},
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec2 vUv; void main(){ vec2 p=vUv-0.5; float r=length(p); if(r>0.5) discard; vec3 c=mix(vec3(0.15,0.45,1.0),vec3(0.95,0.98,1.0),smoothstep(-0.3,0.4,p.y));
      float stripe=step(0.0,p.y) + step(0.5, fract((p.y+0.5)*14.0))*step(p.y,0.0); gl_FragColor=vec4(c*0.9,stripe*smoothstep(0.5,0.47,r)); }`
  });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), sunM); sun.position.set(0, 18, -260); world.add(sun);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x2f6bff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 })); halo.scale.set(320, 220, 1); halo.position.set(0, 20, -270); world.add(halo);
}

// ---------- 2D compositing ----------
const out = document.getElementById('out'); const ctx = out.getContext('2d');
const grains = [];
for (let k = 0; k < 6; k++) {
  const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d'); const id = g.createImageData(540, 960); const r = rng(100 + k);
  for (let i = 0; i < id.data.length; i += 4) { const v = r() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0); grains.push(c);
}
const proj = v => { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H, z: p.z }; };

function title(t, words, tin, tout, y, size, opt = {}) {
  // words: [[text, accent], ...] ; supports '\n' as line break token
  const lines = [[]]; words.forEach(w => w[0] === '\n' ? lines.push([]) : lines[lines.length - 1].push(w));
  { ctx.save(); ctx.font = `${opt.weight || 900} ${size}px Mont`; ctx.letterSpacing = (opt.track || 0) + 'px'; let mw = 0; lines.forEach(ln => { const w = ln.reduce((a, x) => a + ctx.measureText(x[0]).width, 0) + size * 0.28 * (ln.length - 1); mw = Math.max(mw, w); }); ctx.restore(); if (mw > (opt.maxW || 930)) size = size * (opt.maxW || 930) / mw; }
  const lh = size * 1.08; let k = 0;
  const e = expoOut(seg(t, tout, tout + 0.4));
  if (t < tin || e >= 1) return;
  ctx.save(); ctx.textBaseline = 'alphabetic';
  lines.forEach((ln, li) => {
    ctx.font = `${opt.weight || 900} ${size}px Mont`; ctx.letterSpacing = (opt.track || 0) + 'px';
    const ws = ln.map(w => ctx.measureText(w[0]).width), sp = size * 0.28;
    const tot = ws.reduce((a, b) => a + b, 0) + sp * (ln.length - 1);
    let x = W / 2 - tot / 2; const yy = y + li * lh;
    ln.forEach((w, wi) => {
      const ta = tin + k * (opt.stagger || 0.11); k++;
      const a = expoOut(seg(t, ta, ta + 0.5));
      if (a <= 0) { x += ws[wi] + sp; return; }
      const sc = lerp(opt.from || 1.7, 1, a) * (1 + e * 0.15);
      const cx = x + ws[wi] / 2;
      ctx.save(); ctx.globalAlpha = clamp(a * 1.4) * (1 - e);
      ctx.translate(cx, yy - size * 0.35 + (1 - a) * 26 - e * 40); ctx.scale(sc, sc);
      const blur = (1 - a) * 16 + e * 12; if (blur > 0.5) ctx.filter = `blur(${blur.toFixed(1)}px)`;
      ctx.font = `${opt.weight || 900} ${size}px Mont`; ctx.letterSpacing = (opt.track || 0) + e * 20 + 'px'; ctx.textAlign = 'center';
      if (w[1]) { ctx.shadowColor = 'rgba(47,139,255,0.95)'; ctx.shadowBlur = 40; ctx.fillStyle = '#4da3ff'; }
      else { ctx.shadowColor = 'rgba(120,180,255,0.45)'; ctx.shadowBlur = 24; ctx.fillStyle = '#ffffff'; }
      ctx.fillText(w[0], 0, size * 0.35);
      ctx.restore(); x += ws[wi] + sp;
    });
  });
  // underline accent
  if (opt.bar !== false) {
    const b = easeOut(seg(t, tin + 0.25, tin + 0.9)) * (1 - e);
    const by = y + (lines.length - 1) * lh + size * 0.42;
    const g = ctx.createLinearGradient(W / 2 - 160, 0, W / 2 + 160, 0); g.addColorStop(0, 'rgba(47,139,255,0)'); g.addColorStop(0.5, 'rgba(120,190,255,1)'); g.addColorStop(1, 'rgba(47,139,255,0)');
    ctx.fillStyle = g; ctx.globalAlpha = b; ctx.fillRect(W / 2 - 170 * b, by, 340 * b, 4);
  }
  ctx.restore();
}
function chip(t, label, tin, tout, x, y) {
  const a = win(t, tin, tout, 0.35, 0.3); if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.font = '500 26px Mono'; ctx.letterSpacing = '6px';
  const w = ctx.measureText(label).width + 44;
  ctx.strokeStyle = 'rgba(90,170,255,0.7)'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(10,30,70,0.35)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 24, w * easeOut(a), 48, 24); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#bfe0ff'; ctx.textAlign = 'center'; ctx.fillText(label, x + 3, y + 9); ctx.restore();
}
function brackets(cx, cy, w, h, a, col = '#6fb6ff', len = 26) {
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.shadowColor = col; ctx.shadowBlur = 12;
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2; ctx.beginPath();
  [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]].forEach(([x, y, sx, sy]) => { ctx.moveTo(x + sx * len, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * len); });
  ctx.stroke(); ctx.restore();
}
function callout(p, a, label, sub, dx, dy) {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha = a;
  const ex = p.x + dx, ey = p.y + dy, k = easeOut(a);
  ctx.strokeStyle = '#7cc0ff'; ctx.lineWidth = 2.5; ctx.shadowColor = BLUE; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(p.x + dx * 0.08, p.y + dy * 0.08); ctx.lineTo(lerp(p.x, ex, k), lerp(p.y, ey, k)); ctx.lineTo(lerp(p.x, ex, k) + Math.sign(dx) * 140 * k, lerp(p.y, ey, k)); ctx.stroke();
  ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.font = '700 34px Mont'; ctx.textAlign = dx > 0 ? 'left' : 'right';
  const tx = ex + Math.sign(dx) * 10; ctx.globalAlpha = a * seg(a, 0.5, 1);
  ctx.fillText(label, tx, ey - 16); ctx.fillStyle = '#8fbfff'; ctx.font = '500 22px Mono'; ctx.fillText(sub, tx, ey + 26); ctx.restore();
}

// captions (word-timed approximation)
const lines = [
  'Você sabia que esse óculos consegue gravar o que você está vendo?',
  'Com uma câmera integrada, você registra momentos sem precisar tirar o celular do bolso.',
  'E o mais interessante: você consegue ouvir músicas e atender chamadas, sem colocar fones nos ouvidos.',
  'E com comandos de voz, você pode pedir ajuda à inteligência artificial e fazer perguntas sobre o que está vendo.',
  'Tudo isso conectado ao seu smartphone, para configurar os recursos e acessar suas gravações.',
  'Agora me diz: isso é só um acessório... ou uma nova forma de viver a tecnologia?'];
const capWords = [];
lines.forEach((L, i) => {
  const n = narr[i]; const ws = L.split(' '); const wts = ws.map(w => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2.2 + (/[,:.?]$/.test(w) ? 3 : 0));
  const tot = wts.reduce((a, b) => a + b, 0); let acc = n.start;
  const groups = []; let cur = [];
  ws.forEach((w, j) => { const d = wts[j] / tot * n.dur; cur.push({ w, s: acc, e: acc + d }); acc += d; const len = cur.map(c => c.w).join(' ').length; if (len > 15 || /[,:.?]$/.test(w) || cur.length >= 3) { groups.push(cur); cur = []; } });
  if (cur.length) groups.push(cur);
  groups.forEach((g, gi) => capWords.push({ words: g, s: g[0].s, e: gi < groups.length - 1 ? groups[gi + 1][0].s : n.start + n.dur + 0.25 }));
});
function captions(t, y, on = true) {
  if (!on || !window.CAPTIONS) return;
  const g = capWords.find(c => t >= c.s && t < c.e); if (!g) return;
  const a = expoOut(seg(t, g.s, g.s + 0.18));
  ctx.save(); ctx.font = '800 58px Mont'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  const txt = g.words.map(w => w.w.toUpperCase()); const ws = txt.map(w => ctx.measureText(w).width); const sp = 18;
  const tot = ws.reduce((a, b) => a + b, 0) + sp * (txt.length - 1); let x = W / 2 - tot / 2;
  ctx.translate(W / 2, y); ctx.scale(lerp(0.85, 1, a), lerp(0.85, 1, a)); ctx.translate(-W / 2, -y); ctx.globalAlpha = a;
  txt.forEach((w, i) => {
    const act = t >= g.words[i].s && t < g.words[i].e + 0.05;
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round'; ctx.strokeText(w, x, y);
    ctx.fillStyle = act ? '#4da3ff' : '#ffffff'; if (act) { ctx.shadowColor = BLUE; ctx.shadowBlur = 24; }
    ctx.fillText(w, x, y); ctx.shadowBlur = 0; x += ws[i] + sp;
  });
  ctx.restore();
}
function footnote(t, txt, tin, tout) {
  const a = win(t, tin, tout, 0.5, 0.4); if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a * 0.75; ctx.fillStyle = '#9fb0cc'; ctx.font = '500 22px Mont'; ctx.textAlign = 'center'; ctx.fillText(txt, W / 2, 1830); ctx.restore();
}

// ---------- main frame ----------
const CUTS = [4, 11, 18, 26, 31];
const tmp = new V3();
function resetAll() {
  rig.visible = true; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.setScalar(1);
  waves.visible = false; orb.visible = false; cup.visible = false; phone.visible = false; tubes.forEach(m => m.visible = false); packets.forEach(p => p.visible = false);
  world.visible = false; pulseRings.forEach(m => m.material.opacity = 0); floorRing.material.opacity = 0; floorRing2.material.opacity = 0;
  ledMat.emissiveIntensity = 0; ledGlow.material.opacity = 0; camGlow.material.opacity = 0; scene.fog = null;
  dust.visible = true; camera.up.set(0, 1, 0);
}
let pov = false;
window.renderFrame = function (t) {
  resetAll(); pov = false;
  let cp = new V3(0, 0, 10), tg = new V3(0, 0, 0), fov = 38, light = 1, glowBg = 1, roll = 0;
  const bob = Math.sin(t * 1.3) * 0.05;
  const S = t < 4 ? 1 : t < 11 ? 2 : t < 18 ? 3 : t < 26 ? 4 : t < 31 ? 5 : 6;

  if (S === 1) {
    const a = seg(t, 0, 2.4), e = 1 - Math.pow(1 - a, 4);
    rig.rotation.set(0.12 * (1 - e) + 0.06, lerp(1.0, -0.42, e), lerp(-0.15, 0, e)); rig.position.y = bob;
    cp.set(lerp(-0.8, 0.3, e), lerp(1.2, 0.45, e), lerp(22, 10.5, e));
    rig.updateMatrixWorld(true);
    const b = ease(seg(t, 2.4, 3.9)); const m = wpos(camModule);
    tg.lerp(m, b); cp.lerp(m.clone().add(new V3(0.9, 0.25, 3.2)), b); fov = lerp(38, 30, b);
    light = easeOut(seg(t, 0.05, 0.7)); glowBg = light;
    camGlow.material.opacity = 0.6 * seg(t, 2.8, 3.3);
    floorRing.position.set(0, -1.1, -1.2); floorRing.material.opacity = 0.35 * seg(t, 0.4, 1.2);
    floorRing.scale.setScalar(lerp(0.4, 1, expoOut(seg(t, 0.15, 1.5))));
  } else if (S === 2) {
    rig.position.y = bob;
    if (t < 8.3) {
      const o = ease(seg(t, 4, 7.1)); const th = -0.35 + o * Math.PI * 2; const r = 13.2 - 1.5 * Math.sin(o * Math.PI);
      const c0 = new V3(0, 0, -0.9); cp.set(c0.x + Math.sin(th) * r, 0.9 + 1.2 * Math.sin(o * Math.PI), c0.z + Math.cos(th) * r); tg.copy(c0);
      rig.updateMatrixWorld(true);
      const b = ease(seg(t, 7.0, 8.2)); const m = wpos(camModule);
      tg.lerp(m, b); cp.lerp(m.clone().add(new V3(0.35, 0.1, 1.25)), b); fov = lerp(38, 24, b);
      camGlow.material.opacity = 0.9 * seg(t, 7.6, 8.1);
      floorRing.position.set(0, -1.1, -0.9); floorRing.material.opacity = 0.3 * (1 - b); floorRing2.position.copy(floorRing.position); floorRing2.rotation.z = t * 0.4; floorRing2.material.opacity = 0.25 * (1 - b);
      for (let i = 0; i < 3; i++) { const p = ((t - 7.8) * 1.2 + i / 3) % 1; const m2 = pulseRings[i]; if (t > 7.8) { m2.position.copy(m).add(new V3(0, 0, 0.02)); m2.quaternion.copy(camera.quaternion); m2.scale.setScalar(0.03 + p * 0.16); m2.material.opacity = (1 - p) * 0.7; } }
    } else {
      pov = true; rig.visible = false; dust.visible = false; world.visible = true;
      scene.fog = new THREE.FogExp2(0x02060f, 0.012);
      const k = seg(t, 8.3, 11.2);
      const z = lerp(8, -16, k);
      cp.set(1000 + Math.sin(t * 2.2) * 0.12, 1.7 + Math.abs(Math.sin(t * 4.4)) * 0.06, z);
      tg.set(1000 + lerp(-2, 2.5, ease(k)), 2.6 + Math.sin(t * 1.5) * 0.2, z - 20); fov = 58; roll = Math.sin(t * 2.2) * 0.012;
      glowBg = 0.4;
    }
  } else if (S === 3) {
    const k = ease(seg(t, 11, 18));
    rig.rotation.set(0.12, lerp(0.95, 1.3, k), lerp(0.16, 0.08, k)); rig.position.set(0, bob - 0.1, 0);
    cp.set(lerp(-1.6, -1.0, k), lerp(1.6, 1.0, k), lerp(14.6, 13.4, k)); tg.set(-1.25, -0.45, -1.0); fov = 38;
    rig.updateMatrixWorld(true);
    waves.visible = true;
    const near = temples[-1].spk; const sp = wpos(near);
    const wa = win(t, 11.5, 17.9, 0.6, 0.5);
    waves.position.copy(sp); waves.quaternion.copy(camera.quaternion);
    // align after camera update: done below via flag
    waves.userData.on = true;
    waveArcs.forEach((m, i) => { const p = ((t - 11.5) * 0.75 + i / waveArcs.length) % 1; const pp = p < 0 ? p + 1 : p; m.scale.setScalar(0.15 + pp * 2.6); m.material.opacity = wa * Math.pow(1 - pp, 1.6) * 0.95; });
    for (let i = 0; i < SPN; i++) { const b = spBase[i]; const p = ((t - 11.5) * 0.35 * b[2] + b[1]) % 1; const pp = p < 0 ? p + 1 : p; const r = 0.1 + pp * 2.8; spPos.set([Math.cos(b[0]) * r + Math.sin(t * 3 + b[3] * 9) * 0.03, Math.sin(b[0]) * r, 0], i * 3); }
    spGeo.attributes.position.needsUpdate = true; spMat.opacity = wa * 0.8;
    spkGlow.material.opacity = wa * (0.5 + 0.3 * Math.sin(t * 8)); spkGlow.scale.setScalar(0.9);
  } else if (S === 4) {
    const k = ease(seg(t, 18, 26));
    rig.position.set(0, -1.8 + bob, 0.6); rig.rotation.set(lerp(0.2, 0.14, k), lerp(-0.3, 0.2, k), 0); rig.scale.setScalar(0.72);
    cp.set(lerp(0.3, -0.2, k), lerp(-0.3, -0.1, k), lerp(11.6, 10.9, k)); tg.set(0, 0.5, -1); fov = 38;
    orb.visible = true; orb.position.set(lerp(0, -0.55, ease(seg(t, 20.6, 21.8))), 1.75, -2.6);
    const oa = expoOut(seg(t, 18.15, 18.9)) * (1 - seg(t, 25.6, 26));
    const v = amp(t);
    orbCoreMat.uniforms.uT.value = t; orbCoreMat.uniforms.uA.value = oa; orbCoreMat.uniforms.uP.value = v;
    orbCore.scale.setScalar((0.6 + 0.4 * backOut(seg(t, 18.15, 18.8))) * (1 + v * 0.12));
    orbRings.forEach((m, i) => { m.rotation.set(t * (0.5 + i * 0.3) + i, t * (0.7 - i * 0.2), i * 1.1); m.material.opacity = oa * 0.85; });
    ofMat.opacity = oa * 0.5; orbShell.rotation.y = t * 0.25; orbShell.scale.setScalar(1 + v * 0.08);
    orbGlow.material.opacity = oa * (0.35 + v * 0.5);
    cup.visible = true; cup.position.set(1.05, 0.45, -0.6); cup.rotation.set(0.25, t * 0.6, 0); cup.scale.setScalar(0.55);
    const ca = expoOut(seg(t, 21.0, 21.7)) * (1 - seg(t, 25.5, 26));
    setCupOpacity(ca, t);
    const sk = seg(t, 21.4, 22.6); scanPlane.material.opacity = sk > 0 && sk < 1 ? 0.9 : 0; scanPlane.position.set(0, lerp(0.6, -0.6, sk), 0); scanPlane.quaternion.copy(cup.quaternion).invert();
    for (let i = 0; i < 3; i++) { const p = ((t - 18.15) * 0.9 + i / 3) % 1; const m2 = pulseRings[i]; if (t > 18.15) { m2.position.copy(orb.position); m2.scale.setScalar(0.9 + p * 1.6); m2.material.opacity = oa * (1 - p) * 0.5 * (0.4 + v); m2.userData.face = true; } }
    glowBg = 1.1; fill.userData.off = true;
  } else if (S === 5) {
    const k = ease(seg(t, 26, 31));
    const ga = expoOut(seg(t, 26, 26.9));
    rig.position.set(0, -2.55 + bob, 0.4); rig.rotation.set(0.14, lerp(-0.45, -0.2, k), 0); rig.scale.setScalar(0.85);
    phone.visible = true;
    const pa = backOut(seg(t, 26.05, 26.8));
    phone.position.set(0.1, lerp(-0.8, 0.95, pa) + Math.sin(t * 1.2 + 1) * 0.04, -1.0); phone.rotation.set(-0.08, lerp(0.6, -0.18, ease(seg(t, 26, 27.2))) + 0.04 * Math.sin(t), 0.04); phone.scale.setScalar(lerp(0.6, 1, pa));
    cp.set(lerp(0.5, -0.2, k), 0.0, lerp(14.6, 13.8, k)); tg.set(0, -0.05, -1); fov = 38;
    rig.updateMatrixWorld(true); phone.updateMatrixWorld(true);
    // connection curves from the frame's hinge to the phone
    const A = wpos(camModule).add(new V3(0, 0.1, 0)), B = phone.localToWorld(new V3(0, -1.75, 0.05));
    const head = seg(t, 26.6, 27.6);
    tubes.forEach((m, i) => {
      const off = (i - 1) * 0.35; const c1 = new V3(lerp(A.x, B.x, 0.2) + 1.3 + off, lerp(A.y, B.y, 0.35), A.z + 0.6), c2 = new V3(B.x + 0.9 - off, lerp(A.y, B.y, 0.75), B.z + 0.5);
      const curve = new THREE.CubicBezierCurve3(A.clone().add(new V3(off * 0.1, 0, 0)), c1, c2, B.clone().add(new V3(off * 0.25, 0, 0)));
      m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(curve, 80, i === 1 ? 0.018 : 0.009, 6, false); m.visible = true;
      m.material.uniforms.uT.value = t; m.material.uniforms.uA.value = (i === 1 ? 1 : 0.55) * (1 - seg(t, 30.6, 31)); m.material.uniforms.uHead.value = head * 1.1;
      if (i === 1) m.userData.curve = curve;
    });
    let n = 0;
    packets.forEach((p, i) => {
      const s0 = 27.3 + i * 0.32, q = seg(t, s0, s0 + 0.75); if (q >= 1) n++;
      if (q > 0 && q < 1) { p.visible = true; p.position.copy(tubes[1].userData.curve.getPoint(ease(q))); p.scale.setScalar(0.35); p.material.opacity = 0.95; }
    });
    drawScreen(t, 3 + n, clamp(n / packets.length));
    for (let i = 0; i < 3; i++) { const p = ((t - 26.5) * 1.1 + i / 3) % 1; const m2 = pulseRings[i]; if (t > 26.5) { m2.position.copy(A); m2.scale.setScalar(0.1 + p * 0.9); m2.material.opacity = (1 - p) * 0.7 * (1 - seg(t, 30.5, 31)); m2.userData.face = true; } }
    phone.userData.A = A; phone.userData.B = B;
  } else {
    const k = seg(t, 31, 36);
    rig.rotation.set(0.1, lerp(-0.55, 0.5, ease(k)), 0); rig.position.set(0, bob - 0.15, 0);
    cp.set(0, lerp(0.6, 0.35, k), lerp(12.5, 10.8, ease(k))); tg.set(0, -0.15, -0.9); fov = 38;
    setSweep(lerp(-10, 10, ease(seg(t, 31.3, 34.2))));
    glowBg = lerp(1, 0.15, seg(t, 32, 34));
    light = 1 - seg(t, 35.0, 36);
    floorRing.position.set(0, -1.2, -0.9); floorRing.material.opacity = 0.3 * win(t, 31, 35.5, 0.6, 0.8); floorRing2.position.copy(floorRing.position); floorRing2.rotation.z = -t * 0.3; floorRing2.material.opacity = 0.2 * win(t, 31, 35.5, 0.6, 0.8);
  }
  if (S !== 6 && lastSweep !== -99) { setSweep(-9); lastSweep = -99; }

  // lights
  key.intensity = baseI.key * light; rimB.intensity = baseI.rimB * light; rimW.intensity = baseI.rimW * light; fill.intensity = fill.userData.off ? 0 : baseI.fill * light; fill.userData.off = false;
  renderer.toneMappingExposure = 0.95 * (0.2 + 0.8 * light);
  scene.environmentIntensity = light;

  camera.fov = fov; camera.position.copy(cp); camera.lookAt(tg);
  if (roll) camera.rotateZ(roll);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  if (waves.visible) waves.quaternion.copy(camera.quaternion);
  pulseRings.forEach(m => { if (m.userData.face || S === 2) m.quaternion.copy(camera.quaternion); m.userData.face = false; });
  updDust(t, 0.55 * light);

  composer.render();

  // ---------- 2D overlay ----------
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const glCan = renderer.domElement;
  // transition zoom blur + flash
  let tk = 0; for (const c of CUTS) { const d = Math.abs(t - c); if (d < 0.28) tk = Math.max(tk, 1 - d / 0.28); }
  ctx.drawImage(glCan, 0, 0);
  if (tk > 0) {
    for (let i = 1; i <= 5; i++) { const s = 1 + 0.035 * i * tk; ctx.globalAlpha = 0.22 * tk; ctx.drawImage(glCan, W / 2 - W * s / 2, H / 2 - H * s / 2, W * s, H * s); }
    ctx.globalAlpha = 1;
  }
  // background blue glow (screen)
  if (!pov) {
    ctx.globalCompositeOperation = 'screen';
    const gg = ctx.createRadialGradient(W / 2, H * 0.47, 50, W / 2, H * 0.47, 1100);
    gg.addColorStop(0, `rgba(25,80,190,${0.28 * glowBg})`); gg.addColorStop(0.5, `rgba(10,35,100,${0.12 * glowBg})`); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
  }

  // ---- scene HUD & typography ----
  if (S === 1) {
    rig.updateMatrixWorld(true);
    const p = proj(wpos(camModule)); const ba = win(t, 2.9, 4.0, 0.25, 0.2);
    if (ba > 0) { const s = lerp(220, 120, expoOut(seg(t, 2.9, 3.4))); brackets(p.x, p.y, s, s, ba); }
    title(t, [['ISSO', 0], ['NÃO', 1], ['É', 0], ['\n'], ['SÓ', 0], ['UM', 0], ['ÓCULOS!', 1]], 0.18, 3.55, 360, 118, { stagger: 0.13 });
  }
  if (S === 2 && !pov) {
    chip(t, '01 · CÂMERA', 4.25, 8.1, W / 2, 250);
    title(t, [['FOTOS', 0], ['+', 1], ['VÍDEOS', 0]], 4.45, 7.9, 400, 120, { stagger: 0.16 });
    rig.updateMatrixWorld(true);
    callout(proj(wpos(camModule)), win(t, 7.7, 8.4, 0.35, 0.1), 'Câmera integrada', 'FOTO · VÍDEO', -170, -260);
  }
  if (S === 2 && pov) {
    const a = seg(t, 8.3, 8.6);
    // viewfinder
    ctx.save(); ctx.globalAlpha = a;
    brackets(W / 2, H / 2, W - 120, H - 420, 1, '#ffffff', 60);
    ctx.font = '500 30px Mono'; ctx.fillStyle = '#fff'; ctx.letterSpacing = '3px';
    const rec = t > 9.65; const blink = Math.floor(t * 2.5) % 2 === 0;
    if (rec) { ctx.fillStyle = blink ? '#ff3b3b' : 'rgba(255,59,59,0.35)'; ctx.beginPath(); ctx.arc(110, 268, 12, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText('REC', 134, 279); const s = Math.max(0, t - 9.65); ctx.fillText('00:0' + Math.floor(s) + ':' + String(Math.floor((s % 1) * 30)).padStart(2, '0'), 760, 279); }
    else { ctx.fillText('FOTO', 100, 279); }
    ctx.font = '500 24px Mono'; ctx.fillStyle = 'rgba(200,225,255,0.85)'; ctx.fillText('VISÃO EM PRIMEIRA PESSOA', 100, 1680);
    // center reticle
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W / 2 - 30, H / 2); ctx.lineTo(W / 2 + 30, H / 2); ctx.moveTo(W / 2, H / 2 - 30); ctx.lineTo(W / 2, H / 2 + 30); ctx.stroke();
    ctx.restore();
    // shutter flash + thumbnail at 8.95
    const f = seg(t, 8.95, 9.35); if (f > 0 && f < 1) { ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - f)})`; ctx.fillRect(0, 0, W, H); }
    const th = seg(t, 9.0, 9.6); if (t > 9.0) {
      const e = ease(th); const x = lerp(60, 70, e), y = lerp(60, 1450, e), w = lerp(W - 120, 180, e), h = w * 16 / 9 * (1 - e) + 240 * e;
      ctx.save(); ctx.globalAlpha = 1 - seg(t, 10.6, 11); ctx.drawImage(glCan, x, y, w, Math.min(h, H)); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, Math.min(h, H)); ctx.restore();
    }
    chip(t, 'FOTO  ✓', 9.3, 9.85, W / 2, 1460);
    chip(t, '● GRAVANDO', 9.9, 11.0, W / 2, 1460 + 0);
  }
  if (S === 3) {
    chip(t, '02 · ÁUDIO', 11.25, 17.8, W / 2, 250);
    title(t, [['ÁUDIO', 0], ['\n'], ['SEM', 0], ['FONES', 1]], 11.45, 17.6, 400, 124, { stagger: 0.15 });
    // music & call cards
    const ic = (label, sub, tin, y, kind) => {
      const a = win(t, tin, 17.7, 0.45, 0.3); if (a <= 0) return; const x = W / 2 + (1 - expoOut(a)) * 80 - 250;
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(12,28,64,0.55)'; ctx.strokeStyle = 'rgba(110,180,255,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x, y, 500, 104, 52); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2f8bff'; ctx.beginPath(); ctx.arc(x + 52, y + 52, 34, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
      if (kind === 0) { ctx.beginPath(); ctx.arc(x + 44, y + 66, 9, 0, 7); ctx.fill(); ctx.fillRect(x + 50, y + 32, 5, 34); ctx.fillRect(x + 50, y + 32, 18, 6); }
      else { ctx.beginPath(); ctx.arc(x + 52, y + 52, 14, Math.PI * 0.6, Math.PI * 1.4, true); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 52, y + 52, 22, -0.5, 0.5); ctx.stroke(); }
      ctx.font = '700 34px Mont'; ctx.fillText(label, x + 106, y + 48); ctx.fillStyle = '#9fc4ff'; ctx.font = '500 22px Mono'; ctx.fillText(sub, x + 106, y + 80);
      // eq bars
      for (let i = 0; i < 6; i++) { const hh = 8 + 26 * Math.abs(Math.sin(t * (5 + i * 1.7) + i)); ctx.fillStyle = '#4da3ff'; ctx.fillRect(x + 400 + i * 12, y + 52 - hh / 2, 6, hh); }
      ctx.restore();
    };
    ic('Músicas', 'som direcionado ao ouvido', 13.6, 1180, 0);
    ic('Chamadas', 'microfones + alto-falantes', 14.6, 1310, 1);
  }
  if (S === 4) {
    chip(t, '03 · META AI', 18.2, 25.8, W / 2, 250);
    title(t, [['“EI,', 0], ['META!”', 1]], 18.3, 20.7, 400, 130, { stagger: 0.18 });
    // voice waveform ring around orb
    const op = proj(orb.position); const oa = win(t, 18.3, 25.8, 0.4, 0.3);
    ctx.save(); ctx.globalAlpha = oa; ctx.strokeStyle = '#6fb6ff'; ctx.shadowColor = BLUE; ctx.shadowBlur = 14; ctx.lineWidth = 4; ctx.lineCap = 'round';
    const N = 64, R0 = 205;
    for (let i = 0; i < N; i++) { const an = i / N * Math.PI * 2; const v = amp(t - (i % 8) * 0.01) * (0.55 + 0.45 * Math.sin(i * 1.7 + t * 6)); const L = 6 + v * 60; ctx.beginPath(); ctx.moveTo(op.x + Math.cos(an) * R0, op.y + Math.sin(an) * R0); ctx.lineTo(op.x + Math.cos(an) * (R0 + L), op.y + Math.sin(an) * (R0 + L)); ctx.stroke(); }
    ctx.restore();
    // object recognition
    const cpz = proj(cup.position); const ra = win(t, 21.5, 25.7, 0.3, 0.3);
    if (ra > 0) {
      const s = lerp(330, 230, expoOut(seg(t, 21.5, 22.1)));
      brackets(cpz.x, cpz.y + 5, s, s * 1.05, ra);
      const la = seg(t, 22.4, 22.8);
      ctx.save(); ctx.globalAlpha = ra * la; ctx.fillStyle = 'rgba(47,139,255,0.92)'; ctx.beginPath(); ctx.roundRect(cpz.x - 150, cpz.y - s * 0.52 - 64, 300, 50, 12); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 26px Mont'; ctx.textAlign = 'center'; ctx.fillText('XÍCARA DE CAFÉ', cpz.x, cpz.y - s * 0.52 - 30); ctx.restore();
    }
    // chat bubbles
    const bub = (txt, tin, y, right, typing) => {
      const a = win(t, tin, 25.8, 0.35, 0.3); if (a <= 0) return;
      ctx.save(); ctx.globalAlpha = a; ctx.font = '600 32px Mont'; const w = ctx.measureText(txt).width + 60;
      const x = right ? W - 80 - w : 80; const yy = y + (1 - expoOut(a)) * 30;
      ctx.fillStyle = right ? 'rgba(255,255,255,0.95)' : 'rgba(30,110,255,0.9)'; ctx.beginPath(); ctx.roundRect(x, yy, w, 74, 30); ctx.fill();
      ctx.fillStyle = right ? '#06122b' : '#fff';
      let shown = txt; if (typing) { const n = Math.floor(seg(t, tin + 0.15, tin + 0.9) * txt.length); shown = txt.slice(0, n); }
      ctx.fillText(shown, x + 30, yy + 48); ctx.restore();
    };
    bub('O que estou vendo?', 22.0, 1150, true, false);
    bub('Uma xícara de café.', 23.1, 1246, false, true);
    footnote(t, 'Recursos de IA variam conforme modelo, idioma e região.', 21.5, 25.8);
  }
  if (S === 5) {
    chip(t, '04 · APP NO CELULAR', 26.25, 30.8, W / 2, 150);
    title(t, [['TUDO', 0], ['CONECTADO', 1]], 26.4, 30.6, 270, 104, { stagger: 0.16 });
    const A = proj(phone.userData.A), B = proj(phone.userData.B);
    const ia = win(t, 26.7, 30.7, 0.3, 0.3);
    if (ia > 0) {
      ctx.save(); ctx.globalAlpha = ia; ctx.strokeStyle = '#8fc6ff'; ctx.lineWidth = 4; ctx.shadowColor = BLUE; ctx.shadowBlur = 12;
      const bx = A.x + 120, by = A.y - 30; // bluetooth glyph
      ctx.beginPath(); ctx.moveTo(bx - 14, by - 14); ctx.lineTo(bx + 14, by + 14); ctx.lineTo(bx, by + 28); ctx.lineTo(bx, by - 28); ctx.lineTo(bx + 14, by - 14); ctx.lineTo(bx - 14, by + 14); ctx.stroke();
      ctx.restore();
    }
  }
  if (S === 6) {
    title(t, [['O', 0], ['FUTURO', 0], ['ESTÁ', 0], ['\n'], ['NOS', 0], ['SEUS', 0], ['OLHOS?', 1]], 31.45, 99, 370, 112, { stagger: 0.13 });
    footnote(t, 'Recursos podem variar conforme modelo, idioma e região.', 32.5, 36);
  }
  captions(t, S === 5 ? 1730 : S === 4 ? 1740 : 1560, !(S === 2 && pov));

  // flash on cuts / intro
  let fl = Math.max(0, 1 - Math.abs(t - 0.12) / 0.25) * 0.5;
  for (const c of CUTS) { const d = t - c; if (d > -0.06 && d < 0.22) fl = Math.max(fl, (d < 0 ? 1 + d / 0.06 : 1 - d / 0.22) * 0.38); }
  if (fl > 0) { ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(150,200,255,${fl})`; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
  if (tk > 0) { // light streak
    ctx.save(); ctx.globalCompositeOperation = 'screen'; const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(47,139,255,0)'); g.addColorStop(0.5, `rgba(200,230,255,${0.9 * tk})`); g.addColorStop(1, 'rgba(47,139,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, H / 2 - 3 - 40 * tk, W, 6 + 80 * tk * tk); ctx.restore();
  }
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  // grain
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.07; ctx.drawImage(grains[Math.floor(t * FPS) % grains.length], 0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  // intro from black + final fade
  const fb = Math.max(1 - seg(t, 0, 0.1), seg(t, 35.2, 36));
  if (fb > 0) { ctx.fillStyle = `rgba(0,0,0,${fb})`; ctx.fillRect(0, 0, W, H); }
  return out.toDataURL('image/jpeg', 0.93);
};
await document.fonts.load('900 100px Mont'); await document.fonts.load('800 50px Mont'); await document.fonts.load('700 50px Mont'); await document.fonts.load('500 20px Mont'); await document.fonts.load('600 20px Mont'); await document.fonts.load('500 20px Mono');
window.CAPTIONS = true;
window.READY = true;
