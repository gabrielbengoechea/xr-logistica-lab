// Autoelevador Academy · motor del simulador (XR Logística Lab)
// Conducción de un autoelevador eléctrico en un centro de distribución, en la computadora, el celular o el Meta Quest.
// Física simple de vehículo con dirección trasera, masa de la carga, mástil de dos etapas con carro y desplazador lateral,
// pallets que se toman con las horquillas y se apoyan en el piso o en la estantería, y conos de slalom.
// La lógica de módulos, escenarios, seguridad y evaluación vive en src/ (academia.js la conecta con este motor).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { iniciarAcademia } from './src/academia.js';
import { crearAmbiente, calidadAutomatica } from './src/ambiente.js';
import { crearLucesEquipo } from './src/equipo.js';
import { EQUIPO } from './src/contenido.js';

/* =====================================================================
   Constantes (metros, segundos). Marco three.js: Y arriba; el autoelevador mira hacia +Z de su raíz.
   ===================================================================== */
const DEBUG = new URLSearchParams(location.search).has('debug');
const L = 1.45;                     // distancia entre ejes
const V_MAX = 3.0, V_MAX_R = 2.0;   // m/s (≈ 11 km/h adelante, 7 km/h atrás)
const ACCEL = 1.5, BRAKE = 4.5, ROLL = 0.5;
const WHEEL_TURNS = 4 * Math.PI;    // ± giro del volante (rad) a tope: 4 vueltas de tope a tope, como un contrapesado real
const WHEEL_RATE = 6.5;             // rad/s del volante con teclado, mando o stick (≈ 1 vuelta por segundo)
const STEER_RATE = 1.1;             // rad/s máximos de las ruedas traseras: la dirección hidráulica no es instantánea
const STEER_ASSIST = 0.35;          // con teclado o stick, a velocidad máxima el tope se reduce un 35 % (ayuda, no límite físico)
const LEVER_MAX = 0.35;             // recorrido de cada palanca hidráulica (rad) desde el centro
const LEVER_DEAD = 0.15;            // zona muerta de las palancas (fracción del recorrido)
const STEER_MAX = 1.30;             // ± giro de las ruedas traseras (rad, ≈ 75°)
const LIFT_SPEED = 0.42, LOWER_SPEED = 0.50;
const CARR_MAX = 1.55, INNER_MAX = 1.85;  // elevación libre del carro + carrera del mástil interior
const TILT_FWD = THREE.MathUtils.degToRad(5), TILT_BACK = THREE.MathUtils.degToRad(-8), TILT_SPEED = THREE.MathUtils.degToRad(4);
const SIDE_MAX = 0.10, SIDE_SPEED = 0.10;
const M_EQUIPO = EQUIPO.masaEquipoKg;
// Pala de la horquilla en el marco local de cada Fork_* (three): talón, punta, tope y piso de la pala
const BLADE = { heelZ: 0.08, tipZ: 1.23, top: -0.565, bottom: -0.605, halfW: 0.05 };
// Pallet EUR en su marco local (three): ancho X 0,80, largo Z 1,20; huecos entre tacos
const PAL = { hw: 0.40, hl: 0.60, deck: 0.10, top: 0.144, laneMin: 0.0725, laneMax: 0.30 };
// Estantería (desde el script de Blender): 4 módulos, puntales cada 2,79 m, niveles 1,50 y 3,00 m, fondo z = -8,45
const RACK = { z: -8.45, depth: 1.10, bays: [-4.185, -1.395, 1.395, 4.185], bay: 2.70, posts: [-5.58, -2.79, 0, 2.79, 5.58],
  levels: [1.512, 3.012], beamH: 0.12, top: 3.95 };
const ROOM = { hx: 14, hz: 10 };
// Zonas del piso (marco three): senda peatonal verde junto a la pared oeste y pasillo frente a la estantería
const SENDA = { x0: -ROOM.hx, x1: -ROOM.hx + 1.5, z0: -ROOM.hz, z1: ROOM.hz };
const PASILLO = { x0: -5.9, x1: 5.9, z0: -7.9, z1: -4.6 };
const EYE = new THREE.Vector3(0, 1.80, -0.98);   // ojos del conductor sentado (local de la raíz)
// Cuerpo del autoelevador (local de la raíz) para choques: chasis + mástil + techo
const BODY = { x0: -0.62, x1: 0.62, z0: -2.06, z1: 0.62, y1: 2.30 };

/* ---------- eventos del motor (los escucha academia.js) ---------- */
const oyentes = new Map();
const on = (ev, fn) => { if (!oyentes.has(ev)) oyentes.set(ev, []); oyentes.get(ev).push(fn); };
const emit = (ev, d) => { for (const fn of oyentes.get(ev) || []) fn(d); };

/* =====================================================================
   Render, escena y luz
   ===================================================================== */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe5ec);
// luces base: src/ambiente.js las ajusta (sombras, color, intensidad) y captura el entorno reflejado del propio depósito
const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f96, 1.15);
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(-6, 12, 4);
scene.add(hemi, sun);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 120);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.maxPolarAngle = 1.45;
orbit.minDistance = 2.5;
orbit.maxDistance = 18;

/* =====================================================================
   Carga de los modelos
   ===================================================================== */
const loader = new GLTFLoader();
const [gEnv, gFk] = await Promise.all([loader.loadAsync('modelo/Deposito_web.glb'), loader.loadAsync('modelo/Autoelevador_web.glb')]);
scene.add(gEnv.scene);
const fk = gFk.scene.getObjectByName('Forklift_Root');
scene.add(fk);
document.getElementById('loading').style.opacity = 0;

const N = (name) => fk.getObjectByName(name);
const parts = {
  outer: N('Mast_Outer_Stage'), inner: N('Mast_Inner_Stage'), carriage: N('Fork_Carriage'),
  forkL: N('Fork_Left'), forkR: N('Fork_Right'), wheel: N('Steering_Wheel'), knob: N('Spinner_Knob'),
  levLift: N('Lever_Lift'), levTilt: N('Lever_Tilt'), levSide: N('Lever_Sideshift'), accel: N('Pedal_Accel'), brake: N('Pedal_Brake'),
  shuttle: N('Shuttle_Switch'), key: N('Key_Ignition'), estop: N('Emergency_Stop'),
  knL: N('Steer_Knuckle_Left'), knR: N('Steer_Knuckle_Right'),
  wFL: N('Wheel_Front_Left'), wFR: N('Wheel_Front_Right'), wRL: N('Wheel_Rear_Left'), wRR: N('Wheel_Rear_Right'),
  mirrors: [N('Mirror_Left'), N('Mirror_Right'), N('Mirror_Center')], chassis: N('Chassis'),
};
// Pose de reposo de cada pieza (para aplicar los movimientos como desplazamientos relativos)
const rest = new Map();
for (const o of Object.values(parts).flat()) if (o) rest.set(o, { p: o.position.clone(), q: o.quaternion.clone() });
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion();
function rotLocal(o, axis, ang) { const r = rest.get(o); o.quaternion.copy(r.q).multiply(_q.setFromAxisAngle(AX[axis], ang)); }
function moveLocal(o, dx, dy, dz) { const r = rest.get(o); o.position.set(r.p.x + dx, r.p.y + dy, r.p.z + dz); }

/* ---------- objetos de juego del depósito ---------- */
const E = (name) => gEnv.scene.getObjectByName(name);
const world = { pallets: [], cones: [], zones: {}, slots: [], conesOn: true };
gEnv.scene.traverse((o) => {
  const u = o.userData || {};
  if (u.pallet) world.pallets.push({ node: o, carga: u.carga || null, desc: u.descripcion || 'Pallet vacío', kg: u.masa_kg || 25 });
  if (u.cono) world.cones.push({ node: o, home: o.position.clone(), down: false, t: 0, dir: new THREE.Vector3() });
  if (u.zona) world.zones[u.zona] = o;
  if (u.ranura) world.slots.push({ node: o, nivel: u.nivel, name: o.name });
});
gEnv.scene.updateMatrixWorld(true);
for (const p of world.pallets) {
  // altura de la carga (para choques y apilado): caja que envuelve pallet + carga en su marco local
  const box = new THREE.Box3().setFromObject(p.node);
  p.height = box.max.y - box.min.y;
  p.node.userData.home = p.node.matrixWorld.clone();
  p.orig = { kg: p.kg, desc: p.desc };
}
const spawn = E('Spawn_Forklift');
const palletByName = (n) => world.pallets.find((p) => p.node.name === n) || null;

/* ---------- espejos: reflejo real según la posición del ojo ----------
   Cada espejo se dibuja desde el ojo reflejado en su plano, con un frustum fuera de eje que pasa justo por el borde del espejo,
   y la imagen se pega con sus propias UV. Así el reflejo cambia al mover la cabeza, como en un espejo de verdad.
   Los convexos se simulan acercando el punto de vista al espejo: se ve más campo, más chico. */
