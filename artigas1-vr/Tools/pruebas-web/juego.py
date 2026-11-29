"""Pruebas de juego del simulador web de Artigas-1 en un navegador sin interfaz (Playwright + Chrome).

Juegan de verdad: simulan los dos controles del visor (posición, grip, gatillo, sticks y botones) y corren el
mismo bucle que el juego (`window.artigas1.avanzar`). Cubren manos, agarre y puntos de agarre, escáner, tablet,
contenedores, locomoción con los dos sticks, mapa y guía, las cinco actividades de punta a punta, el exterior y
la caminata espacial con su cable.

    cd web-dashboard/public && python3 -m http.server 8765 &
    pip install playwright && python3 artigas1-vr/Tools/pruebas-web/juego.py

Lo que NO prueban: un visor real. Los controles son objetos simulados; la comodidad, el rendimiento y la
orientación de las manos respecto del control físico hay que verlos en el Quest.

CHROME cambia el ejecutable (por defecto /usr/bin/google-chrome); URL, la dirección del simulador.
"""
import asyncio
import json
import os

from playwright.async_api import async_playwright

JS = r"""
async () => {
  const A = window.artigas1, T = A.THREE, L = A.loco, F = A.flotantes, G = A.gestor, I = A.inventario;
  A.renderer.setAnimationLoop(null);                  // las pruebas manejan el tiempo
  A.sonido.tocar = () => {};
  // Sprint 01: la sesión arranca con el panel de consentimiento delante; estas pruebas juegan en modo anónimo
  A.sesion.bienvenidaVista = true; A.sesion.anonimo();
  const R = [];
  window.__pruebas = R;                               // si una prueba revienta, se ve hasta dónde llegó
  const ok = (nombre, pasa, dato = '') => R.push({ nombre, pasa: !!pasa, dato });
  const fase = (nombre) => R.push({ fase: nombre });
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const DT = 1 / 72;
  const pasos = (n = 1, dt = DT) => { for (let i = 0; i < n; i++) A.avanzar(dt); };
  const seg = (s) => pasos(Math.round(s * 72));
  const cabeza = () => A.camera.getWorldPosition(new T.Vector3());

  // ---- visor simulado: dos controles con su gamepad
  A.renderer.xr.isPresenting = true;
  A.rig.quaternion.identity(); A.camera.rotation.set(0, 0, 0); A.camera.position.set(0, 0, 0);
  let pulsos = 0;
  const control = (i, lado) => {
    const g = A.renderer.xr.getControllerGrip(i), a = A.renderer.xr.getController(i);
    g.matrixAutoUpdate = a.matrixAutoUpdate = true;
    const gp = { buttons: Array.from({ length: 6 }, () => ({ value: 0, pressed: false })), axes: [0, 0, 0, 0], hapticActuators: [{ pulse: () => { pulsos++; return Promise.resolve(); } }] };
    g.dispatchEvent({ type: 'connected', data: { handedness: lado, gamepad: gp } });
    const h = { g, a, gp, mano: A.manos._porIndice[i], lado };
    h.boton = (n, v) => { gp.buttons[n].value = v; gp.buttons[n].pressed = v > 0.5; };
    h.grip = (v) => h.boton(1, v);
    h.gatillo = (v) => h.boton(0, v);
    h.stick = (x, y) => { gp.axes[2] = x; gp.axes[3] = y; };
    // `en` lleva la mano de un salto (es una prueba): se borra la velocidad que ese salto le daría a la mano
    h.en = (p) => { A.rig.updateWorldMatrix(true, false); g.position.copy(A.rig.worldToLocal(p.clone())); a.position.copy(g.position); const e = F._manos.get(h.mano); if (e) { e.previa.copy(p); e.velocidad.set(0, 0, 0); } };
    h.mover = (delta, cuadros) => { for (let i = 0; i < cuadros; i++) { g.position.addScaledVector(delta, 1 / cuadros); a.position.copy(g.position); pasos(1); } };
    h.apuntar = (objetivo) => {                      // rayo del control (para los paneles)
      A.rig.updateWorldMatrix(true, false);
      const o = a.getWorldPosition(new T.Vector3());
      const d = objetivo.clone().sub(o).normalize().applyQuaternion(A.rig.getWorldQuaternion(new T.Quaternion()).invert());
      a.quaternion.setFromUnitVectors(V(0, 0, -1), d);
    };
    h.clic = () => { h.gatillo(1); pasos(2); h.gatillo(0); pasos(2); };
    return h;
  };
  const izq = control(0, 'left'), der = control(1, 'right');
  const ubicar = (p) => { L.teletransportar(p.clone()); L.velocidad.set(0, 0, 0); izq.en(p.clone().add(V(-0.22, -0.25, -0.3))); der.en(p.clone().add(V(0.22, -0.25, -0.3))); };
  const soltar = (h) => { h.grip(0); h.gatillo(0); pasos(2); };
  const tomar = (h, f) => {
    soltar(h);
    h.en(f.posicion); pasos(2);
    h.grip(1); pasos(2);
    return h.mano.sostiene === f;
  };
  // amarra un contenedor apoyado: la mano libre junto al trinquete y tres veces el gatillo
  const amarrar = (h, c) => { soltar(h); h.en(A.amarres.posicionTrinquete(c)); pasos(2); for (let i = 0; i < 3; i++) h.clic(); return !!(c.datos.amarre && c.datos.amarre.amarrado); };
  const centroBoton = (panel, id) => {
    const b = panel.botones.find((x) => x.id === id);
    if (!b) return null;
    const c = panel.lienzo.canvas;
    panel.malla.updateWorldMatrix(true, false);
    return V(((b.x + b.w / 2) / c.width - 0.5) * panel.ancho, (0.5 - (b.y + b.h / 2) / c.height) * panel.alto, 0).applyMatrix4(panel.malla.matrixWorld);
  };
  /** Aprieta un botón de un panel con el rayo del control y su gatillo. */
  const apretar = (h, panel, id) => {
    pasos(1);
    const c = centroBoton(panel, id);
    if (!c) return false;
    h.apuntar(c); pasos(2);
    const sobre = panel.sobre === id;
    h.clic();
    return sobre;
  };
  /** Gira y corre el control para que la herramienta que lleva apunte a `objetivo` desde `distancia`. */
  const apuntarHerramienta = (h, objetivo, distancia, desde = null) => {
    const f = h.mano.sostiene, o = new T.Vector3(), d = new T.Vector3();
    for (let i = 0; i < 4; i++) {
      pasos(1);
      f.malla.updateWorldMatrix(true, false);
      o.copy(f.agarre.punta).applyMatrix4(f.malla.matrixWorld);
      d.copy(f.agarre.direccion).transformDirection(f.malla.matrixWorld);
      const origen = desde ? desde.clone() : objetivo.clone().addScaledVector(d, -distancia);
      const quiero = objetivo.clone().sub(origen).normalize();
      const q = new T.Quaternion().setFromUnitVectors(d, quiero);
      h.g.quaternion.premultiply(q);                  // el rig no está girado: mundo = local
      pasos(1);
      f.malla.updateWorldMatrix(true, false);
      o.copy(f.agarre.punta).applyMatrix4(f.malla.matrixWorld);
      h.g.position.add(A.rig.worldToLocal(origen.clone()).sub(A.rig.worldToLocal(o.clone())));
    }
    pasos(1);
  };
  const frenteDe = (b, afuera = 0) => { const m = b.inversa.clone().invert(); return V(b.centroLocal.x, b.centroLocal.y, b.centroLocal.z + b.mitad.z + afuera).applyMatrix4(m); };
  const leerBulto = (h, b) => {
    const frente = frenteDe(b), lejos = frenteDe(b, 0.55);
    L.teletransportar(frenteDe(b, 0.75)); L.velocidad.set(0, 0, 0);
    apuntarHerramienta(h, frente, 0.5, lejos);
    const n = A.escaneres.reduce((s, e) => s + e.lecturas, 0);
    h.clic();
    const e = A.escaneres.find((x) => x.flotante === h.mano.sostiene);
    return A.escaneres.reduce((s, x) => s + x.lecturas, 0) === n + 1 ? e.ultima : null;
  };

  // =========================================================================================== FASE 1
  fase('FASE 1 · Manos, agarre, escáner y contenedores');
  ubicar(V(0.1, 0.1, -0.2)); pasos(3);
  const M = A.manos;
  ok('manos: dos manos con los controles conectados', M.lista.length === 2 && M.mano('left') && M.mano('right'), M.lista.map((m) => m.lado).join(','));
  ok('manos: 18 piezas por mano (palma, pulgar y cuatro dedos de tres falanges); de respaldo, cápsulas y no cajas', M.malla.geometry.type === 'CapsuleGeometry' && M.malla.count === 3 * 21 + 9, M.malla.geometry.type);
  ok('manos: puños, brazos y cuerpo se dibujan en una llamada', M.malla.isInstancedMesh);
  ok('guante: cargó el modelo de Blender (una malla con piel de 16 huesos por mano, una llamada cada una)', M.guantes && M.guantes.length === 3 && M.guantes.every((g) => g.malla.isSkinnedMesh && g.huesos.length === 16) && M.verticesGuante > 2000, M.verticesGuante);
  ok('guante: sus huesos coinciden con la cinemática de las manos (menos de 0,5 mm)', M.desvioGuante < 0.0005, M.desvioGuante);
  const zonasG = (() => { const g = M.guantes[0].malla.geometry, c = g.attributes.color, vistos = new Set(); for (let i = 0; i < c.count; i += 7) vistos.add(`${c.getX(i).toFixed(2)},${c.getY(i).toFixed(2)},${c.getZ(i).toFixed(2)}`); return vistos.size; })();
  ok('guante: tela, goma de la palma, yemas, refuerzos de nudillos y puño (zonas de material)', zonasG >= 5, zonasG);
  const ponerPose = (h, nombre) => { const P = A.manosPoses; const meta = P[nombre]; h.mano.pose = { dedos: meta.dedos.map((x) => x.slice()), abanico: meta.abanico, pulgar: meta.pulgar.slice() }; };
  const estiramiento = (h) => {
    const gl = M.guantes[h.mano.indice]; gl.esqueleto.update(); const geo = gl.malla.geometry, n = geo.attributes.position.count, idx = geo.index.array;
    const A0 = [], A1 = []; const v = new T.Vector3();
    for (let i = 0; i < n; i++) { gl.malla.getVertexPosition(i, v); A1.push(v.clone()); A0.push(new T.Vector3().fromBufferAttribute(geo.attributes.position, i)); }
    let peor = 0, lejos = 0; const palma = new T.Vector3().setFromMatrixPosition(gl.huesos[0].matrixWorld);
    for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) peor = Math.max(peor, A1[a].distanceTo(A1[b]) / Math.max(1e-6, A0[a].distanceTo(A0[b])));
    for (const p of A1) lejos = Math.max(lejos, p.distanceTo(palma));
    return { peor: +peor.toFixed(2), lejos: +lejos.toFixed(3) };
  };
  const relajada = der.mano.pose.dedos.map((d) => d[0]);
  der.grip(1); seg(0.4);
  const senala = der.mano.pose.dedos.map((d) => +d[0].toFixed(2));
  ok('manos: con el grip, el índice queda extendido y los otros dedos se cierran (señalar)', senala[0] < 0.2 && senala[1] > 1.2 && senala[3] > 1.2, senala);
  der.gatillo(1); seg(0.4);
  const puno = der.mano.pose.dedos.map((d) => +d[0].toFixed(2));
  ok('manos: grip y gatillo cierran el puño', puno.every((x) => x > 1.2), puno);
  der.grip(0); der.gatillo(0.5); seg(0.4);
  ok('manos: el índice acompaña al gatillo con la mano libre', der.mano.pose.dedos[0][1] > relajada[0] + 0.2, +der.mano.pose.dedos[0][1].toFixed(2));
  der.gatillo(0); seg(0.4);
  ok('manos: al soltar vuelven a la pose relajada', Math.abs(der.mano.pose.dedos[1][0] - 0.28) < 0.03, +der.mano.pose.dedos[1][0].toFixed(2));
  const pi = new T.Vector3(), pd = new T.Vector3(), mm = new T.Matrix4();
  const gi = M.guantes[izq.mano.indice], gd = M.guantes[der.mano.indice];
  pi.setFromMatrixPosition(gi.huesos[0].matrixWorld); pd.setFromMatrixPosition(gd.huesos[0].matrixWorld);
  ok('manos: cada palma del guante está en su control', gi.malla.visible && gd.malla.visible && pi.distanceTo(izq.mano.posicion) < 0.06 && pd.distanceTo(der.mano.posicion) < 0.06, [+pi.distanceTo(izq.mano.posicion).toFixed(3), +pd.distanceTo(der.mano.posicion).toFixed(3)]);
  // deformación: en cada pose, ningún triángulo se estira de más y la malla sigue entera alrededor de la palma
  const deform = {};
  for (const nombre of ['abierta', 'relajada', 'puno', 'senalar', 'tableta']) { ponerPose(der, nombre); A.manos._poseObjetivo = () => ({ meta: A.manosPoses[nombre] }); A.manos.mostrar(0); deform[nombre] = estiramiento(der); }
  delete A.manos._poseObjetivo;
  ok('guante: se deforma sin romperse en las poses abierta, relajada, puño, señalar y tablet', Object.values(deform).every((d) => d.peor < 6.5 && d.lejos < 0.16), deform);
  pasos(2);

  // ---- brazos y cuerpo en primera persona
  ubicar(V(0.1, 0.1, -0.2)); pasos(2);
  const md = der.mano, mi = izq.mano;
  ok('cuerpo: cada mano sale de un brazo que llega al hombro (brazo 30 cm, antebrazo 27 cm)', Math.abs(md.codo.distanceTo(md.hombro) - 0.30) < 0.002 && Math.abs(md.codo.distanceTo(md.muneca) - 0.27) < 0.002 && Math.abs(mi.codo.distanceTo(mi.hombro) - 0.30) < 0.002, [+md.codo.distanceTo(md.hombro).toFixed(3), +md.codo.distanceTo(md.muneca).toFixed(3)]);
  ok('cuerpo: los hombros quedan a los lados y debajo de los ojos', md.hombro.x > cabeza().x + 0.15 && mi.hombro.x < cabeza().x - 0.15 && md.hombro.y < cabeza().y - 0.15, [+(md.hombro.x - cabeza().x).toFixed(2), +(md.hombro.y - cabeza().y).toFixed(2)]);
  ok('cuerpo: el codo dobla hacia abajo y afuera', md.codo.y < (md.hombro.y + md.muneca.y) / 2 && md.codo.x > (md.hombro.x + md.muneca.x) / 2 - 0.02, md.codo.toArray().map((x) => +x.toFixed(2)));
  der.en(cabeza().add(V(0.3, 0.2, -1.1))); pasos(2);
  const sobreLaRecta = md.codo.clone().sub(md.hombro).normalize().dot(md.muneca.clone().sub(md.hombro).normalize());
  ok('cuerpo: con la mano más lejos que el brazo, el brazo se estira y no se despega', sobreLaRecta > 0.9999 && md.hombro.distanceTo(md.muneca) > 0.6, +sobreLaRecta.toFixed(5));
  M.torso.updateMatrixWorld(true); const torso = new T.Box3().setFromObject(M.torso).getCenter(new T.Vector3());   // torso torneado (malla propia)
  M.malla.getMatrixAt(63 + 5, mm); const pierna = new T.Vector3().setFromMatrixPosition(mm);
  ok('cuerpo: torso y piernas debajo de la cabeza', torso.y < cabeza().y - 0.3 && Math.hypot(torso.x - cabeza().x, torso.z - cabeza().z) < 0.1 && pierna.y < torso.y - 0.4, [+(torso.y - cabeza().y).toFixed(2), +(pierna.y - cabeza().y).toFixed(2)]);
  const c1 = new T.Color(), c2 = new T.Color(); M.malla.getColorAt(21 + 18, c1); M.malla.getColorAt(21 + 5, c2);
  ok('manos: guante del traje (blanco, yemas de goma, puño celeste), no piel', c1.getHexString() === '74acdf' && c2.getHexString() === '6c7178' && M._material.color.getHexString() === 'ffffff', [c1.getHexString(), c2.getHexString()]);
  ubicar(V(0.1, 0.1, -0.2)); pasos(2);

  // ---- escáner: tomar, acomodo en la mano, pasar de mano
  const esc = A.escaneres[0], fe = esc.flotante;
  ubicar(fe.posicion.clone().add(V(-0.3, 0.1, 0.35)));
  izq.en(fe.posicion.clone().add(V(-0.5, 0, 0)));
  der.en(fe.posicion.clone().add(V(0.02, 0.0, 0.07))); pasos(2);
  ok('agarre: la mano cerca marca el objeto que puede tomar', der.mano.objetoCercano === fe);
  ok('escáner: se toma con el grip derecho', tomar(der, fe), fe.tipo);
  seg(0.5);
  const local = (mano, f) => { mano.objeto.updateWorldMatrix(true, false); f.malla.updateWorldMatrix(true, false); return new T.Matrix4().copy(mano.objeto.matrixWorld).invert().multiply(f.malla.matrixWorld); };
  const difAgarre = (mano, f, g) => {
    const p1 = new T.Vector3(), q1 = new T.Quaternion(), s1 = new T.Vector3(), p2 = new T.Vector3(), q2 = new T.Quaternion();
    local(mano, f).decompose(p1, q1, s1); g.decompose(p2, q2, s1);
    return [p1.distanceTo(p2), q1.angleTo(q2)];
  };
  let dif = difAgarre(der.mano, fe, fe.agarre.matriz);
  ok('escáner: se acomoda en la mano por su punto de agarre (posición y giro)', dif[0] < 0.002 && dif[1] < 0.01, dif.map((x) => +x.toFixed(4)));
  ok('escáner: la mano adopta la pose de pistola', der.mano.pose.dedos[1][0] > 0.9 && der.mano.pose.dedos[0][0] < 0.6, der.mano.pose.dedos.map((d) => +d[0].toFixed(2)));
  ok('agarre: vibra al tomar', pulsos > 0, pulsos);
  izq.en(fe.posicion); pasos(2); izq.grip(1); pasos(2);
  ok('agarre: pasa de una mano a la otra', izq.mano.sostiene === fe && der.mano.sostiene === null);
  der.grip(0); seg(0.5);
  dif = difAgarre(izq.mano, fe, fe.agarre.matrizIzquierda);
  ok('escáner: en la mano izquierda usa el agarre espejado', dif[0] < 0.002 && dif[1] < 0.01, dif.map((x) => +x.toFixed(4)));
  der.en(fe.posicion); pasos(2); der.grip(1); pasos(2); izq.grip(0); seg(0.5);

  // ---- lecturas
  const bRiv = I.bultos.find((b) => b.legible && /^RIV-E2/.test(b.ubicacion));
  izq.en(V(-0.5, -0.4, 0.3));
  let l = leerBulto(der, bRiv);
  ok('escáner: lee la etiqueta de un bulto del rack', l && l.ok && l.codigo === bRiv.codigo && l.ubicacion === bRiv.ubicacion, l && `${l.codigo} · ${l.ubicacion}`);
  ok('escáner: la lectura queda en el inventario', bRiv.escaneado === true && I.listado().find((f) => f.codigo === bRiv.codigo).escaneado);
  ok('escáner: muestra el aviso de confirmación', A.aviso.tono === 'ok' && A.aviso.texto.includes(bRiv.codigo), A.aviso.texto);
  ok('escáner: el índice aprieta el gatillo', (() => { der.gatillo(1); seg(0.3); const x = der.mano.pose.dedos[0][0]; der.gatillo(0); seg(0.2); return x > 0.65; })());
  // de costado: se ve la bolsa pero no la etiqueta
  const mB = bRiv.inversa.clone().invert();
  const costado = V(bRiv.centroLocal.x, bRiv.centroLocal.y + bRiv.mitad.y, bRiv.centroLocal.z).applyMatrix4(mB);
  const desdeCostado = V(bRiv.centroLocal.x, bRiv.centroLocal.y + bRiv.mitad.y + 0.3, bRiv.centroLocal.z).applyMatrix4(mB);
  apuntarHerramienta(der, costado, 0.3, desdeCostado);
  let n0 = esc.lecturas; der.clic();
  ok('escáner: de costado no ve la etiqueta', esc.lecturas === n0 + 1 && !esc.ultima.ok && (esc.ultima.motivo === 'sin_etiqueta' || esc.ultima.motivo === 'sin_lectura'), esc.ultima.motivo);
  // al vacío
  ubicar(V(0, 0, -2.0)); der.g.quaternion.identity(); pasos(1);
  apuntarHerramienta(der, V(0, 0, 0.4), 1.0, V(0, 0, -1.4));
  n0 = esc.lecturas; der.clic();
  ok('escáner: sin nada a 1,6 m informa «sin lectura» (mensaje de error)', esc.lecturas === n0 + 1 && esc.ultima.motivo === 'sin_lectura' && A.aviso.tono === 'error', esc.ultima.motivo);
  const ilegible = I.bultos.find((b) => !b.legible);
  l = leerBulto(der, ilegible);
  ok('escáner: una bolsa dañada da «etiqueta ilegible»', l && !l.ok && l.motivo === 'ilegible', l && l.motivo);
  // el haz se ve mientras se aprieta
  der.gatillo(0.4); pasos(2);
  ok('escáner: el haz se enciende con el gatillo y se apaga al soltarlo', esc.haz.visible && (() => { der.gatillo(0); seg(0.3); return !esc.haz.visible; })());

  // ---- acercar la mano no espanta el objeto; un manotazo sí lo empuja
  const suelto = I.contenedores[1];
  suelto.velocidad.set(0, 0, 0); suelto.libre = false;
  ubicar(suelto.posicion.clone().add(V(0, 0.1, 0.6))); izq.en(suelto.posicion.clone().add(V(0, 0, 0.45))); pasos(3);
  const pSuelto = suelto.posicion.clone();
  izq.mover(V(0, 0, -0.40), 96);                                         // 0,3 m/s hasta tocarlo
  ok('agarre: acercar la mano despacio no corre el objeto', suelto.posicion.distanceTo(pSuelto) < 0.01 && izq.mano.objetoCercano === suelto, +suelto.posicion.distanceTo(pSuelto).toFixed(4));
  izq.grip(1); pasos(2);
  ok('agarre: se toma aunque la mano no esté justo en el centro (tolerancia de 12 cm desde la superficie)', izq.mano.sostiene === suelto);
  izq.grip(0); pasos(2); suelto.velocidad.set(0, 0, 0);
  izq.en(suelto.posicion.clone().add(V(0, 0, 0.5))); pasos(3);
  izq.mover(V(0, 0, -0.5), 18);                                          // 2 m/s
  ok('agarre: un manotazo sí lo empuja', suelto.velocidad.z < -1.0, +suelto.velocidad.z.toFixed(2));
  suelto.velocidad.set(0, 0, 0); izq.en(V(-0.5, -0.4, 0.3));

  // ---- soltar con inercia
  ubicar(V(0, 0.1, -2.0)); der.en(V(0.2, 0.1, -2.3)); pasos(2);
  for (let i = 0; i < 12; i++) { der.g.position.z -= 0.012; pasos(1); }
  der.grip(0); pasos(1);
  ok('agarre: al soltar, el objeto conserva la velocidad de la mano', Math.abs(fe.velocidad.z + 0.864) < 0.15 && !fe.mano, +fe.velocidad.z.toFixed(3));
  seg(1.0);
  ok('agarre: el objeto suelto sigue por inercia y no atraviesa la estación', fe.posicion.z < -2.7 && Math.abs(fe.posicion.x) < 1.45, fe.posicion.toArray().map((x) => +x.toFixed(2)));

  // ---- contenedores
  const cont = I.contenedores[0], destino = I.huecos.find((h) => h.codigo === cont.datos.destino);
  ok('contenedores: cada uno tiene código y hueco de destino libre (los tanques de lastre van en cualquiera)', I.contenedores.length >= 3 && I.contenedores.filter((c) => !c.datos.lastre).every((c) => c.datos.codigo && I.huecos.some((h) => h.codigo === c.datos.destino && !h.ocupado)), I.contenedores.map((c) => `${c.datos.codigo}→${c.datos.destino}`));
  ubicar(cont.posicion.clone().add(V(0, 0.1, 0.5)));
  izq.en(cont.posicion.clone().add(V(0, 0, cont.radio * 0.5))); pasos(2);
  ok('contenedores: se toman con el grip (izquierdo)', (() => { izq.grip(1); pasos(2); return izq.mano.sostiene === cont; })());
  const antesQ = cont.malla.quaternion.clone();
  izq.g.quaternion.setFromAxisAngle(V(0, 1, 0), 0.9); pasos(2);
  ok('contenedores: giran con la mano', cont.malla.quaternion.angleTo(antesQ) > 0.6, +cont.malla.quaternion.angleTo(antesQ).toFixed(2));
  // lugar equivocado primero
  const otro = I.huecos.find((h) => !h.ocupado && h.codigo !== destino.codigo && !I.contenedores.some((c) => c.datos.destino === h.codigo));
  ubicar(V(0, otro.posicion.y, otro.posicion.z));
  izq.en(otro.posicion.clone()); pasos(3);
  const desfase = cont.posicion.clone().sub(izq.mano.posicion);
  izq.en(otro.posicion.clone().sub(desfase)); pasos(3);
  izq.grip(0); pasos(2);
  ok('contenedores: en un hueco que no es el suyo queda puesto pero avisa el error', cont.fijo && cont.datos.hueco === otro && A.aviso.tono === 'error', A.aviso.texto);
  // se retira y va al correcto
  izq.en(cont.posicion); pasos(2); izq.grip(1); pasos(2);
  ok('contenedores: al retirarlo el hueco queda libre', izq.mano.sostiene === cont && !otro.ocupado && !cont.datos.hueco);
  ubicar(V(0, destino.posicion.y, destino.posicion.z));
  izq.en(destino.posicion.clone()); pasos(3);
  izq.en(destino.posicion.clone().sub(cont.posicion.clone().sub(izq.mano.posicion)).add(V(0.1, 0.05, 0.05))); pasos(3);
  izq.grip(0); pasos(2);
  ok('contenedores: soltado cerca de su hueco queda apoyado en él, con la correa floja', cont.fijo && cont.datos.hueco === destino && destino.ocupado && cont.posicion.distanceTo(destino.posicion) < 1e-6 && cont.datos.correa.visible, A.aviso.texto);
  const am = cont.datos.amarre;
  ok('amarre: apoyado todavía no está amarrado (correa ámbar, trinquete a la vista)', am && !am.amarrado && am.dientes === 0 && am.trinquete.visible && am.correa.material.color.getHex() === 0xf2b600, am && am.correa.material.color.getHexString());
  ok('amarre: la tablet lo muestra sin amarrar', I.listado().find((f) => f.codigo === cont.datos.codigo).ubicacion === `${destino.codigo} (sin amarrar)`);
  ok('amarre: el trinquete está del lado del pasillo', A.amarres.posicionTrinquete(cont).length() < cont.posicion.length() || Math.hypot(A.amarres.posicionTrinquete(cont).x, A.amarres.posicionTrinquete(cont).y) < Math.hypot(cont.posicion.x, cont.posicion.y));
  soltar(izq); izq.en(A.amarres.posicionTrinquete(cont)); pasos(2); izq.clic();
  ok('amarre: cada gatillo junto al trinquete es un diente (y no abre el mapa)', am.dientes === 1 && !am.amarrado && !A.mapa.abierto, am.dientes);
  izq.clic(); izq.clic();
  ok('amarre: con tres dientes queda amarrado (luz verde, correa tensa)', am.amarrado && am.luz.material.color.getHex() === 0x3ecf6e && !A.mapa.abierto, A.aviso.texto);
  izq.clic();
  ok('amarre: amarrado, más gatillos no hacen nada', am.dientes === 3);
  seg(2);
  ok('contenedores: amarrado, no deriva', cont.posicion.distanceTo(destino.posicion) < 1e-6);
  ok('contenedores: la tablet lo lista en su ubicación', I.listado().find((f) => f.codigo === cont.datos.codigo).ubicacion === destino.codigo);

  // ---- herramientas con punto de agarre
  const porTipo = (t) => F.objetos.find((f) => f.tipo === t && !f.mano);
  const tipos = ['linterna', 'destornillador', 'llave', 'inspector', 'medidor', 'radio', 'tarjeta', 'tablet'];
  const faltan = [], mal = [];
  for (const t of tipos) {
    const f = porTipo(t);
    if (!f) { faltan.push(t); continue; }
    ubicar(f.posicion.clone().add(V(f.posicion.x > 0 ? -0.4 : 0.4, 0.1, 0.2)));
    if (!tomar(der, f)) { mal.push(`${t}: no se toma`); continue; }
    seg(0.5);
    const d2 = difAgarre(der.mano, f, f.agarre.matriz);
    if (d2[0] > 0.002 || d2[1] > 0.01) mal.push(`${t}: no se acomoda`);
    const esperada = f.agarre.pose;
    if (!esperada) mal.push(`${t}: sin pose`);
    soltar(der); pasos(2);
  }
  ok('herramientas: existen linterna, destornillador, llave, inspector, medidor, radio, tarjeta y tablet', faltan.length === 0, faltan);
  ok('herramientas: todas se toman y se acomodan por su punto de agarre', mal.length === 0, mal);
  const lin = porTipo('linterna');
  ubicar(lin.posicion.clone().add(V(-0.3, 0.1, 0.2))); tomar(der, lin); seg(0.3);
  der.gatillo(1); pasos(2); const hazSi = lin.datos.haz.visible; der.gatillo(0); pasos(2);
  ok('linterna: el gatillo enciende el haz', hazSi && !lin.datos.haz.visible);
  soltar(der);
  A.acciones.reunirHerramientas(); pasos(2);
  ok('herramientas: «reunir» las devuelve a su lugar', F.objetos.filter((f) => f.datos && f.datos.herramienta).every((f) => f.fijo && f.posicion.distanceTo(f.casa) < 1e-6));

  // ---- tablet
  const tab = A.tablets[0], ft = F.objetos.find((f) => f.datos && f.datos.tablet === tab);
  ubicar(ft.posicion.clone().add(V(0.3, 0.1, 0.3)));
  ok('tablet: se toma con la izquierda', tomar(izq, ft));
  izq.g.quaternion.setFromAxisAngle(V(1, 0, 0), 1.0); seg(0.5);        // control sostenido de forma natural: el mango hacia arriba y adelante
  const frenteTablet = () => { tab.panel.malla.updateWorldMatrix(true, false); return V(0, 0, 1).transformDirection(tab.panel.malla.matrixWorld); };
  ok('tablet: sostenida de forma natural, la pantalla mira al usuario', frenteTablet().z > 0.4 && frenteTablet().y > 0.3, frenteTablet().toArray().map((x) => +x.toFixed(2)));
  der.en(tab.panel.malla.getWorldPosition(new T.Vector3()).addScaledVector(frenteTablet(), 0.3).add(V(0.12, 0, 0))); pasos(2);
  ok('tablet: abre en el menú con sus secciones', tab.pagina === 'inicio' && tab.panel.botones.length >= 4, tab.panel.botones.map((b) => b.id));
  const paginas = tab.panel.botones.filter((b) => b.id.startsWith('ir:')).map((b) => b.id.slice(3));
  const abiertas = [];
  for (const p of paginas) {
    if (apretar(der, tab.panel, `ir:${p}`) && tab.pagina === p) abiertas.push(p);
    apretar(der, tab.panel, 'volver');
  }
  ok('tablet: cada sección se abre apuntando con la otra mano y el gatillo', abiertas.length === paginas.length && paginas.length >= 4, abiertas);
  ok('tablet: el gatillo sobre un botón no abre el mapa', !A.mapa.abierto);
  apretar(der, tab.panel, 'ir:inventario');
  ok('tablet: el inventario muestra bultos y contenedores', tab.pagina === 'inventario' && I.listado().length > 100, I.listado().length);
  apretar(der, tab.panel, 'volver'); apretar(der, tab.panel, 'ir:ajustes');
  const giroAntes = A.ajustes.giro; apretar(der, tab.panel, 'giro');
  ok('tablet: los ajustes cambian (giro suave / por pasos)', A.ajustes.giro !== giroAntes, A.ajustes.giro);
  apretar(der, tab.panel, 'giro');
  const tunelAntes = A.ajustes.tunel; apretar(der, tab.panel, 'tunel');
  ok('tablet: el túnel se elige en los ajustes (apagado, suave, medio, fuerte)', A.ajustes.tunel !== tunelAntes, `${tunelAntes} → ${A.ajustes.tunel}`);
  for (let i = 0; i < 3; i++) apretar(der, tab.panel, 'tunel');
  const vistas = []; for (let i = 0; i < 4; i++) { apretar(der, tab.panel, 'vertical'); vistas.push(A.ajustes.giroVertical ? A.ajustes.limiteInclinacion : 0); }
  ok('tablet: mirar arriba y abajo con el stick se apaga o se elige el límite (45°, 60°, 80°)', JSON.stringify(vistas) === '[0,45,60,80]', vistas);
  const zm = A.ajustes.zonaMuerta; apretar(der, tab.panel, 'zona+');
  ok('tablet: la zona muerta del stick se ajusta', Math.abs(A.ajustes.zonaMuerta - zm - 0.05) < 1e-9, A.ajustes.zonaMuerta);
  apretar(der, tab.panel, 'zona-');
  // con el dedo
  apretar(der, tab.panel, 'volver'); pasos(2);
  const cb = centroBoton(tab.panel, 'ir:modulos') || centroBoton(tab.panel, `ir:${paginas[0]}`);
  const nrm = V(0, 0, 1).transformDirection(tab.panel.malla.matrixWorld);
  const idDedo = tab.panel.botones.find((b) => centroBoton(tab.panel, b.id).distanceTo(cb) < 1e-6).id;
  der.a.quaternion.setFromUnitVectors(V(0, 0, -1), nrm.clone());       // el rayo no apunta a la tablet
  for (let i = 0; i < 30; i++) {                                         // acerca la punta del índice al botón
    const falta = cb.clone().addScaledVector(nrm, 0.02 - i * 0.001).sub(der.mano.punta);
    der.g.position.add(falta.applyQuaternion(A.rig.quaternion.clone().invert())); pasos(1);
    if (tab.pagina !== 'inicio') break;
  }
  ok('tablet: los botones también se aprietan tocándolos con el índice', tab.pagina === idDedo.slice(3), tab.pagina);
  soltar(izq); izq.g.quaternion.identity(); A.acciones.reunirHerramientas(); pasos(2);

  // =========================================================================================== FASE 2
  fase('FASE 2 · Locomoción con los dos sticks, mapa y guía');
  ok('confort: de fábrica, giro por pasos con parpadeo a los costados y arriba o abajo (hasta 80°), zona muerta 20 % y túnel medio', JSON.stringify([A.ajustes.giro, A.ajustes.giroVertical, A.ajustes.limiteInclinacion, A.ajustes.zonaMuerta, A.ajustes.tunel]) === JSON.stringify(['pasos', true, 80, 0.2, 'medio']), [A.ajustes.giro, A.ajustes.giroVertical, A.ajustes.limiteInclinacion, A.ajustes.zonaMuerta, A.ajustes.tunel]);
  A.ajustes.giro = 'suave'; A.ajustes.sensibilidad = 1; A.ajustes.velocidad = 1; A.ajustes.giroVertical = true; A.ajustes.frenoAsistido = false;
  ubicar(V(0, 0, -2.0)); der.g.quaternion.identity(); der.a.quaternion.identity(); pasos(2);
  izq.stick(0, -1); pasos(1);
  const v1 = L.velocidad.length(); seg(0.5);
  const v2 = L.velocidad.clone();
  ok('stick izquierdo: acelera de a poco hacia donde se mira (sin saltos de velocidad)', v1 < 0.05 && v2.z < -0.3 && Math.abs(v2.x) < 0.02 && Math.abs(v2.y) < 0.02, [+v1.toFixed(3), +v2.z.toFixed(3)]);
  seg(3);
  ok('stick izquierdo: la velocidad tiene tope', L.velocidad.length() <= L.p.velocidadEmpuje + 0.02, +L.velocidad.length().toFixed(3));
  izq.stick(0, 0); const vInercia = L.velocidad.length(); seg(0.5);
  ok('0G: al soltar el stick el cuerpo sigue por inercia', L.velocidad.length() > vInercia * 0.9, +L.velocidad.length().toFixed(3));
  der.boton(4, 1); seg(2.5); der.boton(4, 0);
  ok('botón A: freno (se detiene en unos 2 s, sin frenazo)', L.velocidad.length() < 0.02, +L.velocidad.length().toFixed(4));
  ubicar(V(0, 0, -2.0)); izq.stick(1, 0); seg(0.6); izq.stick(0, 0);
  ok('stick izquierdo: de costado', L.velocidad.x > 0.3 && Math.abs(L.velocidad.z) < 0.02, +L.velocidad.x.toFixed(3));
  ubicar(V(0, 0, -2.0)); izq.stick(0.7, -0.7); seg(0.6); izq.stick(0, 0);
  ok('stick izquierdo: en diagonal', L.velocidad.x > 0.2 && L.velocidad.z < -0.2, [+L.velocidad.x.toFixed(2), +L.velocidad.z.toFixed(2)]);
  ubicar(V(0, 0, -2.0)); izq.boton(5, 1); seg(0.6); izq.boton(5, 0);
  const sube = L.velocidad.y; ubicar(V(0, 0, -2.0)); izq.boton(4, 1); seg(0.6); izq.boton(4, 0);
  ok('botones Y / X: subir y bajar', sube > 0.3 && L.velocidad.y < -0.3, [+sube.toFixed(2), +L.velocidad.y.toFixed(2)]);
  // mirar hacia arriba y avanzar: sube
  ubicar(V(0, 0, -2.0)); A.camera.rotation.set(0.7, 0, 0); pasos(1); izq.stick(0, -1); seg(0.6); izq.stick(0, 0);
  ok('stick izquierdo: sigue la mirada también en vertical (mirando arriba, sube)', L.velocidad.y > 0.2 && L.velocidad.z < -0.2, [+L.velocidad.y.toFixed(2), +L.velocidad.z.toFixed(2)]);
  A.camera.rotation.set(0, 0, 0);
  // giro: alrededor de la cabeza, que no se mueve
  ubicar(V(0, 0, -2.0)); A.camera.position.set(0.15, 0.1, -0.1); pasos(1);
  const c0 = cabeza(), dir0 = A.camera.getWorldDirection(new T.Vector3());
  der.stick(1, 0); pasos(1); const g1 = A.camera.getWorldDirection(new T.Vector3()).angleTo(dir0); seg(1); der.stick(0, 0); seg(0.6);
  const dir1 = A.camera.getWorldDirection(new T.Vector3());
  ok('stick derecho: gira a la derecha, con arranque suave', g1 < 0.01 && dir1.x > 0.8, [+g1.toFixed(4), +dir1.x.toFixed(2)]);
  ok('stick derecho: la cabeza no se mueve al girar (se respeta el seguimiento)', cabeza().distanceTo(c0) < 0.002, +cabeza().distanceTo(c0).toFixed(5));
  const dirA = A.camera.getWorldDirection(new T.Vector3());
  der.stick(0, -1); seg(0.8); der.stick(0, 0); seg(0.6);
  ok('stick derecho: mira hacia arriba', A.camera.getWorldDirection(new T.Vector3()).y > dirA.y + 0.4 && cabeza().distanceTo(c0) < 0.003, +A.camera.getWorldDirection(new T.Vector3()).y.toFixed(2));
  der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2);
  ok('botón B: endereza el cuerpo', Math.abs(V(0, 1, 0).applyQuaternion(A.rig.quaternion).y - 1) < 1e-4 && cabeza().distanceTo(c0) < 0.003);
  // ---- confort (como Mission: ISS): giro por pasos con parpadeo a negro y túnel al moverse
  const C = A.confort, velo = C._velo.material, tunel = { get value() { return C.fuerza; } };
  A.ajustes.giro = 'pasos'; seg(0.3); const dB = A.camera.getWorldDirection(new T.Vector3()); const c0b = cabeza();
  der.stick(1, 0); pasos(1);
  const nada = A.camera.getWorldDirection(new T.Vector3()).angleTo(dB), opa1 = velo.opacity;
  const historia = [];
  for (let i = 0; i < 30; i++) { pasos(1); historia.push([+velo.opacity.toFixed(2), +A.camera.getWorldDirection(new T.Vector3()).angleTo(dB).toFixed(3)]); }
  const paso1 = A.camera.getWorldDirection(new T.Vector3()).angleTo(dB);
  seg(0.5); const paso2 = A.camera.getWorldDirection(new T.Vector3()).angleTo(dB); der.stick(0, 0); pasos(3);
  ok('giro por pasos: 30° por empujón, uno solo hasta soltar el stick', Math.abs(paso1 - Math.PI / 6) < 0.01 && Math.abs(paso2 - Math.PI / 6) < 0.01, [+(paso1 * 57.3).toFixed(1), +(paso2 * 57.3).toFixed(1)]);
  ok('confort: al empujar el stick la vista empieza a fundirse a negro y todavía no gira', nada < 1e-6 && opa1 > 0 && opa1 < 1, [nada, +opa1.toFixed(2)]);
  const vistoGirando = historia.filter(([o, ang]) => ang > 1e-4 && ang < Math.PI / 6 - 1e-3);
  ok('confort: el giro se hace entero con la pantalla en negro (nunca se ve rotar)', C.opacidadAlGirar === 1 && vistoGirando.length === 0 && historia.filter(([o, ang]) => ang > 0.01).every(([o], i, arr) => i > 0 || o === 1), C.opacidadAlGirar);
  const tParpadeo = (C.p.cierre + C.p.negro + C.p.apertura) * 1000;
  ok('confort: el parpadeo dura menos de un quinto de segundo y la vista vuelve sola', tParpadeo <= 200 && velo.opacity === 0 && !C._velo.visible, `${tParpadeo.toFixed(0)} ms`);
  ok('confort: el parpadeo no mueve la cabeza', cabeza().distanceTo(c0b) < 0.002, +cabeza().distanceTo(c0b).toFixed(4));
  const girosAntes = C.giros; der.stick(1, 0); pasos(1); der.stick(0, 0); pasos(1); der.stick(1, 0); pasos(1); der.stick(0, 0); seg(0.5);
  ok('confort: empujones muy seguidos no encadenan giros durante el parpadeo', C.giros === girosAntes + 1, C.giros - girosAntes);
  // ---- mirar arriba y abajo con el stick derecho (mismo sistema: saltos con parpadeo)
  der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2);
  A.camera.position.set(0.04, 0.02, -0.05); A.camera.quaternion.setFromEuler(new T.Euler(0.15, 0.4, 0.05, 'YXZ')); pasos(1);
  const qCabeza = A.camera.quaternion.clone(), pCabeza = A.camera.position.clone(), cV = cabeza();
  const elev = () => Math.asin(THREE_CLAMP(A.camera.getWorldDirection(new T.Vector3()).y));
  function THREE_CLAMP(v) { return Math.max(-1, Math.min(1, v)); }
  const e0 = elev(), dV = A.camera.getWorldDirection(new T.Vector3());
  der.stick(0, -1); pasos(1);
  const opaV = velo.opacity, nadaV = A.camera.getWorldDirection(new T.Vector3()).angleTo(dV);
  const histV = []; for (let i = 0; i < 30; i++) { pasos(1); histV.push(A.camera.getWorldDirection(new T.Vector3()).angleTo(dV)); }
  der.stick(0, 0); seg(0.3);
  const e1 = elev();
  ok('vertical: stick derecho arriba sube la vista 20°', Math.abs((e1 - e0) - Math.PI / 9) < 0.02, +((e1 - e0) * 57.3).toFixed(1));
  ok('vertical: con el mismo parpadeo que el giro (se funde a negro antes y nunca se ve inclinar)', nadaV < 1e-6 && opaV > 0 && opaV < 1 && C.opacidadAlGirar === 1 && histV.filter((a) => a > 1e-4 && a < Math.PI / 9 - 2e-3).length === 0, +opaV.toFixed(2));
  der.stick(0, 1); seg(0.4); der.stick(0, 0); seg(0.3); der.stick(0, 1); seg(0.4); der.stick(0, 0); seg(0.3);
  const e2 = elev();
  ok('vertical: stick derecho abajo baja la vista 20° por empujón', Math.abs((e1 - e2) - 2 * Math.PI / 9) < 0.03, +((e1 - e2) * 57.3).toFixed(1));
  ok('vertical: el seguimiento de la cabeza queda intacto (la cámara la mueve solo el visor) y la cabeza no se desplaza', A.camera.quaternion.angleTo(qCabeza) < 1e-9 && A.camera.position.distanceTo(pCabeza) < 1e-9 && cabeza().distanceTo(cV) < 0.002, +cabeza().distanceTo(cV).toFixed(4));
  // combinar: girar a los costados y arriba/abajo muchas veces no rola la vista
  // (con la cabeza girada 23° y mirando 9° arriba respecto del cuerpo, sin inclinarla de costado)
  der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2);
  A.camera.quaternion.setFromEuler(new T.Euler(0.15, 0.4, 0, 'YXZ')); pasos(1);
  const secuencia = [[1, 0], [0, -1], [1, 0], [0, -1], [-1, 0], [0, 1], [1, 0], [0, -1], [1, 0], [0, 1], [-1, 0], [0, -1]];
  let rollMax = 0;
  for (const [x, y] of secuencia) {
    der.stick(x, y); seg(0.35); der.stick(0, 0); seg(0.25);
    A.camera.updateWorldMatrix(true, false);
    rollMax = Math.max(rollMax, Math.abs(V(0, 0, 0).setFromMatrixColumn(A.camera.matrixWorld, 0).normalize().y));
  }
  ok('vertical: combinado con los giros y la cabeza girada, la vista nunca queda rolada (el «derecho» de la vista sigue horizontal)', rollMax < 1e-3, +rollMax.toFixed(5));
  ok('vertical: el giro horizontal sigue funcionando después de inclinar (30° alrededor del arriba de la estación)', (() => { const a = A.camera.getWorldDirection(new T.Vector3()); const h0 = Math.atan2(a.x, a.z); der.stick(1, 0); seg(0.35); der.stick(0, 0); seg(0.25); const b = A.camera.getWorldDirection(new T.Vector3()); let dh = Math.atan2(b.x, b.z) - h0; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); return Math.abs(Math.abs(dh) - Math.PI / 6) < 0.02; })());
  // límite de inclinación
  der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2); A.camera.quaternion.identity(); A.camera.position.set(0, 0, 0); pasos(1);
  for (let i = 0; i < 6; i++) { der.stick(0, -1); seg(0.35); der.stick(0, 0); seg(0.25); }
  const tope = A.inclinacionDelCuerpo() * 57.3;
  ok('vertical: se detiene en el límite de inclinación (80°) aunque se siga empujando', Math.abs(tope - 80) < 0.5, +tope.toFixed(1));
  const girosTope = C.giros; der.stick(0, -1); seg(0.35); der.stick(0, 0); seg(0.25);
  ok('vertical: en el tope no parpadea en vano (avisa con una vibración)', C.giros === girosTope);
  der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2);
  A.ajustes.limiteInclinacion = 45; for (let i = 0; i < 4; i++) { der.stick(0, 1); seg(0.35); der.stick(0, 0); seg(0.25); }
  ok('vertical: el límite se ajusta (45°)', Math.abs(A.inclinacionDelCuerpo() * 57.3 - 45) < 0.5, +(A.inclinacionDelCuerpo() * 57.3).toFixed(1));
  A.ajustes.limiteInclinacion = 80; der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2);
  A.ajustes.giroVertical = false; const dOff = A.camera.getWorldDirection(new T.Vector3()); der.stick(0, -1); seg(0.6); der.stick(0, 0); seg(0.3);
  ok('vertical: se puede apagar (queda solo la cabeza)', A.camera.getWorldDirection(new T.Vector3()).angleTo(dOff) < 1e-6);
  A.ajustes.giroVertical = true;
  // zona muerta: un empujón chico no hace nada; en suave, la respuesta es progresiva y con tope de velocidad
  A.ajustes.giro = 'suave'; A.ajustes.zonaMuerta = 0.2;
  const dZ = A.camera.getWorldDirection(new T.Vector3()); der.stick(0.18, 0.18); seg(1); der.stick(0, 0); seg(0.5);
  ok('suave: dentro de la zona muerta el stick no gira', A.camera.getWorldDirection(new T.Vector3()).angleTo(dZ) < 1e-6);
  const velocidadDe = (x, y) => { der.stick(x, y); seg(0.8); const a = A.camera.getWorldDirection(new T.Vector3()); pasos(7); const b = A.camera.getWorldDirection(new T.Vector3()); der.stick(0, 0); seg(0.6); der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2); return a.angleTo(b) / (7 / 72) * 57.3; };
  const v50 = velocidadDe(0.6, 0), v100 = velocidadDe(1, 0), vv = velocidadDe(0, -1);
  ok('suave: respuesta progresiva (a 60 % del recorrido, menos de un tercio de la velocidad)', v50 < v100 / 3 && v50 > 1, [+v50.toFixed(1), +v100.toFixed(1)]);
  ok('suave: velocidad angular con tope (95°/s a los costados, 55°/s arriba y abajo)', Math.abs(v100 - 95) < 4 && Math.abs(vv - 55) < 4, [+v100.toFixed(1), +vv.toFixed(1)]);
  const a0 = A.camera.getWorldDirection(new T.Vector3()); der.stick(0, -1); pasos(1); const arranque = A.camera.getWorldDirection(new T.Vector3()).angleTo(a0) * 72 * 57.3; der.stick(0, 0); seg(0.6);
  ok('suave: el giro vertical arranca de a poco (sin saltos)', arranque < 10, +arranque.toFixed(2));
  A.ajustes.giro = 'pasos'; der.boton(5, 1); pasos(2); der.boton(5, 0); pasos(2); A.camera.quaternion.identity(); A.camera.position.set(0, 0, 0);
  A.ajustes.tunel = 'medio'; ubicar(V(0, 0, -2.0)); seg(3);
  ok('túnel: quieto no hay túnel', tunel.value === 0 && !C._tunel.visible);
  izq.stick(0, -1); seg(1.5);
  const fMov = tunel.value;
  ok('túnel: moviéndose se cierra la periferia', C._tunel.visible && fMov > 0.6 && fMov <= 0.8 + 1e-6, +fMov.toFixed(2));
  izq.stick(0, 0); der.boton(4, 1); seg(2.5); der.boton(4, 0); seg(2.5);
  ok('túnel: al frenar se vuelve a abrir', tunel.value === 0 && !C._tunel.visible, +tunel.value.toFixed(3));
  A.ajustes.tunel = 'apagado'; ubicar(V(0, 0, -2.0)); izq.stick(0, -1); seg(1.5); izq.stick(0, 0);
  ok('túnel: se puede apagar desde los ajustes', tunel.value === 0 && !C._tunel.visible);
  der.boton(4, 1); seg(2.5); der.boton(4, 0);
  A.ajustes.tunel = 'medio'; A.ajustes.giro = 'suave'; A.ajustes.giroVertical = true;
  A.ajustes.sensibilidad = 2; const dC = A.camera.getWorldDirection(new T.Vector3()); der.stick(1, 0); seg(0.5); der.stick(0, 0); const rapido = A.camera.getWorldDirection(new T.Vector3()).angleTo(dC); seg(0.6);
  A.ajustes.sensibilidad = 0.5; const dD = A.camera.getWorldDirection(new T.Vector3()); der.stick(1, 0); seg(0.5); der.stick(0, 0); const lento = A.camera.getWorldDirection(new T.Vector3()).angleTo(dD); seg(0.6);
  ok('sensibilidad de giro ajustable', rapido > lento * 2.5, [+rapido.toFixed(2), +lento.toFixed(2)]);
  A.ajustes.sensibilidad = 1; A.rig.quaternion.identity(); A.camera.position.set(0, 0, 0);
  A.ajustes.velocidad = 0.5; ubicar(V(0, 0, -1.0)); izq.stick(0, -1); seg(4); const vLenta = L.velocidad.length(); izq.stick(0, 0);
  A.ajustes.velocidad = 1.5; ubicar(V(0, 0, -1.0)); izq.stick(0, -1); seg(4); const vRapida = L.velocidad.length(); izq.stick(0, 0);
  ok('velocidad máxima ajustable', vRapida > vLenta * 2, [+vLenta.toFixed(2), +vRapida.toFixed(2)]);
  A.ajustes.velocidad = 1;
  // las paredes siguen siendo sólidas con el stick
  // contra la consola de recepción de Colonia: las manos chocan con su pantalla, pero en movimiento no aprietan
  ubicar(V(0, 0.5, -6.0)); izq.stick(1, 0); seg(5); izq.stick(0, 0);
  ok('con el stick tampoco se atraviesan las paredes', cabeza().x <= 1.2 - L.p.radioCabeza + 0.01, +cabeza().x.toFixed(3));
  ok('paneles: deslizarse contra una consola no aprieta sus botones (en movimiento el dedo no cuenta)', !G.activa, G.activa && G.activa.id);
  // impulso desde una baranda
  const bar = A.estacion.barandas.segmentos.find((s) => s.a.z < -0.5 && s.b.z > -4.5 || s.b.z < -0.5 && s.a.z > -4.5);
  const pb = bar.a.clone().lerp(bar.b, 0.5);
  ubicar(pb.clone().add(V(pb.x > 0 ? -0.35 : 0.35, pb.y > 0 ? -0.3 : 0.3, 0)));
  der.en(pb); pasos(2); der.grip(1); pasos(2);
  ok('barandas: la mano derecha se agarra con el grip', der.mano.agarre && der.mano.agarre.tipo === 'baranda', der.mano.agarre && der.mano.agarre.tipo);
  const cA = cabeza(); for (let i = 0; i < 10; i++) { der.g.position.z += 0.01; pasos(1); }
  const corrido = cabeza().sub(cA);
  der.grip(0); pasos(2);
  ok('barandas: tirar de la mano mueve el cuerpo al revés y al soltar queda el impulso', corrido.z < -0.05 && L.velocidad.z < -0.3, [+corrido.z.toFixed(3), +L.velocidad.z.toFixed(3)]);

  // ---- mapa: tablet en la mano izquierda mientras se aprieta el gatillo
  ubicar(V(0.1, 0.1, -2.0)); A.navegacion.cancelar(); pasos(2);
  const qNatural = new T.Quaternion().setFromEuler(new T.Euler(-0.35, 0.15, 0, 'YXZ'));
  izq.g.quaternion.copy(qNatural); izq.a.quaternion.copy(qNatural); izq.en(cabeza().add(V(-0.16, -0.30, -0.34))); pasos(1);
  izq.gatillo(0.4); pasos(3);
  ok('mapa: una presión leve del gatillo izquierdo no lo abre', !A.mapa.abierto);
  izq.gatillo(1); seg(0.4);
  const pm = A.mapa.panel.malla, tablet = A.mapa.tablet;
  const centroTab = () => { tablet.updateWorldMatrix(true, true); return new T.Vector3().setFromMatrixPosition(tablet.matrixWorld); };
  const normalTab = () => V(0, 0, 1).transformDirection(tablet.matrixWorld);
  ok('mapa: mientras se aprieta el gatillo izquierdo aparece como tablet en esa mano', A.mapa.abierto && A.mapa.modo === 'mano' && A.mapa.mano === izq.mano && pm.visible && tablet.visible && A.mapa.cuerpo.visible);
  const dMano = centroTab().distanceTo(izq.mano.posicion), dCab = centroTab().distanceTo(cabeza());
  ok('mapa: la tablet está en la mano (a menos de 25 cm del control) y a distancia de lectura', dMano < 0.25 && dCab > 0.3 && dCab < 0.8, [+dMano.toFixed(3), +dCab.toFixed(2)]);
  const mira = normalTab().dot(cabeza().sub(centroTab()).normalize());
  ok('mapa: la pantalla mira a los ojos', mira > 0.97, +mira.toFixed(2));
  A.mapa.cuerpo.geometry.computeBoundingBox(); const tam = A.mapa.cuerpo.geometry.boundingBox.getSize(new T.Vector3());
  ok('mapa: tablet de tamaño de mano (unos 33 × 22 cm, delgada)', Math.max(tam.x, tam.y, tam.z) < 0.4 && Math.min(tam.x, tam.y, tam.z) < 0.04, tam.toArray().map((x) => +x.toFixed(3)));
  ok('mapa: la mano izquierda toma la pose de sostener la tablet y no agarra ni señala', izq.mano.sostieneMapa && izq.mano.ocupada && !izq.mano.cerrada && !izq.mano.apunta);
  // sigue a la mano en el mismo cuadro, sin retraso
  // la mano queda en el mismo lugar del borde de la tablet en el mismo cuadro (la orientación sale de los ojos)
  const manoEnTab = () => izq.mano.posicion.clone().applyMatrix4(tablet.matrixWorld.clone().invert());
  const enTab0 = manoEnTab(); const cTab0 = centroTab(); const haciaTab = V(0.05, 0.04, -0.03);
  izq.en(izq.mano.posicion.clone().add(haciaTab)); pasos(1);
  const corridaTab = centroTab().sub(cTab0);
  ok('mapa: sigue al control en el mismo cuadro (sin retraso ni temblor)', manoEnTab().distanceTo(enTab0) < 0.002 && corridaTab.length() > 0.04, [+manoEnTab().distanceTo(enTab0).toFixed(4), +corridaTab.length().toFixed(3)]);
  // en el visor el marco del control depende de cómo se agarre: con la muñeca girada (o el control apuntando al
  // piso, como pasaba en el Quest) la pantalla tiene que aparecer igual mirando a los ojos, sin girar la mano
  const miradas = [];
  for (const e of [[-0.15, 0.35, 0.1], [-1.2, 0, 0], [0.4, -0.5, 0.8], [-0.6, 0.9, -1.1]]) {
    const q = new T.Quaternion().setFromEuler(new T.Euler(...e, 'YXZ'));
    izq.g.quaternion.copy(q); izq.a.quaternion.copy(q); pasos(1);
    miradas.push(+normalTab().dot(cabeza().sub(centroTab()).normalize()).toFixed(3));
  }
  izq.g.quaternion.copy(qNatural); izq.a.quaternion.copy(qNatural); pasos(1);
  ok('mapa: con la muñeca en cualquier postura la pantalla aparece mirando a los ojos', miradas.every((x) => x > 0.97), miradas);
  const arribaTab = V(0, 1, 0).transformDirection(tablet.matrixWorld), arribaCuerpo = V(0, 1, 0).applyQuaternion(A.rig.quaternion);
  const ladoTab = V(1, 0, 0).transformDirection(tablet.matrixWorld);
  ok('mapa: la tablet queda derecha (no se ladea: su borde de abajo es horizontal para el cuerpo)', Math.abs(ladoTab.dot(arribaCuerpo)) < 0.02 && arribaTab.dot(arribaCuerpo) > 0.5, [+ladoTab.dot(arribaCuerpo).toFixed(3), +arribaTab.dot(arribaCuerpo).toFixed(2)]);
  ok('mapa: no queda metido en una pared', A.estacion.colisiones.puntoMasCercano(centroTab(), 0.12, new T.Vector3()) === Infinity);
  ok('mapa: marca el módulo actual', A.navegacion.actual === 'rivera' && A.mapa._estadoDe('rivera') === 'actual', A.navegacion.actual);
  const lugares = A.mapa.panel.botones.filter((b) => b.id.startsWith('lugar:')).map((b) => b.id.slice(6));
  ok('mapa: tiene los seis módulos, la esclusa y los tres puntos del exterior', ['carguero', 'colonia', 'rivera', 'nodo', 'tacuarembo', 'cupula', 'esclusa', 'junta_solar', 'antena', 'conector_radiador'].every((x) => lugares.includes(x)), lugares);
  der.en(cabeza().add(V(0.2, -0.22, -0.25))); pasos(1);
  const elegidos = [];
  for (const id of ['colonia', 'cupula', 'antena', 'tacuarembo']) { apretar(der, A.mapa.panel, `lugar:${id}`); if (A.mapa.seleccion === id) elegidos.push(id); }
  ok('mapa: los módulos se seleccionan con el rayo de la mano derecha', elegidos.length === 4, elegidos);
  ok('mapa: el gatillo derecho sobre el mapa no lo cierra', A.mapa.abierto);
  apretar(der, A.mapa.panel, 'lugar:colonia');
  ok('mapa: «guiarme» arma la ruta física', apretar(der, A.mapa.panel, 'guiar') && A.navegacion.destino === 'colonia' && A.navegacion.distancia > 2, +A.navegacion.distancia.toFixed(2));
  izq.gatillo(0); pasos(2); seg(0.4);
  ok('mapa: al soltar el gatillo izquierdo se guarda', !A.mapa.abierto && !tablet.visible);
  ok('mapa: al guardarlo la mano queda libre otra vez', !izq.mano.ocupada && !izq.mano.sostieneMapa);
  izq.gatillo(1); seg(0.2);
  izq.gatillo(0); pasos(2);
  izq.g.quaternion.identity(); izq.a.quaternion.identity();
  // seguir la guía volando con el stick
  let llego = ''; const alLlegar = A.navegacion.alLlegar; A.navegacion.alLlegar = (id) => { llego = id; alLlegar(id); };
  const dist0 = A.navegacion.distancia;
  ubicar(V(0, 0, -2.5)); A.rig.quaternion.identity(); let t = 0;
  for (; t < 30 && !llego; t += 0.25) {
    const meta = V(...[-0.2, 0.15, -5.6]).sub(cabeza());
    const d = meta.length(); meta.normalize();
    izq.stick(meta.x, meta.z); izq.boton(5, meta.y > 0.2 ? 1 : 0); izq.boton(4, meta.y < -0.2 ? 1 : 0);
    der.boton(4, d < 0.8 ? 1 : 0);
    seg(0.25);
  }
  izq.stick(0, 0); izq.boton(4, 0); izq.boton(5, 0); der.boton(4, 0);
  ok('guía: se llega a Colonia por el pasillo, pasando la escotilla, y avisa la llegada', llego === 'colonia' && A.navegacion.actual === 'colonia', `${llego} en ${t.toFixed(1)} s (${dist0.toFixed(1)} m)`);
  ok('mapa: registra los módulos visitados', A.navegacion.visitados.has('rivera') && A.navegacion.visitados.has('colonia'), [...A.navegacion.visitados]);
  A.navegacion.alLlegar = alLlegar;
  // traslado con fundido
  izq.en(cabeza().add(V(-0.16, -0.30, -0.34))); izq.g.quaternion.copy(qNatural); izq.a.quaternion.copy(qNatural); izq.gatillo(1); seg(0.4);
  der.en(cabeza().add(V(0.2, -0.22, -0.25))); pasos(1);
  apretar(der, A.mapa.panel, 'lugar:tacuarembo'); apretar(der, A.mapa.panel, 'ir');
  ok('traslado: hay un fundido antes de mover', A.transicion.activa && A.navegacion.actual === 'colonia');
  seg(2.5);
  ok('traslado: deja en el módulo elegido y cierra el mapa', A.navegacion.actual === 'tacuarembo' && !A.transicion.activa && !A.mapa.abierto, A.navegacion.actual);
  izq.gatillo(0); izq.g.quaternion.identity(); izq.a.quaternion.identity(); pasos(2);
  ok('traslado: con el gatillo todavía apretado el mapa no se vuelve a abrir solo', !A.mapa.abierto);
  A.rig.quaternion.identity();

  // =========================================================================================== FASE 3
  fase('FASE 3 · Actividades: acceso, inicio, juego completo y resultados');
  const E = (id) => G.obtener(id).estado;
  const terminal = (id, n = 0) => A.terminales.filter((t) => t.nombre === `Terminal_${id}`)[n];
  const frenteA = (panel, d) => { panel.malla.updateWorldMatrix(true, false); return panel.malla.getWorldPosition(new T.Vector3()).addScaledVector(V(0, 0, 1).transformDirection(panel.malla.matrixWorld), d); };
  const cerrarInforme = () => { if (!A.panelInforme.malla.visible) return false; der.en(cabeza().add(V(0.2, -0.2, -0.15))); return apretar(der, A.panelInforme, 'cerrar') && !A.panelInforme.malla.visible; };
  const leerContenedor = (h, c) => {
    const haciaElEje = V(-c.posicion.x, -c.posicion.y, 0); if (haciaElEje.lengthSq() < 0.01) haciaElEje.set(0, 0, 1); haciaElEje.normalize();
    L.teletransportar(c.posicion.clone().addScaledVector(haciaElEje, 0.8)); L.velocidad.set(0, 0, 0);
    apuntarHerramienta(h, c.posicion.clone(), 0.5, c.posicion.clone().addScaledVector(haciaElEje, c.radio + 0.35));
    h.clic();
    return A.escaneres.find((x) => x.flotante === h.mano.sostiene).ultima;
  };
  const colocar = (h, c, hueco) => {
    c.velocidad.set(0, 0, 0);
    // el cuerpo se para del lado del pasillo y se deja asentar antes de estirar la mano
    const alEje = V(-c.posicion.x, -c.posicion.y, 0); if (alEje.lengthSq() < 0.01) alEje.set(0, 0, 1); alEje.normalize();
    L.teletransportar(c.posicion.clone().addScaledVector(alEje, 0.55)); L.velocidad.set(0, 0, 0); pasos(3); L.velocidad.set(0, 0, 0);
    h.en(c.posicion.clone().addScaledVector(alEje, c.radio * 0.5)); pasos(2); h.grip(1); pasos(2);
    if (h.mano.sostiene !== c) return `no se pudo tomar (cerca: ${h.mano.objetoCercano && h.mano.objetoCercano.malla.name}; sostiene: ${h.mano.sostiene && h.mano.sostiene.malla.name}; agarre: ${h.mano.agarre && h.mano.agarre.tipo}; baranda a ${A.estacion.barandas.masCercana(h.mano.posicion, 0.5, new T.Vector3()).toFixed(2)}; visible ${c.malla.visible}; mano a ${h.mano.posicion.distanceTo(c.posicion).toFixed(2)}; dueño: ${c.mano && c.mano.lado}; cerrada ${h.mano.cerrada})`;
    L.teletransportar(V(0, hueco.posicion.y, hueco.posicion.z)); L.velocidad.set(0, 0, 0); pasos(3); L.velocidad.set(0, 0, 0);
    h.en(hueco.posicion.clone()); pasos(3);
    h.en(hueco.posicion.clone().sub(c.posicion.clone().sub(h.mano.posicion))); pasos(3);
    h.grip(0); pasos(2);
    return c.datos.hueco === hueco ? '' : 'no quedó en el hueco';
  };
  ok('gestor: nueve actividades registradas; la caminata espacial y la misión del ala arrancan bloqueadas y el resto disponible', G.lista().length === 9 && E('eva') === 'BLOQUEADA' && ['recepcion', 'almacenamiento', 'inventario', 'mantenimiento', 'balance', 'descarga', 'filtro'].every((x) => E(x) === 'DISPONIBLE') && E('ala_solar') === 'BLOQUEADA', G.lista().map((a) => `${a.id}:${a.estado}`));
  ok('acceso: hay un terminal físico por actividad (nueve paneles; balance, descarga y filtro usan las pantallas del kit)', A.terminales.length === 9 && ['recepcion', 'almacenamiento', 'inventario', 'mantenimiento', 'eva', 'balance', 'descarga', 'filtro'].every((x) => terminal(x)), A.terminales.map((t) => t.nombre));

  // ---- RECEPCIÓN: se inicia desde el terminal de Colonia
  let term = terminal('recepcion');
  ubicar(frenteA(term, 0.9)); der.en(frenteA(term, 0.5).add(V(0.1, -0.1, 0)));
  ok('recepción: el botón INICIAR del terminal responde al rayo y al gatillo', apretar(der, term, 'iniciar') && G.activa && G.activa.id === 'recepcion' && E('recepcion') === 'ACTIVA');
  ok('recepción: al iniciar aparecen las instrucciones', A.panelInforme.malla.visible && A.panelInforme.botones.some((b) => b.id === 'cerrar'));
  ok('recepción: las instrucciones se cierran con su botón', cerrarInforme());
  let act = G.obtener('recepcion');
  ok('recepción: seis pasos (cinco bultos del manifiesto y una discrepancia)', act.pasos.length === 6 && act.pasos.slice(0, 5).every((p) => I.porCodigo.has(p.id)), act.pasos.map((p) => p.id));
  // pausa y reanudación desde el terminal
  ubicar(frenteA(term, 0.9)); der.en(frenteA(term, 0.5).add(V(0.1, -0.1, 0)));
  apretar(der, term, 'pausar'); const tPausa = act.tiempo; seg(1);
  ok('recepción: PAUSAR detiene el reloj', E('recepcion') === 'PAUSADA' && act.tiempo === tPausa);
  apretar(der, term, 'seguir'); seg(0.5);
  ok('recepción: SEGUIR la reanuda', E('recepcion') === 'ACTIVA' && act.tiempo > tPausa);
  A.acciones.reunirHerramientas(); pasos(2);
  ubicar(fe.posicion.clone().add(V(-0.3, 0.1, 0.35))); ok('recepción: se toma la pistola lectora', tomar(der, fe)); seg(0.4);
  izq.en(V(-0.4, -0.5, -9));
  const ajeno = I.bultos.find((b) => b.legible && b.ubicacion.startsWith('RIV'));
  leerBulto(der, ajeno);
  ok('recepción: escanear un bulto que no está en el manifiesto cuenta un error', act.errores === 1 && A.aviso.tono === 'error', A.aviso.texto);
  for (const p of act.pasos.slice(0, 5)) leerBulto(der, I.porCodigo.get(p.id));
  ok('recepción: los cinco bultos del manifiesto quedan recibidos al escanearlos', act.hechos === 5 && E('recepcion') === 'ACTIVA', act.hechos);
  leerBulto(der, I.porCodigo.get(act.pasos[0].id));
  ok('recepción: repetir un bulto no suma pasos ni errores', act.hechos === 5 && act.errores === 1);
  leerBulto(der, I.bultos.find((b) => !b.legible));
  ok('recepción: la discrepancia la completa', E('recepcion') === 'COMPLETADA' && !G.activa && act.resultado?.completada, act.resultado);
  ok('recepción: se muestra el resumen con puntaje, tiempo y errores', A.panelInforme.malla.visible && act.resultado?.puntaje === 90 && act.resultado.errores === 1 && act.resultado.pasos === 6, act.resultado?.puntaje);
  cerrarInforme();

  // ---- ALMACENAMIENTO: se inicia desde la tablet
  soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  ubicar(ft.posicion.clone().add(V(0.3, 0.1, 0.3))); tomar(izq, ft); izq.g.quaternion.setFromAxisAngle(V(1, 0, 0), 1.0); seg(0.5);
  der.en(tab.panel.malla.getWorldPosition(new T.Vector3()).addScaledVector(frenteTablet(), 0.3).add(V(0.12, 0, 0))); pasos(2);
  if (tab.pagina !== 'inicio') apretar(der, tab.panel, 'volver');
  apretar(der, tab.panel, 'ir:ordenes');
  ok('almacenamiento: se inicia desde las órdenes de trabajo de la tablet', apretar(der, tab.panel, 'inicio:almacenamiento') && E('almacenamiento') === 'ACTIVA');
  ok('gestor: con una actividad en curso no se puede iniciar otra', G.impedimento('inventario') !== '' && !G.iniciar('inventario'), G.impedimento('inventario'));
  cerrarInforme(); soltar(izq); izq.g.quaternion.identity(); A.acciones.reunirHerramientas(); pasos(2);
  act = G.obtener('almacenamiento');
  ok('almacenamiento: tres contenedores para guardar', act.pasos.length === 3, act.pasos.map((p) => p.texto));
  ubicar(fe.posicion.clone().add(V(-0.3, 0.1, 0.35))); tomar(der, fe); seg(0.4);
  const fallas = [];
  act.pasos.forEach((p, i) => {
    const c = I.contenedores.find((x) => x.datos.codigo === p.id), h = I.huecos.find((x) => x.codigo === c.datos.destino);
    const lec = leerContenedor(der, c);
    if (!lec || !lec.ok || lec.codigo !== p.id || lec.destino !== h.codigo) fallas.push(`${p.id}: lectura ${lec && lec.motivo}`);
    if (i === 0) {
      const otroHueco = I.huecos.find((x) => !x.ocupado && x.codigo !== h.codigo && !I.contenedores.some((k) => k.datos.destino === x.codigo));
      const r1 = colocar(izq, c, otroHueco);
      if (r1 || act.errores !== 1) fallas.push(`${p.id}: lugar equivocado ${r1} errores ${act.errores}`);
    }
    const r2 = colocar(izq, c, h);
    if (r2) fallas.push(`${p.id}: ${r2}`);
    if (act.pasos[i].hecho) fallas.push(`${p.id}: se cumplió sin amarrar`);
    if (!amarrar(izq, c)) fallas.push(`${p.id}: no se amarró (${c.datos.amarre && c.datos.amarre.dientes} dientes)`);
    if (!act.pasos[i].hecho && E('almacenamiento') === 'ACTIVA') fallas.push(`${p.id}: amarrado pero el paso no se cumplió`);
  });
  ok('almacenamiento: la pistola dice el hueco de cada contenedor; apoyarlo ahí y amarrarlo con el trinquete cumple el paso (con un error a propósito)', fallas.length === 0 && act.errores === 1, fallas);
  ok('almacenamiento: completada, con su resumen', E('almacenamiento') === 'COMPLETADA' && act.resultado?.pasos === 3 && A.panelInforme.malla.visible, act.resultado);
  cerrarInforme();

  // ---- INVENTARIO: se inicia desde el mapa
  // con una herramienta en la mano derecha, el mapa se abre flotante (tecla M o botón de la tablet de muñeca)
  ubicar(V(0.1, 0.1, -2.0)); izq.en(V(-0.2, -0.3, -2.2)); pasos(2);
  A.mapa.abrir(A.camera, A.estacion.colisiones); seg(0.4);
  ok('mapa: también se abre flotante delante, mirando al usuario, entre 50 cm y 1 m', A.mapa.modo === 'flotante' && !A.mapa.cuerpo.visible && (() => { const c = new T.Vector3().setFromMatrixPosition(A.mapa.panel.malla.matrixWorld), d = c.distanceTo(cabeza()); return d > 0.45 && d < 1.0 && V(0, 0, 1).transformDirection(A.mapa.panel.malla.matrixWorld).dot(cabeza().sub(c).normalize()) > 0.95; })());
  ok('mapa: la mano que lleva una herramienta no apunta a los paneles (su gatillo es de la herramienta)', (() => { der.en(cabeza().add(V(0.25, -0.2, -0.2))); const antes = esc.lecturas; apretar(der, A.mapa.panel, 'lugar:colonia'); return A.mapa.seleccion !== 'colonia' && esc.lecturas === antes + 1; })());
  izq.en(cabeza().add(V(-0.25, -0.2, -0.2))); apretar(izq, A.mapa.panel, 'lugar:rivera');
  ok('inventario: se inicia desde el mapa con la mano izquierda (actividad del módulo seleccionado)', apretar(izq, A.mapa.panel, 'act:inventario') && E('inventario') === 'ACTIVA' && !A.mapa.abierto);
  ok('mapa: el gatillo izquierdo sobre un botón no cierra ni reabre el mapa', !A.mapa.abierto);
  soltar(der); izq.en(cabeza().add(V(-0.2, -0.2, -0.15))); apretar(izq, A.panelInforme, 'cerrar'); izq.en(V(-0.4, -0.5, -9));
  ubicar(fe.posicion.clone().add(V(-0.3, 0.1, 0.35))); tomar(der, fe); seg(0.4); izq.en(V(-0.4, -0.5, -9));
  act = G.obtener('inventario');
  const estante = act.datos.estante;
  ok('inventario: el conteo es de una estantería de Rivera', /^RIV-E\d$/.test(estante) && act.pasos.length >= 4, `${estante}: ${act.pasos.length} bultos`);
  leerBulto(der, I.bultos.find((b) => b.legible && b.ubicacion.startsWith('RIV-B')));
  ok('inventario: un bulto de otra estantería cuenta como error', act.errores === 1, A.aviso.texto);
  for (const p of act.pasos.slice()) leerBulto(der, I.porCodigo.get(p.id));
  ok('inventario: escaneados todos, queda completada', E('inventario') === 'COMPLETADA' && act.resultado?.pasos === act.resultado?.total, act.resultado);
  cerrarInforme(); soltar(der); A.acciones.reunirHerramientas(); pasos(2);

  // ---- MANTENIMIENTO: terminal del taller
  term = terminal('mantenimiento');
  ubicar(frenteA(term, 0.9)); der.en(frenteA(term, 0.5).add(V(0.1, -0.1, 0)));
  ok('mantenimiento: se inicia desde el terminal del taller', apretar(der, term, 'iniciar') && E('mantenimiento') === 'ACTIVA');
  cerrarInforme();
  act = G.obtener('mantenimiento');
  const adentro = (t) => F.objetos.find((f) => f.tipo === t && !f.mano && Math.abs(f.posicion.x) < 1.5);
  ok('mantenimiento: cinco puntos marcados, cada uno con su herramienta (también el destornillador)', act.pasos.length === 5 && A.inspecciones.puntos.filter((p) => p.activo).length === 5 && A.inspecciones.marcas.count === 5 && A.inspecciones.punto('tapa_tablero').herramienta === 'destornillador', A.inspecciones.puntos.filter((p) => p.activo).map((p) => `${p.id}:${p.herramienta}`));
  const trabajar = (h, punto, s) => {
    const f = h.mano.sostiene, aDistancia = ['linterna', 'inspector', 'escaner'].includes(f.tipo);
    const haciaElEje = V(-punto.posicion.x, -punto.posicion.y, 0).normalize();
    L.teletransportar(punto.posicion.clone().addScaledVector(haciaElEje, 0.8)); L.velocidad.set(0, 0, 0);
    apuntarHerramienta(h, punto.posicion.clone(), 0.5, punto.posicion.clone().addScaledVector(haciaElEje, aDistancia ? 0.5 : 0.06));
    h.gatillo(1); seg(s); h.gatillo(0); pasos(2);
  };
  // carteles de los puntos: se ven desde cerca, encima de todo, con la herramienta que piden
  ubicar(V(0.1, 0.1, 4.6)); pasos(2);
  const carteles = A.inspecciones.puntos.filter((p) => p.activo).map((p) => p.cartel.malla);
  ok('mantenimiento: cada punto tiene un cartel visible, encima de todo, con la herramienta que pide', carteles.length === 5 && carteles.every((c) => c.visible && c.material.depthTest === false));
  // la herramienta en la mano no atraviesa la pared aunque la mano sí
  const llaveT = adentro('llave');
  ubicar(llaveT.posicion.clone().add(V(-0.4, 0.1, 0.2))); tomar(der, llaveT); seg(0.4);
  der.en(V(0.85, 0.0, 5.3)); pasos(2); A.rig.quaternion.identity(); der.mover(V(0.9, 0, 0), 4); pasos(2);   // la mano entra 50 cm en la pared en 4 cuadros
  const dentroPared = A.estacion.colisiones.puntoMasCercano(llaveT.posicion, 0.035, new T.Vector3()) !== Infinity;
  ok('herramientas: con la mano metida en la pared, la herramienta queda apoyada del lado de adentro', !dentroPared && llaveT.posicion.x < 1.3 && llaveT.apoyada, llaveT.posicion.toArray().map((x) => +x.toFixed(3)));
  soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  const pFiltro = A.inspecciones.punto('filtro_co2');
  ubicar(adentro('medidor').posicion.clone().add(V(-0.4, 0.1, 0.2))); tomar(der, adentro('medidor')); seg(0.4);
  trabajar(der, pFiltro, 1.0);
  ok('mantenimiento: con la herramienta equivocada no avanza y cuenta un error', !pFiltro.hecho && act.errores === 1 && pFiltro.avance === 0, A.aviso.texto);
  soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  const cortado = A.inspecciones.punto('soporte_vital');
  ubicar(adentro('inspector').posicion.clone().add(V(-0.4, 0.1, 0.2))); tomar(der, adentro('inspector')); seg(0.4);
  trabajar(der, cortado, 0.7);
  const avanceParcial = cortado.avance;
  // con la herramienta correcta en el punto pero sin apretar, se recuerda usar el gatillo
  const pistaAntes = A.aviso.texto;
  { const h = der, punto = cortado; const haciaElEje = V(-punto.posicion.x, -punto.posicion.y, 0).normalize();
    L.teletransportar(punto.posicion.clone().addScaledVector(haciaElEje, 0.8)); L.velocidad.set(0, 0, 0);
    apuntarHerramienta(h, punto.posicion.clone(), 0.5, punto.posicion.clone().addScaledVector(haciaElEje, 0.5)); seg(2.0); }
  ok('mantenimiento: con la herramienta correcta y sin apretar, avisa que hay que mantener el gatillo', /gatillo/.test(A.aviso.texto) && A.aviso.texto !== pistaAntes, A.aviso.texto);
  ok('mantenimiento: soltar el gatillo antes de tiempo no completa el punto', !cortado.hecho && avanceParcial > 0.2 && avanceParcial < 0.8, +avanceParcial.toFixed(2));
  soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  const hechosM = [];
  for (const p of A.inspecciones.puntos.filter((x) => x.activo)) {
    const h = adentro(p.herramienta);
    ubicar(h.posicion.clone().add(V(h.posicion.x > 0 ? -0.4 : 0.4, 0.1, 0.2)));
    if (!tomar(der, h)) { hechosM.push(`${p.id}: no se toma ${p.herramienta}`); continue; }
    seg(0.4); trabajar(der, p, p.segundos + 1.2);
    if (!act.pasos.find((x) => x.id === p.id).hecho) hechosM.push(`${p.id}: sin completar (${p.avance.toFixed(2)})`);
    soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  }
  ok('mantenimiento: los cinco puntos se completan con linterna, inspector, medidor, llave y destornillador', hechosM.length === 0, hechosM);
  ok('mantenimiento: completada; se apagan las marcas', E('mantenimiento') === 'COMPLETADA' && (() => { pasos(2); return A.inspecciones.marcas.count === 0; })(), act.resultado);
  ok('gestor: al completar el mantenimiento se desbloquea la caminata espacial', E('eva') === 'DISPONIBLE');
  cerrarInforme();
  // abandono y falla por tiempo
  G.iniciar('inventario'); G.abandonar();
  ok('gestor: DEJAR una actividad la devuelve a disponible sin resultado nuevo', !G.activa && E('inventario') === 'DISPONIBLE');
  cerrarInforme();

  // =========================================================================================== FASE 4
  fase('FASE 4 · Exterior de la estación');
  const X = A.exterior;
  ok('exterior: no se dibuja desde los módulos cerrados', !X.grupo.visible);
  ubicar(V(0.05, -1.95, 2.11)); pasos(3);
  ok('exterior: se ve desde la Cúpula', A.navegacion.actual === 'cupula' && X.grupo.visible);
  let tri = 0; X.grupo.traverse((o) => { if (o.isMesh && o.geometry) tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  let mallas = 0, mision = 0;
  const deMision = (o) => { for (let q = o; q; q = q.parent) if (q.userData.mision) return true; return false; };
  X.grupo.traverse((o) => { if (o.isMesh) { if (deMision(o)) mision++; else mallas++; } });
  ok('exterior: modelo completo en pocas mallas', mallas <= 12 && tri > 5000, `${mallas} mallas, ${Math.round(tri)} triángulos`);
  ok('exterior: el equipo de la misión del ala (brazo, dos unidades, conector, luz y torquímetro) suma pocas mallas', mision <= 16, `${mision} mallas`);
  ok('exterior: detalle con presupuesto de Quest 2 (entre 20.000 y 60.000 triángulos, sin luces de escena)', tri > 20000 && tri < 60000 && X.material.isShaderMaterial, Math.round(tri));
  const tiposX = new Set(); X.grupo.traverse((o) => { if (o.isMesh && o.geometry.attributes.aTipo) { const t = o.geometry.attributes.aTipo; for (let i = 0; i < t.count; i += 3) tiposX.add(t.getX(i)); } });
  ok('exterior: materiales diferenciados (manta térmica, metal, radiador, vidrio, celdas solares, señales, luces y balizas)', [1, 2, 3, 4, 5, 6, 7, 8].every((t) => tiposX.has(t)), [...tiposX].sort());
  ok('exterior: la señalética es un atlas de una sola textura con mipmaps', X.atlas && X.atlas.image.width === 2048 && X.atlas.generateMipmaps && X.material.uniforms.uAtlas.value === X.atlas);
  ok('exterior: puntos de anclaje numerados (A1 en la esclusa y cinco más en la ruta)', X.anclajes.length >= 6 && X.anclajes[0].distanceTo(A.ESCLUSA ? A.ESCLUSA.ancla : X.anclajes[0]) < 1e-6, X.anclajes.length);
  ok('exterior: las alas solares conservan su giro y su detalle (mástil reticulado, bisagras, cajas)', X.paneles.alas.every((a) => a.geometry.attributes.position.count / 3 > 2000), X.paneles.alas.map((a) => Math.round(a.geometry.attributes.position.count / 3)));
  const caja = new T.Box3().setFromObject(A.estacion.grupo), cajaX = new T.Box3().setFromObject(X.grupo);
  ok('exterior: envuelve al interior (los cascos cubren los seis módulos)', cajaX.min.z <= caja.min.z + 0.3 && cajaX.max.z >= caja.max.z - 0.3 && cajaX.max.x > 2 && cajaX.max.y > 2, [cajaX.min, cajaX.max].map((v) => v.toArray().map((x) => +x.toFixed(1))));
  ok('paneles solares: dos alas sobre su mástil', X.paneles.alas.length >= 2, X.paneles.alas.length);
  const err0 = X.paneles.error; for (let i = 0; i < 72 * 30; i++) X.actualizar(1 / 72);
  ok('paneles solares: giran hasta quedar de frente al sol (maniobra a 6°/s, seguimiento a 2,2°/s, por el camino corto)', err0 > 40 && X.paneles.error < 3, [+err0.toFixed(1), +X.paneles.error.toFixed(2)]);
  const anguloAntes = X.paneles.angulo; for (let i = 0; i < 72 * 20; i++) X.actualizar(1 / 72);
  ok('paneles solares: después siguen al sol con un movimiento mínimo', Math.abs(X.paneles.angulo - anguloAntes) > 1e-4 && Math.abs(X.paneles.angulo - anguloAntes) < 0.08, +(X.paneles.angulo - anguloAntes).toFixed(4));
  const an = X.antenas.antenas; const ac0 = an.map((a) => a.acimut); let seMueve = false, sePara = false;
  for (let i = 0; i < 72 * 120; i++) { X.actualizar(1 / 72); if (X.antenas.enMovimiento) seMueve = true; else if (seMueve) sePara = true; }
  ok('antenas: hay al menos dos, giran hacia un objetivo nuevo y se detienen al alcanzarlo', an.length >= 2 && seMueve && sePara && an.some((a, i) => Math.abs(a.acimut - ac0[i]) > 0.3), an.map((a) => +a.acimut.toFixed(2)));
  ok('exterior: pasamanos para la caminata', X.pasamanos.length >= 20, X.pasamanos.length);
  const lado = V(2.4, 0, 2.0), abajo = V(0, -2.4, 2.0); X.colisiones.activo = true;
  const tocaLado = X.colisiones.puntoMasCercano(lado, 0.9, new T.Vector3()) !== Infinity, tocaAbajo = X.colisiones.puntoMasCercano(V(0, -1.76, 2.0), 0.25, new T.Vector3()) !== Infinity;
  X.colisiones.activo = false; void abajo;
  ok('exterior: el casco del Nodo es cerrado del lado de la esclusa y abierto abajo, donde sale la Cúpula', tocaLado && !tocaAbajo, [tocaLado, tocaAbajo]);

  // =========================================================================================== FASE 5
  fase('FASE 5 · Caminata espacial');
  const EV = A.eva, ES = { salida: V(2.55, 0, 2.11), interior: V(0.85, 0, 2.11) };
  const tIn = terminal('eva', 0), tOut = terminal('eva', 1);
  ubicar(V(0, 0, 1.2)); der.en(V(0.3, -0.1, 1.4));
  apretar(der, tIn, 'iniciar');
  ok('caminata: la actividad se inicia en el terminal de la esclusa', E('eva') === 'ACTIVA');
  cerrarInforme();
  ubicar(V(-0.6, 0, 0.9)); der.en(V(-0.3, -0.1, 1.0));
  apretar(der, tIn, 'extra');
  ok('esclusa: lejos de la escotilla no deja salir y dice por qué', !EV.afuera && !A.transicion.activa && A.aviso.tono === 'error', A.aviso.texto);
  ubicar(V(0.45, 0.0, 2.3)); der.en(V(0.6, -0.1, 2.5));
  const qAntes = A.rig.quaternion.clone();
  apretar(der, tIn, 'extra');
  ok('esclusa: cerca, el botón SALIR AL EXTERIOR inicia la transición', A.transicion.activa && !EV.afuera);
  seg(0.3); ok('esclusa: durante la transición no se puede mover', (() => { izq.stick(0, -1); seg(0.3); izq.stick(0, 0); return L.velocidad.length() < 0.01; })());
  seg(3);
  // Sprint 02 (B17): sale frente a la escotilla y, con la vista a negro, gira solo alrededor de su «arriba» para mirar a la estación
  const arribaEva = V(0, 1, 0).applyQuaternion(A.rig.quaternion), arribaAntes = V(0, 1, 0).applyQuaternion(qAntes);
  const hacia = V(0, 0.6, -3).sub(cabeza()).projectOnPlane(arribaEva).normalize();
  const miraEva = A.camera.getWorldDirection(V(0, 0, 0)).projectOnPlane(arribaEva).normalize();
  ok('caminata: aparece afuera, frente a la escotilla, mirando hacia la estación (solo gira en horizontal)', EV.afuera && cabeza().distanceTo(ES.salida) < 0.05 && arribaEva.angleTo(arribaAntes) < 1e-6 && miraEva.dot(hacia) > 0.99, [cabeza().toArray().map((x) => +x.toFixed(2)), +miraEva.dot(hacia).toFixed(3)]);
  A.rig.quaternion.copy(qAntes);                       // el resto de la fase supone la orientación de antes
  ok('caminata: traje puesto (guantes presurizados, casco con indicadores, cable a la vista)', M.grosor === 1.28 && EV.casco.visible && EV.hud.malla.visible && EV.cable.linea.visible && X.grupo.visible && X.colisiones.activo);
  ok('caminata: el paso «salir» queda hecho y el mapa dice «exterior»', G.obtener('eva').pasos[0]?.hecho && A.navegacion.actual === 'exterior');
  // el casco exterior es sólido
  izq.stick(-1, 0); seg(5); izq.stick(0, 0); der.boton(4, 1); seg(2); der.boton(4, 0);
  ok('caminata: empujando hacia la escotilla, el casco frena (no se entra sin el procedimiento)', cabeza().x >= 1.70 + L.p.radioCabeza, +cabeza().x.toFixed(3));
  ubicar(V(0.3, 3.3, -2.0)); izq.boton(4, 1); seg(5); izq.boton(4, 0); der.boton(4, 1); seg(2); der.boton(4, 0);
  ok('caminata: desde afuera no se atraviesa el casco (Rivera, radio 2,10 m)', Math.hypot(cabeza().x, cabeza().y) >= 2.10 + L.p.radioCabeza - 0.02, +Math.hypot(cabeza().x, cabeza().y).toFixed(3));
  // pasamanos exterior
  const cerca = X.pasamanos.map((s2) => ({ s: s2, m: s2.a.clone().lerp(s2.b, 0.5) })).sort((a, b) => a.m.distanceTo(ES.salida) - b.m.distanceTo(ES.salida))[0];
  const afueraDe = cerca.m.clone().add(V(cerca.m.x, cerca.m.y, 0).normalize().multiplyScalar(0.55));
  ubicar(afueraDe); der.en(cerca.m); pasos(2); der.grip(1); pasos(2);
  ok('caminata: la mano se agarra de un pasamanos exterior', der.mano.agarre && der.mano.agarre.tipo === 'baranda', cerca.m.toArray().map((x) => +x.toFixed(2)));
  const cE = cabeza(); for (let i = 0; i < 10; i++) { der.g.position.z += 0.01; pasos(1); }
  ok('caminata: anclado al pasamanos, tirar mueve el cuerpo', cabeza().z - cE.z < -0.05, +(cabeza().z - cE.z).toFixed(3));
  seg(1); ok('caminata: agarrado se queda quieto', L.velocidad.length() < 0.01);
  der.grip(0); pasos(2);
  // cable de seguridad
  ubicar(ES.salida.clone()); pulsos = 0;
  izq.stick(1, 0); let dMax = 0, aviso115 = false;
  for (let i = 0; i < 40 * 4; i++) { seg(0.25); dMax = Math.max(dMax, EV.cable.distancia); if (EV.cable.avisando) aviso115 = true; }
  const vTenso = L.velocidad.length();
  izq.stick(0, 0);
  ok('cable: empujando contra el cable tenso el cuerpo queda quieto, sin sacudidas', vTenso < 0.02, +vTenso.toFixed(4));
  ok('cable: avisa al pasar los 11,5 m (sonido y vibración)', aviso115 && pulsos > 0, pulsos);
  ok('cable: no deja alejarse más de 14 m aunque se siga empujando', dMax <= 14.0 + 0.01 && dMax > 13.9, +dMax.toFixed(3));
  seg(3);
  const haciaAncla = EV.cable.ancla.clone().sub(cabeza()).normalize();
  ok('cable: al dejar de empujar, trae al astronauta de vuelta despacio (hasta 0,25 m/s)', L.velocidad.dot(haciaAncla) > 0.15 && L.velocidad.length() <= 0.26 && EV.cable.distancia < 13.8, [+L.velocidad.dot(haciaAncla).toFixed(3), +EV.cable.distancia.toFixed(2)]);
  // guía por afuera
  A.acciones.guiar('antena'); seg(0.5);
  ok('guía: afuera marca el camino por los pasamanos hasta la antena', A.navegacion.destino === 'antena' && A.navegacion.ruta.length >= 3 && A.navegacion.flechas.count > 3, `${A.navegacion.ruta.length} tramos, ${A.navegacion.distancia.toFixed(1)} m`);
  A.navegacion.cancelar();
  // tareas: herramientas del soporte de la esclusa
  const afueraH = (t) => F.objetos.find((f) => f.tipo === t && !f.mano && f.posicion.x > 1.5);
  const insp = afueraH('inspector'), llaveX = afueraH('llave');
  ok('caminata: el inspector y la llave esperan en el soporte exterior de la esclusa', insp && llaveX && insp.posicion.distanceTo(ES.salida) < 1.2 && llaveX.posicion.distanceTo(ES.salida) < 1.2);
  ubicar(ES.salida.clone());
  ok('caminata: se toman con los guantes puestos', tomar(der, insp) && tomar(izq, llaveX)); seg(0.5);
  const trabajarAfuera = (h, id, s) => {
    const p = A.inspecciones.punto(id), radial = V(p.posicion.x, p.posicion.y, 0).normalize();
    L.teletransportar(p.posicion.clone().addScaledVector(radial, 0.9)); L.velocidad.set(0, 0, 0);
    const f = h.mano.sostiene, lejos = f.tipo === 'inspector';
    apuntarHerramienta(h, p.posicion.clone(), 0.5, p.posicion.clone().addScaledVector(radial, lejos ? 0.5 : 0.06));
    h.gatillo(1); seg(s); h.gatillo(0); pasos(2);
    return p.hecho;
  };
  const tareas = [trabajarAfuera(der, 'junta_solar', 3.2), trabajarAfuera(der, 'antena', 3.2), trabajarAfuera(izq, 'conector_radiador', 3.7)];
  ok('caminata: las tres tareas (junta solar, antena, conector del radiador) se completan con las herramientas', tareas.every(Boolean) && G.obtener('eva').hechos === 4, tareas);
  ok('caminata: el cable acompaña hasta los tres puntos de trabajo', ['junta_solar', 'antena', 'conector_radiador'].every((id) => A.inspecciones.punto(id).posicion.distanceTo(EV.cable.ancla) < 13), ['junta_solar', 'antena', 'conector_radiador'].map((id) => +A.inspecciones.punto(id).posicion.distanceTo(EV.cable.ancla).toFixed(1)));
  // regreso
  der.en(cabeza().add(V(0.2, -0.2, -0.2)));
  apretar(der, tOut, 'extra'); soltar(der); der.en(cabeza().add(V(0.2, -0.2, -0.2)));
  apretar(der, tOut, 'extra');
  ok('esclusa: lejos de la escotilla no deja entrar', EV.afuera && !A.transicion.activa, A.aviso.texto);
  ubicar(ES.salida.clone().add(V(0.2, 0, 0.2))); der.en(cabeza().add(V(0.2, -0.2, -0.2)));
  apretar(der, tOut, 'extra'); seg(3.5);
  ok('caminata: el terminal exterior devuelve al Nodo por la esclusa', !EV.afuera && cabeza().distanceTo(ES.interior) < 0.05 && A.navegacion.actual === 'nodo', cabeza().toArray().map((x) => +x.toFixed(2)));
  ok('caminata: adentro se saca el traje presurizado y se apaga el exterior', M.grosor === 1.12 && !EV.casco.visible && !EV.cable.linea.visible && !X.colisiones.activo);
  act = G.obtener('eva');
  ok('caminata: actividad completada, con su resumen', E('eva') === 'COMPLETADA' && act.resultado?.pasos === 5 && A.panelInforme.malla.visible, act.resultado);
  cerrarInforme(); soltar(izq); A.acciones.reunirHerramientas(); pasos(2);
  // reserva agotada: falla y vuelve sola
  G.iniciar('eva'); cerrarInforme();
  ubicar(V(0.45, 0.0, 2.3)); der.en(V(0.6, -0.1, 2.5)); apretar(der, tIn, 'extra'); seg(3.5);
  const afueraOtraVez = EV.afuera;
  ubicar(V(6, 3, 2)); G.tick(721); seg(3.5);
  ok('caminata: si se acaba la reserva de 12 minutos, la actividad falla y el cable trae de vuelta', afueraOtraVez && E('eva') === 'FALLIDA' && !EV.afuera && cabeza().distanceTo(ES.interior) < 0.05 && act.resultado && !act.resultado.completada, act.resultado?.motivo);
  ok('gestor: una actividad fallida se puede repetir', G.impedimento('eva') === '');
  cerrarInforme();

  // =========================================================================================== FASE 6
  fase('FASE 6 · Costo por cuadro (lógica del juego, sin dibujar, en esta PC)');
  ubicar(V(0.1, 0.1, -2.0)); pasos(5);
  let t0 = performance.now(); pasos(600); const msDentro = (performance.now() - t0) / 600;
  ok('lógica de un cuadro adentro: menos de 2 ms', msDentro < 2, +msDentro.toFixed(3));
  A.renderer.xr.isPresenting = false; A.camera.rotation.set(0, 0, 0);
  const llamadas = {};
  for (const [id, pos] of [['rivera', [0.1, 0.1, 0.0]], ['tacuarembo', [0.15, 0.05, 5.6]], ['nodo', [0.2, 0.1, 2.4]], ['colonia', [-0.2, 0.15, -5.6]]]) {
    A.renderer.xr.isPresenting = true; ubicar(V(...pos)); pasos(3); A.renderer.xr.isPresenting = false;
    A.renderer.render(A.scene, A.camera); llamadas[id] = A.renderer.info.render.calls;
  }
  A.renderer.xr.isPresenting = true;
  ok('llamadas de dibujo adentro: menos de 100 en todos los módulos', Object.values(llamadas).every((n) => n < 100), llamadas);

  // =========================================================================================== FASE 7
  fase('FASE 7 · Carteles legibles y rayo contra paredes');
  // de cara a un rack de Rivera, a medio metro: antes el aviso quedaba a 95 cm, adentro del rack
  A.rig.quaternion.setFromAxisAngle(V(0, 1, 0), -Math.PI / 2); A.camera.position.set(0, 0, 0);
  ubicar(V(0.55, 0.0, -2.0)); pasos(3);
  const haciaPared = V(0, 0, -1).applyQuaternion(A.camera.getWorldQuaternion(new T.Quaternion()));
  const librePared = A.paneles.obstaculo(cabeza(), haciaPared, 2);
  A.panelInforme.malla.visible = false; A.acciones.avisar('Prueba de cartel junto a la pared', 'ok'); pasos(1);
  const pa = A.scene.getObjectByName('Aviso');
  const dAviso = pa.position.distanceTo(cabeza());
  ok('carteles: el aviso queda antes de la pared, del lado del jugador', dAviso < librePared && A.estacion.colisiones.puntoMasCercano(pa.position, 0.02, new T.Vector3()) === Infinity, [+dAviso.toFixed(2), +librePared.toFixed(2)]);
  ok('carteles: se dibuja encima de todo (ni la mano ni un objeto lo tapan) y debajo del parpadeo', pa.material.depthTest === false && pa.renderOrder < 998 && A.panelInforme.malla.material.depthTest === false);
  const tamAparente = pa.scale.x / dAviso;
  ok('carteles: más cerca se achica, así se lee del mismo tamaño', Math.abs(tamAparente - 1 / 0.95) < 0.02, +tamAparente.toFixed(3));
  // el jugador gira: el cartel vuelve despacio delante de los ojos
  A.rig.quaternion.setFromAxisAngle(V(0, 1, 0), Math.PI); pasos(1);
  const miraNueva = V(0, 0, -1).applyQuaternion(A.camera.getWorldQuaternion(new T.Quaternion()));
  const anguloAviso = () => miraNueva.angleTo(pa.position.clone().sub(cabeza()).normalize());
  const antesGiro = anguloAviso(); pasos(4); const enCamino = anguloAviso(); seg(1.2);
  ok('carteles: si el jugador gira, el aviso vuelve suave delante de los ojos', antesGiro > 1 && enCamino > 0.35 && anguloAviso() < 0.45, [+antesGiro.toFixed(2), +enCamino.toFixed(2), +anguloAviso().toFixed(2)]);
  // frente a un terminal, el aviso no tapa sus botones: se corre arriba de la mirada
  const tAv = terminal('inventario');
  A.rig.quaternion.identity(); A.camera.position.set(0, 0, 0);
  // se mira justo donde el aviso caería sobre el botón INICIAR (17° por encima de él)
  const bIni = centroBoton(tAv, 'iniciar');
  const ojo = bIni.clone().addScaledVector(V(0, 0, 1).transformDirection(tAv.malla.matrixWorld), 0.75).add(V(0, 0.05, 0));
  const miraAv = bIni.clone().add(V(0, Math.tan(0.30) * 0.75, 0));
  ubicar(ojo); pasos(2);
  A.rig.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(cabeza(), miraAv, V(0, 1, 0))); pasos(2);
  A.scene.getObjectByName('Aviso').visible = false; A.acciones.avisar('Prueba: no tapar botones', 'ok'); pasos(1);
  const tapados = [];
  for (const [a, b] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
    const p = V(a * 0.66, b * 0.11, 0).applyMatrix4(pa.matrixWorld);
    const v = A.paneles.apuntar(cabeza(), p.sub(cabeza()).normalize(), new T.Vector3());
    if (v && v.boton) tapados.push(`${v.panel.nombre}:${v.boton.id}`);
  }
  ok('carteles: frente a un terminal, el aviso no queda encima de sus botones', tapados.length === 0, tapados);
  A.rig.quaternion.identity();
  // rayo: un terminal del otro lado del mamparo Rivera–Nodo no se aprieta
  const tInvR = terminal('inventario');
  const tPrueba = tInvR.malla, guardado = { p: tPrueba.position.clone(), r: tPrueba.rotation.y };
  const origenRayo = V(0.9, 0.3, -0.6), dirRayo = V(0, 0, 1);
  tPrueba.position.set(0.9, 0.3, 1.0); tPrueba.rotation.y = Math.PI; tPrueba.updateMatrixWorld(true);
  const tras = A.paneles.apuntar(origenRayo, dirRayo, new T.Vector3());
  tPrueba.position.set(0.9, 0.3, 0.2); tPrueba.updateMatrixWorld(true);
  const delante = A.paneles.apuntar(origenRayo, dirRayo, new T.Vector3());
  tPrueba.position.copy(guardado.p); tPrueba.rotation.y = guardado.r; tPrueba.updateMatrixWorld(true);
  ok('rayo: no aprieta un terminal del otro lado de un mamparo, sí uno del mismo lado', (!tras || tras.panel !== tInvR) && delante && delante.panel === tInvR, [tras && tras.panel.nombre, delante && delante.panel.nombre, ]);
  A.portales().activo = false; pasos(1, 0);           // todos visibles: acá se prueba el rayo, no los portales
  ok('rayo: los terminales de siempre se siguen apretando (están sobre equipos)', A.terminales.every((t) => { t.malla.updateWorldMatrix(true, false); const c = t.malla.getWorldPosition(new T.Vector3()); const n = V(0, 0, 1).transformDirection(t.malla.matrixWorld); const v = A.paneles.apuntar(c.clone().addScaledVector(n, 0.6), n.clone().negate(), new T.Vector3()); return v && v.panel === t; }));
  A.portales().activo = true; pasos(1, 0);
  A.rig.quaternion.identity();

  // =========================================================================================== FASE 8
  fase('FASE 8 · Rendimiento: texturas KTX2, lotes de objetos sueltos y visibilidad por módulos');
  const TT = A.texturasTierra();
  ok('texturas: la Tierra se carga en KTX2, comprimida para la GPU y con sus mipmaps', TT.formato === 'ktx2' && [TT.baseDia, TT.baseNoche, TT.detDia, TT.detNoche].every((t) => t.isCompressedTexture && t.mipmaps.length > 8), [TT.formato, TT.baseDia.mipmaps.length]);
  ok('texturas: la de noche queda lineal (son datos: luces y agua) y la de día en sRGB', TT.baseNoche.colorSpace !== 'srgb' && TT.detNoche.colorSpace !== 'srgb' && TT.baseDia.colorSpace === 'srgb');
  const LF = A.lotes(), PV = A.portales();
  ok('lotes: los objetos sueltos y las herramientas se dibujan en dos lotes (uno por material)', LF.lotes.length === 2 && LF.agrupados >= 30, [LF.lotes.length, LF.agrupados]);
  // un objeto del lote sigue a su malla: se toma, se mueve y el lote lo dibuja donde está
  const fl = F.objetos.find((f) => f.dibujoEnLote && f.datos && f.datos.herramienta && !f.mano);
  const entrada = LF.lotes.flatMap((l) => l.entradas.map((e) => ({ ...e, lote: l.lote }))).find((e) => e.f === fl);
  ubicar(fl.posicion.clone().add(V(-0.4, 0.1, 0.2))); tomar(der, fl); seg(0.3);
  der.en(der.mano.posicion.clone().add(V(0.05, 0.08, -0.06))); pasos(1);
  const mLote = new T.Matrix4(); entrada.lote.getMatrixAt(entrada.id, mLote);
  ok('lotes: el lote dibuja la herramienta donde la lleva la mano, en el mismo cuadro', new T.Vector3().setFromMatrixPosition(mLote).distanceTo(fl.posicion) < 1e-5 && fl.malla.material.visible === false && entrada.lote.getVisibleAt(entrada.id));
  soltar(der); A.acciones.reunirHerramientas(); pasos(2);
  // portales: con las escotillas cerradas no se dibuja el resto de la estación, y la imagen es la misma
  A.renderer.xr.isPresenting = false;
  const W8 = 320, H8 = 180; A.renderer.setSize(W8, H8, false); A.camera.aspect = W8 / H8; A.camera.updateProjectionMatrix();
  const gl = A.renderer.getContext();
  const leer = () => { const b = new Uint8Array(W8 * H8 * 4); gl.readPixels(0, 0, W8, H8, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
  const difPortales = [], llamadasPortal = {};
  for (const id of ['tacuarembo', 'nodo', 'cupula', 'rivera', 'colonia', 'carguero']) for (const yaw of [0, Math.PI]) {
    A.ir(id); A.rig.quaternion.setFromAxisAngle(V(0, 1, 0), yaw); A.camera.rotation.set(0, 0, 0); pasos(4, DT);
    PV.activo = true; pasos(1, 0); A.renderer.render(A.scene, A.camera); const a = leer(); const n = A.renderer.info.render.calls;
    PV.activo = false; pasos(1, 0); A.renderer.render(A.scene, A.camera); const b = leer(); const nTodo = A.renderer.info.render.calls; PV.activo = true;
    // Umbral 60 (suma de RGB): con antialiasing (MSAA), en el borde de una escotilla cerrada alguna submuestra ve
    // el módulo de al lado por la rendija con el marco, y ese píxel cambia unos 10 o 12 niveles por canal (en el
    // Chrome de CI pasa en «rivera adelante»: 6 px de 31 a 39). Un objeto que falta de verdad cambia mucho más.
    let dif = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) dif++;
    if (dif > 3) difPortales.push(`${id} ${yaw ? 'atrás' : 'adelante'}: ${dif} px`);
    llamadasPortal[`${id}${yaw ? '_atras' : ''}`] = `${nTodo}→${n}`;
  }
  pasos(1, 0);
  ok('portales: lo que se deja de dibujar detrás de las escotillas cerradas no cambia la imagen (12 vistas)', difPortales.length === 0, difPortales);
  const tac = llamadasPortal.tacuarembo.split('→').map(Number);
  ok('portales: el taller de Tacuarembó baja a menos de 40 llamadas de dibujo', tac[1] < 40 && tac[1] < tac[0], llamadasPortal);
  A.ir('rivera'); pasos(3);
  const cieloRivera = A.orbital.grupo.visible;
  A.ir('cupula'); pasos(3);
  ok('portales: la Tierra y el cielo se dibujan solo si se ven (en la Cúpula sí, en Rivera no)', !cieloRivera && A.orbital.grupo.visible);
  // realismo del interior (js/interior.js): un lote sólido y uno de polvo por módulo, que se apagan con su módulo
  const RZ = A.realismo(), letrasRZ = new Set(RZ.mallas.map((m) => m.name.split('_')[1]));
  A.ir('rivera'); pasos(3);
  const tacRZ = RZ.mallas.find((m) => m.name === 'Lote_T_Realismo'), rivRZ = RZ.mallas.find((m) => m.name === 'Lote_R_Realismo');
  ok('realismo: cada módulo tiene su detalle (velcro, cables, bolsas, objetos atados)', ['T', 'N', 'R', 'C'].every((l) => letrasRZ.has(l)) && Object.values(RZ.contador).every((c) => c.objetos > 5 && c.etiquetas > 3), Object.fromEntries(Object.entries(RZ.contador).map(([k, c]) => [k, c.objetos])));
  ok('realismo: el detalle se prende y apaga con su módulo (en Rivera no se dibuja el de Tacuarembó)', rivRZ.visible && !tacRZ.visible);
  const t0RZ = RZ.mallas.find((m) => m.isPoints).material.uniforms.uTiempo.value; pasos(10);
  ok('realismo: lo que flota se anima en el shader (el tiempo avanza)', RZ.mallas.find((m) => m.isPoints).material.uniforms.uTiempo.value > t0RZ);
  A.ir('cupula'); pasos(3);
  A.renderer.xr.isPresenting = true; A.renderer.setSize(640, 360, false); A.camera.aspect = 640 / 360; A.camera.updateProjectionMatrix();

  // =========================================================================================== FASE 10
  fase('FASE 10 · Balance de masas (minijuego B)');
  const B = A.balance(), PB = A.panelBalance();
  const tanques = B.tanques;
  ok('balance: los tres tanques esperan ocultos hasta que empieza la actividad', tanques.length === 3 && tanques.every((f) => f.oculto && !f.malla.visible));
  term = terminal('balance');
  ubicar(frenteA(term, 0.9)); der.en(frenteA(term, 0.5).add(V(0.1, -0.1, 0))); pasos(2);
  ok('balance: el terminal es el panel de balance del Nodo y se inicia desde ahí', term === PB && apretar(der, term, 'iniciar') && E('balance') === 'ACTIVA');
  cerrarInforme(); pasos(2);
  act = G.obtener('balance');
  ok('balance: cuatro pasos (tres tanques y confirmar); la carga arranca corrida fuera de la tolerancia', act.pasos.length === 4 && !B.dentro && B.tolerancia >= 0.03 && B.mejor.desvio < B.tolerancia, [+(B.desvio * 100).toFixed(1), +(B.tolerancia * 100).toFixed(1), +(B.mejor.desvio * 100).toFixed(1)]);
  ok('balance: los tanques aparecen junto a la escotilla, sin meterse en la estructura', tanques.every((f) => !f.oculto && A.estacion.colisiones.puntoMasCercano(f.posicion, 0.05, new T.Vector3()) === Infinity));
  // todos del mismo lado (estribor): queda fuera de la tolerancia
  const estribor = B.huecosLibres().filter((h) => /^RIV-E/.test(h.codigo)).slice(0, 3);
  const fallasB = [];
  tanques.forEach((c, i) => { const r = colocar(izq, c, estribor[i]); if (r) fallasB.push(`${c.datos.codigo}: ${r}`); if (!amarrar(izq, c)) fallasB.push(`${c.datos.codigo}: sin amarrar`); });
  ok('balance: los tres tanques se ubican y se amarran (cada uno cumple su paso)', fallasB.length === 0 && act.hechos === 3, fallasB);
  ubicar(frenteA(PB, 0.8)); der.en(frenteA(PB, 0.45).add(V(0.1, -0.1, 0))); pasos(2);
  const errAntes = act.errores;
  apretar(der, PB, 'confirmar');
  ok('balance: con los tres del mismo lado, CONFIRMAR da error de tolerancia', act.errores === errAntes + 1 && E('balance') === 'ACTIVA' && /tolerancia/.test(A.aviso.texto), A.aviso.texto);
  // se reubican según la mejor distribución
  for (const f of tanques) { I.retirar(f); A.amarres.quitar(f); F.guardar(f); }
  const plan = B.mejor.huecos.map((c) => I.huecos.find((h) => h.codigo === c));
  tanques.forEach((c, i) => { const r = colocar(izq, c, plan[i]); if (r) fallasB.push(`${c.datos.codigo}: ${r}`); amarrar(izq, c); });
  B.medir();
  ok('balance: redistribuidos, el centro de masa entra en el círculo', fallasB.length === 0 && B.dentro, [+(B.desvio * 100).toFixed(1), fallasB]);
  ubicar(frenteA(PB, 0.8)); der.en(frenteA(PB, 0.45).add(V(0.1, -0.1, 0))); pasos(2);
  apretar(der, PB, 'confirmar');
  ok('balance: CONFIRMAR la completa, con su resumen', E('balance') === 'COMPLETADA' && act.resultado?.completada && A.panelInforme.malla.visible, act.resultado);
  cerrarInforme();

  // =========================================================================================== FASE 11
  fase('FASE 11 · Descarga del carguero (minijuego A)');
  const DC = A.descarga(), PD = A.panelesDescarga();
  const escC = A.estacion.escotillas.find((e) => e.malla.name === 'C_Escotilla_HaciaCarguero');
  term = terminal('descarga');
  ok('descarga: el terminal es la consola de recepción de Colonia (pantalla del manifiesto)', term === PD.manifiesto);
  ubicar(frenteA(term, 0.8)); der.en(frenteA(term, 0.45).add(V(0.1, -0.1, 0))); pasos(2);
  ok('descarga: se inicia desde la consola de recepción', apretar(der, term, 'iniciar') && E('descarga') === 'ACTIVA');
  cerrarInforme(); pasos(2);
  act = G.obtener('descarga');
  ok('descarga: siete pasos (presión, abrir, tres lecturas, cuarentena y faltante)', act.pasos.length === 7, act.pasos.map((p) => p.id));
  ok('descarga: la carga del turno espera en la bodega, sin meterse en la estructura', DC.carga.length === 4 && DC.carga.every((f) => f.posicion.z < -9 && f.fijo && A.estacion.colisiones.puntoMasCercano(f.posicion, 0.05, new T.Vector3()) === Infinity));
  // la escotilla del carguero queda trabada aunque uno se acerque
  ubicar(V(0.1, 0.1, -7.6)); seg(1.5);
  ok('descarga: la escotilla del carguero queda trabada hasta igualar la presión', escC.bloqueada && escC.avance === 0 && escC.colision.activo);
  ubicar(frenteA(PD.presion, 0.5)); der.en(frenteA(PD.presion, 0.3).add(V(0.05, -0.02, 0))); pasos(2);
  ok('descarga: ABRIR no anda antes de igualar', !apretar(der, PD.presion, 'abrir') && !DC.abierta);
  ok('descarga: IGUALAR baja la diferencia de presión hasta cero', apretar(der, PD.presion, 'igualar') && (seg(3.5), DC.igualada) && act.pasos[0].hecho, +DC.presion.toFixed(2));
  ok('descarga: ABRIR destraba la escotilla y se abre al acercarse', apretar(der, PD.presion, 'abrir') && !escC.bloqueada && act.pasos[1].hecho && (ubicar(V(0.1, 0.1, -8.0)), seg(1.5), escC.avance === 1), escC.avance);
  // informar el faltante antes de leer todo es un error
  ubicar(frenteA(term, 0.8)); der.en(frenteA(term, 0.45).add(V(0.1, -0.1, 0))); pasos(2);
  let errD = act.errores;
  apretar(der, term, 'faltante');
  ok('descarga: informar el faltante antes de pasar toda la carga es un error', act.errores === errD + 1 && !act.pasos[6].hecho, A.aviso.texto);
  // cada contenedor de la bodega a Colonia, por el aro del portal
  const pasarPorPortal = (f) => {
    ubicar(V(0.05, 0.05, -9.0)); pasos(2);
    if (!tomar(izq, f)) return `no se tomó ${f.datos.codigo}`;
    izq.en(V(0.15, -0.1, -8.75)); pasos(2);
    izq.en(V(0.15, -0.1, -8.1)); pasos(2);
    return '';
  };
  const fallasD = [];
  // el no manifestado va último (Sprint 03: cambia en cada intento) para seguir con él en la mano hasta la cuarentena
  for (const f of [...DC.carga].sort((x, y) => (x.datos.codigo === DC.sobrante) - (y.datos.codigo === DC.sobrante))) { const r = pasarPorPortal(f); if (r) fallasD.push(r); if (f.datos.codigo !== DC.sobrante) { izq.en(V(-0.45 + 0.3 * fallasD.length + 0.3 * DC.leidos.length, 0.35, -7.3)); pasos(2); soltar(izq); } }
  const sobrante = DC.carga.find((f) => f.datos.codigo === DC.sobrante);
  ok('descarga: el portal RFID lee los cuatro al pasar y cumple los tres del manifiesto', fallasD.length === 0 && DC.leidos.length === 4 && act.pasos.slice(2, 5).every((p) => p.hecho), [fallasD, DC.leidos]);
  ok('descarga: el no manifestado se avisa (no es error) y la pantalla del portal lo marca', DC.ultima && DC.ultima.codigo === DC.sobrante && !DC.ultima.manifestado && act.errores === errD + 1);
  // un contenedor del manifiesto en la red de cuarentena es un error
  const cuarentena = V(-0.95, -0.36, -6.41);
  const delManifiesto = DC.carga.find((f) => f.datos.codigo !== DC.sobrante);
  soltar(izq);
  ubicar(V(-0.3, 0.0, -6.4)); pasos(2);
  tomar(izq, delManifiesto); izq.en(cuarentena.clone()); pasos(2); soltar(izq);
  errD = act.errores;
  ok('descarga: un contenedor del manifiesto en la red de cuarentena es un error', delManifiesto.datos.cuarentena && act.errores === errD && /cuarentena/.test(A.aviso.texto) && !act.pasos[5].hecho, A.aviso.texto);
  tomar(izq, delManifiesto); izq.en(V(-0.2, 0.3, -6.0)); pasos(2); soltar(izq);
  ok('descarga: al sacarlo de la red deja de estar en cuarentena', !delManifiesto.datos.cuarentena);
  // ir a buscarlo donde quedó (cerca del portal) y volver con él a la red
  ubicar(sobrante.posicion.clone().add(V(0, 0, 0.45))); pasos(2);
  tomar(izq, sobrante);
  ubicar(V(-0.3, 0.0, -6.4)); pasos(2);
  izq.en(cuarentena.clone()); pasos(2); soltar(izq);
  ok('descarga: el no manifestado en la red de cuarentena cumple su paso y queda retenido', sobrante.datos.cuarentena && sobrante.fijo && act.pasos[5].hecho && (seg(1), DC.dentroDeCuarentena(sobrante.posicion)));
  ubicar(frenteA(term, 0.8)); der.en(frenteA(term, 0.45).add(V(0.1, -0.1, 0))); pasos(2);
  apretar(der, term, 'faltante');
  ok('descarga: con todo leído, INFORMAR FALTANTE la completa y la escotilla vuelve a ser libre', E('descarga') === 'COMPLETADA' && act.resultado?.completada && DC.faltanteInformado && !escC.bloqueada, act.resultado);
  cerrarInforme();

  // =========================================================================================== FASE 12
  fase('FASE 12 · Cambio del filtro de CO₂ (taller)');
  const CF = A.cambioFiltro(), PS = A.pantallaSoporte();
  term = terminal('filtro');
  ok('filtro: el terminal es la pantalla de soporte vital del taller', term === PS);
  ubicar(frenteA(term, 0.7)); der.en(frenteA(term, 0.4).add(V(0.05, -0.05, 0))); pasos(2);
  ok('filtro: se inicia desde la pantalla de soporte vital', apretar(der, term, 'iniciar') && E('filtro') === 'ACTIVA');
  cerrarInforme(); pasos(2);
  act = G.obtener('filtro');
  const gastado = CF.filtros.find((f) => f.datos.gastado), repuesto = CF.filtros.find((f) => !f.datos.gastado);
  ok('filtro: arranca con el gastado adentro (12 %), la puerta cerrada y tres de repuesto en el rack', act.pasos.length === 4 && CF.carga === 12 && !CF.abierta && CF.filtros.length === 4);
  ubicar(V(-0.45, -0.1, 4.75)); pasos(2);
  ok('filtro: con la puerta cerrada el cartucho no se ve ni se puede tomar', gastado.oculto && !tomar(izq, gastado));
  soltar(izq);
  const enManija = () => { izq.en(CF.manija()); pasos(2); izq.clic(); seg(0.8); };
  enManija();
  ok('filtro: gatillo en la manija abre la puerta (sin abrir el mapa) y sale el cartucho', CF.abierta && CF.apertura === 1 && !gastado.oculto && act.pasos[0].hecho && !A.mapa.abierto);
  const afuera = V(-0.55, 0.15, 4.75);
  ok('filtro: se saca el gastado', tomar(izq, gastado) && act.pasos[1].hecho && CF.carga === null);
  izq.en(afuera.clone()); pasos(2); soltar(izq);
  // volver a poner el gastado es un error
  const errF = act.errores;
  tomar(izq, gastado); izq.en(CF.alojamiento.posicion.clone().add(V(0.05, 0, 0))); pasos(2); soltar(izq);
  ok('filtro: volver a poner el gastado es un error', act.errores === errF + 1 && !act.pasos[2].hecho && CF.enAlojamiento === gastado, A.aviso.texto);
  tomar(izq, gastado); izq.en(afuera.clone().add(V(0, 0.2, 0))); pasos(2); soltar(izq);
  ok('filtro: el de repuesto se toma del rack TAC-B1', tomar(izq, repuesto));
  izq.en(CF.alojamiento.posicion.clone().add(V(0.06, 0.03, 0))); pasos(2); soltar(izq);
  ok('filtro: soltado junto al alojamiento encastra y la pantalla marca 100 %', CF.enAlojamiento === repuesto && repuesto.fijo && CF.carga === 100 && act.pasos[2].hecho && repuesto.posicion.distanceTo(CF.alojamiento.posicion) < 1e-6);
  enManija();
  ok('filtro: al cerrar la puerta el cartucho entra y la actividad se completa', !CF.abierta && repuesto.oculto && E('filtro') === 'COMPLETADA' && act.resultado?.completada, act.resultado);
  cerrarInforme();

  // =========================================================================================== FASE 13
  fase('FASE 13 · Bienvenida y práctica guiada');
  const IND = A.induccion, PBV = A.panelBienvenida, PPR = A.panelPractica;
  soltar(izq); soltar(der); A.rig.quaternion.identity(); A.camera.rotation.set(0, 0, 0);
  ubicar(V(0.1, 0.1, -2.0)); pasos(3);
  A.sesion.bienvenidaVista = false;                  // una vez por sesión de estudiante (Sprint 01)
  A.acciones.mostrarBienvenida(); pasos(1);
  ok('bienvenida: aparece delante, encima de todo, con PRÁCTICA GUIADA y EXPLORAR', PBV.malla.visible && PBV.malla.material.depthTest === false && ['practicar', 'explorar'].every((id) => PBV.botones.some((b) => b.id === id)));
  der.en(cabeza().add(V(0.15, -0.2, -0.3))); pasos(2);
  ok('bienvenida: PRÁCTICA GUIADA la cierra, la recuerda y empieza la práctica', apretar(der, PBV, 'practicar') && !PBV.malla.visible && IND.activa && PPR.malla.visible && A.sesion.bienvenidaVista === true && window.localStorage.getItem('artigas1.bienvenida') === null);
  ok('práctica: un paso adelantado no cuenta (se aprende de a uno)', !IND.marcar('mapa') && IND.pasoActual.id === 'agarre');
  // 1 · agarrarse de una baranda
  const barP = A.estacion.barandas.segmentos.find((sg) => sg.a.z < -0.5 && sg.b.z > -4.5 || sg.b.z < -0.5 && sg.a.z > -4.5);
  const pbP = barP.a.clone().lerp(barP.b, 0.5);
  ubicar(pbP.clone().add(V(pbP.x > 0 ? -0.35 : 0.35, pbP.y > 0 ? -0.3 : 0.3, 0)));
  der.en(pbP); pasos(2); der.grip(1); pasos(3);
  ok('práctica: agarrarse cumple el primer paso', IND.hechos.has('agarre'), [...IND.hechos]);
  // 2 · impulsarse: tirar y soltar
  for (let i = 0; i < 10; i++) { der.g.position.z += 0.012; pasos(1); }
  der.grip(0); pasos(3);
  ok('práctica: tirar de la baranda y soltar cumple el impulso', IND.hechos.has('impulso'), +L.velocidad.length().toFixed(2));
  // 3 · frenar con A
  der.boton(4, 1); seg(2.5); der.boton(4, 0); pasos(2);
  ok('práctica: frenar con A cumple el freno', IND.hechos.has('freno'));
  // 4 · girar con el stick derecho
  der.stick(1, 0); seg(0.4); der.stick(0, 0); seg(0.5);
  ok('práctica: el giro con el stick derecho cumple el paso', IND.hechos.has('giro'), A.ajustes.giro);
  // 5 · el mapa en la mano
  ubicar(V(0.1, 0.1, -2.0)); pasos(2);
  izq.en(cabeza().add(V(-0.16, -0.30, -0.34))); pasos(1); izq.gatillo(1); seg(0.4);
  ok('práctica: el mapa en la mano cumple el paso', IND.hechos.has('mapa'));
  izq.gatillo(0); seg(0.4);
  // 6 · escanear un bulto
  const esc6 = A.escaneres.find((x) => x.flotante.mano === der.mano) || A.escaneres.find((x) => !x.flotante.mano);
  if (!esc6.flotante.mano) { ubicar(esc6.flotante.posicion.clone().add(V(-0.3, 0.1, 0.35))); tomar(der, esc6.flotante); seg(0.4); }
  const bultoP = I.bultos.find((b) => b.legible && b.ubicacion.startsWith('RIV'));
  leerBulto(der, bultoP);
  ok('práctica: escanear un bulto la termina; el panel lo dice y se cierra con CERRAR', IND.terminada && !IND.activa && PPR.malla.visible && (PPR.redibujar(), PPR.botones.some((b) => b.id === 'cerrar')), [...IND.hechos]);
  PPR.botones.find((b) => b.id === 'cerrar').accion(); pasos(1);
  ok('práctica: CERRAR guarda el panel', !PPR.malla.visible);
  ok('práctica: se vuelve a abrir desde el menú de la tablet', (() => { const t = A.tablets[0]; t.pagina = 'inicio'; t.panel.redibujar(); return t.panel.botones.some((b) => b.id === 'practica'); })());

  // =========================================================================================== FASE 9
  fase('FASE 9 · Telemetría para el panel docente');
  const TL = A.telemetria;
  const tiposTL = new Set(TL.eventos.map((e) => e.type));
  const esperados = ['session_start', 'activity_start', 'scan', 'grab', 'release', 'snap_ok', 'snap_fail', 'strap', 'inspect', 'hint', 'activity_end'];
  ok('telemetría: lo jugado quedó registrado (escaneos, agarres, huecos, amarres, mantenimiento, pistas y actividades)', esperados.every((t) => tiposTL.has(t)), esperados.filter((t) => !tiposTL.has(t)));
  ok('telemetría: los eventos están en orden de tiempo', TL.eventos.every((e, i) => i === 0 || e.t >= TL.eventos[i - 1].t));
  const fins = TL.eventos.filter((e) => e.type === 'activity_end').map((e) => `${e.part}: ${e.detail}`);
  ok('telemetría: cada actividad terminada manda su resultado', fins.some((x) => /almacenamiento: completada/.test(x)) && fins.some((x) => /mantenimiento: completada/.test(x)), fins);
  // Sprint 01: en modo anónimo (como se jugó hasta acá) no salió ningún pedido
  ok('telemetría: en modo anónimo no se mandó nada', TL.consentimiento === 'anonimo' && TL.enviados === 0 && TL.fallidos === 0 && TL.omitidos > 0, [TL.enviados, TL.omitidos]);
  const enviadas = [];
  const fetchOriginal = window.fetch;
  window.fetch = (url, op = {}) => {
    if (String(url).endsWith('/api/v1/health')) { enviadas.push({ url: String(url), metodo: 'GET' }); return Promise.resolve(new Response(JSON.stringify({ status: 'ok', version: 't', models_available: 0, sessions: 0 }), { status: 200 })); }
    enviadas.push({ url: String(url), metodo: op.method, cuerpo: JSON.parse(op.body), clave: op.headers['X-API-Key'] || '' });
    return Promise.resolve(new Response('{}', { status: 201 }));
  };
  TL.config = { ...TL.config, backend: 'http://aula.local:8000', clave: 'secreta' };
  TL.estadoBackend = 'sin_probar';
  TL.consentimiento = null;                           // como si el estudiante recién decidiera (prueba)
  TL.registrar('hint', 'prueba', null, 'sin consentimiento');
  await new Promise((r) => setTimeout(r, 20));
  ok('telemetría: sin consentimiento no hay ningún pedido, ni la prueba del backend', enviadas.length === 0, enviadas.map((x) => x.url));
  TL.aceptar('prueba-7');
  TL.registrar('hint', 'prueba', null, 'evento en vivo');
  await new Promise((r) => setTimeout(r, 20));
  await TL.enviar(true);
  window.fetch = fetchOriginal;
  TL.config = { ...TL.config, backend: null };
  const sesion = enviadas.find((x) => x.url.endsWith('/api/v1/telemetry/session'));
  const vivo = enviadas.find((x) => x.url.endsWith('/api/v1/telemetry/event'));
  ok('telemetría: con consentimiento prueba el backend y manda el evento en vivo y la sesión, con la clave y el código', enviadas[0].metodo === 'GET' && !!sesion && !!vivo && sesion.clave === 'secreta' && vivo.cuerpo.event.type === 'hint' && sesion.cuerpo.student_id === 'prueba-7', enviadas.map((x) => x.url));
  const inf = sesion && sesion.cuerpo;
  ok('telemetría: la sesión cuenta los pasos de las actividades como piezas y termina con session_end', inf && inf.parts_total > 0 && inf.parts_placed <= inf.parts_total && inf.parts_placed > 0 && inf.events[inf.events.length - 1].type === 'session_end' && inf.scenario === 'artigas1-web', inf && [inf.parts_placed, inf.parts_total, inf.assembly_errors, inf.hints_used]);

  // =========================================================================================== FASE 15
  fase('FASE 15 · Sprint 02: variación, ruta sugerida, debrief y Cúpula');
  if (G.activa) G.abandonar();
  A.panelInforme.malla.visible = false;
  // B07: dos intentos seguidos de Recepción y de Conteo piden otro contenido
  const intento15 = (id) => { A.acciones.iniciarActividad(id); const a = G.obtener(id); const r = { pasos: a.pasos.map((p) => p.id).join(), estante: a.datos.estante, variante: a.datos.variante }; G.abandonar(); return r; };
  const rec1 = intento15('recepcion'), rec2 = intento15('recepcion');
  ok('B07: dos intentos de Recepción piden manifiestos distintos', rec1.pasos !== rec2.pasos && /^\d+-\d+$/.test(rec2.variante), [rec1.variante, rec2.variante]);
  const con1 = intento15('inventario'), con2 = intento15('inventario');
  ok('B07: dos intentos de Conteo cuentan estanterías distintas', con1.estante !== con2.estante, [con1.estante, con2.estante]);
  const inicios15 = TL.eventos.filter((e) => e.type === 'activity_start' && /variante/.test(e.detail || ''));
  ok('B07: la variante queda en la telemetría (activity_start)', inicios15.length >= 4, inicios15.slice(-2).map((e) => e.detail));
  // B11: la ruta existe y la tablet nombra la siguiente
  ok('B11: el gestor tiene la ruta sugerida de las nueve actividades (la del ala, después de la EVA)', G.ruta.length === 9 && G.ruta[0] === 'recepcion' && G.ruta[7] === 'eva' && G.ruta[8] === 'ala_solar', G.ruta);
  // B05/B10: instrucciones en pasos cortos y debrief con POR QUÉ IMPORTA
  A.acciones.iniciarActividad('almacenamiento');
  const PI15 = A.panelInforme; PI15.redibujar();
  ok('B10: las instrucciones son pasos cortos con objetivo (panel abierto, con ENTENDIDO)', PI15.malla.visible && PI15.botones.some((b) => b.id === 'cerrar'));
  G.obtener('almacenamiento').fallar('prueba de debrief'); pasos(1); PI15.redibujar();
  ok('B05: el resultado ofrece POR QUÉ IMPORTA', PI15.botones.some((b) => b.id === 'porque'));
  PI15.botones.find((b) => b.id === 'porque').accion(); PI15.redibujar();
  ok('B05: POR QUÉ IMPORTA muestra el debrief y permite volver y cerrar', ['volver-resultado', 'cerrar'].every((id) => PI15.botones.some((b) => b.id === id)));
  PI15.botones.find((b) => b.id === 'cerrar').accion();
  // B17: en la Cúpula, mirando a los pies, se oculta el torso
  A.ir('cupula'); pasos(3);
  A.rig.quaternion.identity(); A.camera.rotation.set(-1.4, 0, 0); pasos(2);
  const oculto15 = !A.manos.torso.visible && A.manos.ocultarTorso;
  A.camera.rotation.set(0, 0, 0); pasos(2);
  // B28: al entrar a la Cúpula aparece el panel de la órbita; acelerada, el sol de la Tierra gira
  const PO = A.extra.panelOrbita, uSol = A.orbital.tierra.material.uniforms.uSol.value;
  const solAntes = uSol.clone();
  const panelVisible = PO.malla.visible;
  PO.redibujar(); PO.botones.find((b) => b.id === 'orbita').accion();
  seg(15);                                                 // media vuelta a ×184
  // giro en el plano de la órbita (el componente norte-sur del sol no cambia)
  const giro = V(solAntes.x, solAntes.y, 0).angleTo(V(uSol.x, uSol.y, 0));
  ok('B28: en la Cúpula, ACELERAR ÓRBITA hace pasar media vuelta (día ↔ noche) en 15 s', panelVisible && A.orbital.acelerada && giro > 3.0 && Math.abs(uSol.z - solAntes.z) < 1e-6, [panelVisible, +giro.toFixed(2)]);
  ok('B17: en la Cúpula, mirando abajo, el torso se oculta y vuelve al mirar al frente', A.navegacion.actual === 'cupula' && oculto15 && A.manos.torso.visible, [A.navegacion.actual, oculto15]);
  A.ir('rivera'); pasos(3);
  ok('B28: al salir de la Cúpula la órbita vuelve al tiempo real y el panel se cierra', !A.orbital.acelerada && !A.extra.panelOrbita.malla.visible && A.orbital.tierra.material.uniforms.uSol.value.distanceTo(solAntes) < 1e-6);
  // B23: volumen en AJUSTES de la tablet; es un ajuste del visor (queda guardado)
  const tabV = A.tablets[0]; tabV.ir('ajustes'); tabV.panel.redibujar();
  const volAntes = A.ajustes.volumen;
  tabV.panel.botones.find((b) => b.id === 'vol-').accion();
  ok('B23: el volumen baja desde AJUSTES, se aplica al sonido y se guarda', A.ajustes.volumen === volAntes - 0.25 && A.sonido.factor === A.ajustes.volumen && JSON.parse(window.localStorage.getItem('artigas1.ajustes')).volumen === A.ajustes.volumen, [volAntes, A.ajustes.volumen]);
  tabV.panel.botones.find((b) => b.id === 'vol+').accion();
  // B23: modo zurdo: el stick derecho mueve y el izquierdo gira
  tabV.panel.redibujar(); tabV.panel.botones.find((b) => b.id === 'zurdo').accion();
  ubicar(V(0, 0, -2.0)); A.rig.quaternion.identity(); A.camera.rotation.set(0, 0, 0); pasos(2);
  der.stick(0, -1); seg(0.6); der.stick(0, 0);
  const avanceZurdo = L.velocidad.length();
  L.velocidad.set(0, 0, 0);
  izq.stick(0, -1); seg(0.6); izq.stick(0, 0);
  const avanceIzq = L.velocidad.length();
  ok('B23: en modo zurdo el stick derecho es el propulsor y el izquierdo ya no mueve', A.ajustes.zurdo && avanceZurdo > 0.3 && avanceIzq < 0.05, [+avanceZurdo.toFixed(2), +avanceIzq.toFixed(2)]);
  tabV.panel.redibujar(); tabV.panel.botones.find((b) => b.id === 'zurdo').accion(); L.velocidad.set(0, 0, 0);
  ok('B23: el modo zurdo se apaga y queda guardado como ajuste del visor', !A.ajustes.zurdo && JSON.parse(window.localStorage.getItem('artigas1.ajustes')).zurdo === false);
  tabV.ir('inicio');

  // B09: con contexto de audio, el ambiente arma su grafo y sigue al lugar (afuera: solo respiración)
  A.sonido.activar();
  if (A.sonido.ctx) {
    A.ambiente.actualizar('tacuarembo', false);
    const adentro = { ...A.ambiente.objetivo };
    A.ambiente.actualizar('tacuarembo', true);
    ok('B09: ambiente por módulo y respiración afuera (grafo de audio armado)', !!A.ambiente.nodos && adentro.zumbido === 180 && adentro.respiracion === 0 && A.ambiente.objetivo.respiracion === 1 && A.ambiente.objetivo.aire === 0, [adentro, A.ambiente.objetivo]);
    A.ambiente.actualizar(A.navegacion.actual, false);
  } else ok('B09: este navegador no dio contexto de audio (no se pudo probar el grafo)', true);

  // =========================================================================================== FASE 14
  fase('FASE 14 · Sprint 01: almacenamiento repetido y nuevo estudiante');
  if (G.activa) G.abandonar();
  cerrarInforme();
  // B01: todos los contenedores en su hueco y Almacenamiento otra vez
  const almacenables = I.contenedores.filter((f) => !f.datos.lastre && !f.datos.cuarentena && f.datos.destino);
  for (const f of almacenables) {
    if (f.mano) { f.mano.sostiene = null; f.mano = null; }
    if (f.datos.hueco && f.datos.hueco.codigo === f.datos.destino) continue;
    if (f.datos.hueco) I.retirar(f);
    const h = I.huecos.find((x) => x.codigo === f.datos.destino);
    if (h && !h.ocupado) { I.colocar(f, h); f.posicion.copy(h.posicion); f.fijo = true; }
  }
  const todosGuardados = almacenables.every((f) => f.datos.hueco && f.datos.hueco.codigo === f.datos.destino);
  const arranco = A.acciones.iniciarActividad('almacenamiento');
  const actA = G.obtener('almacenamiento');
  ok('B01: con todo guardado, Almacenamiento arma una partida nueva con 3 contenedores sueltos', todosGuardados && arranco && actA.estado === 'ACTIVA' && actA.pasos.length === 3 && actA.datos.reacomodados === 3 && actA.datos.codigos.every((c) => !I.contenedores.find((f) => f.datos.codigo === c).datos.hueco), [almacenables.length, arranco, actA.pasos.length, actA.datos.reacomodados]);
  G.abandonar(); pasos(2);
  ok('B01: después, las otras actividades se inician', A.acciones.iniciarActividad('inventario') && G.activa && G.activa.id === 'inventario');
  // B02: la tablet ofrece NUEVO ESTUDIANTE con confirmación y recarga sin ?alumno=
  const tab14 = A.tablets[0];
  tab14.ir('inicio'); tab14.panel.redibujar();
  ok('B02: el menú de la tablet muestra la sesión y NUEVO ESTUDIANTE', tab14.panel.botones.some((b) => b.id === 'ir:sesion'));
  tab14.panel.botones.find((b) => b.id === 'ir:sesion').accion(); tab14.panel.redibujar();
  ok('B02: NUEVO ESTUDIANTE pide confirmación (SÍ, TERMINAR / CANCELAR)', tab14.pagina === 'sesion' && ['terminar-sesion', 'cancelar-sesion'].every((id) => tab14.panel.botones.some((b) => b.id === id)));
  let recargada = '';
  A.reinicio.recargar = (url) => { recargada = url; };
  tab14.panel.botones.find((b) => b.id === 'terminar-sesion').accion();
  await new Promise((r) => setTimeout(r, 1700));
  ok('B02: terminar cierra la actividad en curso, finaliza la sesión y recarga la estación', !G.activa && A.sesion.paso === 'finalizada' && TL.terminada && recargada.includes('/artigas1/') && !recargada.includes('alumno='), [recargada, A.sesion.paso]);
  ok('B02: los ajustes del visor siguen guardados', !!window.localStorage.getItem('artigas1.ajustes'));
  return { R, informeTelemetria: inf };
}
"""


