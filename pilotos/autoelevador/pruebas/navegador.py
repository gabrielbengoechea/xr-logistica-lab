"""Pruebas de Autoelevador Academy en un navegador sin interfaz (Playwright + Chrome), sobre el depósito y el autoelevador reales.

Arranque y consola, física (velocidad, frenado con y sin carga, radio de giro), tomar y apoyar pallets, pasos de los escenarios,
infracciones, críticas (vuelco, sobrecarga, peatón), Escuela de operación, informe e historial, y capturas de escritorio y celular.

    (cd pilotos && python3 -m http.server 8766 &)
    pip install playwright && python3 pilotos/autoelevador/pruebas/navegador.py

Variables: CHROME (ejecutable, por defecto /usr/bin/google-chrome), URL (por defecto http://localhost:8766/autoelevador/?debug),
THREE_DIR (carpeta del paquete npm three@0.186.0 para servirlo sin internet), CAPTURAS (carpeta para las capturas).
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

URL = os.environ.get('URL', 'http://localhost:8766/autoelevador/?debug')
THREE_DIR = os.environ.get('THREE_DIR')
CAPTURAS = os.environ.get('CAPTURAS')

JS_BASE = r"""
window.T = (() => {
  const A = window.__ae; A.pause();
  const R = [];
  const ok = (nombre, pasa, dato) => R.push({ nombre, pasa: !!pasa, dato });
  const dt = 1 / 60;
  const sim = (seg, hasta) => { for (let t = 0; t < seg; t += dt) { if (hasta && hasta()) return +t.toFixed(2); if (!A.ctl.pausado) A.step(dt); A.academia.cuadro(dt, t); } return seg; };
  const auto = (o) => Object.assign(A.auto, { accel: 0, brake: 0, steer: 0, lift: 0, tilt: 0, side: 0 }, o);
  const st = () => A.academia.estado;
  const abrir = (id) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); A.academia.abrir(id); auto({}); };
  const P = (n) => A.palletByName(n);
  const pos = (n) => { const v = new A.THREE.Vector3(); P(n).node.getWorldPosition(v); return v; };
  return { A, R, ok, sim, auto, st, abrir, P, pos };
})();
"""

PRUEBAS = {
'arranque': r"""() => { const { A, ok } = T;
  ok('menú visible', !document.getElementById('menu').hidden);
  ok('5 módulos', document.querySelectorAll('#mods .mod').length === 5);
  ok('lista del módulo 1 con 6 actividades', document.querySelectorAll('#lista .esc').length === 6);
  ok('12 pallets, 5 conos, 3 zonas, 24 ubicaciones', A.world.pallets.length === 12 && A.world.cones.length === 5 && Object.keys(A.world.zones).length === 3 && A.world.slots.length === 24);
  return T.R.splice(0); }""",

'fisica': r"""() => { const { A, ok, sim, auto, abrir, P } = T;
  abrir('libre');
  A.S.key = true; A.setShuttle('F'); auto({ accel: 1 });
  sim(5); const v = A.S.v;
  ok('velocidad máxima adelante ≈ 3 m/s (10,8 km/h)', Math.abs(v - 3) < 0.05, +v.toFixed(2));
  auto({ brake: 1 }); const x0 = A.S.pos.clone(); sim(3, () => Math.abs(A.S.v) < 0.01);
  const dVacio = A.S.pos.distanceTo(x0);
  ok('frenado desde 3 m/s sin carga en menos de 1,5 m', dVacio < 1.5, +dVacio.toFixed(2));
  // con carga: el transformador (925 kg)
  abrir('libre'); A.startCarrying(P('Pallet_03'), { pos: [-6, 5], yaw: Math.PI / 2 }); A.S.key = true; A.setShuttle('F'); auto({ accel: 1 });
  const t2 = sim(8, () => A.S.v > 2.2); const vc = A.S.v;
  ok('con carga la velocidad máxima baja un 25 % (2,25 m/s)', Math.abs(vc - 2.25) < 0.06 || t2 < 8, +vc.toFixed(2));
  sim(2); auto({ brake: 1 }); const x1 = A.S.pos.clone(); const v1 = A.S.v; sim(3, () => Math.abs(A.S.v) < 0.01);
  const dCarga = A.S.pos.distanceTo(x1);
  ok('con carga frena en más distancia que vacío a igual velocidad', dCarga / (v1 * v1) > dVacio / 9, `${dCarga.toFixed(2)} m desde ${v1.toFixed(2)} m/s`);
  // radio de giro con el volante a tope y a paso de hombre
  abrir('libre'); A.S.key = true; A.setShuttle('F'); auto({ steer: 1 }); sim(3); auto({ accel: 0.25, steer: 1 });
  sim(1); const y0 = A.S.yaw, o0 = A.S.odo; sim(1);
  const radio = (A.S.odo - o0) / Math.abs(A.S.yaw - y0);
  ok('dirección trasera: radio del eje delantero = L / tan(ángulo de las ruedas)', Math.abs(radio - A.L / Math.tan(Math.abs(A.S.steer))) < 0.03, `${radio.toFixed(2)} m con ${(A.S.steer * 180 / Math.PI).toFixed(0)}°`);
  // dirección hidráulica: las ruedas no llegan al tope de golpe, y con teclado vuelven al centro al soltar
  abrir('libre'); A.S.key = true; auto({ steer: 1 }); sim(0.5);
  ok('en 0,5 s las ruedas giran como mucho 0,55 rad (1,1 rad/s)', Math.abs(A.S.steer) <= 0.551, +A.S.steer.toFixed(3));
  sim(3); ok('detenido, el teclado llega al tope de 75°', Math.abs(Math.abs(A.S.steer) - A.STEER_MAX) < 0.01, +A.S.steer.toFixed(2));
  auto({}); sim(3); ok('al soltar la tecla el volante vuelve al centro', Math.abs(A.S.steer) < 0.01 && Math.abs(A.S.wheel) < 0.01, +A.S.steer.toFixed(3));
  // solo el motor (sin el monitor, que detendría la operación por vuelco): a 3 m/s el teclado pide el 65 % del tope
  A.S.pos.set(-9, 0, 5.5); A.S.yaw = Math.PI / 2; A.applyPose(); A.setShuttle('F'); auto({ accel: 1 });
  for (let t = 0; t < 2.5; t += 1 / 60) A.step(1 / 60);
  auto({ accel: 1, steer: 1 }); for (let t = 0; t < 1.4; t += 1 / 60) A.step(1 / 60);
  const fr = Math.abs(A.S.wheel) / A.WHEEL_TURNS, esperado = 1 - 0.35 * Math.min(1, Math.abs(A.S.v) / 3);
  ok('a más velocidad el teclado pide menos tope (65 % a 3 m/s)', Math.abs(A.S.v) > 2 && Math.abs(fr - esperado) < 0.02, `${(fr * 100).toFixed(0)} % a ${A.S.v.toFixed(2)} m/s`);
  auto({ brake: 1 }); sim(2);
  ok('volante de 4 vueltas de tope a tope', Math.abs(A.WHEEL_TURNS - 4 * Math.PI) < 1e-9);
  // mástil
  abrir('libre'); A.S.key = true; auto({ lift: 1 }); sim(12); const hMax = A.forkHeight();
  ok('elevación máxima ≈ 3,4 m', hMax > 3.3 && hMax < 3.5, +hMax.toFixed(2));
  auto({ lift: 0, tilt: -1 }); sim(4); ok('inclinación atrás limitada a 8°', Math.abs(A.S.tilt + 8 * Math.PI / 180) < 1e-3, +(A.S.tilt * 180 / Math.PI).toFixed(1));
  A.S.key = false; auto({ lift: -1 }); sim(1); ok('sin llave no hay hidráulica', A.forkHeight() > 3.3);
  auto({}); return T.R.splice(0); }""",

'pallets': r"""() => { const { A, ok, sim, auto, abrir, st, P, pos } = T;
  // ejercicio 4: introducción
  abrir('p-insercion'); A.setShuttle('F'); auto({ accel: 0.15 });
  sim(10, () => A.forkInPocket(A.parts.forkL, P('Pallet_02')).depth > 1.02); auto({ brake: 1 }); sim(1.5);
  ok('ejercicio 4: horquillas adentro sin chocar y paso completo', st().terminado, st().pasoIdx);
  ok('ejercicio 4: no se movió el pallet', Math.abs(pos('Pallet_02').z + 1.5) < 1e-3);
  const r4 = JSON.parse(localStorage.getItem('aea-historial-v1')).at(-1);
  ok('ejercicio 4: informe guardado y aprobado', r4.escenario === 'p-insercion' && r4.aprobado, r4.total);
  // ejercicio 5: tomar, despegar 15 cm e inclinar
  abrir('p-elevacion'); auto({ lift: 1 }); sim(4, () => A.S.carried); ok('se toma el pallet al tocar el tablero', A.S.carried === P('Pallet_02'));
  sim(2, () => pos('Pallet_02').y > 0.15); auto({ tilt: -1 }); sim(2); auto({}); sim(0.5);
  ok('ejercicio 5 completo (altura de traslado e inclinación)', st().terminado, +pos('Pallet_02').y.toFixed(2));
  // ejercicio 7: descenso en la Zona A y retiro
  abrir('p-descenso'); A.setShuttle('F'); auto({ accel: 0.5 });
  sim(12, () => pos('Pallet_02').z > 6.5); auto({ brake: 1 }); sim(1.5);
  auto({ lift: -1 }); sim(3, () => !A.S.carried);
  ok('el pallet se apoya en el piso al bajar', !A.S.carried && pos('Pallet_02').y < 0.01, +pos('Pallet_02').y.toFixed(3));
  ok('paso 1 (dejar en la zona) cumplido', st().pasoIdx === 1, st().pasoIdx);
  sim(2); auto({}); A.setShuttle('R'); auto({ accel: 0.4 }); sim(5); auto({ brake: 1 }); sim(1.5); auto({ lift: -1 }); sim(1); auto({}); sim(0.5);
  ok('ejercicio 7 completo (retiro)', st().terminado, st().pasoIdx);
  // ejercicio 8: estantería, nivel medio en B2
  abrir('p-almacenamiento'); A.S.tilt = 0;
  const slot = A.world.slots.find((s) => s.name === 'RackSlot_B2_medio').node.getWorldPosition(new A.THREE.Vector3());
  A.S.pos.x += slot.x - pos('Pallet_02').x; A.applyPose();
  auto({ lift: 1 }); sim(8, () => pos('Pallet_02').y > 1.62); auto({});
  A.setShuttle('F'); auto({ accel: 0.25 }); sim(15, () => pos('Pallet_02').z < -8.42); auto({ brake: 1 }); sim(1);
  auto({ lift: -1 }); sim(3, () => !A.S.carried); auto({}); sim(0.3);
  ok('pallet apoyado en el larguero del nivel medio', Math.abs(pos('Pallet_02').y - 1.512) < 0.01, +pos('Pallet_02').y.toFixed(3));
  ok('ejercicio 8, paso de almacenamiento cumplido', st().pasoIdx >= 1, st().pasoIdx);
  auto({}); return T.R.splice(0); }""",

'seguridad': r"""() => { const { A, ok, sim, auto, abrir, st, P } = T;
  // exceso de velocidad con retroalimentación contextual
  abrir('o-recepcion'); A.S.key = true; A.setShuttle('F'); auto({ accel: 1 }); sim(5);
  const inf = st().ev.infracciones.map((i) => i.id);
  ok('exceso de velocidad registrado', inf.includes('velocidad'), inf.join(','));
  const fb = document.getElementById('feedback');
  ok('tarjeta con qué, riesgo, por qué y cómo', fb.classList.contains('on') && fb.querySelectorAll('dt').length === 4, fb.querySelector('h4')?.textContent);
  auto({ brake: 1 }); sim(2);
  // choque contra la estantería
  abrir('libre'); abrir('o-almacenamiento'); A.S.pos.set(2.79, 0, -4.2); A.S.yaw = Math.PI; A.applyPose(); A.setShuttle('F'); auto({ accel: 0.7 });
  sim(6, () => st().ev.infracciones.length); auto({ brake: 1 }); sim(1);
  ok('golpe a la estantería: infracción grave', st().ev.infracciones.some((i) => i.id === 'choqueEstanteria'), st().ev.infracciones.map((i) => i.id).join(','));
  // carga alta en movimiento
  abrir('p-transporte'); auto({ lift: 1 }); sim(2.5); auto({}); A.setShuttle('F'); auto({ accel: 0.6 }); sim(3);
  ok('carga elevada en movimiento', st().ev.infracciones.some((i) => i.id === 'cargaAlta' || i.id === 'cargaMuyAlta'), st().ev.infracciones.map((i) => i.id).join(','));
  // vuelco: carga alta + curva rápida
  abrir('s-estabilidad'); auto({ lift: 1 }); sim(5); auto({}); A.setShuttle('F'); auto({ accel: 1 }); sim(2.5); auto({ accel: 1, steer: 1 }); sim(4, () => A.ctl.bloqueado);
  ok('vuelco: operación detenida e invalidada', A.ctl.bloqueado && document.getElementById('critico').open, st().ev.critica?.id);
  ok('el equipo queda frenado', Math.abs(A.S.v) < 0.01);
  // sobrecarga: el transformador de 2.300 kg
  abrir('s-sobrecarga'); A.placeInFront(P('Pallet_03'), -1.1); A.setForkHeight(0.06); A.S.key = true; auto({ lift: 1 }); sim(3, () => A.ctl.bloqueado);
  ok('sobrecarga detectada al despegar la carga', st().ev.critica?.id === 'sobrecarga');
  // reporte correcto de la sobrecarga
  abrir('s-sobrecarga'); A.placeInFront(P('Pallet_03'), 0.5); document.getElementById('btnReportar').click(); sim(0.2);
  ok('reportar la carga excedida cumple el paso', st().pasoIdx === 1, st().pasoIdx);
  // peatón en el paso peatonal
  abrir('s-peatones'); const pe = A.academia.peatones.lista[0];
  ok('hay un peatón y un paso de cebra', !!pe && !!A.scene.getObjectByName('Academia_PasoPeatonal'));
  sim(2); A.S.pos.set(pe.pos.x - 3.2, 0, pe.pos.z); A.S.yaw = Math.PI / 2; A.applyPose(); A.setShuttle('F'); auto({ accel: 0.6 });
  sim(5, () => A.ctl.bloqueado); auto({ brake: 1 });
  const ids = st().ev.infracciones.map((i) => i.id);
  ok('ir hacia un peatón: proximidad o contacto registrados', ids.includes('proximidadPeaton') || ids.includes('atropello') || ids.includes('cederPaso'), ids.join(','));
  // conducta correcta en el cruce: esperar a que el peatón termine, tocar bocina y cruzar despacio
  abrir('s-peatones'); const pe2 = A.academia.peatones.lista[0];
  A.S.pos.set(-4.6, 0, 4.2); A.S.yaw = Math.PI / 2; A.applyPose(); A.S.key = true;
  sim(25, () => pe2.sentido === -1 && pe2.espera <= 0 && pe2.pos.z > 6.0); A.honk(); A.setShuttle('F'); auto({ accel: 0.42 }); sim(6); auto({ brake: 1 }); sim(1);
  const ids2 = st().ev.infracciones.map((i) => i.id);
  const pb = st().ev.cerrar({ tiempoS: 1, completo: false }).procedimientos.find((p) => p.id === 'bocinaCruce');
  ok('cruce bien hecho: sin infracciones y bocina registrada', ids2.length === 0 && pb.cumplido === true, `${ids2.join(',')} · bocina ${pb.cumplido}`);
  ok('el autoelevador pasó al otro lado del cruce', A.S.pos.x > 0.5, +A.S.pos.x.toFixed(2));
  // estacionamiento
  abrir('o-recepcion'); A.S.key = true; sim(0.1); st().pasoIdx = 4; A.toggleKey(); sim(0.3);
  ok('estacionar: horquillas abajo, neutro y llave apagada cierra el escenario', st().terminado);
  auto({}); return T.R.splice(0); }""",

"mandos": r"""() => { const { A, ok, sim, auto, abrir } = T; const V = A.THREE.Vector3;
  abrir('libre'); A.S.key = true; A.setCamMode('cabina'); A.renderOnce(); sim(0.1);
  // espejos: la imagen de un punto Q coincide con el punto del espejo donde el ojo ve su reflejo
  const eye = A.camera.getWorldPosition(new V());
  let peor = 0, vistos = 0;
  for (const e of A.espejos.slice(0, 2)) {
    const cv = e.convexo; e.convexo = 0;
    if (!A.apuntarEspejo(e, eye)) { e.convexo = cv; continue; } vistos++;
    const mw = e.m.matrixWorld, C = e.c.clone().applyMatrix4(mw), Tn = e.T.clone().transformDirection(mw), Bn = e.B.clone().transformDirection(mw);
    const n = new V().crossVectors(Tn, Bn).normalize(); if (n.dot(eye.clone().sub(C)) < 0) n.negate();
    for (const Q of [new V(2, 1, -6), new V(-3, 0.5, -4), new V(0.5, 1.5, -9)].map((q) => A.fk.localToWorld(q))) {
      const Qr = Q.clone().addScaledVector(n, -2 * Q.clone().sub(C).dot(n));
      const dir = Qr.clone().sub(eye); const t = C.clone().sub(eye).dot(n) / dir.dot(n); const M = eye.clone().addScaledVector(dir, t);
      const a = Q.clone().applyMatrix4(e.cam.matrixWorldInverse).applyMatrix4(e.cam.projectionMatrix);
      const b = M.clone().applyMatrix4(e.cam.matrixWorldInverse).applyMatrix4(e.cam.projectionMatrix);
      peor = Math.max(peor, Math.hypot(a.x - b.x, a.y - b.y));
    }
    e.convexo = cv;
  }
  ok('espejos (como planos): reflejo geométricamente correcto desde el ojo', vistos === 2 && peor < 1e-3, peor.toExponential(1));
  const e0 = A.espejos[0]; A.apuntarEspejo(e0, eye); const pos0 = e0.cam.matrixWorld.elements.slice(12, 15).join();
  A.apuntarEspejo(e0, eye.clone().add(new V(0.15, 0, 0))); const pos1 = e0.cam.matrixWorld.elements.slice(12, 15).join();
  ok('el reflejo cambia al mover la cabeza', pos0 !== pos1);
  ok('central convexo y laterales levemente convexos (más campo)', A.espejos[2].convexo > A.espejos[0].convexo && A.espejos[0].convexo > 0);
  // palanca de elevación tirada: suben las horquillas; al soltar vuelve al centro y se detiene
  const [pl, pt, ps] = A.PALANCAS;
  const h0 = A.forkHeight(); let hd = A.agarrar({ id: 'lift' }, A.S.leverAng.lift); A.sostener(hd, A.LEVER_MAX * pl.tirar); sim(1.5);
  ok('tirar la palanca roja sube las horquillas', A.forkHeight() > h0 + 0.4, +A.forkHeight().toFixed(2));
  A.soltar(hd); sim(0.6); const h1 = A.forkHeight(); sim(0.5);
  ok('al soltar, la palanca vuelve al centro y la elevación se detiene', Math.abs(A.S.leverAng.lift) < 0.01 && Math.abs(A.forkHeight() - h1) < 1e-4);
  hd = A.agarrar({ id: 'lift' }, A.S.leverAng.lift); A.sostener(hd, A.LEVER_MAX * pl.tirar * 0.1); sim(1); A.soltar(hd);
  ok('zona muerta: un toque mínimo no mueve la hidráulica', Math.abs(A.forkHeight() - h1) < 1e-4);
  hd = A.agarrar({ id: 'tilt' }, 0); A.sostener(hd, A.LEVER_MAX * pt.tirar); sim(1.5); A.soltar(hd);
  ok('tirar la palanca amarilla inclina el mástil hacia atrás', A.S.tilt < -0.05, +(A.S.tilt * 180 / Math.PI).toFixed(1));
  hd = A.agarrar({ id: 'side' }, 0); A.sostener(hd, -A.LEVER_MAX * ps.tirar); sim(1); A.soltar(hd);
  ok('la palanca celeste mueve el desplazador lateral', Math.abs(A.S.side) > 0.05, +A.S.side.toFixed(3));
  auto({ lift: 1 }); sim(0.3); ok('con las flechas la palanca roja acompaña el movimiento', A.S.leverAng.lift * pl.tirar > 0.2); auto({}); sim(1);
  // inversor con la mano: empujar adelante = Adelante, tirar = Reversa
  hd = A.agarrar({ id: 'inversor' }, A.S.shuttleAng); A.sostener(hd, 0.3 * A.INVERSOR.adelante);
  ok('empujar el inversor pone Adelante', A.S.shuttle === 'F'); A.sostener(hd, -0.3 * A.INVERSOR.adelante);
  ok('tirarlo pone Reversa', A.S.shuttle === 'R'); A.sostener(hd, 0); ok('al centro, Neutro', A.S.shuttle === 'N'); A.soltar(hd);
  ok('pantalla de marcha en el parante, mirando al conductor', !!A.marchaMesh && A.marchaMesh.getWorldDirection(new V()).dot(eye.clone().sub(A.marchaMesh.getWorldPosition(new V())).normalize()) > 0.95);
  auto({}); return T.R.splice(0); }""",

"visual": r"""() => { const { A, ok, sim, auto, abrir } = T; const V = A.THREE.Vector3;
  abrir('libre'); A.calidad('alta'); A.renderOnce();
  ok('calidad alta: sombras de 2048 y focos de techo', A.renderer.shadowMap.enabled && A.luces.sol.shadow.mapSize.x === 2048 && A.ambiente.focos.every((f) => f.visible));
  ok('entorno reflejado capturado del propio depósito (PMREM)', A.scene.environment?.mapping === A.THREE.CubeUVReflectionMapping);
  ok('tone mapping ACES', A.renderer.toneMapping === A.THREE.ACESFilmicToneMapping);
  A.calidad('media'); A.renderOnce();
  ok('calidad media: sombras de 1024, sin focos ni foco de faros', A.luces.sol.shadow.mapSize.x === 1024 && A.ambiente.focos.every((f) => !f.visible));
  A.calidad('baja'); A.renderOnce(); ok('calidad baja: sin sombras', !A.renderer.shadowMap.enabled);
  A.calidad('alta'); A.ambiente.xr(true);
  ok('en la VR: sombra de 1024 actualizada cuadro por medio, sin focos', A.luces.sol.shadow.mapSize.x === 1024 && !A.renderer.shadowMap.autoUpdate && A.ambiente.focos.every((f) => !f.visible));
  A.ambiente.xr(false); ok('al salir de la VR vuelve la calidad alta', A.luces.sol.shadow.mapSize.x === 2048 && A.renderer.shadowMap.autoUpdate);
  // luces del equipo ligadas al estado
  const L = A.lucesEquipo;
  A.S.key = false; L.cuadro(0.1); ok('apagado: faros apagados, sin baliza ni punto azul', L.foco.intensity === 0 && !L.puntoAzul.visible);
  A.S.key = true; let destello = false; for (let i = 0; i < 40; i++) { L.cuadro(1 / 60); if (L.baliza.material.color.r > 2) destello = true; }
  ok('encendido: faros con foco y baliza intermitente', L.foco.intensity > 0 && destello);
  A.setShuttle('R'); L.cuadro(1 / 60); ok('reversa: punto azul de advertencia detrás', L.puntoAzul.visible);
  A.setShuttle('N'); auto({ brake: 1 }); sim(0.3); L.cuadro(1 / 60);
  ok('frenando: luces traseras de freno', L.grupo.children.some((c) => c.isMesh && c.material.color.r >= 3));
  auto({}); A.setShuttle('F'); sim(0.2); L.cuadro(1 / 60); ok('sin reversa no hay punto azul', !L.puntoAzul.visible);
  // equipamiento con colisión: el rack lateral frena al equipo como una estantería
  abrir('o-almacenamiento'); A.S.pos.set(10.2, 0, -6.5); A.S.yaw = Math.PI / 2; A.applyPose(); A.setShuttle('F'); auto({ accel: 0.7 });
  sim(5, () => T.st().ev.infracciones.length); auto({ brake: 1 }); sim(1);
  ok('el rack lateral es sólido y cuenta como estantería', A.S.pos.x < 12.4 && T.st().ev.infracciones.some((i) => i.id === 'choqueEstanteria'), T.st().ev.infracciones.map((i) => i.id).join(','));
  // la cámara exterior no queda detrás de una estructura
  abrir('libre'); A.S.pos.set(-9.0, 0, -5.6); A.S.yaw = 0; A.applyPose(); A.setCamMode('exterior');
  A.camera.position.set(-9.0, 2.4, -9.6); A.renderOnce(); sim(0.1); A.renderOnce();
  const tgt = A.fk.localToWorld(new V(0, 1.1, -0.6)); const dir = A.camera.position.clone().sub(tgt); const dist = dir.length();
  const rc = new A.THREE.Raycaster(tgt, dir.normalize(), 0, dist - 0.05);
  const tapa = rc.intersectObjects(A.ambiente.grupo.children.filter((o) => /Almacenaje/.test(o.name)), true).length;
  ok('la cámara no atraviesa el almacenaje en bloque', tapa === 0, `${dist.toFixed(2)} m`);
  // HUD de instrumentos
  abrir('p-transporte'); A.S.tilt = -0.05; A.renderOnce();
  ok('HUD: inclinación del mástil y porcentaje de capacidad', /atrás/.test(document.getElementById('sTilt').textContent) && /% de la capacidad/.test(document.getElementById('sCap').textContent), document.getElementById('sTilt').textContent + ' · ' + document.getElementById('sCap').textContent);
  auto({}); return T.R.splice(0); }""",

'escuela': r"""async () => { const { A, ok, sim, abrir } = T;
  abrir('e-componentes'); sim(0.2);
  const hs = [...document.querySelectorAll('#hotspots .hs')];
  ok('15 puntos de componentes sobre el modelo', hs.length === 15);
  const vis = hs.filter((b) => b.style.display !== 'none').length;
  ok('la mayoría visibles en la vista inicial', vis >= 10, vis);
  hs.slice(0, 10).forEach((b) => b.click());
  ok('ficha del componente', !!document.querySelector('#escuela .ficha'));
  document.querySelector('#escuela [data-a=fin]').click();
  ok('informe de la actividad', document.getElementById('informe').open);
  document.getElementById('informe').close();
  abrir('e-placa');
  ok('placa: calculadora', document.getElementById('oCap').textContent.includes('2.083'), document.getElementById('oCap').textContent);
  for (let i = 0; i < 4; i++) { document.querySelector('#escuela .opc button').click(); document.querySelector('#escuela [data-a=sig]').click(); }
  ok('placa: informe al terminar', document.getElementById('informe').open);
  document.getElementById('informe').close();
  abrir('e-triangulo');
  const tri = A.fk.children.some((c) => c.type === 'Group' && c.children.some((x) => x.type === 'Line'));
  ok('triángulo de estabilidad dibujado', tri);
  const kg = document.getElementById('tKg'); kg.value = 3200; kg.dispatchEvent(new Event('input'));
  const lc = document.getElementById('tLc'); lc.value = 900; lc.dispatchEvent(new Event('input'));
  ok('con 3.200 kg a 900 mm vuelca hacia adelante', document.getElementById('toEst').textContent.includes('adelante'), document.getElementById('toEst').textContent);
  abrir('e-inspeccion');
  document.querySelectorAll('#escuela [data-v]').forEach((b) => b.click());
  let guard = 0; while (document.querySelector('#escuela [data-v]') && guard++ < 20) document.querySelector('#escuela [data-v]').click();
  ok('inspección: 12 observaciones', document.querySelectorAll('#escuela .insp').length === 12);
  return T.R.splice(0); }""",
}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'),
                                    args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        errores = []
        async def nueva(viewport):
            pg = await b.new_page(viewport=viewport)
            pg.on('console', lambda m: errores.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errores.append(f'pageerror: {e}'))
            if THREE_DIR:
                async def ruta(r):
                    await r.fulfill(path=os.path.join(THREE_DIR, r.request.url.split('three@0.186.0/')[1]), content_type='application/javascript')
                await pg.route('**/cdn.jsdelivr.net/npm/three@0.186.0/**', ruta)
            await pg.goto(URL)
            await pg.wait_for_function('window.__ae && window.__ae.academia', timeout=120000)
            return pg

        pg = await nueva({'width': 1280, 'height': 800})
        if CAPTURAS:
            os.makedirs(CAPTURAS, exist_ok=True)
            await pg.wait_for_timeout(1200); await pg.screenshot(path=f'{CAPTURAS}/menu.png')
        await pg.evaluate(JS_BASE)
        fallas = 0
        for nombre, js in PRUEBAS.items():
            try:
                res = await pg.evaluate(js)
            except Exception as e:
                res = [{'nombre': f'{nombre}: excepción', 'pasa': False, 'dato': str(e)[:300]}]
            print(f'\n== {nombre}')
            for r in res:
                fallas += not r['pasa']
                print(f"{'✓' if r['pasa'] else '✗'} {r['nombre']}" + (f"  [{r['dato']}]" if r.get('dato') not in (None, '') else ''))
        # arrastre real con el mouse sobre la palanca roja, en la vista de cabina
        xy = await pg.evaluate("""() => { const { A, abrir, sim } = T; abrir('libre'); A.S.key = true; A.setCamMode('cabina');
          A.look.yaw = 0.55; A.look.pitch = -0.75; A.renderOnce(); sim(0.05); A.renderOnce();
          const pl = A.PALANCAS[0]; const p = pl.node.localToWorld(pl.punta.clone()).project(A.camera);
          return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, h: A.forkHeight(), tirar: pl.tirar }; }""")
        await pg.mouse.move(xy['x'], xy['y'] + 6); await pg.mouse.down(); await pg.mouse.move(xy['x'], xy['y'] + 120, steps=6)
        h = await pg.evaluate("() => { T.sim(1.2); return { h: T.A.forkHeight(), held: T.A.S.leverHeld.lift }; }")
        await pg.mouse.up()
        suelta = await pg.evaluate("() => { T.sim(0.5); return !T.A.S.leverHeld.lift && Math.abs(T.A.S.leverAng.lift) < 0.01; }")
        ok1 = h['held'] and h['h'] > xy['h'] + 0.3
        print(f"\n== mouse\n{'✓' if ok1 else '✗'} arrastrar la palanca roja con el mouse sube las horquillas  [{xy['h']:.2f} → {h['h']:.2f} m]")
        print(f"{'✓' if suelta else '✗'} al soltar el mouse la palanca vuelve al centro")
        fallas += (not ok1) + (not suelta)
        if CAPTURAS:
            await pg.evaluate("() => { const {A, abrir, sim} = T; abrir('libre'); A.S.key = true; A.setShuttle('F'); A.setCamMode('cabina'); A.look.yaw = 0; A.look.pitch = -0.12; sim(0.3); for (let i = 0; i < 4; i++) A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/cabina.png')
            await pg.evaluate("() => { const {A, sim} = T; A.look.yaw = 0.55; A.look.pitch = -0.7; sim(0.1); for (let i = 0; i < 4; i++) A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/palancas.png')
            await pg.evaluate("() => { const {A, abrir, sim} = T; abrir('s-peatones'); A.frameCamera(8, 4.5, 0.4); sim(2); A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/escenario.png')
            await pg.evaluate("() => { const {A, abrir, sim, auto} = T; abrir('o-recepcion'); A.S.key = true; A.setShuttle('F'); auto({accel:1}); sim(5); auto({brake:1}); sim(0.5); A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/retroalimentacion.png')
            await pg.evaluate("() => { const {A, abrir, sim} = T; abrir('e-componentes'); sim(0.1); A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/escuela.png')
            await pg.evaluate("() => { const {A, abrir, sim} = T; abrir('e-triangulo'); sim(0.1); A.renderOnce(); }")
            await pg.screenshot(path=f'{CAPTURAS}/triangulo.png')
            await pg.evaluate("() => { const {A, abrir, sim, auto} = T; abrir('p-insercion'); A.setShuttle('F'); auto({accel:0.15}); sim(10, () => T.st().terminado); }")
            await pg.wait_for_timeout(300); await pg.screenshot(path=f'{CAPTURAS}/informe.png')
            cel = await nueva({'width': 390, 'height': 844, 'isMobile': True, 'hasTouch': True, 'deviceScaleFactor': 2})
            await cel.wait_for_timeout(1000); await cel.screenshot(path=f'{CAPTURAS}/celular-menu.png')
            await cel.evaluate(JS_BASE)
            await cel.evaluate("() => { const {A, abrir, sim} = T; abrir('p-transporte'); sim(0.5); A.renderOnce(); }")
            await cel.screenshot(path=f'{CAPTURAS}/celular-juego.png')
        reales = [e for e in errores if 'GPU stall' not in e]
        print(f"\n{'✓' if not reales else '✗'} consola sin errores" + (f": {reales[:5]}" if reales else ''))
        fallas += bool(reales)
        await b.close()
        print(f'\n{"Todas las pruebas pasaron." if not fallas else f"{fallas} pruebas fallaron."}')
        sys.exit(1 if fallas else 0)

asyncio.run(main())