function crearEspejo(m, w, h, convexo = 0) {
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 0 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.texture.wrapS = THREE.RepeatWrapping;
  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = false;
  m.material = new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false });
  // ejes U y V de la textura en el marco local del espejo (tangente y bitangente del primer triángulo)
  const g = m.geometry, P = g.attributes.position, U = g.attributes.uv;
  const idx = g.index ? [g.index.getX(0), g.index.getX(1), g.index.getX(2)] : [0, 1, 2];
  const p = idx.map((i) => new THREE.Vector3().fromBufferAttribute(P, i)), uv = idx.map((i) => new THREE.Vector2().fromBufferAttribute(U, i));
  const e1 = p[1].clone().sub(p[0]), e2 = p[2].clone().sub(p[0]);
  const du1 = uv[1].x - uv[0].x, dv1 = uv[1].y - uv[0].y, du2 = uv[2].x - uv[0].x, dv2 = uv[2].y - uv[0].y;
  const r = 1 / (du1 * dv2 - du2 * dv1);
  const T = e1.clone().multiplyScalar(dv2).sub(e2.clone().multiplyScalar(dv1)).multiplyScalar(r).normalize();
  const B = e2.clone().multiplyScalar(du1).sub(e1.clone().multiplyScalar(du2)).multiplyScalar(r).normalize();
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  let t0 = Infinity, t1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let i = 0; i < P.count; i++) {
    const q = new THREE.Vector3().fromBufferAttribute(P, i).sub(c);
    t0 = Math.min(t0, q.dot(T)); t1 = Math.max(t1, q.dot(T)); b0 = Math.min(b0, q.dot(B)); b1 = Math.max(b1, q.dot(B));
  }
  return { m, rt, cam, T, B, c, t0, t1, b0, b1, convexo };
}
const _mC = new THREE.Vector3(), _mT = new THREE.Vector3(), _mB = new THREE.Vector3(), _mN = new THREE.Vector3(), _mE = new THREE.Vector3();
const _mX = new THREE.Vector3(), _mY = new THREE.Vector3(), _mZ = new THREE.Vector3(), _mQ = new THREE.Vector3();
/** Prepara la cámara virtual del espejo para un ojo en `eye` (mundo). Devuelve false si el espejo no se ve desde ahí. */
function apuntarEspejo(e, eye) {
  const mw = e.m.matrixWorld;
  _mC.copy(e.c).applyMatrix4(mw);
  _mT.copy(e.T).transformDirection(mw); _mB.copy(e.B).transformDirection(mw);
  _mN.crossVectors(_mT, _mB).normalize();
  const d0 = _mQ.copy(eye).sub(_mC).dot(_mN);
  if (d0 < 0) _mN.negate();
  const d = Math.abs(d0);
  if (d < 0.02 || eye.distanceTo(_mC) > 12) return false;
  _mE.copy(eye).addScaledVector(_mN, -2 * d);                       // ojo reflejado detrás del espejo
  if (e.convexo) _mE.sub(_mC).multiplyScalar(1 - e.convexo).add(_mC);
  _mZ.copy(_mN).negate();                                            // la cámara mira hacia +N (hacia el lado del ojo)
  _mY.copy(_mB).addScaledVector(_mZ, -_mB.dot(_mZ)).normalize();
  _mX.crossVectors(_mY, _mZ);
  e.cam.matrixWorld.makeBasis(_mX, _mY, _mZ).setPosition(_mE);
  e.cam.matrixWorldInverse.copy(e.cam.matrixWorld).invert();
  const near = _mQ.copy(_mC).sub(_mE).dot(_mN);
  let l = Infinity, rr = -Infinity, bo = Infinity, to = -Infinity;
  for (const tt of [e.t0, e.t1]) for (const bb of [e.b0, e.b1]) {
    _mQ.copy(_mC).addScaledVector(_mT, tt).addScaledVector(_mB, bb).sub(_mE);
    const x = _mQ.dot(_mX), y = _mQ.dot(_mY);
    l = Math.min(l, x); rr = Math.max(rr, x); bo = Math.min(bo, y); to = Math.max(to, y);
  }
  e.cam.projectionMatrix.makePerspective(l, rr, to, bo, near, 45);
  e.cam.projectionMatrixInverse.copy(e.cam.projectionMatrix).invert();
  // si la derecha de la cámara va contra el eje U de la textura, se invierte la imagen
  const flip = _mX.dot(_mT) < 0;
  e.rt.texture.repeat.x = flip ? -1 : 1; e.rt.texture.offset.x = flip ? 1 : 0;
  return true;
}
/** Orienta un espejo para que, desde el ojo del conductor sentado, refleje un punto de atrás (marco de la raíz).
 *  La normal del espejo queda en la bisectriz entre la dirección al ojo y la dirección al punto. */
function orientarEspejo(m, objetivo) {
  fk.updateMatrixWorld(true);
  const c = m.getWorldPosition(new THREE.Vector3());
  const ojo = fk.localToWorld(EYE.clone()), meta = fk.localToWorld(new THREE.Vector3(...objetivo));
  const n0 = new THREE.Vector3(0, 0, 1);
  m.geometry.computeVertexNormals();
  n0.fromBufferAttribute(m.geometry.attributes.normal, 0).transformDirection(m.matrixWorld);
  if (n0.dot(ojo.clone().sub(c)) < 0) n0.negate();
  const n1 = ojo.clone().sub(c).normalize().add(meta.sub(c).normalize()).normalize();
  const qw = new THREE.Quaternion().setFromUnitVectors(n0, n1);
  const qp = m.parent.getWorldQuaternion(new THREE.Quaternion());
  m.quaternion.premultiply(qp.clone().invert().multiply(qw).multiply(qp));
  m.updateMatrixWorld(true);
}
// laterales: atrás y hacia afuera, a la altura de una carga; central (convexo): atrás por el medio
orientarEspejo(parts.mirrors[0], [1.5, 1.0, -7]);
orientarEspejo(parts.mirrors[1], [-1.5, 1.0, -7]);
orientarEspejo(parts.mirrors[2], [0, 1.2, -8]);
// laterales levemente convexos (más campo, como los de un autoelevador); el central, bien convexo
const espejos = [crearEspejo(parts.mirrors[0], 256, 176, 0.3), crearEspejo(parts.mirrors[1], 256, 176, 0.3), crearEspejo(parts.mirrors[2], 384, 128, 0.55)];

/* ---------- pantalla del tablero y visera con la tarea ---------- */
function canvasPanel(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { c, g: c.getContext('2d'), t };
}
const dash = canvasPanel(512, 224);
const screenMesh = (() => { let m = null; parts.chassis.traverse((o) => { if (o.isMesh) { const arr = Array.isArray(o.material) ? o.material : [o.material]; arr.forEach((mt, k) => { if (mt.name === 'M_Dash_Screen') { m = { mesh: o, k }; } }); } }); return m; })();
if (screenMesh) {
  const mat = new THREE.MeshBasicMaterial({ map: dash.t, toneMapped: false });
  if (Array.isArray(screenMesh.mesh.material)) screenMesh.mesh.material[screenMesh.k] = mat; else screenMesh.mesh.material = mat;
}
const visor = canvasPanel(1024, 220);
const visorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.133), new THREE.MeshBasicMaterial({ map: visor.t, transparent: true, toneMapped: false }));
visorMesh.position.set(0, 2.0, 0.06);
visorMesh.rotation.set(0.25, Math.PI, 0);   // mira al conductor (hacia -Z de la raíz) y un poco hacia abajo
visorMesh.visible = false;
fk.add(visorMesh);
// pantalla de marcha bien visible: en el parante derecho del techo, mirando al conductor
// (la pantalla original del tablero queda detrás del aro y el centro del volante)
const marcha = canvasPanel(256, 128);
const marchaMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.075), new THREE.MeshBasicMaterial({ map: marcha.t, toneMapped: false }));
marchaMesh.name = 'Academia_PantallaMarcha';
marchaMesh.position.set(-0.40, 1.47, -0.10);
fk.add(marchaMesh);
fk.updateMatrixWorld(true);
marchaMesh.lookAt(fk.localToWorld(EYE.clone()));

/* ---------- marcadores de objetivo ---------- */
function marker(color) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  ring.rotation.x = Math.PI / 2;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 20), new THREE.MeshBasicMaterial({ color }));
  arrow.rotation.x = Math.PI;
  arrow.position.y = 1.9;
  g.add(ring, arrow);
  g.userData.arrow = arrow;
  g.visible = false;
  scene.add(g);
  return g;
}
const markPick = marker(0x0a84ff), markDrop = marker(0x34c759);
function animateMarkers(t) {
  for (const m of [markPick, markDrop]) {
    m.userData.arrow.position.y = 1.9 + Math.sin(t * 3) * 0.12;
    m.children[0].material.opacity = 0.55 + 0.3 * Math.sin(t * 4);
  }
}

/* ---------- sombra difusa bajo el autoelevador ---------- */
(() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, -0.75); fk.add(m);
})();

/* =====================================================================
   Estado del vehículo
   ===================================================================== */
const S = {
  pos: new THREE.Vector3(), yaw: 0, v: 0, wheel: 0, steer: 0,
  carr: 0, inner: 0, tilt: 0, side: 0,
  shuttle: 'N', key: false, estop: false, battery: 100,
  accel: 0, brake: 0, leverAng: { lift: 0, tilt: 0, side: 0 }, leverHeld: { lift: false, tilt: false, side: false }, shuttleAng: 0,
  carried: null, hits: 0, spin: 0,
  aLong: 0, aLat: 0, liftIn: 0, odo: 0, horn: -1e9,
};
const ctl = { pausado: false, bloqueado: false, camLibre: false };
function resetVehicle() {
  spawn.getWorldPosition(S.pos);
  const q = new THREE.Quaternion(); spawn.getWorldQuaternion(q);
  S.yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  Object.assign(S, { v: 0, wheel: 0, steer: 0, carr: 0, inner: 0, tilt: 0, side: 0, shuttle: 'N', key: false, estop: false, aLong: 0, aLat: 0, odo: 0, shuttleAng: 0 });
  if (S.carried) dropPallet(true);
  applyPose();
}

/* ---------- geometría auxiliar (choques en planta + altura) ---------- */
// OBB en planta: centro (x,z), semiejes (hx,hz), ángulo yaw (rotación sobre Y) y rango de altura
function obb(cx, cz, hx, hz, yaw, y0, y1, tipo) { return { cx, cz, hx, hz, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1, tipo }; }
function obbAxes(o) { return [[o.c, -o.s], [o.s, o.c]]; }   // ejes X y Z locales en el plano XZ del mundo
function overlap(a, b) {
  if (a.y1 <= b.y0 || b.y1 <= a.y0) return false;
  const dx = b.cx - a.cx, dz = b.cz - a.cz;
  for (const [ax, az] of [...obbAxes(a), ...obbAxes(b)]) {
    const proj = (o) => { const [ux, uz] = obbAxes(o)[0], [vx, vz] = obbAxes(o)[1]; return o.hx * Math.abs(ux * ax + uz * az) + o.hz * Math.abs(vx * ax + vz * az); };
    if (Math.abs(dx * ax + dz * az) > proj(a) + proj(b)) return false;
  }
  return true;
}
// Distancia aproximada (en planta) de un punto al borde de una OBB; 0 si está adentro
function distToObb(o, x, z) {
  const dx = x - o.cx, dz = z - o.cz;
  const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  const ex = Math.max(0, Math.abs(lx) - o.hx), ez = Math.max(0, Math.abs(lz) - o.hz);
  return Math.hypot(ex, ez);
}
// obstáculos fijos: paredes (como franjas), puntales y largueros de la estantería
const STATIC = [];
STATIC.push(obb(0, -ROOM.hz - 0.5, ROOM.hx + 1, 0.5, 0, -1, 9, 'pared'), obb(0, ROOM.hz + 0.5, ROOM.hx + 1, 0.5, 0, -1, 9, 'pared'),
  obb(-ROOM.hx - 0.5, 0, 0.5, ROOM.hz + 1, 0, -1, 9, 'pared'), obb(ROOM.hx + 0.5, 0, 0.5, ROOM.hz + 1, 0, -1, 9, 'pared'));
