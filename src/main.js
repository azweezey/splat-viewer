// Quest Lab · Splat Viewer
// Gaussian splat viewer (Spark + three.js) with Quest 3 passthrough MR, VR, and desktop/phone orbit.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';

const SAMPLE_URL = './sample-coupe.splat';
const SUPPORTED_EXT = ['spz', 'splat', 'ply', 'ksplat', 'sog', 'zip'];

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const setStatus = (t) => { statusEl.textContent = t; };

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true }); // Spark: keep antialias off
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x14111c, 1);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const VR_BG = new THREE.Color(0x14111c);
scene.background = VR_BG;

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.02, 200);
camera.position.set(3.6, 1.7, 4.2);

// Spark draws all splats; keep it in the scene once.
const spark = new SparkRenderer({ renderer, maxStdDev: Math.sqrt(5) });
scene.add(spark);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.7, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxDistance = 40;
controls.minDistance = 0.3;
controls.update();

// ---------- stage: floor marker + placement rig ----------
// rig = floor height (y), turntable = user rotation, flip = 180° about X for scans stored upside-down,
// fit = auto centering/scale of the loaded splat.
const stage = new THREE.Group();
scene.add(stage);

const grid = new THREE.GridHelper(10, 20, 0xffb15a, 0x5a5266);
grid.material.transparent = true;
grid.material.opacity = 0.55;
stage.add(grid);

// 1 m reference square so real-world scale is easy to judge
const meter = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.5, 0.003, -0.5), new THREE.Vector3(0.5, 0.003, -0.5),
    new THREE.Vector3(0.5, 0.003, 0.5), new THREE.Vector3(-0.5, 0.003, 0.5),
  ]),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
);
stage.add(meter);

const rig = new THREE.Group();
stage.add(rig);
const turntable = new THREE.Group();
rig.add(turntable);
const flip = new THREE.Group();
turntable.add(flip);
const fit = new THREE.Group();
flip.add(fit);

// controllers: simple rays so you can see where you're pointing in XR
const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -3)]);
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  c.add(new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xffb15a, transparent: true, opacity: 0.7 })));
  scene.add(c);
}

// ---------- state ----------
const state = {
  splat: null,
  name: '',
  count: 0,
  rawSize: new THREE.Vector3(),
  autoScale: 1,
  scaleMul: 1,
  rotDeg: 0,
  floor: 0,
  flipped: false,
  sessionMode: null,
  loads: 0,
};
flip.rotation.x = Math.PI;

function applyPlacement() {
  rig.scale.setScalar(state.autoScale * state.scaleMul);
  rig.position.y = state.floor;
  turntable.rotation.y = THREE.MathUtils.degToRad(state.rotDeg);
  flip.rotation.x = state.flipped ? Math.PI : 0;
  $('out-scale').textContent = (state.autoScale * state.scaleMul).toFixed(2) + '×';
  $('out-rot').textContent = Math.round(state.rotDeg) + '°';
  $('out-floor').textContent = state.floor.toFixed(2) + ' m';
  $('btn-flip').textContent = 'flip upside-down fix: ' + (state.flipped ? 'on' : 'off');
  $('btn-flip').setAttribute('aria-pressed', String(state.flipped));
  updateInfo();
}

function displayedSize() {
  const s = state.rawSize.clone().multiplyScalar(state.autoScale * state.scaleMul);
  // flip swaps nothing in size; raw size is in splat-local axes
  return state.flipped ? new THREE.Vector3(s.x, s.y, s.z) : s;
}

function updateInfo() {
  if (!state.splat) { $('info').textContent = ''; return; }
  const s = displayedSize();
  $('info').textContent =
    state.name + ' · ' + state.count.toLocaleString() + ' splats\n' +
    'size now: ' + s.x.toFixed(2) + ' × ' + s.z.toFixed(2) + ' m footprint, ' + s.y.toFixed(2) + ' m tall\n' +
    'orange grid = 0.5 m squares · white square = 1 m';
}

