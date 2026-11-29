// Pruebas de la lógica pura de Autoelevador Academy (sin navegador): node pilotos/autoelevador/pruebas/logica.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crearEvaluacion, factorTiempo, exactitud, resultadoConocimiento } from '../src/evaluacion.js';
import { crearMonitor } from '../src/seguridad.js';
import { capacidadACentro, cgCombinado, indiceLateral, REGLAS, FUENTES, COMPONENTES, INSPECCION } from '../src/contenido.js';
import { ESCENARIOS, MODULOS } from '../src/escenarios.js';

let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log(`✓ ${nombre}`); };

/* ---------- contenido ---------- */
prueba('capacidad a otro centro de carga (método del momento)', () => {
  assert.equal(capacidadACentro(0.5), 2500);
  assert.equal(Math.round(capacidadACentro(0.6)), 2083);
  assert.equal(capacidadACentro(0.4), 2500);   // nunca más que la nominal
});
prueba('centro de gravedad: carga nominal estable, sobrecarga vuelca hacia adelante', () => {
  assert.equal(cgCombinado({ cargaKg: 2500, centroCargaM: 0.5 }).vuelcoAdelante, false);
  assert.equal(cgCombinado({ cargaKg: 3600, centroCargaM: 0.6 }).vuelcoAdelante, true);
  const bajo = cgCombinado({ cargaKg: 900, alturaHorquillaM: 0.15 }), alto = cgCombinado({ cargaKg: 900, alturaHorquillaM: 3 });
  assert.ok(alto.y > bajo.y);
});
prueba('índice lateral: crece con la aceleración y con la altura del CG', () => {
  assert.ok(indiceLateral(3, 0.7) < indiceLateral(3, 1.2));
  assert.ok(indiceLateral(2, 0.7) < indiceLateral(4, 0.7));
  assert.ok(Math.abs(indiceLateral(9.81 * 0.42 / 0.7, 0.7) - 1) < 1e-9);
});
prueba('cada regla tiene qué, riesgo, por qué, cómo y una fuente existente', () => {
  for (const [id, r] of Object.entries(REGLAS)) {
    for (const k of ['titulo', 'que', 'riesgo', 'porque', 'como', 'gravedad', 'categoria', 'competencia']) assert.ok(r[k], `${id}.${k}`);
    assert.ok(FUENTES[r.fuente], `${id}: fuente ${r.fuente}`);
    assert.ok(['leve', 'moderada', 'grave', 'critica'].includes(r.gravedad), id);
  }
});
prueba('textos sin guiones largos', () => {
  const todo = JSON.stringify({ REGLAS, COMPONENTES, INSPECCION, ESCENARIOS });
  assert.ok(!todo.includes('—'), 'hay un guion largo en los contenidos');
});