for (const x of RACK.posts) STATIC.push(obb(x, RACK.z, 0.06, RACK.depth / 2 + 0.04, 0, 0, RACK.top, 'estanteria'));
for (const xc of RACK.bays) for (const lv of RACK.levels) {
  for (const dz of [-RACK.depth / 2, RACK.depth / 2]) STATIC.push(obb(xc, RACK.z + dz, RACK.bay / 2, 0.03, 0, lv - 0.012 - RACK.beamH, lv - 0.012, 'estanteria'));
}
// columnas de la nave (warehouse.py: x = ±13,8; y = -5 y 3 de Blender → z = 5 y -3)
for (const x of [-ROOM.hx + 0.2, ROOM.hx - 0.2]) for (const z of [5, -3]) STATIC.push(obb(x, z, 0.15, 0.15, 0, 0, 8, 'columna'));

/* ---------- pose del vehículo en la escena ---------- */
function applyPose() {
  fk.position.copy(S.pos);
  fk.rotation.set(0, S.yaw, 0);
  rotLocal(parts.outer, 'x', S.tilt);
  moveLocal(parts.inner, 0, S.inner, 0);
  moveLocal(parts.carriage, S.side, S.carr, 0);
  rotLocal(parts.wheel, 'y', S.wheel);
  rotLocal(parts.knob, 'y', -S.wheel);
  rotLocal(parts.knL, 'y', -S.steer); rotLocal(parts.knR, 'y', -S.steer);
  for (const w of [parts.wFL, parts.wFR]) rotLocal(w, 'x', S.spin / 0.28);
  for (const w of [parts.wRL, parts.wRR]) rotLocal(w, 'x', S.spin / 0.23);
  rotLocal(parts.levLift, 'x', S.leverAng.lift);
  rotLocal(parts.levTilt, 'x', S.leverAng.tilt);
  rotLocal(parts.levSide, 'x', S.leverAng.side);
  rotLocal(parts.accel, 'x', S.accel * 0.25);
  rotLocal(parts.brake, 'x', S.brake * 0.25);
  rotLocal(parts.shuttle, 'x', S.shuttleAng);
  rotLocal(parts.key, 'y', S.key ? 1.1 : 0);
  moveLocal(parts.estop, 0, S.estop ? -0.012 : 0, 0);
  fk.updateMatrixWorld(true);
}

// Cajas de choque del autoelevador en una pose dada (cuerpo, horquillas y la carga que lleva)
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function forkWorld(fork) {
  // centro, semiejes y altura de la pala en el mundo
  _v.set(0, (BLADE.top + BLADE.bottom) / 2, (BLADE.heelZ + BLADE.tipZ) / 2);
  fork.localToWorld(_v);
  return { c: _v.clone(), y0: _v.y - 0.02, y1: _v.y + 0.02 };
}
function bodyBox() {
  const c = Math.cos(S.yaw), sn = Math.sin(S.yaw);
  const bx = (BODY.x0 + BODY.x1) / 2, bz = (BODY.z0 + BODY.z1) / 2;
  return obb(S.pos.x + bx * c + bz * sn, S.pos.z - bx * sn + bz * c, (BODY.x1 - BODY.x0) / 2, (BODY.z1 - BODY.z0) / 2, S.yaw, 0.05, BODY.y1);
}
function shapes() {
  const s = [{ kind: 'cuerpo', o: bodyBox() }];
  for (const f of [parts.forkL, parts.forkR]) {
    const w = forkWorld(f);
    s.push({ kind: 'horquilla', o: obb(w.c.x, w.c.z, BLADE.halfW, (BLADE.tipZ - BLADE.heelZ) / 2, S.yaw, w.y0, w.y1) });
  }
  if (S.carried) {
    const p = S.carried; const m = p.node.matrixWorld;
    _v.setFromMatrixPosition(m);
    const yaw = Math.atan2(m.elements[8], m.elements[10]);
    s.push({ kind: 'carga', o: obb(_v.x, _v.z, PAL.hw, PAL.hl, yaw, _v.y + 0.01, _v.y + p.height) });
  }
  return s;
}
function palletBox(p) {
  const m = p.node.matrixWorld;
  _w.setFromMatrixPosition(m);
  const yaw = Math.atan2(m.elements[8], m.elements[10]);
  return obb(_w.x, _w.z, PAL.hw, PAL.hl, yaw, _w.y, _w.y + p.height);
}
// ¿la horquilla está dentro de un hueco del pallet? (en planta y en altura)
function forkInPocket(fork, p) {
  const inv = p.node.matrixWorld.clone().invert();
  const heel = fork.localToWorld(new THREE.Vector3(0, BLADE.top, BLADE.heelZ)).applyMatrix4(inv);
  const tip = fork.localToWorld(new THREE.Vector3(0, BLADE.top, BLADE.tipZ)).applyMatrix4(inv);
  const ax = Math.abs((heel.x + tip.x) / 2);
  const lane = ax - BLADE.halfW >= PAL.laneMin - 0.01 && ax + BLADE.halfW <= PAL.laneMax + 0.01;
  const along = Math.abs(heel.z - tip.z) > 0.5 && Math.abs(heel.x - tip.x) < 0.2;
  const top = Math.max(heel.y, tip.y), bottom = top - 0.04;
  const height = bottom >= -0.02 && top <= PAL.deck + 0.03;
  return { lane, along, height, top, ax, depth: Math.min(Math.max(-heel.z, -tip.z), PAL.hl) - Math.max(Math.min(-heel.z, -tip.z), -PAL.hl) };
}

function collides(sh) {
  for (const s of sh) {
    for (const o of STATIC) if (overlap(s.o, o)) return { what: 'estructura', tipo: o.tipo, s };
    for (const p of world.pallets) {
      if (p === S.carried) continue;
      const b = palletBox(p);
      if (!overlap(s.o, b)) continue;
      if (s.kind === 'horquilla') {
        const f = s === sh[1] ? parts.forkL : parts.forkR;
        const k = forkInPocket(f, p);
        if (k.lane && k.along && k.height) continue;   // entra por el hueco: no choca
      }
      return { what: 'pallet', s, p };
    }
    for (const o of extraObstacles) if (overlap(s.o, o)) return { what: 'obstaculo', tipo: o.tipo, s };
  }
  return null;
}
const extraObstacles = [];   // obstáculos que agrega un escenario (por ejemplo, peatones se tratan aparte)
/** Obstáculo permanente (equipamiento del depósito que agrega src/ambiente.js). */
function agregarFijo(o) { STATIC.push(o); }

/* =====================================================================
   Pallets: tomar y apoyar
   ===================================================================== */
function supportUnder(x, z, bottomY) {
  // apoyo bajo el centro del pallet: piso o nivel de la estantería
  let y = 0;
  if (Math.abs(z - RACK.z) < RACK.depth / 2 + 0.05) {
    for (const xc of RACK.bays) if (Math.abs(x - xc) < RACK.bay / 2 - 0.30) for (const lv of RACK.levels) if (lv <= bottomY + 0.05) y = Math.max(y, lv);
  }
  // otro pallet debajo (pila)
  for (const q of world.pallets) {
    if (q === S.carried) continue;
    q.node.getWorldPosition(_w);
    const topQ = _w.y + q.height;
    if (Math.abs(_w.x - x) < 0.3 && Math.abs(_w.z - z) < 0.4 && topQ <= bottomY + 0.05 && topQ > y) y = topQ;
  }
  return y;
}
function tryPick() {
  if (S.carried) return;
  for (const p of world.pallets) {
    const a = forkInPocket(parts.forkL, p), b = forkInPocket(parts.forkR, p);
    if (!(a.lane && b.lane && a.along && b.along && a.depth > 0.75 && b.depth > 0.75)) continue;
    if (Math.min(a.top, b.top) >= PAL.deck) {           // las palas tocan la cara inferior del tablero
      S.carried = p;
      p.lifted = false;
      parts.carriage.attach(p.node);
      say(`Tomaste: ${p.desc}`);
      haptic(0.3, 60);
      emit('tomar', { p });
      return;
    }
  }
}
function dropPallet(force) {
  const p = S.carried;
  if (!p) return;
  scene.attach(p.node);
  const e = new THREE.Euler().setFromQuaternion(p.node.quaternion, 'YXZ');
  p.node.rotation.set(0, e.y, 0);
  const sup = supportUnder(p.node.position.x, p.node.position.z, p.node.position.y);
  if (force) p.node.position.y = sup;
  S.carried = null;
  p.node.updateMatrixWorld(true);
  emit('apoyar', { p, forzado: !!force });
}
function updateCarried() {
  const p = S.carried;
  if (!p) return;
  p.node.updateMatrixWorld(true);
  _v.setFromMatrixPosition(p.node.matrixWorld);
  const sup = supportUnder(_v.x, _v.z, _v.y);
  if (!p.lifted) { if (_v.y > sup + 0.03) { p.lifted = true; emit('despegar', { p }); } return; }   // recién tomado: todavía no despegó
  if (_v.y <= sup + 0.004) {              // el pallet llegó a su apoyo: queda ahí y las horquillas siguen bajando libres
    p.node.position.y += sup - _v.y;
    dropPallet(false);
    say('Pallet apoyado');
  }
}
/** La carga se desliza y queda en el piso delante del equipo (sin espectáculo: cae y se detiene). */
function dropLoadForward() {
  const p = S.carried; if (!p) return;
  scene.attach(p.node);
  const e = new THREE.Euler().setFromQuaternion(p.node.quaternion, 'YXZ');
  p.node.position.add(_a.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)).multiplyScalar(0.7));
  p.node.position.y = 0;
  p.node.rotation.set(0, e.y + 0.25, 0);
  S.carried = null; p.node.updateMatrixWorld(true);
}