// Center the splat on the origin (x/z) and sit its bottom on the floor.
function frameSplat(mesh) {
  mesh.updateMatrixWorld(true);
  const box = mesh.getBoundingBox(true);
  if (!isFinite(box.min.x) || box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  state.rawSize.copy(size);
  // With the flip (180° about X) y -> -y and z -> -z.
  const f = state.flipped ? -1 : 1;
  fit.position.set(-center.x, -f * (state.flipped ? box.max.y : box.min.y), -f * center.z);
  // Scans come in arbitrary units. If it's wildly off from real-world size, fit the longest side to 4.5 m.
  const longest = Math.max(size.x, size.y, size.z);
  state.autoScale = longest > 15 || longest < 0.3 ? 4.5 / longest : 1;
}

// ---------- loading ----------
async function showSplat(mesh, name) {
  await mesh.initialized;
  if (state.splat) {
    fit.remove(state.splat);
    state.splat.dispose?.();
  }
  fit.add(mesh);
  state.splat = mesh;
  state.name = name;
  state.count = mesh.packedSplats?.numSplats ?? mesh.splats?.getNumSplats?.() ?? 0;
  state.scaleMul = 1;
  $('scale').value = '0';
  frameSplat(mesh);
  state.loads++;
  applyPlacement();
  setStatus(name + ' loaded');
}

async function loadUrl(url, name) {
  setStatus('loading ' + name + '…');
  try {
    await showSplat(new SplatMesh({ url }), name);
  } catch (e) {
    console.error(e);
    setStatus('could not load ' + name + ': ' + (e?.message || e));
  }
}

async function loadFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!SUPPORTED_EXT.includes(ext)) {
    setStatus('unsupported file .' + ext + ' — use .spz, .splat, .ply or .ksplat');
    return;
  }
  setStatus('loading ' + file.name + '…');
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await showSplat(new SplatMesh({ fileBytes: bytes, fileName: file.name }), file.name);
  } catch (e) {
    console.error(e);
    setStatus('could not load ' + file.name + ': ' + (e?.message || e));
  }
}

// ---------- UI ----------
$('file').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) loadFile(f);
  e.target.value = '';
});
$('btn-sample').addEventListener('click', () => loadUrl(SAMPLE_URL, 'sample coupe'));

window.addEventListener('dragover', (e) => { e.preventDefault(); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f) loadFile(f);
});

// scale slider is logarithmic: -2..2 => 0.01×..100×
$('scale').addEventListener('input', (e) => {
  state.scaleMul = Math.pow(10, parseFloat(e.target.value));
  applyPlacement();
});
for (const b of document.querySelectorAll('[data-scale]')) {
  b.addEventListener('click', () => {
    state.scaleMul = parseFloat(b.dataset.scale) / state.autoScale;
    $('scale').value = String(THREE.MathUtils.clamp(Math.log10(state.scaleMul), -2, 2));
    applyPlacement();
  });
}
$('btn-fit').addEventListener('click', () => {
  const longest = Math.max(state.rawSize.x, state.rawSize.y, state.rawSize.z) || 1;
  state.scaleMul = 4.5 / longest / state.autoScale;
  $('scale').value = String(THREE.MathUtils.clamp(Math.log10(state.scaleMul), -2, 2));
  applyPlacement();
});
$('rot').addEventListener('input', (e) => { state.rotDeg = parseFloat(e.target.value); applyPlacement(); });
$('floor').addEventListener('input', (e) => { state.floor = parseFloat(e.target.value); applyPlacement(); });
$('btn-flip').addEventListener('click', () => {
  state.flipped = !state.flipped;
  if (state.splat) frameSplat(state.splat);
  applyPlacement();
});
$('btn-reset').addEventListener('click', () => {
  state.scaleMul = 1; state.rotDeg = 0; state.floor = 0;
  $('scale').value = '0'; $('rot').value = '0'; $('floor').value = '0';
  stage.position.set(0, 0, 0);
  applyPlacement();
});
$('panel-toggle').addEventListener('click', () => {
  const p = $('panel');
  p.classList.toggle('collapsed');
  const open = !p.classList.contains('collapsed');
  $('panel-toggle').setAttribute('aria-expanded', String(open));
  $('panel-toggle').textContent = open ? 'controls ▾' : 'controls ▸';
});
if (window.matchMedia('(max-width: 720px)').matches) {
  $('panel').classList.add('collapsed');
  $('panel-toggle').textContent = 'controls ▸';
  $('panel-toggle').setAttribute('aria-expanded', 'false');
}

// ---------- WebXR ----------
const btnAR = $('btn-ar');
const btnVR = $('btn-vr');

async function supported(mode) {
  if (!navigator.xr) return false;
  try { return await navigator.xr.isSessionSupported(mode); } catch { return false; }
}

async function enterXR(mode) {
  try {
    const session = await navigator.xr.requestSession(mode, {
      optionalFeatures: ['local-floor', 'hand-tracking'],
    });
    state.sessionMode = mode;
    await renderer.xr.setSession(session);
  } catch (e) {
    setStatus('could not start ' + mode + ': ' + (e?.message || e));
  }
}
btnAR.addEventListener('click', () => enterXR('immersive-ar'));
btnVR.addEventListener('click', () => enterXR('immersive-vr'));

