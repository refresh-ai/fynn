/* =========================================================
   LIGHTSYNCEVENT — Three.js scene
   A "liquid glass" tetrahedron in dark space.
   Light sources live INSIDE the body and shine outward
   through the translucent shell; iridescent surface still
   catches outside reflections.
   Animation is frame-rate independent — works on mid phones.
   ========================================================= */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- Quality gate (mobile / weak GPUs render at lower cost) ----------
const ua = navigator.userAgent;
const isMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
const cores = navigator.hardwareConcurrency || 4;
const isLowPower = isMobile || cores <= 4;

const canvas = document.getElementById('webgl');
const dpr = Math.min(window.devicePixelRatio || 1, isLowPower ? 1.25 : 1.75);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isLowPower,    // antialias is the single biggest mobile cost
  alpha: true,
  powerPreference: 'high-performance',
  stencil: false,
  depth: true,
});
renderer.setPixelRatio(dpr);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Cheaper transmission render target if the build supports it
if ('transmissionResolutionScale' in renderer) {
  renderer.transmissionResolutionScale = isLowPower ? 0.5 : 0.75;
}

const scene = new THREE.Scene();
scene.background = null;
scene.fog = new THREE.FogExp2(0x05050a, 0.035);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 0, 14);

// ---------- Environment map: a few coloured glowing spheres so the
// iridescent surface has rich colour to reflect, beyond neutral. -----
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envScene = new RoomEnvironment(renderer);
[0x6ad8ff, 0xff4ed8, 0xffd76a, 0x78ffa8, 0xff7050, 0x9070ff].forEach((c, i, arr) => {
  const a = (i / arr.length) * Math.PI * 2;
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(2, 10, 8),
    new THREE.MeshBasicMaterial({ color: c })
  );
  m.position.set(Math.cos(a) * 10, Math.sin(a * 1.4) * 4, Math.sin(a) * 10);
  envScene.add(m);
});
const envTex = pmrem.fromScene(envScene, 0.04).texture;
scene.environment = envTex;

// ---------- Exterior orbiting lights (for outside reflections) ----------
const exteriorLights = [0x6ad8ff, 0xff4ed8].map((c) => {
  const l = new THREE.PointLight(c, 10, 24, 2);
  scene.add(l);
  return l;
});

scene.add(new THREE.AmbientLight(0x1c1c25, 0.25));
const fill = new THREE.DirectionalLight(0xffffff, 0.12);
fill.position.set(4, 6, 8);
scene.add(fill);

// =========================================================
// THE TETRAHEDRON  +  INNER LIGHTS (group, rotates together)
// =========================================================

const tetraGroup = new THREE.Group();
tetraGroup.position.set(0.4, 0, 0);
scene.add(tetraGroup);

const TETRA_RADIUS = 4.2;

// Liquid Glass material — iridescent + clearcoated + translucent.
// Inner light sources shine through because transmission renders the
// scene behind the glass (the inner orbs are children, not the mesh
// itself, so they appear refracted through the surface).
const liquidGlass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  metalness: 0.2,
  roughness: 0.1,
  transmission: 0.78,
  thickness: 0.9,
  ior: 1.45,
  clearcoat: 0.65,
  clearcoatRoughness: 0.06,
  iridescence: isLowPower ? 0.6 : 0.9,
  iridescenceIOR: 1.35,
  iridescenceThicknessRange: [200, 1100],
  envMapIntensity: 1.1,
  attenuationColor: new THREE.Color(0xd0eaff),
  attenuationDistance: 5,
  side: THREE.DoubleSide,
});

const tetraGeom = new THREE.TetrahedronGeometry(TETRA_RADIUS, 0);
const tetra = new THREE.Mesh(tetraGeom, liquidGlass);
tetra.renderOrder = 2; // render after inner orbs so transmission sees them
tetraGroup.add(tetra);