/* =====================================================================
   Entrada: teclado, botones táctiles, mando y controles del Quest
   ===================================================================== */
const keys = new Set();
const bloqueaTeclado = (e) => (e.target.closest && (e.target.closest('dialog') || e.target.closest('#menu') || e.target.matches('input, textarea, select'))) || ctl.pausado;
addEventListener('keydown', (e) => {
  if (bloqueaTeclado(e)) return;
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyF') setShuttle('F');
  if (e.code === 'KeyR') setShuttle('R');
  if (e.code === 'KeyN') setShuttle('N');
  if (e.code === 'KeyK') toggleKey();
  if (e.code === 'KeyX') toggleEstop();
  if (e.code === 'KeyC') toggleCam();
  if (e.code === 'KeyH') honk();
  if (DEBUG && e.code === 'KeyG') { S.carried ? dropPallet(true) : tryPick(); }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const touch = { up: 0, down: 0, left: 0, right: 0, acc: 0, brk: 0, tb: 0, tf: 0 };
document.querySelectorAll('#touch [data-t]').forEach((b) => {
  const k = b.dataset.t;
  const on = (e) => { e.preventDefault(); if (k === 'horn') { honk(); return; } touch[k] = 1; b.classList.add('on'); };
  const off = () => { if (k in touch) touch[k] = 0; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});
// entrada programática (pruebas automáticas y demostraciones)
const auto = { accel: 0, brake: 0, steer: 0, lift: 0, tilt: 0, side: 0 };

function setShuttle(s) {
  if (ctl.bloqueado) return;
  if (!S.key) { say('Primero girá la llave'); emit('sinLlave', {}); return; }
  if (s !== 'N' && Math.abs(S.v) > 0.3 && Math.sign(S.v) !== (s === 'F' ? 1 : -1)) { say('Frená antes de cambiar de sentido'); emit('inversion', {}); return; }
  S.shuttle = s;
  syncUI();
  emit('estado', {});
}
function toggleKey() { if (ctl.bloqueado) return; S.key = !S.key; if (!S.key) S.shuttle = 'N'; say(S.key ? 'Autoelevador encendido' : 'Autoelevador apagado'); syncUI(); emit('estado', {}); }
function toggleEstop() { S.estop = !S.estop; if (S.estop) { S.v = 0; } say(S.estop ? 'Parada de emergencia activada' : 'Parada de emergencia liberada'); syncUI(); emit('estado', {}); }
function honk() { if (!S.key) { say('La bocina necesita la llave encendida'); return; } S.horn = performance.now(); emit('bocina', {}); haptic(0.2, 40); }

/* ---------- mando de consola (Gamepad API, mapeo estándar) fuera de la VR ---------- */
const pad = { accel: 0, brake: 0, steer: 0, lift: 0, tilt: 0, side: 0, prev: [] };
function updateGamepad() {
  if (renderer.xr.isPresenting || !navigator.getGamepads) return;
  const gp = [...navigator.getGamepads()].find((g) => g && g.mapping === 'standard');
  if (!gp) { Object.assign(pad, { accel: 0, brake: 0, steer: 0, lift: 0, tilt: 0, side: 0 }); return; }
  const dz = (v, d = 0.15) => (Math.abs(v) > d ? v : 0);
  const val = (i) => gp.buttons[i]?.value || 0, pr = (i) => !!gp.buttons[i]?.pressed;
  pad.accel = val(7); pad.brake = val(6);
  pad.steer = -dz(gp.axes[0] || 0);
  pad.lift = -dz(gp.axes[3] || 0, 0.2); pad.side = -dz(gp.axes[2] || 0, 0.3);
  pad.tilt = (pr(5) ? 1 : 0) - (pr(4) ? 1 : 0);
  const flank = (i) => pr(i) && !pad.prev[i];
  if (!ctl.pausado) {
    if (flank(0)) setShuttle(S.shuttle !== 'N' ? 'N' : lastDir === 'F' ? 'R' : 'F');
    if (flank(1)) toggleKey();
    if (flank(2)) toggleEstop();
    if (flank(3)) honk();
    if (flank(8)) toggleCam();
  }
  pad.prev = gp.buttons.map((b) => b.pressed);
}

/* ---------- Quest: controles, agarre del volante y las palancas ---------- */
const rig = new THREE.Group();
fk.add(rig);
const ctrlFactory = new XRControllerModelFactory();
const hands = [0, 1].map((i) => {
  const grip = renderer.xr.getControllerGrip(i);
  grip.add(ctrlFactory.createControllerModel(grip));
  rig.add(grip);
  return { grip, side: null, gp: null, prev: {}, hold: null, hover: null };
});
let hapticsOn = true;
function haptic(intensity, ms) {
  const s = renderer.xr.getSession();
  if (!s || !hapticsOn) return;
  for (const src of s.inputSources) src.gamepad?.hapticActuators?.[0]?.pulse?.(intensity, ms);
}
/* ---------- mandos que se agarran con la mano (VR) o se arrastran con el mouse (cabina) ---------- */
// Punto de agarre de una pieza: su punto más alto en reposo, guardado en el marco local de la pieza.
function puntoAlto(node) {
  node.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(node);
  return node.worldToLocal(new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2));
}
// Sentido «hacia el conductor» de cada bisagra (X local): +1 si girar positivo lleva la punta hacia -Z de la raíz.
function sentidoTirar(node, punta) {
  const r = rest.get(node);
  const z = (ang) => { node.quaternion.copy(r.q).multiply(_q.setFromAxisAngle(AX.x, ang)); node.updateMatrixWorld(true); return fk.worldToLocal(node.localToWorld(punta.clone())).z; };
  const s = z(0.1) < z(-0.1) ? 1 : -1;
  node.quaternion.copy(r.q); node.updateMatrixWorld(true);
  return s;
}
const PALANCAS = ['lift', 'tilt', 'side'].map((k) => {
  const node = { lift: parts.levLift, tilt: parts.levTilt, side: parts.levSide }[k];
  const punta = puntoAlto(node);
  return { k, node, punta, tirar: sentidoTirar(node, punta) };
});
const INVERSOR = (() => { const punta = puntoAlto(parts.shuttle); return { node: parts.shuttle, punta, adelante: -sentidoTirar(parts.shuttle, punta) }; })();
// Ángulo de la mano alrededor de la bisagra X de una pieza, en su marco de reposo
function anguloBisagra(node, handWorld) {
  const r = rest.get(node);
  const p = node.parent.worldToLocal(handWorld.clone()).sub(r.p).applyQuaternion(r.q.clone().invert());
  return Math.atan2(p.z, p.y);
}
/** Fracción «tirada hacia el conductor» de una palanca (−1 empujada … +1 tirada), con zona muerta y respuesta progresiva. */
function tiron(pal) {
  const f = THREE.MathUtils.clamp((S.leverAng[pal.k] * pal.tirar) / LEVER_MAX, -1, 1);
  const a = Math.max(0, Math.abs(f) - LEVER_DEAD) / (1 - LEVER_DEAD);
  return Math.sign(f) * a ** 1.4;
}
// resaltado al acercar la mano o el puntero (emisivo) en materiales propios de cada pieza
const resaltables = new Map();
function prepararResaltado(node) {
  const mats = [];
  node.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.emissive) mats.push(m); }); } });
  resaltables.set(node, { mats, on: false });
}
for (const n of [parts.levLift, parts.levTilt, parts.levSide, parts.shuttle, parts.knob, parts.key, parts.estop]) prepararResaltado(n);
function resaltar(nodes) {
  for (const [n, r] of resaltables) {
    const on = nodes.has(n);
    if (on === r.on) continue;
    r.on = on;
    for (const m of r.mats) { m.emissive.setHex(on ? 0x3a6cff : 0x000000); m.emissiveIntensity = on ? 0.9 : 1; }
  }
}
const GRAB = () => [
  { id: 'volante', node: parts.knob, r: 0.12 },
  { id: 'volante', node: parts.wheel, r: 0.20 },
  ...PALANCAS.map((pl) => ({ id: pl.k, node: pl.node, punta: pl.punta, r: 0.09, resalta: pl.node })),
  { id: 'inversor', node: parts.shuttle, punta: INVERSOR.punta, r: 0.09, resalta: parts.shuttle },
  { id: 'llave', node: parts.key, r: 0.07, resalta: parts.key },
  { id: 'parada', node: parts.estop, r: 0.08, resalta: parts.estop },
];
const _p = new THREE.Vector3(), _a = new THREE.Vector3();
function puntoDeAgarre(g, out) { return g.punta ? g.node.localToWorld(out.copy(g.punta)) : g.node.getWorldPosition(out); }
function masCercano(handPos) {
  let best = null, bd = 1e9;
  for (const g of GRAB()) { const d = puntoDeAgarre(g, _p).distanceTo(handPos); if (d < g.r && d < bd) { best = g; bd = d; } }
  return best;
}
function wheelAngleOf(handWorld) {
  // ángulo de la mano alrededor del eje de la columna, en el plano del volante
  const inv = parts.wheel.parent.matrixWorld.clone().invert();
  const p = handWorld.clone().applyMatrix4(inv).sub(rest.get(parts.wheel).p);
  const q = rest.get(parts.wheel).q.clone().invert();
  p.applyQuaternion(q);       // marco de reposo del volante: eje en Y
  return Math.atan2(p.x, p.z);
}
/** Empieza a sostener un mando: devuelve los datos del agarre o null si es un botón (llave o parada). */
function agarrar(g, anguloMano) {
  if (g.id === 'llave') { toggleKey(); return null; }
  if (g.id === 'parada') { toggleEstop(); return null; }
  if (g.id === 'volante') return { id: 'volante', last: anguloMano };
  if (g.id === 'inversor') return { id: 'inversor', off: anguloMano - S.shuttleAng };
  S.leverHeld[g.id] = true;
  return { id: g.id, off: anguloMano - S.leverAng[g.id] };
}
/** Mueve el mando sostenido con el ángulo actual de la mano (o del arrastre del mouse). */
function sostener(hd, anguloMano) {
  if (hd.id === 'volante') return;
  if (hd.id === 'inversor') {
    S.shuttleAng = THREE.MathUtils.clamp(anguloMano - hd.off, -0.3, 0.3);
    const f = (S.shuttleAng * INVERSOR.adelante) / 0.3;
    const quiere = f > 0.55 ? 'F' : f < -0.55 ? 'R' : 'N';
    if (quiere !== S.shuttle) { const antes = S.shuttle; setShuttle(quiere); if (S.shuttle !== antes) haptic(0.4, 40); }
    return;
  }
  const a = THREE.MathUtils.clamp(anguloMano - hd.off, -LEVER_MAX, LEVER_MAX);
  if (Math.abs(a) >= LEVER_MAX && Math.abs(S.leverAng[hd.id]) < LEVER_MAX) haptic(0.25, 25);   // tope de la palanca
  S.leverAng[hd.id] = a;
}
function soltar(hd) { if (hd && hd.id in S.leverHeld) S.leverHeld[hd.id] = false; }
const heldShuttle = () => hands.some((h) => h.hold?.id === 'inversor') || arrastre?.m.id === 'inversor';
function updateHands() {
  const session = renderer.xr.getSession();
  if (!session) return;
  const srcs = [...session.inputSources];
  const cerca = new Set();
  for (const [i, h] of hands.entries()) {
    const src = srcs.find((s, k) => k === i) || null;
    h.side = src?.handedness; h.gp = src?.gamepad || null;
    const gp = h.gp;
    if (!gp) continue;
    const b = (n) => !!gp.buttons[n]?.pressed;
    const flank = (n) => b(n) && !h.prev[n];
    const handPos = h.grip.getWorldPosition(new THREE.Vector3());
    // gatillos: acelerador (derecho) y freno (izquierdo)
    const trig = gp.buttons[0]?.value || 0;
    if (h.side === 'right') xr.accel = trig; else xr.brake = trig;
    // stick izquierdo ← →: volante (alternativa al agarre). La hidráulica se maneja solo con las palancas.
    const ax = gp.axes[2] || 0;
    if (h.side === 'left') xr.steer = Math.abs(ax) > 0.15 ? ax : 0;
    // botones: A (4) inversor · B (5) llave · X (4 izq) parada · Y (5 izq) recentrar · stick derecho presionado (3): bocina
    if (h.side === 'right' && flank(4)) setShuttle(S.shuttle !== 'N' ? 'N' : lastDir === 'F' ? 'R' : 'F');
    if (h.side === 'right' && flank(5)) toggleKey();
    if (h.side === 'right' && flank(3)) honk();
    if (h.side === 'left' && flank(4)) toggleEstop();
    if (h.side === 'left' && flank(5)) calibrate();
    // grip: agarrar el mando más cercano a la mano
    if (!h.hold) {
      const g = masCercano(handPos);
      if (g?.resalta) cerca.add(g.resalta);
      if (g && g !== h.hover) haptic(0.08, 15);
      h.hover = g;
      if (g && flank(1)) {
        const ang = g.id === 'volante' ? wheelAngleOf(handPos) : g.id === 'llave' || g.id === 'parada' ? 0 : anguloBisagra(g.node, handPos);
        h.hold = agarrar(g, ang);
        haptic(0.25, 30);
      }
    } else if (h.hold.id !== 'volante') cerca.add({ lift: parts.levLift, tilt: parts.levTilt, side: parts.levSide, inversor: parts.shuttle }[h.hold.id]);
    if (!b(1) && h.hold) { soltar(h.hold); h.hold = null; }
    if (h.hold?.id === 'volante') {
      const a = wheelAngleOf(handPos);
      let d = a - h.hold.last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      S.wheel = THREE.MathUtils.clamp(S.wheel + d, -WHEEL_TURNS, WHEEL_TURNS);
      h.hold.last = a;
      xr.wheelHeld = true;
    } else if (h.hold) sostener(h.hold, anguloBisagra(parts[{ lift: 'levLift', tilt: 'levTilt', side: 'levSide', inversor: 'shuttle' }[h.hold.id]], handPos));
    for (const n of [0, 1, 3, 4, 5]) h.prev[n] = b(n);
  }
  resaltar(cerca);
}
const xr = { accel: 0, brake: 0, steer: 0, wheelHeld: false };
let lastDir = 'F';
function calibrate() {
  // ubica la cabeza del usuario en el asiento del autoelevador, mirando hacia adelante (+Z de la raíz)
  const headLocal = camera.position.clone();                    // pose de la cabeza dentro del rig
  const yawHead = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
  const th = Math.PI - yawHead;
  rig.rotation.set(0, th, 0);
  rig.position.copy(EYE).sub(headLocal.applyAxisAngle(AX.y, th));
  say('Vista recentrada en el asiento');
}