def con_parametro(url, parametro):
    """Suma un parámetro a la dirección, tenga o no ya otros (?semilla=…)."""
    return url + ("&" if "?" in url else "?") + parametro


MISION_ALA_JS = r"""async () => {
  const A = window.artigas1, T = A.THREE, V = (x, y, z) => new T.Vector3(x, y, z);
  A.renderer.setAnimationLoop(null);
  A.sesion.bienvenidaVista = true; A.sesion.anonimo();
  const G = A.gestor, M = A.mundoAla(), R = A.robotica(), B = A.brazo(), EV = A.eva;
  const log = [];
  const pasos = (n) => { for (let i = 0; i < n; i++) A.avanzar(1 / 72); };
  const seg = (s) => pasos(Math.round(s * 72));
  const act = () => G.obtener('ala_solar');
  const estado = (t) => log.push([t, act().estado, act().hechos, act().errores, act().ultimoAviso, B.control.bloqueo]);
  const esperarQuieto = (max = 40) => { let t = 0; seg(0.3); while (!B.control.quieto && t < max) { seg(0.5); t += 0.5; } return t; };
  const cab = () => A.camera.getWorldPosition(V(0, 0, 0));
  const llevar = (v) => { A.loco.teletransportar(A.rig.position.clone().add(v.clone().sub(cab()))); A.loco.velocidad.set(0, 0, 0); };
  G.on && 0;
  // ---- en la Cúpula
  llevar(V(0, -1.95, 2.11)); pasos(5);
  // sin trabar el ala (y antes de empezar la misión): el brazo se frena al entrar en lo que barre
  B.control.irA(V(0.0, 2.95, -5.5), 0); esperarQuieto(20);
  const sinTrabar = B.control.bloqueo; B.control.fijar(A.POSE_PLEGADO); B.control.choques = 0;
  const bloqueadaAlInicio = G.impedimento('ala_solar');
  G.obtener('ala_solar').estado = 'DISPONIBLE';   // como si ya hubiera hecho la EVA de práctica
  R.mision.iniciar(); pasos(2); estado('inicio');
  R.accion('ala'); pasos(2); estado('estacionando'); { let t = 0; while (!M.alaBloqueada && t < 60) { seg(1); t++; } log.push(['seg estacionar', t]); } estado('bloqueo');
  const rep = M.unidades.repuesto, falla = M.unidades.falla;
  const irA = (p, rumbo = 0) => { const m = B.control.irA(p, rumbo); return m; };
  const ALTO = 0.17;
  const g = M.agarreDe(rep);
  log.push(['irA arriba repuesto', irA(g.clone().add(V(0, 0.25, 0)), 0)]); log.push(['quieto en', esperarQuieto()]); estado('sobre repuesto');
  log.push(['irA agarre', irA(g.clone(), 0)]); esperarQuieto(); log.push(['alineacion', M.alineacion().distancia]);
  log.push(['capturar', R.accion('capturar')]); pasos(2); estado('captura');
  log.push(['irA subir', irA(B.control.pose.punta.clone().add(V(0, 0.3, 0)), 0)]); esperarQuieto();
  const ent = A.SITIO_ALA ? A.SITIO_ALA.entrega : V(0.5, 3.18, -5.75);
  log.push(['irA entrega', irA(A.SITIO_ALA.entrega.clone().add(V(0, ALTO, 0)), 0)]); esperarQuieto(); seg(0.5); estado('entrega');
  // ---- caminata
  llevar(V(0.85, 0, 2.11)); pasos(3);
  log.push(['salir', EV.salir(cab())]); seg(4); estado('afuera');
  llevar(V(0.45, 2.85, -6.0)); pasos(3);
  // aflojar con la llave (directo sobre los bulones)
  const posBulon = (u, i) => { u.flotante.malla.updateWorldMatrix(true, false); return A.BULONES[i].clone().applyMatrix4(u.flotante.malla.matrixWorld); };
  for (let i = 0; i < 4; i++) { for (let k = 0; k < 72 * 1.6; k++) { M.usarLlave(1 / 72, posBulon(falla, i), true); A.avanzar(1 / 72); } }
  estado('aflojado');
  // desconectar con la mano vacía (grip)
  const mano = { posicion: M.conector.position.clone(), cerrada: true, lado: 'right', gatillo: 0, ejes: [0, 0], botones: [] };
  for (let k = 0; k < 72; k++) { M.usarConector(1 / 72, [mano]); A.avanzar(1 / 72); }
  mano.cerrada = false; M.usarConector(1 / 72, [mano]); estado('desconectado');
  // sacar la vieja con la mano (flotantes reales) y llevarla al soporte
  const hand = { posicion: falla.flotante.posicion.clone().add(V(0.18, 0.05, 0)), cerrada: false, lado: 'right', gatillo: 0, ejes: [0, 0], botones: [] };
  A.manosDePrueba.push(hand); pasos(2); hand.cerrada = true; pasos(3);
  log.push(['tomada falla', !!falla.flotante.mano]);
  const destino = (p) => p.clone().add(V(0.18, 0.05, 0));
  for (let k = 0; k < 72 * 3; k++) { hand.posicion.lerp(destino(A.SITIO_ALA.soporte), 0.02); A.avanzar(1 / 72); }
  seg(1.5); log.push(['falla cerca soporte', falla.flotante.posicion.distanceTo(A.SITIO_ALA.soporte)]);
  hand.cerrada = false; pasos(3); estado('retirada');
  // tomar el repuesto del brazo
  hand.posicion.copy(rep.flotante.posicion).add(V(0.18, 0.05, 0)); pasos(3); hand.cerrada = true; pasos(3); estado('repuesto tomado');
  for (let k = 0; k < 72 * 3; k++) { hand.posicion.lerp(destino(A.SITIO_ALA.puesto), 0.02); A.avanzar(1 / 72); }
  seg(1.5); log.push(['rep cerca puesto', rep.flotante.posicion.distanceTo(A.SITIO_ALA.puesto)]);
  hand.cerrada = false; pasos(3); estado('instalado');
  A.manosDePrueba.length = 0;
  // ajustar en cruz: primero un error de orden (bulón 2), después bien
  M.usarLlave(1 / 72, posBulon(rep, 1), true); estado('error orden');
  for (const i of A.ORDEN_CRUZ) {
    let k = 0;
    while (rep.bulones2.torque[i] < 24.5 && k < 72 * 6) { M.usarLlave(1 / 72, posBulon(rep, i), true); A.avanzar(1 / 72); k++; }
    M.usarLlave(1 / 72, posBulon(rep, i), false); A.avanzar(1 / 72);
  }
  estado('ajustado');
  mano.posicion.copy(M.conector.position); mano.cerrada = true;
  for (let k = 0; k < 72; k++) { M.usarConector(1 / 72, [mano]); A.avanzar(1 / 72); }
  estado('conectado');
  log.push(['verificar', M.verificar()]); pasos(2); estado('verificado');
  llevar(A.ESCLUSA.salida.clone()); pasos(3);
  log.push(['entrar', EV.entrar(cab())]); seg(4); estado('adentro');
  // ---- retorno con el brazo
  llevar(V(0, -1.95, 2.11)); pasos(5);
  log.push(['plegar desde entrega', R.accion('plegar')]); esperarQuieto();
  const gf = M.agarreDe(falla);
  log.push(['irA sobre falla', irA(gf.clone().add(V(0, 0.25, 0)), 0)]); esperarQuieto();
  log.push(['irA agarre falla', irA(gf.clone(), 0)]); esperarQuieto();
  log.push(['capturar falla', R.accion('capturar')]); pasos(2);
  log.push(['subir', irA(B.control.pose.punta.clone().add(V(0, 0.35, 0)), 0)]); esperarQuieto();
  const ret = A.SITIO_ALA.retorno;
  log.push(['irA sobre retorno', irA(ret.clone().add(V(0, ALTO + 0.25, 0)), 0)]); esperarQuieto();
  log.push(['irA retorno', irA(ret.clone().add(V(0, ALTO, 0)), 0)]); esperarQuieto();
  log.push(['soltar', R.accion('soltar')]); pasos(2); estado('retorno');
  R.accion('ala'); pasos(2); estado('desbloqueo');
  return { bloqueadaAlInicio, sinTrabar, log, pasos: act().pasos.map((p) => [p.id, p.hecho]), resultado: act().resultado, potencia: M.potencia, choques: B.control.choques };
}"""