/* ---------- escenarios contra el modelo 3D ---------- */
const glb = readFileSync(fileURLToPath(new URL('../modelo/Deposito_web.glb', import.meta.url)));
const nodos = new Set(JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')).nodes.map((x) => x.name));
const glbF = readFileSync(fileURLToPath(new URL('../modelo/Autoelevador_web.glb', import.meta.url)));
const nodosF = new Set(JSON.parse(glbF.subarray(20, 20 + glbF.readUInt32LE(12)).toString('utf8')).nodes.map((x) => x.name));
prueba('los escenarios usan pallets, ubicaciones y zonas que existen en el modelo', () => {
  const ids = new Set();
  for (const e of ESCENARIOS) {
    assert.ok(!ids.has(e.id), `id repetido ${e.id}`); ids.add(e.id);
    assert.ok(MODULOS.some((m) => m.n === e.modulo), e.id);
    if (e.tipo === 'escuela') continue;
    assert.ok(e.pasos.length > 0 && e.tObjetivo > 0, e.id);
    for (const p of e.pasos) {
      assert.ok(p.texto, `${e.id}: paso sin texto`);
      if (p.pallet) assert.ok(nodos.has(p.pallet), `${e.id}: ${p.pallet}`);
      if (p.slot) assert.ok(nodos.has(p.slot), `${e.id}: ${p.slot}`);
      if (p.zona) assert.ok(nodos.has(`DropZone_${p.zona}`), `${e.id}: zona ${p.zona}`);
    }
    const v = e.inicial?.vehiculo || {};
    for (const k of ['cargando', 'insertado']) if (v[k]) assert.ok(nodos.has(v[k]), `${e.id}: ${v[k]}`);
    if (v.frente) assert.ok(nodos.has(v.frente.pallet), e.id);
    for (const c of e.inicial?.colocar || []) assert.ok(nodos.has(c.pallet), e.id);
    for (const pr of e.procedimientos || []) assert.ok(['arranque', 'horquillasBajas', 'inclinacionAtras', 'bocinaCruce', 'estacionamiento'].includes(pr), `${e.id}: ${pr}`);
  }
});
prueba('no se pide guardar en una ubicación ocupada al inicio', () => {
  const ocupadas = new Set(['RackSlot_A2_medio', 'RackSlot_A5_medio', 'RackSlot_B4_bajo', 'RackSlot_C3_alto', 'RackSlot_D3_alto']);
  for (const e of ESCENARIOS) for (const p of e.pasos || []) if (p.slot) assert.ok(!ocupadas.has(p.slot), `${e.id}: ${p.slot} está ocupada`);
});
prueba('los componentes de la Escuela apuntan a nodos del autoelevador', () => {
  for (const c of COMPONENTES) assert.ok(nodosF.has(c.nodo), c.nodo);
});
prueba('las actividades de cuestionario tienen la respuesta correcta dentro de las opciones', () => {
  for (const e of ESCENARIOS) for (const q of e.preguntas || []) { assert.ok(q.ok >= 0 && q.ok < q.o.length, e.id); assert.ok(q.x, e.id); }
});

/* ---------- evaluación ---------- */
const ESC = { id: 'x', titulo: 'X', modulo: 2, tObjetivo: 100, pasos: [{}, {}], procedimientos: ['arranque', 'bocinaCruce'] };
prueba('escenario perfecto: 100 puntos y aprobado', () => {
  const ev = crearEvaluacion(ESC);
  ev.objetivo(); ev.objetivo(); ev.precision('a', 1); ev.procedimiento('arranque', true);
  const r = ev.cerrar({ tiempoS: 80, completo: true });
  assert.equal(r.total, 100); assert.equal(r.aprobado, true);
  assert.deepEqual(r.categorias.seguridad, { puntos: 40, max: 40 });
});
prueba('infracciones descuentan según la gravedad y la categoría', () => {
  const ev = crearEvaluacion(ESC);
  ev.objetivo(); ev.objetivo(); ev.procedimiento('arranque', true);
  ev.infraccion('velocidad'); ev.infraccion('choqueEstanteria'); ev.infraccion('cono');
  const r = ev.cerrar({ tiempoS: 80, completo: true });
  assert.equal(r.categorias.seguridad.puntos, 40 - 6 - 12);
  assert.equal(r.categorias.precision.puntos, 25 - 3);
  assert.equal(r.infracciones.length, 3);
});
prueba('una infracción crítica invalida aunque el resto sea perfecto', () => {
  const ev = crearEvaluacion(ESC);
  ev.objetivo(); ev.objetivo(); ev.infraccion('atropello');
  const r = ev.cerrar({ tiempoS: 50, completo: true });
  assert.equal(r.invalidada, true); assert.equal(r.aprobado, false); assert.equal(r.categorias.seguridad.puntos, 0);
  assert.equal(r.motivoInvalidacion, REGLAS.atropello.titulo);
});
prueba('seguridad mínima: con menos de 20/40 no aprueba aunque el total alcance', () => {
  const ev = crearEvaluacion({ ...ESC, aprobacion: 50 });
  ev.objetivo(); ev.objetivo(); ev.procedimiento('arranque', true);
  ev.infraccion('giroBrusco'); ev.infraccion('cederPaso');   // -24
  const r = ev.cerrar({ tiempoS: 80, completo: true });
  assert.ok(r.total >= 50); assert.equal(r.aprobado, false);
});
prueba('procedimientos: incumplido gana y los no evaluados no restan', () => {
  const ev = crearEvaluacion(ESC);
  ev.objetivo(); ev.objetivo();
  ev.procedimiento('arranque', true); ev.procedimiento('arranque', false); ev.procedimiento('arranque', true);
  const r = ev.cerrar({ tiempoS: 80, completo: true });
  assert.equal(r.procedimientos.find((p) => p.id === 'arranque').cumplido, false);
  assert.equal(r.procedimientos.find((p) => p.id === 'bocinaCruce').cumplido, null);
  assert.equal(r.categorias.procedimiento.puntos, 0);
});
prueba('tiempo: completo hasta el objetivo y 0 a 2,5 veces', () => {
  assert.equal(factorTiempo(90, 100), 1); assert.equal(factorTiempo(250, 100), 0);
  assert.ok(Math.abs(factorTiempo(175, 100) - 0.5) < 1e-9);
});
prueba('incompleto: sin tiempo y no aprobado', () => {
  const ev = crearEvaluacion(ESC); ev.objetivo();
  const r = ev.cerrar({ tiempoS: 20, completo: false });
  assert.equal(r.categorias.tiempo.puntos, 0); assert.equal(r.aprobado, false);
});
prueba('exactitud de ubicación', () => {
  assert.equal(exactitud(0, 0), 1); assert.equal(exactitud(1, 30), 0);
  assert.ok(exactitud(0.1, 3) > exactitud(0.2, 6));
});
prueba('resultado de conocimiento', () => {
  const r = resultadoConocimiento({ id: 'q', titulo: 'Q', aprobacion: 75 }, 6, 8);
  assert.equal(r.total, 75); assert.equal(r.aprobado, true);
});

/* ---------- monitor de seguridad ---------- */
const base = { v: 0, aLong: 0, aLat: 0, alturaHorquilla: 0.1, tilt: 0, elevando: false, carga: null, enPasillo: false, enSenda: false, cruce: null, peatonDist: Infinity, bocinaHaceS: 99 };
const correr = (mon, snap, seg, dt = 1 / 60) => { const out = []; for (let t = 0; t < seg; t += dt) out.push(...mon.actualizar(dt, { ...base, ...snap })); return out; };
const ids = (evs) => evs.filter((e) => e.tipo === 'infraccion').map((e) => e.id);
prueba('velocidad: hace falta sostenerla y no se repite antes del enfriamiento', () => {
  const mon = crearMonitor();
  assert.deepEqual(ids(correr(mon, { v: 3.0 }, 0.5)), []);
  assert.deepEqual(ids(correr(mon, { v: 3.0 }, 1.0)), ['velocidad']);
  assert.deepEqual(ids(correr(mon, { v: 3.0 }, 3)), []);
  assert.deepEqual(ids(correr(mon, { v: 3.0 }, 4)), ['velocidad']);
});
prueba('carga alta en movimiento y muy alta', () => {
  const carga = { kg: 700, alto: 1 };
  assert.deepEqual(ids(correr(crearMonitor(), { v: 1.0, carga, alturaHorquilla: 0.8, tilt: -0.05 }, 1.2)), ['cargaAlta']);
  assert.deepEqual(ids(correr(crearMonitor(), { v: 1.0, carga, alturaHorquilla: 1.6, tilt: -0.05 }, 1.2)), ['cargaMuyAlta']);
  assert.deepEqual(ids(correr(crearMonitor(), { v: 0.3, carga, alturaHorquilla: 1.6, tilt: -0.05 }, 2)), []);   // retirar despacio de la estantería
});
prueba('vuelco: índice lateral mayor que 1 detiene y no hay más eventos', () => {
  const mon = crearMonitor();
  const evs = correr(mon, { v: 2.5, aLat: 9, carga: { kg: 900, alto: 1.2 }, alturaHorquilla: 2 }, 0.1);
  assert.deepEqual(ids(evs), ['vuelco']); assert.equal(mon.critico, 'vuelco');
  assert.deepEqual(correr(mon, { v: 3 }, 2), []);
});
prueba('caída de carga: frenada fuerte con carga alta sin inclinar; con inclinación atrás solo es grave', () => {
  const carga = { kg: 900, alto: 1 };
  const m1 = crearMonitor(); assert.deepEqual(ids(m1.actualizar(1 / 60, { ...base, v: 1, aLong: -3.6, carga, alturaHorquilla: 1.8, tilt: 0 })), ['caidaCarga']);
  const m2 = crearMonitor(); assert.deepEqual(ids(m2.actualizar(1 / 60, { ...base, v: 1, aLong: -3.6, carga, alturaHorquilla: 1.8, tilt: -0.1 })), ['frenadaCarga']);
});
prueba('cruce: bocina y prioridad del peatón', () => {
  const mon = crearMonitor();
  const sinBocina = mon.actualizar(1 / 60, { ...base, v: 1, cruce: { distancia: 0, dentro: true, peatonCruzando: false }, bocinaHaceS: 30 });
  assert.ok(sinBocina.some((e) => e.tipo === 'procedimiento' && e.ok === false));
  assert.deepEqual(ids(sinBocina), ['bocinaCruce']);
  const mon2 = crearMonitor();
  const conBocina = mon2.actualizar(1 / 60, { ...base, v: 1, cruce: { distancia: 0, dentro: true, peatonCruzando: true }, bocinaHaceS: 1 });
  assert.ok(conBocina.some((e) => e.tipo === 'procedimiento' && e.ok === true));
  assert.deepEqual(ids(conBocina), ['cederPaso']);
});
prueba('peatón: proximidad grave y contacto crítico', () => {
  assert.deepEqual(ids(crearMonitor().actualizar(1 / 60, { ...base, v: 1, peatonDist: 1.5 })), ['proximidadPeaton']);
  assert.deepEqual(ids(crearMonitor().actualizar(1 / 60, { ...base, v: 0.5, peatonDist: 0.2 })), ['atropello']);
  assert.deepEqual(ids(crearMonitor().actualizar(1 / 60, { ...base, v: 0, peatonDist: 1.5 })), []);   // detenido esperando: correcto
});
prueba('restricción del escenario: velocidad máxima con carga', () => {
  const mon = crearMonitor({ restricciones: { velMaxCargaKmh: 6 } });
  assert.deepEqual(ids(correr(mon, { v: 2.0, carga: { kg: 925, alto: 1.25 }, tilt: -0.05 }, 1.2)), ['velocidad']);
});
prueba('semáforo del HUD', () => {
  const mon = crearMonitor();
  mon.actualizar(1 / 60, { ...base, v: 1, peatonDist: 3 });
  assert.equal(mon.estado.nivel, 'peligro');
  mon.actualizar(1 / 60, { ...base, v: 0 });
  assert.equal(mon.estado.nivel, 'ok');
});

console.log(`\n${n} pruebas pasaron.`);