/* =====================================================================
   Simulación
   ===================================================================== */
function step(dt) {
  // entradas combinadas
  const k = (c) => keys.has(c) ? 1 : 0;
  let accel = Math.max(k('KeyW'), touch.acc, xr.accel, pad.accel, auto.accel);
  let brake = Math.max(k('KeyS'), k('Space'), touch.brk, xr.brake, pad.brake, auto.brake);
  const steerIn = (k('KeyA') + touch.left) - (k('KeyD') + touch.right) + xr.steer * -1 + pad.steer + auto.steer;
  // hidráulica: teclado, botones táctiles, mando y pruebas; más las palancas que se estén sosteniendo con la mano o el mouse
  const kLift = (k('ArrowUp') + touch.up) - (k('ArrowDown') + touch.down) + pad.lift + auto.lift;
  const kTilt = k('KeyE') - k('KeyQ') + (touch.tf - touch.tb) + pad.tilt + auto.tilt;
  const kSide = k('ArrowLeft') - k('ArrowRight') + pad.side + auto.side;
  const [pLift, pTilt, pSide] = PALANCAS;
  const liftIn = kLift + (S.leverHeld.lift ? tiron(pLift) : 0);
  const tiltIn = kTilt - (S.leverHeld.tilt ? tiron(pTilt) : 0);      // tirar hacia el conductor = inclinar hacia atrás
  const sideIn = kSide + (S.leverHeld.side ? tiron(pSide) : 0);
  // las palancas sueltas vuelven al centro con resorte, o acompañan lo que se comanda con el teclado o el mando
  const objetivo = { lift: THREE.MathUtils.clamp(kLift, -1, 1), tilt: -THREE.MathUtils.clamp(kTilt, -1, 1), side: THREE.MathUtils.clamp(kSide, -1, 1) };
  for (const pl of PALANCAS) {
    if (S.leverHeld[pl.k]) continue;
    const meta = objetivo[pl.k] * pl.tirar * LEVER_MAX * 0.85;
    S.leverAng[pl.k] += Math.sign(meta - S.leverAng[pl.k]) * Math.min(Math.abs(meta - S.leverAng[pl.k]), 3 * dt);
  }
  // el inversor muestra la marcha elegida (salvo que lo esté sosteniendo una mano)
  if (!heldShuttle()) {
    const meta = (S.shuttle === 'F' ? 0.3 : S.shuttle === 'R' ? -0.3 : 0) * INVERSOR.adelante;
    S.shuttleAng += Math.sign(meta - S.shuttleAng) * Math.min(Math.abs(meta - S.shuttleAng), 3 * dt);
  }
  if (!S.key || S.estop || ctl.bloqueado) accel = 0;
  if (ctl.bloqueado) brake = 1;
  S.accel += (accel - S.accel) * Math.min(1, dt * 10);
  S.brake += (brake - S.brake) * Math.min(1, dt * 10);

  // volante: con la mano (VR) se mueve directo; con teclado, mando o stick va hacia la posición pedida y vuelve al
  // centro al soltar. A más velocidad, el tope que se pide con el teclado es menor (ayuda al manejo, documentada).
  if (!xr.wheelHeld) {
    const tope = 1 - STEER_ASSIST * Math.min(1, Math.abs(S.v) / V_MAX);
    const meta = THREE.MathUtils.clamp(steerIn, -1, 1) * WHEEL_TURNS * tope;
    S.wheel += Math.sign(meta - S.wheel) * Math.min(Math.abs(meta - S.wheel), WHEEL_RATE * dt);
  }
  xr.wheelHeld = false;
  // ruedas traseras: siguen al volante con la velocidad máxima de la dirección hidráulica
  const steerMeta = (S.wheel / WHEEL_TURNS) * STEER_MAX;
  S.steer += Math.sign(steerMeta - S.steer) * Math.min(Math.abs(steerMeta - S.steer), STEER_RATE * dt);

  // tracción con masa: la carga reduce la aceleración y alarga la frenada
  const mL = S.carried ? S.carried.kg : 0;
  const fM = M_EQUIPO / (M_EQUIPO + mL);
  const dir = S.shuttle === 'F' ? 1 : S.shuttle === 'R' ? -1 : 0;
  if (dir) lastDir = S.shuttle;
  const vmax = dir > 0 ? V_MAX : V_MAX_R;
  const loadSlow = S.carried ? 0.75 : 1;
  const target = dir * vmax * loadSlow * S.accel;
  const v0 = S.v;
  const toward = (goal, rate) => { S.v += Math.sign(goal - S.v) * Math.min(Math.abs(goal - S.v), rate * dt); };
  if (S.estop) S.v = 0;
  else if (S.brake > 0.05) toward(0, BRAKE * Math.sqrt(fM) * S.brake);
  else if (dir && S.accel > 0.02) {
    if (S.v * dir < -0.01) toward(0, BRAKE * 0.6 * Math.sqrt(fM));        // venía en el otro sentido: frena primero
    else toward(target, Math.abs(target) > Math.abs(S.v) ? ACCEL * fM : ROLL * 2);
  } else toward(0, ROLL);

  // hidráulica: primero el carro (elevación libre), después el mástil interior
  const hyd = S.key && !S.estop && !ctl.bloqueado;
  let carr = S.carr, inner = S.inner, tilt = S.tilt, side = S.side;
  S.liftIn = hyd ? liftIn : 0;
  if (hyd && Math.abs(liftIn) > 0.05) {
    const dz = THREE.MathUtils.clamp(liftIn, -1, 1) * (liftIn > 0 ? LIFT_SPEED : LOWER_SPEED) * (S.carried && liftIn > 0 ? 0.8 : 1) * dt;
    if (dz > 0) { const a = Math.min(dz, CARR_MAX - carr); carr += a; inner = Math.min(INNER_MAX, inner + dz - a); }
    else { const a = Math.max(dz, -inner); inner += a; carr = Math.max(0, carr + dz - a); }
  }
  if (hyd) tilt = THREE.MathUtils.clamp(tilt + THREE.MathUtils.clamp(tiltIn, -1, 1) * TILT_SPEED * dt, TILT_BACK, TILT_FWD);
  if (hyd) side = THREE.MathUtils.clamp(side + THREE.MathUtils.clamp(sideIn, -1, 1) * SIDE_SPEED * dt, -SIDE_MAX, SIDE_MAX);

  // nueva pose (cinemática de dirección trasera: el eje delantero avanza en su rumbo)
  const yaw = S.yaw + (S.v * Math.tan(S.steer) / L) * dt;
  const pos = S.pos.clone().add(_a.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(S.v * dt));

  // probar la pose; si choca, se queda donde estaba
  const prev = { pos: S.pos.clone(), yaw: S.yaw, carr: S.carr, inner: S.inner, tilt: S.tilt, side: S.side };
  Object.assign(S, { pos, yaw, carr, inner, tilt, side });
  applyPose();
  const hit = collides(shapes());
  if (hit) {
    // primero se intenta conservar solo el movimiento del mástil, después solo el del vehículo
    Object.assign(S, { pos: prev.pos, yaw: prev.yaw }); applyPose();
    if (collides(shapes())) { Object.assign(S, { carr: prev.carr, inner: prev.inner, tilt: prev.tilt, side: prev.side }); applyPose(); }
    const kmh = Math.abs(S.v) * 3.6;
    if (Math.abs(S.v) > 0.6) {
      S.hits++;
      say(hit.what === 'pallet' ? 'Golpeaste un pallet' : hit.tipo === 'estanteria' ? 'Golpe contra la estantería' : 'Golpe contra la estructura');
      haptic(0.9, 160);
    }
    if (Math.abs(S.v) > 0.15) emit('choque', { what: hit.what, tipo: hit.tipo, kind: hit.s.kind, kmh, p: hit.p });
    if (kmh > 2 && !renderer.xr.isPresenting) temblor = Math.min(0.35, 0.1 + kmh / 30);
    if (kmh > 2) { document.body.classList.remove('golpe'); void document.body.offsetWidth; document.body.classList.add('golpe'); }
    S.v = 0;
  }
  // aceleraciones medidas (para la seguridad): longitudinal filtrada y lateral de la curva
  const aInst = (S.v - v0) / Math.max(dt, 1e-3);
  S.aLong += (aInst - S.aLong) * Math.min(1, dt * 12);
  S.aLat = (S.v * S.v * Math.tan(S.steer)) / L;
  S.spin += S.v * dt;
  S.odo += Math.abs(S.v) * dt;
  // conos: si el cuerpo los toca, se caen
  const body = shapes()[0].o;
  for (const c of world.cones) {
    if (!world.conesOn) continue;
    if (c.down) { if (c.t < 1) { c.t = Math.min(1, c.t + dt * 2.5); c.node.rotation.set(0, 0, 0); c.node.rotateOnWorldAxis(c.dir, c.t * 1.45); c.node.position.copy(c.home).addScaledVector(_w.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)), c.t * 0.25); } continue; }
    if (overlap(body, obb(c.home.x, c.home.z, 0.17, 0.17, 0, 0, 0.7))) {
      c.down = true; c.t = 0;
      c.dir = new THREE.Vector3(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
      say('¡Tiraste un cono!'); haptic(0.5, 80);
      emit('cono', { c });
    }
  }
  tryPick();
  updateCarried();
  // batería: baja con la marcha y la hidráulica
  S.battery = Math.max(0, S.battery - (Math.abs(S.v) * 0.004 + (Math.abs(liftIn) > 0.05 ? 0.01 : 0)) * dt);
  emit('paso', { dt });
}