MANOS_FISICAS_JS = r"""async () => {
  const A = window.artigas1, T = A.THREE, V = (x,y,z) => new T.Vector3(x,y,z);
  A.renderer.setAnimationLoop(null); A.sesion.bienvenidaVista = true; A.sesion.anonimo();
  const M = A.manos, cab = () => A.camera.getWorldPosition(V(0,0,0));
  const llevar = (v) => { A.loco.teletransportar(A.rig.position.clone().add(v.clone().sub(cab()))); A.loco.velocidad.set(0,0,0); };
  const m = () => M.lista.find((x) => x.virtual) || M.lista[0];
  const out = {};
  // la mano de escritorio va 0,42 m adelante: acercándose a la pared de Colonia, se frena antes que el cuerpo
  llevar(V(0, 0, 0)); for (let i = 0; i < 3; i++) A.avanzar(1/72);
  A.rig.rotation.y = -Math.PI / 2; A.rig.updateMatrixWorld();
  out.contacto = false;
  for (let x = 0; x <= 1.2 && !out.contacto; x += 0.05) { llevar(V(x, 0, 0)); for (let i = 0; i < 2; i++) A.avanzar(1/72); if (m().contacto) out.contacto = true; }
  const c = A.estacion.colisiones, p = V(0,0,0);
  out.dibujadaAPared = +c.puntoMasCercano(m().posicion, 0.3, p).toFixed(3);
  out.realAPared = +c.puntoMasCercano(m().posicionReal, 0.3, p).toFixed(3);
  A.rig.rotation.y = 0; A.rig.updateMatrixWorld();
  // afuera: el cuerpo no atraviesa el brazo robótico
  llevar(V(0.85, 0, 2.11)); for (let i = 0; i < 3; i++) A.avanzar(1/72);
  A.eva.salir(cab()); for (let i = 0; i < 72*5; i++) A.avanzar(1/72);
  const P = A.brazo().control.pose;
  llevar(P.codo.clone()); for (let i = 0; i < 6; i++) A.avanzar(1/72);
  const ab = P.codo.clone().sub(P.hombro), t = Math.max(0, Math.min(1, cab().sub(P.hombro).dot(ab) / ab.lengthSq()));
  out.cabezaAlBrazo = +P.hombro.clone().addScaledVector(ab, t).distanceTo(cab()).toFixed(3);
  return out;
}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"),
                                    args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
                                          "--host-resolver-rules=MAP aula.test 127.0.0.1"])
        pg = await b.new_page(viewport={"width": 640, "height": 360})
        errs = []
        consola = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: consola.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        pg.on("request", lambda r: consola.append(f"POST: {r.url}") if r.method == "POST" else None)
        await pg.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"))
        await pg.wait_for_function("!!window.artigas1", timeout=120000)
        await pg.evaluate("window.artigas1.guanteListo")
        # Sprint 01 (B22 y B06): interfaz inicial en español y panel de consentimiento al cargar
        inicial = await pg.evaluate("""(() => {
          const b = document.getElementById('VRButton') || [...document.querySelectorAll('a,button')].find((x) => /VR|REALIDAD/.test(x.textContent));
          const texto = document.body.innerText;
          return { boton: b ? b.textContent : null, ingles: /ENTER VR|NOT SUPPORTED|NOT AVAILABLE|NEEDS HTTPS|Enter VR/.test(texto), fps: /[?]fps/.test(texto),
                   panelSesion: window.artigas1.panelSesion.malla.visible, paso: window.artigas1.sesion.paso, estado: document.getElementById('sesion-estado').textContent };
        })()""")
        try:
            res = await pg.evaluate(JS)
        except Exception as e:  # noqa: BLE001
            print("ERROR EN LAS PRUEBAS:", str(e)[:3000])
            hechas = await pg.evaluate("(window.__pruebas || []).slice(-6)")
            print("Últimas antes del error:", json.dumps(hechas, ensure_ascii=False)[:1500])
            await b.close()
            raise SystemExit(2)
        # quien ya había jugado la versión anterior (giro suave guardado en el navegador) pasa al modo de confort
        pg2 = await b.new_page(viewport={"width": 320, "height": 180})
        await pg2.add_init_script("window.localStorage.setItem('artigas1.ajustes', JSON.stringify({ giro: 'suave', giroVertical: true, velocidad: 1.25, calibracionManos: 3 }))")
        await pg2.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"))
        await pg2.wait_for_function("!!window.artigas1", timeout=120000)
        aj = await pg2.evaluate("(() => { const a = window.artigas1.ajustes; return [a.giro, a.giroVertical, a.tunel, a.velocidad, a.calibracionManos, a.version]; })()")
        res["R"].append({"fase": "Ajustes guardados de la versión anterior"})
        res["R"].append({"nombre": "confort: el giro suave guardado pasa a pasos con parpadeo, con vista vertical, y se conservan velocidad y manos", "pasa": aj == ["pasos", True, "medio", 1.25, 3, 3], "dato": aj})
        # quien tenía la versión 2 (vista vertical apagada de fábrica) pasa a tenerla encendida
        await pg2.close()
        pg2 = await b.new_page(viewport={"width": 320, "height": 180})
        await pg2.add_init_script("window.localStorage.setItem('artigas1.ajustes', JSON.stringify({ version: 2, giro: 'pasos', giroVertical: false, tunel: 'fuerte' }))")
        await pg2.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"))
        await pg2.wait_for_function("!!window.artigas1", timeout=120000)
        aj = await pg2.evaluate("(() => { const a = window.artigas1.ajustes; return [a.giro, a.giroVertical, a.tunel, a.limiteInclinacion, a.version]; })()")
        res["R"].append({"nombre": "confort: los ajustes de la versión anterior encienden la vista vertical y conservan el túnel elegido", "pasa": aj == ["pasos", True, "fuerte", 80, 3], "dato": aj})
        await pg2.close()
        # el informe de telemetría se valida con el modelo del backend (la fuente de verdad del contrato)
        if res.get("informeTelemetria"):
            import sys
            sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "backend"))
            nombre = "telemetría: la sesión es válida para el backend (SessionReport de backend/app/schemas.py)"
            try:
                from app.schemas import SessionReport
                SessionReport.model_validate(res["informeTelemetria"])
                res["R"].append({"nombre": nombre, "pasa": True, "dato": len(res["informeTelemetria"]["events"])})
            except ImportError:
                print("(sin pydantic: no se valida el informe contra el backend)")
            except Exception as e:  # noqa: BLE001
                res["R"].append({"nombre": nombre, "pasa": False, "dato": str(e)[:800]})
        # con ?ktx2=no (o si el navegador no puede con KTX2) se usan las WebP de siempre
        pg3 = await b.new_page(viewport={"width": 320, "height": 180})
        await pg3.goto(con_parametro(os.environ.get("URL", "http://localhost:8765/artigas1/"), "ktx2=no"))
        await pg3.wait_for_function("!!window.artigas1", timeout=120000)
        formato = await pg3.evaluate("window.artigas1.texturasTierra().formato")
        res["R"].append({"nombre": "texturas: con ?ktx2=no se cargan las WebP de respaldo", "pasa": formato == "webp", "dato": formato})
        await pg3.close()
        res["R"].append({"fase": "Sprint 01 · pantalla inicial"})
        res["R"].append({"nombre": "B22: el botón de entrada está en español y no queda texto en inglés ni de depuración", "pasa": bool(inicial["boton"]) and "REALIDAD VIRTUAL" in inicial["boton"] and not inicial["ingles"] and not inicial["fps"], "dato": inicial["boton"]})
        res["R"].append({"nombre": "B06: al cargar aparece el panel de consentimiento y no se decidió nada", "pasa": inicial["panelSesion"] and inicial["paso"] == "consentimiento" and inicial["estado"] == "Sin iniciar sesión", "dato": inicial})
        posts = [c for c in consola if c.startswith("POST:") and "aula.local" not in c]
        res["R"].append({"nombre": "B26: en un servidor estático no salió ningún POST", "pasa": not posts, "dato": posts[:3]})
        # B26: con el registro aceptado en un servidor estático (este http.server) se prueba la salud una vez y no hay POST
        pg4 = await b.new_page(viewport={"width": 320, "height": 180})
        pedidos4, consola4 = [], []
        pg4.on("request", lambda r: pedidos4.append(f"{r.method} {r.url}") if "/api/" in r.url else None)
        pg4.on("console", lambda m: consola4.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        await pg4.goto(con_parametro(os.environ.get("URL", "http://localhost:8765/artigas1/"), "alumno=31"))
        await pg4.wait_for_function("!!window.artigas1", timeout=120000)
        est = await pg4.evaluate("""(async () => {
          const A = window.artigas1, S = A.sesion, P = A.panelSesion;
          const apretar = (id) => { P.redibujar(); P.botones.find((x) => x.id === id).accion(); };
          apretar('aceptar'); const sugerido = S.codigo; apretar('listo');
          A.telemetria.registrar('scan', 'B1');
          await new Promise((r) => setTimeout(r, 800));
          await A.telemetria.enviar(false);
          return { sugerido, paso: S.paso, alumno: A.telemetria.config.alumno, backend: A.telemetria.estadoBackend, activa: A.telemetria.activa, alumnoGuardado: window.localStorage.getItem('artigas1.alumno') };
        })()""")
        await pg4.close()
        posts4 = [x for x in pedidos4 if x.startswith("POST")]
        gets4 = [x for x in pedidos4 if x.startswith("GET") and x.endswith("/api/v1/health")]
        res["R"].append({"nombre": "B26: con registro aceptado en un servidor estático: una sola prueba de salud, ningún POST, telemetría apagada", "pasa": not posts4 and len(gets4) == 1 and est["backend"] == "ausente" and not est["activa"], "dato": {"pedidos": pedidos4, "errores_consola": consola4[:3]}})
        res["R"].append({"nombre": "B02: ?alumno= solo propone el código; queda confirmado en la sesión y no se guarda en el navegador", "pasa": est["sugerido"] == "31" and est["paso"] == "lista" and est["alumno"] == "31" and est["alumnoGuardado"] is None, "dato": est})
        # B24: con un nombre que no es local, window.artigas1 no existe salvo con ?depurar (y ahí no hay telemetría)
        base = os.environ.get("URL", "http://localhost:8765/artigas1/").replace("localhost", "aula.test")
        pg5 = await b.new_page(viewport={"width": 320, "height": 180})
        await pg5.goto(base)
        await pg5.wait_for_function("!document.getElementById('cargando')", timeout=120000)
        sin = await pg5.evaluate("typeof window.artigas1")
        await pg5.goto(con_parametro(base, "depurar"))
        await pg5.wait_for_function("!!window.artigas1", timeout=120000)
        con = await pg5.evaluate("[window.artigas1.telemetria.config.backend, window.artigas1.telemetria.estadoBackend]")
        await pg5.close()
        # B15: progreso guardado en este visor para el código 55 → al confirmar el código, se restaura
        ctx6 = await b.new_context(viewport={"width": 320, "height": 180})
        await ctx6.add_init_script("window.localStorage.setItem('artigas1.progreso', JSON.stringify({ '55': { mantenimiento: { mejor: 80 } } }))")
        pg6 = await ctx6.new_page()
        await pg6.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"))
        await pg6.wait_for_function("!!window.artigas1", timeout=120000)
        prog = await pg6.evaluate("""(async () => {
          const A = window.artigas1, S = A.sesion, G = A.gestor;
          const antes = G.obtener('eva').estado;
          S.aceptar(); S.teclear('5'); S.teclear('5'); S.confirmarCodigo();
          await new Promise((r) => setTimeout(r, 300));
          return { antes, mant: G.obtener('mantenimiento').estado, puntaje: G.obtener('mantenimiento').resultado?.puntaje, eva: G.obtener('eva').estado };
        })()""")
        await ctx6.close()
        res["R"].append({"fase": "Sprint 03 · progreso por estudiante"})
        res["R"].append({"nombre": "B15: con el código 55, lo que ya completó en este visor se restaura y desbloquea la EVA", "pasa": prog == {"antes": "BLOQUEADA", "mant": "COMPLETADA", "puntaje": 80, "eva": "DISPONIBLE"}, "dato": prog})
        res["R"].append({"fase": "Sprint 02 · acceso de depuración"})
        res["R"].append({"nombre": "B24: en un host no local no hay window.artigas1; con ?depurar sí, y la telemetría queda apagada", "pasa": sin == "undefined" and con == [None, "ninguno"], "dato": [sin, con]})
        # misión del ala solar: de punta a punta, con el brazo, la caminata, los bulones y el retorno
        pg7 = await b.new_page(viewport={"width": 320, "height": 180})
        pg7.on("pageerror", lambda e: errs.append(str(e)))
        await pg7.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"), timeout=120000)
        await pg7.wait_for_function("!!window.artigas1", timeout=120000)
        ala = await pg7.evaluate(MISION_ALA_JS)
        await pg7.close()
        pasos_ala = [p[1] for p in ala["pasos"]]
        res["R"].append({"fase": "Misión del ala solar"})
        res["R"].append({"nombre": "La misión pide primero la EVA de práctica", "pasa": "Primero completá" in ala["bloqueadaAlInicio"], "dato": ala["bloqueadaAlInicio"]})
        res["R"].append({"nombre": "Con el ala girando, el brazo se frena al entrar en lo que barre", "pasa": "barrido" in ala["sinTrabar"], "dato": ala["sinTrabar"]})
        res["R"].append({"nombre": "Los 15 pasos se completan en orden (bloqueo, brazo, EVA, bulones, conector, verificación, retorno)", "pasa": all(pasos_ala) and ala["resultado"]["completada"], "dato": {"hechos": sum(pasos_ala), "puntaje": ala["resultado"]["puntaje"]}})
        res["R"].append({"nombre": "El error de orden en la cruz queda anotado y el brazo no choca", "pasa": ala["resultado"]["errores"] == 1 and ala["choques"] == 0, "dato": {"errores": ala["resultado"]["errores"], "choques": ala["choques"]}})
        res["R"].append({"nombre": "Al final el ala vuelve a generar", "pasa": ala["potencia"] > 0, "dato": ala["potencia"]})
        # mano física y brazo sólido
        pg8 = await b.new_page(viewport={"width": 320, "height": 180})
        pg8.on("pageerror", lambda e: errs.append(str(e)))
        await pg8.goto(os.environ.get("URL", "http://localhost:8765/artigas1/"), timeout=120000)
        await pg8.wait_for_function("!!window.artigas1", timeout=120000)
        mf = await pg8.evaluate(MANOS_FISICAS_JS)
        await pg8.close()
        res["R"].append({"fase": "Mano física y brazo sólido"})
        res["R"].append({"nombre": "La mano se frena en la pared: la dibujada queda afuera aunque la real esté pegada o adentro", "pasa": mf["contacto"] and mf["dibujadaAPared"] >= 0.035, "dato": mf})
        res["R"].append({"nombre": "El cuerpo del astronauta no atraviesa el brazo robótico", "pasa": mf["cabezaAlBrazo"] >= 0.26, "dato": mf["cabezaAlBrazo"]})
        mal = total = 0
        for r in res["R"]:
            if "fase" in r:
                print("\n" + r["fase"])
                continue
            total += 1
            mal += not r["pasa"]
            print(("OK   " if r["pasa"] else "FALLA"), r["nombre"], "→", json.dumps(r["dato"], ensure_ascii=False))
        print(f"\n{total - mal} de {total}")
        print(errs[:5])
        print("consola (errores y advertencias):", [c for c in consola if not c.startswith("POST:")][:8])
        await b.close()
        raise SystemExit(1 if mal or errs else 0)


asyncio.run(main())