// Edge wireframe — keeps the silhouette readable in the dark
const edges = new THREE.LineSegments(
  new THREE.EdgesGeometry(tetraGeom),
  new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
edges.renderOrder = 3;
tetra.add(edges);

// =========================================================
// INNER LIGHTS — colored point lights + visible glowing orbs
// inside the tetra, shining through the glass.
// =========================================================

const INNER_ORBS = [
  { color: 0x6ad8ff, base: new THREE.Vector3( 1.1,  0.4,  0.3), phase: 0.0 },
  { color: 0xff4ed8, base: new THREE.Vector3(-0.9,  0.3,  0.6), phase: 1.7 },
  { color: 0xffd76a, base: new THREE.Vector3( 0.2, -1.1, -0.4), phase: 3.1 },
  { color: 0x78ffa8, base: new THREE.Vector3(-0.4,  1.0,  0.7), phase: 4.6 },
];

// A soft round sprite texture for the orbs (glowing dot)
function makeOrbTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.00, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  g.addColorStop(1.00, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const orbTex = makeOrbTexture();

const innerLights = [];

INNER_ORBS.forEach((cfg) => {
  // Point light at the orb position — illuminates the inner facets
  // of the glass and contributes refraction colour
  const light = new THREE.PointLight(cfg.color, 6, 9, 2);
  light.position.copy(cfg.base);
  tetraGroup.add(light);

  // Visible bright core (a small sphere — refracts through the glass)
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshBasicMaterial({ color: cfg.color })
  );
  core.position.copy(cfg.base);
  core.renderOrder = 1;
  tetraGroup.add(core);

  // Soft halo around the core so it reads as a glow through the glass
  const haloMat = new THREE.SpriteMaterial({
    map: orbTex,
    color: new THREE.Color(cfg.color),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.9,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(1.6, 1.6, 1);
  halo.position.copy(cfg.base);
  halo.renderOrder = 1;
  tetraGroup.add(halo);

  innerLights.push({ light, core, halo, base: cfg.base.clone(), phase: cfg.phase });
});

// =========================================================
// Starfield (sparse — count scales to device)
// =========================================================
const STAR_COUNT = isLowPower ? 220 : 450;
const starGeom = new THREE.BufferGeometry();
const sPos = new Float32Array(STAR_COUNT * 3);
const sCol = new Float32Array(STAR_COUNT * 3);
const palette = [new THREE.Color(0xffffff), new THREE.Color(0x6ad8ff), new THREE.Color(0xff4ed8)];
for (let i = 0; i < STAR_COUNT; i++) {
  sPos[i*3+0] = THREE.MathUtils.randFloatSpread(90);
  sPos[i*3+1] = THREE.MathUtils.randFloatSpread(70);
  sPos[i*3+2] = THREE.MathUtils.randFloat(-55, -10);
  const c = palette[Math.floor(Math.random() * palette.length)];
  sCol[i*3+0] = c.r; sCol[i*3+1] = c.g; sCol[i*3+2] = c.b;
}
starGeom.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
starGeom.setAttribute('color',    new THREE.BufferAttribute(sCol, 3));
const stars = new THREE.Points(starGeom, new THREE.PointsMaterial({
  size: 0.05, vertexColors: true,
  transparent: true, opacity: 0.6,
  depthWrite: false, blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
}));
scene.add(stars);

// =========================================================
// Postprocessing — bloom: subtle on the body, brighter on the cores
// =========================================================
const composer = new EffectComposer(renderer);
composer.setPixelRatio(dpr);
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  isLowPower ? 0.45 : 0.6,
  0.75,
  0.55
);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// =========================================================
// Inputs — mouse + scroll, read inside RAF for smoothness
// =========================================================
const targetMouse = new THREE.Vector2(0, 0);
const mouse = new THREE.Vector2(0, 0);
window.addEventListener('pointermove', (e) => {
  targetMouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  targetMouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
}, { passive: true });
window.addEventListener('deviceorientation', (e) => {
  if (e.gamma == null || e.beta == null) return;
  targetMouse.x = THREE.MathUtils.clamp(e.gamma / 45, -1, 1);
  targetMouse.y = THREE.MathUtils.clamp(-e.beta / 45, -1, 1);
}, { passive: true });

// We poll scrollY inside the RAF instead of reacting to scroll events.
// Mobile scroll events arrive in bursts (during momentum scrolling) and
// often skip frames — polling once per render frame eliminates that.
let scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
let smoothedScroll = 0;

function recalcScrollMax() {
  scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}
window.addEventListener('resize', recalcScrollMax);
// Recalc when content height changes (lazy-loaded images, etc.)
if ('ResizeObserver' in window) {
  new ResizeObserver(recalcScrollMax).observe(document.documentElement);
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  recalcScrollMax();
}
window.addEventListener('resize', onResize);

// =========================================================
// Animate — all interpolation is frame-rate independent.
// =========================================================
const clock = new THREE.Clock();
let visible = true;
document.addEventListener('visibilitychange', () => {
  visible = document.visibilityState === 'visible';
  if (visible) clock.start(); // reset delta so we don't lurch on tab-return
});

// dampingRate ≈ 1/halflife. Higher = snappier; lower = more lag.
// Lenis already smooths window.scrollY upstream, so we can run a high
// damp rate here without re-introducing jitter — eliminates double-lag.
const SCROLL_DAMP = 18;
const MOUSE_DAMP  = 10;
const CAM_DAMP    = 6;

function animate() {
  requestAnimationFrame(animate);
  if (!visible) return;

  // dt clamped so a stalled tab doesn't make us jump
  const dt = Math.min(clock.getDelta(), 1 / 30);
  const t  = clock.getElapsedTime();

  // ---- Frame-rate independent smoothing factors ----
  // k = 1 - exp(-rate * dt) gives identical perceived smoothing
  // regardless of FPS. (Equivalent to exponential damping.)
  const kScroll = 1 - Math.exp(-SCROLL_DAMP * dt);
  const kMouse  = 1 - Math.exp(-MOUSE_DAMP  * dt);
  const kCam    = 1 - Math.exp(-CAM_DAMP    * dt);

  // Read scroll once per frame (no event listener)
  const sProgress = Math.min(window.scrollY / scrollMax, 1);
  smoothedScroll += (sProgress - smoothedScroll) * kScroll;
  const sp = smoothedScroll;

  mouse.x += (targetMouse.x - mouse.x) * kMouse;
  mouse.y += (targetMouse.y - mouse.y) * kMouse;

  // ---- Exterior orbiting lights ----
  exteriorLights.forEach((l, i) => {
    const a = t * (0.28 + i * 0.07) + (i / exteriorLights.length) * Math.PI * 2;
    const radius = 9 + Math.sin(t * 0.4 + i) * 1.5;
    l.position.x = Math.cos(a) * radius;
    l.position.y = Math.sin(a * 1.2) * 3.5;
    l.position.z = Math.sin(a) * 3.5 - 1.5;
    l.intensity = 9 + Math.sin(t * 1.4 + i) * 2.5;
  });

  // ---- Inner lights & glowing cores — drift gently inside the body ----
  innerLights.forEach((il) => {
    const wob = 0.55;
    const sx = Math.sin(t * 0.55 + il.phase) * wob;
    const sy = Math.cos(t * 0.45 + il.phase) * wob;
    const sz = Math.sin(t * 0.65 + il.phase * 1.3) * wob;
    il.light.position.x = il.base.x + sx;
    il.light.position.y = il.base.y + sy;
    il.light.position.z = il.base.z + sz;
    il.core.position.copy(il.light.position);
    il.halo.position.copy(il.light.position);
    // Subtle breathing
    const pulse = 0.85 + 0.15 * Math.sin(t * 1.2 + il.phase);
    il.light.intensity = 6 * pulse;
    il.halo.material.opacity = 0.7 * pulse;
  });

  // ---- Tetra rotation: scroll drives all three axes differently ----
  // Multiplying by smoothedScroll gives buttery scroll-driven motion.
  tetraGroup.rotation.y = t * 0.06 + sp * Math.PI * 2.4;
  tetraGroup.rotation.x = t * 0.03 + Math.pow(sp, 1.4) * -Math.PI * 1.6;
  tetraGroup.rotation.z = t * 0.015 + Math.sin(sp * Math.PI * 1.5) * 1.3;

  // ---- Subtle star parallax ----
  stars.rotation.y += (mouse.x * 0.03 - stars.rotation.y) * kMouse;
  stars.rotation.x += (-mouse.y * 0.03 - stars.rotation.x) * kMouse;

  // ---- Camera (smoothed parallax + slight dolly on scroll) ----
  camera.position.x += (mouse.x * 0.9 - camera.position.x) * kCam;
  camera.position.y += (mouse.y * 0.6 - camera.position.y) * kCam;
  const targetZ = 14 - sp * 3.5;
  camera.position.z += (targetZ - camera.position.z) * kCam;
  camera.lookAt(0, sp * -0.8, 0);

  composer.render();
}

animate();

window.dispatchEvent(new CustomEvent('webgl-ready'));