async function setupXRButtons() {
  if (!navigator.xr) {
    btnAR.textContent = 'mixed reality · quest';
    btnVR.textContent = 'vr · quest';
    return;
  }
  const [ar, vr] = await Promise.all([supported('immersive-ar'), supported('immersive-vr')]);
  btnAR.disabled = !ar;
  btnVR.disabled = !vr;
  if (!ar) btnAR.textContent = 'mixed reality · quest only';
  if (!vr) btnVR.textContent = 'vr · quest only';
}
setupXRButtons();

renderer.xr.addEventListener('sessionstart', () => {
  const ar = state.sessionMode === 'immersive-ar';
  document.body.classList.add('in-xr');
  controls.enabled = false;
  // passthrough needs a transparent clear; VR gets the dark room
  scene.background = ar ? null : VR_BG;
  renderer.setClearColor(ar ? 0x000000 : VR_BG, ar ? 0 : 1);
  // put the stage 2.5 m in front of where you stand, on the floor
  stage.position.set(0, 0, -2.5);
});
renderer.xr.addEventListener('sessionend', () => {
  state.sessionMode = null;
  document.body.classList.remove('in-xr');
  controls.enabled = true;
  scene.background = VR_BG;
  renderer.setClearColor(VR_BG, 1);
  stage.position.set(0, 0, 0);
});

// XR controller sticks: right stick X = rotate, right stick Y = floor height,
// left stick Y = scale, either squeeze = reset placement. Comfort: nothing moves the camera.
const prevSqueeze = [false, false];
function updateXRInput(dt) {
  const session = renderer.xr.getSession();
  if (!session) return;
  let changed = false;
  for (const src of session.inputSources) {
    const axes = src.gamepad?.axes;
    if (axes && axes.length >= 4) {
      const x = Math.abs(axes[2]) > 0.15 ? axes[2] : 0;
      const y = Math.abs(axes[3]) > 0.15 ? axes[3] : 0;
      if (src.handedness === 'right') {
        if (x) { state.rotDeg = ((state.rotDeg + x * 60 * dt + 540) % 360) - 180; changed = true; }
        if (y) { state.floor = THREE.MathUtils.clamp(state.floor - y * 0.6 * dt, -2, 2); changed = true; }
      } else if (src.handedness === 'left' && y) {
        state.scaleMul = THREE.MathUtils.clamp(state.scaleMul * Math.exp(-y * 0.8 * dt), 0.01, 100);
        changed = true;
      }
    }
    const idx = src.handedness === 'left' ? 0 : 1;
    const squeeze = Boolean(src.gamepad?.buttons?.[1]?.pressed);
    if (squeeze && !prevSqueeze[idx]) { $('btn-reset').click(); }
    prevSqueeze[idx] = squeeze;
  }
  if (changed) {
    $('rot').value = String(Math.round(state.rotDeg));
    $('floor').value = String(state.floor);
    $('scale').value = String(THREE.MathUtils.clamp(Math.log10(state.scaleMul), -2, 2));
    applyPlacement();
  }
}

// ---------- resize / loop ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  frameCameraForAspect();
});

// portrait phones: dolly the orbit camera back so the whole sample fits
const desktopCam = camera.position.clone();
function frameCameraForAspect() {
  if (renderer.xr.isPresenting) return;
  const k = camera.aspect < 0.8 ? 1.7 : 1;
  const offset = desktopCam.clone().sub(controls.target).multiplyScalar(k);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}
frameCameraForAspect();

let last = performance.now();
let frames = 0;
renderer.setAnimationLoop((time) => {
  const dt = Math.min(0.1, (time - last) / 1000);
  last = time;
  if (renderer.xr.isPresenting) updateXRInput(dt);
  else controls.update();
  renderer.render(scene, camera);
  frames++;
});

// Debug/verification hook (read-only snapshot + a couple of actions for tests).
window.__SPLAT__ = {
  state: () => ({
    name: state.name,
    count: state.count,
    loads: state.loads,
    frames,
    scale: state.autoScale * state.scaleMul,
    rotDeg: state.rotDeg,
    floor: state.floor,
    flipped: state.flipped,
    presenting: renderer.xr.isPresenting,
    sessionMode: state.sessionMode,
    size: displayedSize().toArray(),
    xrEnabled: renderer.xr.enabled,
    hasXR: Boolean(navigator.xr),
  }),
  loadFile,
  renderer,
};

loadUrl(SAMPLE_URL, 'sample coupe');