/* =====================================================================
   Pantallas (tablero, visera) e interfaz HTML
   ===================================================================== */
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const forkHeight = () => {
  _v.set(0, BLADE.top, BLADE.heelZ); parts.forkL.localToWorld(_v);
  return Math.max(0, _v.y);
};
function drawDash() {
  const { g, c } = dash;
  g.fillStyle = '#05080b'; g.fillRect(0, 0, c.width, c.height);
  const on = S.key;
  g.globalAlpha = on ? 1 : 0.35;
  // inversor
  const col = { F: '#34c759', N: '#ffd60a', R: '#ff453a' }[S.shuttle];
  g.fillStyle = col; g.font = '800 92px system-ui'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(S.shuttle, 22, 78);
  // velocidad
  g.fillStyle = '#f2f6fa'; g.font = '700 64px system-ui'; g.textAlign = 'right';
  g.fillText((Math.abs(S.v) * 3.6).toFixed(1).replace('.', ','), 330, 70);
  g.font = '500 24px system-ui'; g.fillStyle = '#9fb3c8'; g.fillText('km/h', 330, 116);
  // horquillas y batería
  g.textAlign = 'left'; g.fillStyle = '#9fb3c8'; g.font = '500 22px system-ui';
  g.fillText('Horquillas', 352, 40); g.fillText('Batería', 352, 120);
  g.fillStyle = '#f2f6fa'; g.font = '700 34px system-ui';
  g.fillText(`${forkHeight().toFixed(2).replace('.', ',')} m`, 352, 76);
  const b = S.battery / 100;
  g.strokeStyle = '#9fb3c8'; g.lineWidth = 3; g.strokeRect(352, 140, 130, 34); g.fillRect(482, 150, 6, 14);
  g.fillStyle = b > 0.3 ? '#34c759' : '#ff9f0a'; g.fillRect(356, 144, 122 * b, 26);
  g.fillStyle = '#f2f6fa'; g.font = '700 22px system-ui'; g.fillText(`${Math.round(S.battery)} %`, 400, 158);
  // franja de estado
  const seg = motor.seguridad?.();
  g.fillStyle = ctl.bloqueado || S.estop ? '#ff453a' : seg?.nivel === 'peligro' ? '#ff453a' : seg?.nivel === 'precaucion' ? '#ff9f0a' : S.carried ? '#0a84ff' : '#1c2733';
  g.fillRect(0, 186, c.width, 38);
  g.fillStyle = '#ffffff'; g.font = '600 22px system-ui'; g.textAlign = 'left';
  const txt = ctl.bloqueado ? 'OPERACIÓN DETENIDA' : S.estop ? 'PARADA DE EMERGENCIA' : seg?.motivo ? seg.motivo
    : S.carried ? `Carga: ${S.carried.desc} · ${S.carried.kg} kg` : (on ? 'Listo · ORIENTAL E25' : 'Apagado · girá la llave');
  g.fillText(txt, 16, 206);
  g.globalAlpha = 1;
  dash.t.needsUpdate = true;
}
const COLOR_MARCHA = { F: '#34c759', N: '#ffd60a', R: '#ff453a' };
function drawMarcha() {
  const { g, c } = marcha;
  g.fillStyle = '#05080b'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#2a3646'; g.lineWidth = 6; g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.globalAlpha = S.key ? 1 : 0.35;
  g.fillStyle = COLOR_MARCHA[S.shuttle]; g.font = '900 104px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(S.shuttle, 62, 68);
  g.fillStyle = '#f2f6fa'; g.font = '800 54px system-ui'; g.textAlign = 'right';
  g.fillText((Math.abs(S.v) * 3.6).toFixed(1).replace('.', ','), 244, 50);
  g.fillStyle = '#9fb3c8'; g.font = '600 22px system-ui'; g.fillText('km/h', 244, 84);
  g.fillText(`↕ ${forkHeight().toFixed(2).replace('.', ',')} m`, 244, 112);
  g.globalAlpha = 1;
  marcha.t.needsUpdate = true;
}
function drawVisor() {
  const { g, c } = visor;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(12,20,32,.78)';
  roundRect(g, 4, 4, c.width - 8, c.height - 8, 34); g.fill();
  const v = motor.visorTexto ? motor.visorTexto() : { sub: 'AUTOELEVADOR ACADEMY', titulo: 'Conducción libre', texto: '' };
  // marcha bien grande a la derecha de la visera
  g.fillStyle = COLOR_MARCHA[S.shuttle]; g.globalAlpha = S.key ? 1 : 0.4;
  g.beginPath(); g.arc(c.width - 100, c.height / 2, 72, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0b1018'; g.font = '900 96px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(S.shuttle, c.width - 100, c.height / 2 + 4);
  g.globalAlpha = 1; g.textAlign = 'left';
  g.fillStyle = '#7cc4ff'; g.font = '700 30px system-ui'; g.textBaseline = 'top';
  g.fillText(v.sub, 36, 26, c.width - 250);
  g.fillStyle = '#fff'; g.font = '700 46px system-ui'; g.fillText(v.titulo, 36, 66, c.width - 250);
  if (lastMsg && performance.now() - lastMsg.t < 3500) { g.fillStyle = '#ffd60a'; g.font = '700 30px system-ui'; wrap(g, lastMsg.msg, 36, 128, c.width - 250, 34, 2); visor.t.needsUpdate = true; return; }
  g.fillStyle = '#c9d6e3'; g.font = '500 28px system-ui';
  wrap(g, v.texto || '', 36, 124, c.width - 250, 34, 2);
  visor.t.needsUpdate = true;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrap(g, text, x, y, w, lh, max) {
  const words = text.split(' '); let line = '', n = 0;
  for (const word of words) {
    const t = line ? line + ' ' + word : word;
    if (g.measureText(t).width > w && line) { g.fillText(line, x, y + n * lh); line = word; if (++n >= max) return; } else line = t;
  }
  if (line) g.fillText(line, x, y + n * lh);
}

const ui = {
  v: document.getElementById('sV'), h: document.getElementById('sH'), b: document.getElementById('sB'),
  key: document.getElementById('swKey'), estop: document.getElementById('swStop'),
};
function syncUI() {
  ui.key.checked = S.key; ui.estop.checked = S.estop;
  document.querySelectorAll('.shuttle button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === S.shuttle)));
}
ui.key.addEventListener('change', () => { if (ui.key.checked !== S.key) toggleKey(); syncUI(); });
ui.estop.addEventListener('change', () => { if (ui.estop.checked !== S.estop) toggleEstop(); });
document.querySelectorAll('.shuttle button').forEach((b) => b.addEventListener('click', () => setShuttle(b.dataset.s)));
const hud = { arc: document.getElementById('gArc'), bH: document.getElementById('bH'), tilt: document.getElementById('sTilt'), gTilt: document.getElementById('gTilt'),
  bCap: document.getElementById('bCap'), cap: document.getElementById('sCap') };
const CAP_600 = (EQUIPO.capacidadKg * EQUIPO.centroCargaM) / 0.6;   // capacidad orientativa con un pallet de 1.200 mm (centro a 600 mm)
function updatePanel() {
  const kmh = Math.abs(S.v) * 3.6, h = forkHeight();
  ui.v.textContent = kmh.toFixed(1).replace('.', ',');
  hud.arc.style.strokeDashoffset = String(157.08 * (1 - Math.min(1, kmh / 12)));
  hud.arc.classList.toggle('alto', kmh > 10);
  ui.h.textContent = h.toFixed(2).replace('.', ',');
  hud.bH.style.width = `${Math.min(100, (h / 3.46) * 100)}%`;
  hud.bH.classList.toggle('alto', !!S.carried && h > 0.5 && Math.abs(S.v) > 0.55);
  const deg = THREE.MathUtils.radToDeg(S.tilt);
  hud.tilt.textContent = `${deg > 0.05 ? '+' : ''}${deg.toFixed(1).replace('.', ',')}° ${deg < -0.5 ? 'atrás' : deg > 0.5 ? 'adelante' : ''}`.trim();
  hud.gTilt.style.transform = `rotate(${deg * 2.5}deg)`;
  const kg = S.carried ? S.carried.kg : 0, pct = kg / CAP_600;
  ui.b.textContent = kg.toLocaleString('es-UY');
  hud.bCap.style.width = `${Math.min(100, pct * 100)}%`;
  hud.bCap.classList.toggle('alto', pct > 0.8 && pct <= 1); hud.bCap.classList.toggle('excede', pct > 1);
  hud.cap.textContent = kg ? `${Math.round(pct * 100)} % de la capacidad a 600 mm` : 'sin carga';
}
let toastT = 0;
function say(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600);
  lastMsg = { msg, t: performance.now() };
}
let lastMsg = null;

/* ---------- cámaras de escritorio: exterior (sigue al autoelevador) o cabina ---------- */
let camMode = 'exterior';
const camTarget = new THREE.Vector3();
function toggleCam() {
  if (!renderer.xr.isPresenting) transicion = { t: 0, p0: camera.position.clone(), q0: camera.quaternion.clone(), pDes: new THREE.Vector3(), qDes: new THREE.Quaternion(), fin: false };
  camMode = camMode === 'exterior' ? 'cabina' : 'exterior';
  orbit.enabled = camMode === 'exterior';
  document.getElementById('btnCam').querySelector('span').textContent = camMode === 'exterior' ? 'Cabina' : 'Exterior';
  if (camMode === 'cabina') { look.yaw = 0; look.pitch = -0.12; }
}
function setCamMode(m) { if (m !== camMode) toggleCam(); }
const look = { yaw: 0, pitch: -0.12, drag: null };
const rayo = new THREE.Raycaster(), _ndc = new THREE.Vector2();
const MANDOS_MOUSE = [...PALANCAS.map((pl) => ({ id: pl.k, node: pl.node, sentido: pl.tirar })), { id: 'inversor', node: parts.shuttle, sentido: -INVERSOR.adelante }];
function mandoBajoPuntero(e) {
  _ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  rayo.setFromCamera(_ndc, camera);
  const hits = rayo.intersectObjects(MANDOS_MOUSE.map((m) => m.node), true);
  if (!hits.length) return null;
  return MANDOS_MOUSE.find((m) => { let o = hits[0].object; while (o) { if (o === m.node) return true; o = o.parent; } return false; });
}
let arrastre = null;   // palanca o inversor tomado con el mouse (o el dedo) en la vista de cabina
canvas.addEventListener('pointerdown', (e) => {
  if (camMode !== 'cabina' || ctl.pausado) return;
  const m = mandoBajoPuntero(e);
  if (m) {
    // arrastrar hacia abajo = tirar hacia el conductor
    const ang0 = m.id === 'inversor' ? S.shuttleAng : S.leverAng[m.id];
    arrastre = { m, y0: e.clientY, ang0, hd: agarrar({ id: m.id }, ang0) };
    canvas.setPointerCapture?.(e.pointerId);
    return;
  }
  look.drag = { x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch };
});
canvas.addEventListener('pointermove', (e) => {
  if (arrastre) { sostener(arrastre.hd, arrastre.ang0 + ((e.clientY - arrastre.y0) / 90) * LEVER_MAX * arrastre.m.sentido); return; }
  if (camMode === 'cabina' && !look.drag) { const m = mandoBajoPuntero(e); resaltar(m ? new Set([m.node]) : new Set()); canvas.style.cursor = m ? 'grab' : ''; }
});
addEventListener('pointerup', () => { if (arrastre) { soltar(arrastre.hd); arrastre = null; resaltar(new Set()); } });
addEventListener('pointerup', () => { look.drag = null; });
addEventListener('pointermove', (e) => {
  if (!look.drag) return;
  look.yaw = look.drag.yaw - (e.clientX - look.drag.x) * 0.005;
  look.pitch = THREE.MathUtils.clamp(look.drag.pitch - (e.clientY - look.drag.y) * 0.005, -1.2, 0.9);
});
const camSeg = { interactua: false, ultima: 0 };
orbit.addEventListener('start', () => { camSeg.interactua = true; });
orbit.addEventListener('end', () => { camSeg.interactua = false; camSeg.ultima = performance.now(); });
let transicion = null;       // pasaje suave entre cabina y exterior
let temblor = 0;             // golpe: la cámara de escritorio tiembla un instante (nunca en la VR)
const rayoCam = new THREE.Raycaster();
let obstaculosCam = [];      // mallas que la cámara exterior no atraviesa (edificio, estanterías y equipamiento)
const _des = new THREE.Vector3(), _dq = new THREE.Quaternion();
function updateDesktopCamera(dt = 0) {
  if (camMode === 'cabina') {
    camera.position.copy(EYE); fk.localToWorld(camera.position);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(look.pitch, S.yaw + Math.PI + look.yaw, 0, 'YXZ'));
    camera.quaternion.copy(q);
    camera.fov = 75; camera.updateProjectionMatrix();
  } else {
    camera.fov = 55; camera.updateProjectionMatrix();
    if (ctl.camLibre) { orbit.update(); dentroDeLaNave(camera.position); return; }   // la Escuela, el menú o una demostración manejan el punto de mira
    const target = _a.set(0, 1.1, -0.6); fk.localToWorld(target);
    const delta = target.clone().sub(camTarget);
    camTarget.copy(target); orbit.target.copy(target);
    camera.position.add(delta);    // la cámara acompaña al autoelevador manteniendo el ángulo que eligió el usuario
    // seguimiento suave: si no la estás moviendo y el equipo avanza, se acomoda de a poco detrás de él
    if (!camSeg.interactua && performance.now() - camSeg.ultima > 1500 && Math.abs(S.v) > 0.3) {
      const off = camera.position.clone().sub(target);
      const r = Math.hypot(off.x, off.z);
      let az = Math.atan2(off.x, off.z);
      let d = S.yaw + Math.PI - az; d = Math.atan2(Math.sin(d), Math.cos(d));
      az += d * Math.min(1, dt * 1.1 * Math.min(1, Math.abs(S.v) / 1.5));
      camera.position.set(target.x + Math.sin(az) * r, camera.position.y, target.z + Math.cos(az) * r);
    }
    orbit.update();
    // la cámara no atraviesa paredes ni estanterías: si algo se interpone, se acerca al equipo
    if (obstaculosCam.length) {
      const dir = camera.position.clone().sub(target); const dist = dir.length(); dir.divideScalar(dist);
      rayoCam.set(target, dir); rayoCam.far = dist;
      const hit = rayoCam.intersectObjects(obstaculosCam, true)[0];
      if (hit) camera.position.copy(target).addScaledVector(dir, Math.max(0.6, hit.distance - 0.3));
    }
  }
  dentroDeLaNave(camera.position);
  if (temblor > 0) { temblor = Math.max(0, temblor - dt); const a = temblor * 0.06; camera.position.add(_des.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a)); }
  if (transicion) {
    transicion.t += dt;
    const e = Math.min(1, transicion.t / 0.45), k = e * e * (3 - 2 * e);
    transicion.pDes.copy(camera.position); transicion.qDes.copy(camera.quaternion);
    camera.position.lerpVectors(transicion.p0, transicion.pDes, k);
    camera.quaternion.slerpQuaternions(transicion.q0, transicion.qDes, k);
    transicion.fin = e >= 1;
  }
}
/** La cámara exterior no sale de la nave (si no, se ven las paredes desde afuera). */
function dentroDeLaNave(p) {
  p.x = THREE.MathUtils.clamp(p.x, -ROOM.hx + 0.4, ROOM.hx - 0.4);
  p.z = THREE.MathUtils.clamp(p.z, -ROOM.hz + 0.4, ROOM.hz - 0.4);
  p.y = THREE.MathUtils.clamp(p.y, 0.4, 7.4);
}
/** Después de dibujar, la cámara vuelve a su pose real (la transición solo cambia lo que se ve). */
function despuesDeDibujar() {
  if (!transicion) return;
  camera.position.copy(transicion.pDes); camera.quaternion.copy(transicion.qDes);
  if (transicion.fin) transicion = null;
}
/** Ubica la cámara exterior detrás y arriba del autoelevador (al empezar un escenario). */
function frameCamera(dist = 7.5, alto = 4.2, lado = 0.6) {
  setCamMode('exterior');
  const target = new THREE.Vector3(0, 1.1, -0.6); fk.localToWorld(target);
  const back = new THREE.Vector3(Math.sin(S.yaw + Math.PI + lado), 0, Math.cos(S.yaw + Math.PI + lado)).multiplyScalar(dist);
  camera.position.copy(target).add(back).setY(target.y + alto);
  dentroDeLaNave(camera.position);
  camTarget.copy(target); orbit.target.copy(target); orbit.update();
}

/* ---------- espejos (uno por cuadro, en rueda: cada espejo se actualiza a un tercio de la frecuencia) ---------- */
let mirrorTick = 0;
const _eye = new THREE.Vector3();
function renderMirrors() {
  mirrorTick++;
  const e = espejos[mirrorTick % 3];
  camera.getWorldPosition(_eye);
  if (!apuntarEspejo(e, _eye)) return;
  const xrOn = renderer.xr.enabled;
  renderer.xr.enabled = false;
  const prevRT = renderer.getRenderTarget();
  const visorVis = visorMesh.visible;
  visorMesh.visible = false;
  // los espejos no se dibujan a sí mismos (evita el «feedback loop» entre la textura y el render target)
  for (const m of parts.mirrors) m.visible = false;
  renderer.setRenderTarget(e.rt);
  renderer.render(scene, e.cam);
  renderer.setRenderTarget(prevRT);
  for (const m of parts.mirrors) m.visible = true;
  visorMesh.visible = visorVis;
  renderer.xr.enabled = xrOn;
}

/* =====================================================================
   VR
   ===================================================================== */
const btnVR = document.getElementById('btnVR');
const vrSupported = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
async function enterVR() {
  const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] });
  await renderer.xr.setSession(s);
}
if (vrSupported) { btnVR.hidden = false; btnVR.addEventListener('click', enterVR); }
renderer.xr.addEventListener('sessionstart', () => {
  rig.add(camera);  // la cámara XR vive dentro del rig, sentado en el autoelevador
  camera.position.set(0, 0, 0); camera.quaternion.identity();
  visorMesh.visible = true;
  setTimeout(calibrate, 400);
  document.body.classList.add('xr');
  ambiente?.xr(true);
  emit('xr', { on: true });
});
renderer.xr.addEventListener('sessionend', () => {
  scene.add(camera);
  visorMesh.visible = false;
  camera.position.set(-6, 5, 10);
  document.body.classList.remove('xr');
  ambiente?.xr(false);
  emit('xr', { on: false });
});

/* =====================================================================
   API del motor para academia.js
   ===================================================================== */
function restoreWorld() {
  if (S.carried) dropPallet(true);
  for (const p of world.pallets) {
    scene.attach(p.node);
    p.node.matrix.copy(p.node.userData.home); p.node.matrix.decompose(p.node.position, p.node.quaternion, p.node.scale);
    p.node.updateMatrixWorld(true);
    p.kg = p.orig.kg; p.desc = p.orig.desc; p.lifted = false;
  }
  for (const c of world.cones) { c.down = false; c.t = 0; c.node.position.copy(c.home); c.node.rotation.set(0, 0, 0); }
  extraObstacles.length = 0;
  S.hits = 0; S.battery = 100;
}
function setConesVisible(on) { world.conesOn = on; for (const c of world.cones) c.node.visible = on; }
/** Pone las horquillas con el tope de las palas a la altura h (m) sobre el piso. */
function setForkHeight(h) {
  S.carr = 0; S.inner = 0; applyPose();
  const h0 = (() => { _v.set(0, BLADE.top, BLADE.heelZ); parts.forkL.localToWorld(_v); return _v.y; })();
  const d = Math.max(0, Math.min(CARR_MAX + INNER_MAX, h - h0));
  S.carr = Math.min(CARR_MAX, d); S.inner = d - S.carr; applyPose();
}
/** Distancia (en el marco de la raíz) desde el eje delantero hasta la punta y el talón de las horquillas. */
function forkReach() {
  const tip = parts.forkL.localToWorld(new THREE.Vector3(0, BLADE.top, BLADE.tipZ)); fk.worldToLocal(tip);
  const heel = parts.forkL.localToWorld(new THREE.Vector3(0, BLADE.top, BLADE.heelZ)); fk.worldToLocal(heel);
  return { tip: tip.z, heel: heel.z };
}
/** Coloca el autoelevador frente al lado de entrada de un pallet (el que mira hacia +Z del mundo). */
function placeInFront(p, distancia = 1, lateral = 0, angulo = 0) {
  p.node.updateMatrixWorld(true);
  const P = new THREE.Vector3().setFromMatrixPosition(p.node.matrixWorld);
  const n = new THREE.Vector3(0, 0, 1).transformDirection(p.node.matrixWorld).setY(0).normalize();
  if (n.z < 0) n.negate();
  const t = new THREE.Vector3(n.z, 0, -n.x);
  S.v = 0; S.wheel = 0; S.steer = 0; S.side = 0; S.tilt = 0;
  applyPose();
  const reach = forkReach();
  const yaw = Math.atan2(-n.x, -n.z) + angulo;
  const tipCenter = P.clone().addScaledVector(n, PAL.hl + distancia).addScaledVector(t, lateral);
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  S.yaw = yaw;
  S.pos.copy(tipCenter).addScaledVector(fwd, -reach.tip).setY(0);
  applyPose();
}
function palletBaseY(p) { p.node.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(p.node.matrixWorld).y; }
/** Deja el pallet tomado con las horquillas, a altura de traslado (para empezar un ejercicio con carga). */
function startCarrying(p, { pos, yaw, altura = 0.15 } = {}) {
  placeInFront(p, -1.1);
  setForkHeight(palletBaseY(p) + 0.105);
  S.carried = p; p.lifted = true;
  parts.carriage.attach(p.node);
  setForkHeight(palletBaseY(p) + 0.105 + altura);
  if (pos) { S.pos.set(pos[0], 0, pos[1]); S.yaw = yaw ?? S.yaw; applyPose(); }
  p.node.updateMatrixWorld(true);
}
function placePallet(p, x, z, y = 0, yaw = 0) {
  scene.attach(p.node);
  p.node.position.set(x, y, z); p.node.rotation.set(0, yaw, 0); p.node.updateMatrixWorld(true);
}
function vehicleState() {
  return { key: S.key, estop: S.estop, shuttle: S.shuttle, v: S.v };
}

const motor = {
  THREE, scene, camera, renderer, orbit, fk, parts, world, S, ctl, RACK, PAL, ROOM, SENDA, PASILLO, BLADE, L,
  on, emit, say, haptic, setShuttle, toggleKey, toggleEstop, honk, toggleCam, setCamMode, frameCamera, calibrate,
  applyPose, resetVehicle, restoreWorld, setConesVisible, setForkHeight, placeInFront, startCarrying, placePallet, palletBaseY,
  forkInPocket, forkHeight, palletBox, bodyBox, distToObb, supportUnder, dropPallet, dropLoadForward, palletByName, collides, shapes, obb, overlap,
  markPick, markDrop, auto, syncUI, fmtTime, vehicleState, extraObstacles, agregarFijo, luces: { hemi, sol: sun },
  get camMode() { return camMode; }, get xrPresenting() { return renderer.xr.isPresenting; }, vrSupported, enterVR,
  setHaptics(on) { hapticsOn = on; },
  visorTexto: null, seguridad: null,
};

/* =====================================================================
   Arranque
   ===================================================================== */
// los pallets pasan a ser hijos directos de la escena (se pueden reubicar libremente)
for (const p of world.pallets) scene.attach(p.node);
resetVehicle();
camera.position.copy(S.pos).add(new THREE.Vector3(-5.5, 4.2, 6.5));
camTarget.copy(S.pos); orbit.target.copy(S.pos); orbit.update();
syncUI();
// ambiente visual (luz, sombras, entorno, equipamiento) y luces del equipo, antes de la Academy
let ambiente = null;
ambiente = crearAmbiente(motor);
const lucesEquipo = crearLucesEquipo(motor);
motor.ambiente = ambiente; motor.lucesEquipo = lucesEquipo;
motor.calidad = (nivel) => { const n = nivel === 'auto' ? calidadAutomatica() : nivel; ambiente.aplicarCalidad(n); lucesEquipo.calidad(n); };
motor.calidad('auto');
obstaculosCam = ['Building', 'Racks'].map((n) => scene.getObjectByName(n)).filter(Boolean).concat(ambiente.grupo.children.filter((o) => /Almacenaje|RackLateral/.test(o.name)));
const academia = iniciarAcademia(motor);

const clock = new THREE.Timer();
let uiTick = 0;
renderer.setAnimationLoop((t) => {
  clock.update(t);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  updateHands();
  updateGamepad();
  if (!ctl.pausado) step(dt);
  academia.cuadro(dt, t / 1000);
  lucesEquipo.cuadro(dt);
  ambiente.cuadro();
  animateMarkers(t / 1000);
  uiTick += dt;
  if (uiTick > 0.2) { uiTick = 0; drawDash(); drawMarcha(); if (renderer.xr.isPresenting) drawVisor(); else updatePanel(); }
  renderMirrors();
  if (renderer.xr.isPresenting) visorMesh.visible = true;
  else updateDesktopCamera(dt);
  renderer.render(scene, camera);
  despuesDeDibujar();
});
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
if (DEBUG) Object.assign(window, { __ae: { ...motor, academia, ambiente, lucesEquipo, espejos, apuntarEspejo, agarrar, sostener, soltar, PALANCAS, INVERSOR, look, marchaMesh, LEVER_MAX, STEER_MAX, WHEEL_TURNS, renderOnce() { lucesEquipo.cuadro(1 / 60); drawDash(); drawMarcha(); updatePanel(); renderMirrors(); updateDesktopCamera(1); renderer.render(scene, camera); despuesDeDibujar(); }, pause() { renderer.setAnimationLoop(null); }, drawDash, step, tryPick, get taskIdx() { return academia.pasoIdx; } } });
