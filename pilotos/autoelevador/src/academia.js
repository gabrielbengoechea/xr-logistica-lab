// Controlador de Autoelevador Academy: menú, escenarios, pasos, seguridad, evaluación, retroalimentación e informes.
// Conecta el motor (juego.js) con los contenidos (contenido.js, escenarios.js) y la lógica pura (seguridad.js, evaluacion.js).
import { MODULOS, ESCENARIOS, LIBRE, porId } from './escenarios.js';
import { REGLAS, FUENTES, COMPETENCIAS, capacidadACentro } from './contenido.js';
import { crearEvaluacion, exactitud, PESOS } from './evaluacion.js';
import { crearMonitor } from './seguridad.js';
import { crearPeatones } from './peatones.js';
import { crearSonido } from './sonido.js';
import { crearEscuela } from './escuela.js';
import { historial } from './historial.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const estrellas = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const CENTRO_CARGA_PALLET = 0.6;   // pallet de 1.200 mm cargado a lo largo de las horquillas
const ESTADOS_PROC = { arranque: 'Arranque con horquillas bajas y equipo listo', horquillasBajas: 'Carga baja durante el traslado',
  inclinacionAtras: 'Mástil inclinado hacia atrás con carga', bocinaCruce: 'Bocina antes de cada cruce', estacionamiento: 'Estacionamiento seguro al terminar' };

export function iniciarAcademia(m) {
  const { THREE, S, ctl } = m;
  const sonido = crearSonido();
  const peatones = crearPeatones(THREE, m.scene);
  const escuela = crearEscuela(m, { alTerminar: (r) => terminarEscuela(r), sonido });
  const cfg = leerCfg();
  sonido.activo = cfg.sonido; m.setHaptics(cfg.vibra);

  // ---------- estado del escenario en curso
  const st = {
    esc: null, pasoIdx: 0, ev: null, mon: null, t0: 0, tiempo: 0, corriendo: false, terminado: false,
    flags: {}, cargaDist: 0, cargaBaja: 0, cargaAtras: 0, movido: false, ultimoApoyado: null, choquesPaso: 0,
    slalom: { next: 0, side: 0 }, reportados: new Set(), hudT: 0, fbT: 0,
  };

  /* =================================================================== menú */
  let moduloSel = 1;
  function pintarMenu() {
    $('mods').innerHTML = MODULOS.map((md) => `<button class="mod" role="tab" data-m="${md.n}" aria-pressed="${md.n === moduloSel}">
      <span class="n">${md.n}</span><b>${esc(md.titulo)}</b><small>${esc(md.resumen)}</small></button>`).join('');
    $('mods').querySelectorAll('.mod').forEach((b) => b.addEventListener('click', () => { moduloSel = +b.dataset.m; pintarMenu(); }));
    const lista = ESCENARIOS.filter((e) => e.modulo === moduloSel);
    $('lista').innerHTML = lista.map((e) => {
      const best = historial.mejor(e.id);
      const badge = best ? `<span class="best ${best.aprobado ? 'ok' : 'no'}">${best.aprobado ? 'Aprobado' : 'Mejor'} · ${best.total}</span>` : '';
      return `<article class="esc"><h3>${esc(e.titulo)}</h3><p>${esc(e.objetivo)}</p>
        <div class="meta">Dificultad ${estrellas(e.dificultad || 1)}${e.tObjetivo ? ` · tiempo objetivo ${m.fmtTime(e.tObjetivo)}` : ''}${e.ayudas === false ? ' · sin ayudas' : ''}</div>
        <div class="act">${badge}<button class="btn primary" data-id="${e.id}">${best ? 'Repetir' : 'Comenzar'}</button></div></article>`;
    }).join('');
    $('lista').querySelectorAll('button[data-id]').forEach((b) => b.addEventListener('click', () => abrir(porId(b.dataset.id))));
    const conduccion = ESCENARIOS.filter((e) => e.modulo >= 1);
    const aprob = conduccion.filter((e) => historial.mejor(e.id)?.aprobado).length;
    $('progTot').textContent = `Progreso: ${aprob} de ${conduccion.length} actividades aprobadas`;
  }
  function mostrarMenu() {
    detener();
    ctl.pausado = true;
    document.body.classList.remove('jugando', 'escuela');
    $('menu').hidden = false;
    // vista general del depósito detrás del menú
    m.setCamMode('exterior'); ctl.camLibre = true;
    m.orbit.target.set(1.5, 1.4, -3.5); m.camera.position.set(-12.6, 5.6, 9.0); m.orbit.update();
    $('hTitulo').textContent = 'XR Logística Lab'; $('hSub').textContent = 'Centro de entrenamiento';
    pintarMenu();
  }
  $('btnLibre').addEventListener('click', () => abrir(LIBRE));
  $('btnHist').addEventListener('click', mostrarHistorial);
  $('btnConfig').addEventListener('click', () => $('config').showModal());
  $('btnControles').addEventListener('click', () => $('manual').showModal());
  $('btnManual').addEventListener('click', () => $('manual').showModal());
  $('btnMenu').addEventListener('click', mostrarMenu);
  $('btnReset').addEventListener('click', () => st.esc && abrir(st.esc, true));
  $('btnBocina').addEventListener('click', () => m.honk());
  $('btnCam').addEventListener('click', () => m.toggleCam());
  if (m.vrSupported) { $('btnVR2').hidden = false; $('btnVR2').addEventListener('click', () => { if (!st.esc) abrir(LIBRE, true); m.enterVR(); }); }
  $('btnReportar').addEventListener('click', reportarCarga);

  // configuración
  $('cfSonido').checked = cfg.sonido; $('cfAyudas').checked = cfg.ayudas; $('cfVibra').checked = cfg.vibra; $('cfNombre').value = cfg.nombre;
  $('cfSonido').addEventListener('change', (e) => { cfg.sonido = e.target.checked; sonido.activo = cfg.sonido; guardarCfg(cfg); });
  $('cfAyudas').addEventListener('change', (e) => { cfg.ayudas = e.target.checked; guardarCfg(cfg); });
  $('cfVibra').addEventListener('change', (e) => { cfg.vibra = e.target.checked; m.setHaptics(cfg.vibra); guardarCfg(cfg); });
  $('cfCalidad').value = cfg.calidad;
  m.calidad?.(cfg.calidad);
  $('cfCalidad').addEventListener('change', (e) => { cfg.calidad = e.target.value; m.calidad?.(cfg.calidad); guardarCfg(cfg); });
  $('cfNombre').addEventListener('input', (e) => { cfg.nombre = e.target.value.trim(); guardarCfg(cfg); });
  $('cfBorrar').addEventListener('click', () => {
    if (confirm('¿Borrar todo el historial de resultados de este navegador? No se puede deshacer.')) { historial.borrar(); pintarMenu(); m.say('Historial borrado'); }
  });

  /* =================================================================== escenarios */
  function abrir(e, directo = false) {
    if (!e) return;
    detener();
    $('menu').hidden = true;
    if (e.tipo === 'escuela') {
      document.body.classList.add('escuela'); document.body.classList.remove('jugando');
      st.esc = e;
      $('hTitulo').textContent = e.titulo; $('hSub').textContent = 'Módulo 1 · Escuela de operación';
      prepararMundo({ vehiculo: { pos: [-4, 4.2], yaw: Math.PI * 0.8 } });
      ctl.pausado = true;
      escuela.iniciar(e);
      return;
    }
    prepararEscenario(e);
    if (directo || e.libre) comenzar();
    else mostrarBriefing(e);
  }

  function prepararMundo(ini = {}) {
    ctl.camLibre = false;
    m.restoreWorld();
    m.resetVehicle();
    m.setConesVisible(!!ini.conos);
    for (const [n, d] of Object.entries(ini.masas || {})) { const p = m.palletByName(n); if (p) { p.kg = d.kg; p.desc = d.desc || p.desc; } }
    for (const c of ini.colocar || []) {
      const p = m.palletByName(c.pallet); if (!p) continue;
      if (c.slot) { const s = m.world.slots.find((x) => x.name === c.slot); const w = s.node.getWorldPosition(new THREE.Vector3()); m.placePallet(p, w.x, w.z, w.y); }
      else m.placePallet(p, c.pos[0], c.pos[1], c.y || 0, c.yaw || 0);
    }
    peatones.configurar(ini.peatones || [], ini.cruce || null);
    const v = ini.vehiculo || { spawn: true };
    if (v.pos && !v.cargando) { S.pos.set(v.pos[0], 0, v.pos[1]); S.yaw = v.yaw ?? S.yaw; m.applyPose(); }
    if (v.frente) { const p = m.palletByName(v.frente.pallet); m.placeInFront(p, v.frente.distancia, v.frente.lateral || 0, v.frente.angulo || 0); }
    if (v.insertado) { const p = m.palletByName(v.insertado); m.placeInFront(p, -1.1); m.setForkHeight(m.palletBaseY(p) + 0.06); }
    if (v.cargando) m.startCarrying(m.palletByName(v.cargando), { pos: v.pos, yaw: v.yaw });
    if (v.horquilla !== undefined && !v.insertado && !v.cargando) m.setForkHeight(v.horquilla);
    if (v.desplazador) { S.side = v.desplazador; m.applyPose(); }
    if (v.encendido) { S.key = true; }
    if (v.parada) S.estop = true;
    m.syncUI();
    m.frameCamera();
  }

  function prepararEscenario(e) {
    st.esc = e;
    const ini = e.inicial || {};
    prepararMundo(ini);
    st.ev = e.libre ? null : crearEvaluacion(e);
    st.mon = crearMonitor({ restricciones: ini.restricciones || {} });
    st.cruce = ini.cruce || null;
    Object.assign(st, { pasoIdx: 0, tiempo: 0, corriendo: false, terminado: false, flags: {}, cargaDist: 0, cargaBaja: 0, cargaAtras: 0,
      movido: false, ultimoApoyado: null, choquesPaso: 0, slalom: { next: 0, side: 0 }, reportados: new Set(), sinLlave: false });
    ctl.bloqueado = false; ctl.pausado = true;
    document.body.classList.add('jugando'); document.body.classList.remove('escuela');
    $('hTitulo').textContent = e.titulo;
    $('hSub').textContent = e.libre ? 'Práctica sin evaluación' : `Módulo ${e.modulo} · ${MODULOS.find((x) => x.n === e.modulo)?.titulo}`;
    $('btnReportar').hidden = !(e.pasos || []).some((p) => p.tipo === 'reportarSobrecarga');
    pintarPasos();
    ocultarFeedback();
  }

  function comenzar() {
    ctl.pausado = false; st.corriendo = true; st.t0 = performance.now();
    sonido.iniciar();
  }
  function detener() {
    st.corriendo = false;
    escuela.detener();
    peatones.configurar([], null);
    m.markPick.visible = m.markDrop.visible = false;
    ctl.bloqueado = false;
    ocultarFeedback();
    for (const d of ['briefing', 'informe', 'critico']) if ($(d).open) $(d).close();
  }

  function mostrarBriefing(e) {
    const proc = (e.procedimientos || []).map((p) => `<li>${esc(ESTADOS_PROC[p] || p)}</li>`).join('');
    $('brCont').innerHTML = `
      <div class="step" style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)">Módulo ${e.modulo} · Dificultad ${estrellas(e.dificultad || 1)}</div>
      <h2 id="brTitulo">${esc(e.titulo)}</h2>
      <p><b>Objetivo:</b> ${esc(e.objetivo)}</p>
      ${e.contexto ? `<p>${esc(e.contexto)}</p>` : ''}
      <h3>Pasos</h3><ol>${(e.pasos || []).map((p) => `<li>${esc(p.texto)}</li>`).join('')}</ol>
      ${e.restricciones?.length ? `<h3>Restricciones</h3><ul>${e.restricciones.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      <h3>Criterios de aprobación</h3><ul>${(e.criterios || []).map((c) => `<li>${esc(c)}</li>`).join('')}
        <li>Puntaje mínimo ${e.aprobacion ?? 70}/100, sin infracciones críticas y con al menos ${PESOS.seguridad / 2} de ${PESOS.seguridad} en seguridad</li></ul>
      <h3>Cómo se evalúa</h3>
      <p>Seguridad ${PESOS.seguridad} · Precisión ${PESOS.precision} · Procedimientos ${PESOS.procedimiento} · Tiempo ${PESOS.tiempo}${proc ? '. Procedimientos que se controlan:' : ''}</p>
      ${proc ? `<ul>${proc}</ul>` : ''}
      ${e.ayudas === false ? '<p><b>Evaluación sin ayudas:</b> no hay aros ni flechas, y la explicación de cada error aparece en el informe final (las infracciones críticas detienen la operación igual).</p>' : ''}
      ${e.demo ? `<h3>Demostración</h3><ol>${e.demo.map((d) => `<li>${esc(d)}</li>`).join('')}</ol>` : ''}
      <div class="d-acc">
        <button class="btn" data-a="menu">Volver al menú</button>
        ${e.demo ? '<button class="btn" data-a="demo">Ver demostración guiada</button>' : ''}
        <button class="btn primary" data-a="ok" autofocus>Comenzar</button>
      </div>`;
    $('brCont').querySelector('[data-a=ok]').onclick = () => { $('briefing').close(); comenzar(); };
    $('brCont').querySelector('[data-a=menu]').onclick = () => { $('briefing').close(); mostrarMenu(); };
    const bd = $('brCont').querySelector('[data-a=demo]');
    if (bd) bd.onclick = () => { $('briefing').close(); demostrar(e); };
    $('briefing').showModal();
  }
  $('briefing').addEventListener('cancel', (ev) => { ev.preventDefault(); });

  /** Demostración guiada: la cámara recorre el objetivo mientras se leen los pasos (no conduce sola). */
  function demostrar(e) {
    const objetivo = destinoPaso(e.pasos[0]) || origenPaso(e.pasos[0]);
    const pasos = e.demo;
    let i = 0;
    m.setCamMode('exterior'); ctl.camLibre = true;
    const sig = () => {
      if (i >= pasos.length) { ocultarFeedback(); ctl.camLibre = false; m.frameCamera(); mostrarBriefing(e); return; }
      mostrarFeedbackTexto(`Demostración · ${i + 1} de ${pasos.length}`, pasos[i]);
      if (objetivo && i === 1) { m.orbit.target.copy(objetivo); m.camera.position.copy(objetivo).add(new THREE.Vector3(3.5, 3.2, 4.5)); }
      if (i === 0) m.frameCamera(5.5, 2.8, 0.9);
      i++; setTimeout(sig, 4200);
    };
    sig();
  }

  /* =================================================================== pasos */
  const pasoActual = () => st.esc?.pasos?.[st.pasoIdx] || null;
  function pintarPasos() {
    const e = st.esc; if (!e) return;
    const pasos = e.pasos || [];
    const p = pasoActual();
    $('tStep').textContent = e.libre ? 'Conducción libre' : st.terminado ? 'Escenario completo' : `Paso ${Math.min(st.pasoIdx + 1, pasos.length)} de ${pasos.length}`;
    $('tTitle').textContent = e.libre ? 'Practicá sin evaluación' : e.objetivo;
    $('tText').textContent = e.libre ? 'El monitor de seguridad te avisa los errores, pero no se registra puntaje.' : (p ? p.texto : '¡Terminaste!');
    $('tPasos').innerHTML = pasos.map((x, i) => `<li class="${i < st.pasoIdx ? 'done' : i === st.pasoIdx ? 'now' : ''}">${esc(x.texto)}</li>`).join('');
    $('prog').innerHTML = pasos.map((_, i) => `<i class="${i < st.pasoIdx ? 'done' : i === st.pasoIdx ? 'now' : ''}"></i>`).join('');
  }
  m.visorTexto = () => {
    const e = st.esc; if (!e) return { sub: 'AUTOELEVADOR ACADEMY', titulo: 'Elegí un escenario', texto: 'Abrí el menú en la computadora o el celular.' };
    const p = pasoActual();
    return { sub: e.libre ? 'CONDUCCIÓN LIBRE' : `PASO ${Math.min(st.pasoIdx + 1, e.pasos.length)} DE ${e.pasos.length} · ${e.titulo.toUpperCase()}`,
      titulo: st.terminado ? '¡Escenario completo!' : (st.mon?.estado.motivo || e.titulo), texto: p ? p.texto : '' };
  };
  m.seguridad = () => st.mon?.estado || null;

  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const slotPos = (name) => m.world.slots.find((s) => s.name === name)?.node.getWorldPosition(new THREE.Vector3());
  const zonaPos = (z) => m.world.zones[z]?.getWorldPosition(new THREE.Vector3());
  const posPallet = (p) => new THREE.Vector3().setFromMatrixPosition(p.node.matrixWorld);
  const yawPallet = (p) => { const e = p.node.matrixWorld.elements; return Math.atan2(e[8], e[10]); };
  const errYaw = (yaw) => { let a = Math.abs(((yaw % Math.PI) + Math.PI) % Math.PI); if (a > Math.PI / 2) a = Math.PI - a; return THREE.MathUtils.radToDeg(a); };
  const quieto = () => Math.abs(S.v) < 0.05;
  function slotLibre(nivel) {
    return m.world.slots.find((s) => s.nivel === nivel && !m.world.pallets.some((q) => q !== S.carried && posPallet(q).distanceTo(s.node.getWorldPosition(_w)) < 0.5));
  }
  function origenPaso(p) { if (!p?.pallet) return null; return posPallet(m.palletByName(p.pallet)); }
  function destinoPaso(p) {
    if (!p) return null;
    if (p.zona) return zonaPos(p.zona);
    if (p.slot) return slotPos(p.slot);
    if (p.nivel) { const s = slotLibre(p.nivel); return s ? s.node.getWorldPosition(new THREE.Vector3()) : null; }
    if (p.pos) return new THREE.Vector3(p.pos[0], 0, p.pos[1]);
    return null;
  }
  function puntasHorquillas() {
    const a = m.parts.forkL.localToWorld(new THREE.Vector3(0, m.BLADE.top, m.BLADE.tipZ));
    const b = m.parts.forkR.localToWorld(new THREE.Vector3(0, m.BLADE.top, m.BLADE.tipZ));
    return a.add(b).multiplyScalar(0.5);
  }
  function geometriaFrente(pal) {
    const P = posPallet(pal);
    // lado de entrada: el que mira hacia el autoelevador
    const n = new THREE.Vector3(0, 0, 1).transformDirection(pal.node.matrixWorld).setY(0).normalize();
    if (n.dot(S.pos.clone().sub(P).setY(0)) < 0) n.negate();
    const t = new THREE.Vector3(n.z, 0, -n.x);
    const tip = puntasHorquillas();
    const d = tip.clone().sub(P);
    const fwd = new THREE.Vector3(Math.sin(S.yaw), 0, Math.cos(S.yaw));
    const ang = THREE.MathUtils.radToDeg(fwd.angleTo(n.clone().negate()));
    return { dist: d.dot(n) - m.PAL.hl, lateral: Math.abs(d.dot(t)), ang };
  }

  function checkPaso(p) {
    const f = st.flags;
    const pal = p.pallet ? m.palletByName(p.pallet) : null;
    const h = m.forkHeight();
    switch (p.tipo) {
      case 'liberarParada': return { ok: !S.estop };
      case 'llave': return { ok: S.key };
      case 'probarHidraulica': if (h > 0.2) f.hidArriba = true; return { ok: f.hidArriba && h < 0.05 };
      case 'inversor': return { ok: S.shuttle === p.valor };
      case 'probarFrenos': if (Math.abs(S.v) * 3.6 > 3) f.frenoVel = true; if (f.frenoVel && S.brake > 0.3) f.frenoUso = true; return { ok: f.frenoVel && f.frenoUso && quieto() };
      case 'bocina': return { ok: !!f.bocina };
      case 'arranque': return { ok: S.key && !S.estop && S.shuttle !== 'N' };
      case 'slalom': return { ok: st.slalom.next >= m.world.cones.length };
      case 'aproximar': {
        const g = geometriaFrente(pal);
        const ok = quieto() && h < 0.25 && g.dist > 0.02 && g.dist < 1.0 && g.ang < 6 && g.lateral < 0.12;
        return { ok, precision: exactitud(g.lateral, g.ang, 0.15, 8) };
      }
      case 'posicionar': {
        const a = m.forkInPocket(m.parts.forkL, pal), b = m.forkInPocket(m.parts.forkR, pal);
        const ok = quieto() && a.lane && b.lane && a.height && b.height;
        return { ok, precision: Math.max(0, 1 - Math.abs(a.ax - b.ax) / 2 / 0.08) };
      }
      case 'insertar': {
        const a = m.forkInPocket(m.parts.forkL, pal), b = m.forkInPocket(m.parts.forkR, pal);
        const ok = quieto() && a.lane && b.lane && a.depth > 1.0 && b.depth > 1.0;
        return { ok, precision: Math.max(0, 1 - 0.4 * st.choquesPaso) };
      }
      case 'tomar': return { ok: S.carried === pal && pal.lifted };
      case 'elevarTraslado': {
        if (S.carried !== pal) return { ok: false };
        const y = posPallet(pal).y, sup = m.supportUnder(posPallet(pal).x, posPallet(pal).z, y - 0.01);
        const alto = y - sup;
        return { ok: quieto() && alto > 0.08 && alto < 0.35 && S.tilt <= -0.034, precision: Math.max(0, 1 - Math.abs(alto - 0.15) / 0.2) };
      }
      case 'llevarA': {
        if (S.carried !== pal) return { ok: false };
        const P = posPallet(pal), Z = zonaPos(p.zona);
        return { ok: Math.abs(P.x - Z.x) < 0.9 && Math.abs(P.z - Z.z) < 1.1 };
      }
      case 'dejarZona': {
        if (S.carried === pal) return { ok: false };
        const P = posPallet(pal), Z = zonaPos(p.zona);
        const ok = Math.abs(P.x - Z.x) < 0.95 && Math.abs(P.z - Z.z) < 1.15 && P.y < 0.05;
        return { ok, precision: exactitud(Math.hypot(P.x - Z.x, P.z - Z.z), errYaw(yawPallet(pal)), 0.45, 12) };
      }
      case 'dejarSlot': case 'dejarNivel': {
        if (S.carried === pal) return { ok: false };
        const P = posPallet(pal);
        let Sp = p.slot ? slotPos(p.slot) : null;
        if (!Sp) { const cand = m.world.slots.filter((s) => s.nivel === p.nivel).map((s) => s.node.getWorldPosition(new THREE.Vector3())); Sp = cand.sort((a, b) => a.distanceTo(P) - b.distanceTo(P))[0]; }
        const ok = Math.abs(P.y - Sp.y) < 0.05 && Math.abs(P.x - Sp.x) < 0.35 && Math.abs(P.z - m.RACK.z) < 0.3;
        return { ok, precision: exactitud(Math.hypot(P.x - Sp.x, P.z - Sp.z), errYaw(yawPallet(pal)), 0.3, 10) };
      }
      case 'retirar': {
        if (S.carried) return { ok: false };
        const q = st.ultimoApoyado;
        let fuera = true;
        if (q) { const g = geometriaFrente(q); fuera = g.dist > 0.4; }
        return { ok: fuera && h < 0.3 && quieto() };
      }
      case 'pasarPor': return { ok: Math.hypot(S.pos.x - p.pos[0], S.pos.z - p.pos[1]) < p.radio };
      case 'reportarSobrecarga': return { ok: st.reportados.has(p.pallet) };
      case 'estacionar': return { ok: quieto() && S.carr + S.inner < 0.01 && S.shuttle === 'N' && !S.key && !S.carried };
      default: return { ok: false };
    }
  }

  function avanzarPaso(res) {
    const p = pasoActual();
    if (res.precision !== undefined && st.ev) st.ev.precision(p.tipo, res.precision);
    if (p.tipo === 'estacionar') st.ev?.procedimiento('estacionamiento', true);
    st.ev?.objetivo();
    sonido.ok(); m.haptic(0.6, 120);
    st.pasoIdx++; st.flags = {}; st.choquesPaso = 0;
    if (st.pasoIdx >= st.esc.pasos.length) terminar(true);
    else m.say(`✓ Paso completado`);
    pintarPasos();
  }

  /* =================================================================== eventos del motor */
  m.on('bocina', () => { sonido.bocina(); st.flags.bocina = true; });
  m.on('sinLlave', () => { st.sinLlave = true; });
  m.on('inversion', () => infraccion('inversionMarcha'));
  m.on('cono', () => infraccion('cono', {}, true));
  m.on('choque', (d) => {
    if (!st.corriendo) return;
    // apoyar el respaldo contra el pallet a paso de hombre es normal; golpear con las puntas o rápido, no
    if (d.kmh < 2) { if (d.what === 'pallet' && (d.kind === 'horquilla' || d.kmh > 1.5)) st.choquesPaso++; return; }
    sonido.golpe();
    if (d.what === 'pallet') { st.choquesPaso++; infraccion('choquePallet', d); }
    else if (d.tipo === 'estanteria') infraccion('choqueEstanteria', d);
    else infraccion('choqueEstructura', d);
  });
  m.on('apoyar', (d) => { st.ultimoApoyado = d.p; });
  m.on('despegar', ({ p }) => {
    if (!st.corriendo) return;
    const cap = capacidadACentro(CENTRO_CARGA_PALLET);
    if (p.kg > cap) infraccion('sobrecarga', { kg: p.kg, cap });
  });
  m.on('xr', () => { if (!st.esc) abrir(LIBRE, true); });

  function reportarCarga() {
    const tip = puntasHorquillas();
    let mejor = null, md = 3.0;
    for (const p of m.world.pallets) { if (p === S.carried) continue; const d = posPallet(p).setY(0).distanceTo(tip.clone().setY(0)); if (d < md) { md = d; mejor = p; } }
    if (!mejor) { m.say('Acercate al pallet que querés reportar'); return; }
    const cap = Math.round(capacidadACentro(CENTRO_CARGA_PALLET));
    if (mejor.kg > cap) {
      st.reportados.add(mejor.node.name);
      m.say(`Reportado: ${mejor.desc}. ${mejor.kg.toLocaleString('es-UY')} kg supera ≈${cap.toLocaleString('es-UY')} kg a 600 mm`);
      sonido.ok();
    } else {
      m.say(`Ese pallet pesa ${mejor.kg} kg: está dentro de la capacidad (≈${cap.toLocaleString('es-UY')} kg)`);
      st.ev?.precision('reporte', 0.3);
    }
  }

  /* =================================================================== infracciones y retroalimentación */
  function infraccion(id, datos = {}, sinEnfriar = false) {
    if (!st.corriendo || st.terminado) return;
    const evs = sinEnfriar ? [{ tipo: 'infraccion', id, datos }] : st.mon.externo(id, datos);
    for (const e of evs) aplicarInfraccion(e.id, e.datos);
  }
  function aplicarInfraccion(id, datos) {
    const r = REGLAS[id]; if (!r) return;
    st.ev?.infraccion(id, datos, st.tiempo);
    if (r.gravedad === 'critica') return detenerPorCritica(id);
    sonido.aviso();
    if (!st.esc.libre && st.esc.ayudas === false) { m.say(`Infracción registrada: ${r.titulo}`); return; }
    mostrarFeedback(r);
    actualizarPuntaje();
  }
  function htmlRegla(r, conTag = true) {
    const f = FUENTES[r.fuente];
    return `${conTag ? `<span class="tag ${r.gravedad}">${r.gravedad === 'critica' ? 'crítica' : r.gravedad}</span>` : ''}<h4>${esc(r.titulo)}</h4>
      <dl><dt>Qué pasó</dt><dd>${esc(r.que)}</dd><dt>Riesgo</dt><dd>${esc(r.riesgo)}</dd><dt>Por qué</dt><dd>${esc(r.porque)}</dd><dt>Cómo hacerlo</dt><dd>${esc(r.como)}</dd></dl>
      ${f ? `<div class="src">Fundamento: ${f.url ? `<a href="${f.url}" target="_blank" rel="noopener">${esc(f.cita)}</a>` : esc(f.cita)}</div>` : ''}`;
  }
  function mostrarFeedback(r) {
    const el = $('feedback');
    el.innerHTML = `<button class="x" aria-label="Cerrar">×</button>${htmlRegla(r)}`;
    el.querySelector('.x').onclick = ocultarFeedback;
    el.classList.add('on');
    clearTimeout(st.fbT); st.fbT = setTimeout(ocultarFeedback, 9000);
  }
  function mostrarFeedbackTexto(titulo, texto) {
    const el = $('feedback');
    el.innerHTML = `<span class="tag leve">${esc(titulo)}</span><h4>${esc(texto)}</h4>`;
    el.classList.add('on'); clearTimeout(st.fbT);
  }
  function ocultarFeedback() { $('feedback').classList.remove('on'); }

  function detenerPorCritica(id) {
    const r = REGLAS[id];
    ctl.bloqueado = true; st.corriendo = false; S.v = 0;
    if (id === 'caidaCarga') m.dropLoadForward();
    sonido.critico(); m.haptic(1, 300);
    ocultarFeedback();
    m.say(`Operación detenida: ${r.titulo.replace(': operación detenida', '')}`);
    if (m.xrPresenting) reiniciarEnVR();
    $('crCont').innerHTML = `<h2 id="crTitulo">Operación detenida</h2><div class="fb">${htmlRegla(r)}</div>
      <p>En una operación real, esta situación termina en un accidente. Por eso el escenario queda invalidado, más allá del puntaje.</p>
      <div class="d-acc"><button class="btn" data-a="menu">Menú</button>${st.ev ? '<button class="btn" data-a="inf">Ver informe</button>' : ''}<button class="btn primary" data-a="re">Reintentar</button></div>`;
    $('crCont').querySelector('[data-a=re]').onclick = () => { $('critico').close(); abrir(st.esc, true); };
    $('crCont').querySelector('[data-a=menu]').onclick = () => { $('critico').close(); mostrarMenu(); };
    const bi = $('crCont').querySelector('[data-a=inf]');
    if (bi) bi.onclick = () => { $('critico').close(); terminar(false); };
    $('critico').showModal();
  }
  $('critico').addEventListener('cancel', (ev) => ev.preventDefault());

  function actualizarPuntaje() {
    if (!st.ev) { $('sScore').textContent = 'Sin evaluación'; return; }
    const seg = Math.max(0, PESOS.seguridad - st.ev.infracciones.filter((i) => i.categoria === 'seguridad').reduce((a, i) => a + i.puntos, 0));
    $('sScore').textContent = `Seguridad ${st.ev.invalidada ? 0 : seg}/${PESOS.seguridad}`;
  }

  /* =================================================================== cierre e informe */
  function terminar(completo) {
    if (st.terminado) return;
    st.terminado = true; st.corriendo = false;
    pintarPasos();
    if (!st.ev) return;
    // procedimientos que se miden por distancia recorrida con carga
    const procs = st.esc.procedimientos || [];
    if (st.cargaDist > 2) {
      if (procs.includes('horquillasBajas')) st.ev.procedimiento('horquillasBajas', st.cargaBaja / st.cargaDist >= 0.85);
      if (procs.includes('inclinacionAtras')) st.ev.procedimiento('inclinacionAtras', st.cargaAtras / st.cargaDist >= 0.8);
    }
    if (procs.includes('estacionamiento') && completo === false) st.ev.procedimiento('estacionamiento', false);
    const r = st.ev.cerrar({ tiempoS: st.tiempo, completo });
    r.nombre = cfg.nombre || null;
    historial.agregar(r);
    mostrarInforme(r);
    if (m.xrPresenting) { m.say(`${r.aprobado ? 'Aprobado' : r.invalidada ? 'Invalidado' : 'No aprobado'}: ${r.total} puntos. El informe completo queda en la computadora.`); if (!st.ev.invalidada) reiniciarEnVR(); }
  }
  /** En la VR no se ven los diálogos: el escenario se reinicia solo y el informe queda guardado para verlo afuera. */
  function reiniciarEnVR() {
    const e = st.esc;
    setTimeout(() => { if (st.esc === e && m.xrPresenting) { for (const d of ['informe', 'critico']) if ($(d).open) $(d).close(); abrir(e, true); m.say('Escenario reiniciado'); } }, 9000);
  }
  function terminarEscuela(r) {
    r.nombre = cfg.nombre || null;
    historial.agregar(r);
    mostrarInforme(r);
  }

  function mostrarInforme(r) {
    const color = r.invalidada ? 'var(--bad)' : r.aprobado ? 'var(--ok)' : 'var(--warn)';
    const veredicto = r.invalidada ? `Invalidado: ${r.motivoInvalidacion}` : r.aprobado ? 'Aprobado' : r.completo ? 'No aprobado' : 'Incompleto';
    const cats = r.categorias ? Object.entries({ seguridad: 'Seguridad operacional', precision: 'Precisión de maniobras', procedimiento: 'Procedimientos', tiempo: 'Tiempo de ejecución' })
      .map(([k, t]) => { const c = r.categorias[k]; return `<div class="bar"><span>${t}</span><span class="t"><i style="width:${(c.puntos / c.max) * 100}%"></i></span><b>${c.puntos}/${c.max}</b></div>`; }).join('') : '';
    const comps = r.competencias ? Object.entries(r.competencias).map(([k, v]) => `<div class="bar"><span>${COMPETENCIAS[k]}</span><span class="t"><i style="width:${v}%;background:${v >= 80 ? 'var(--ok)' : v >= 60 ? 'var(--celeste)' : 'var(--warn)'}"></i></span><b>${v} %</b></div>`).join('') : '';
    const vistos = new Set();
    const errores = (r.infracciones || []).filter((i) => !vistos.has(i.id) && vistos.add(i.id)).map((i) => {
      const n = r.infracciones.filter((x) => x.id === i.id).length;
      return `<div class="fb">${htmlRegla(REGLAS[i.id]).replace('</h4>', `${n > 1 ? ` · ${n} veces` : ''} · −${i.puntos * n} pts</h4>`)}</div>`;
    }).join('');
    const procs = (r.procedimientos || []).map((p) => `<li>${p.cumplido === null ? '○' : p.cumplido ? '✓' : '✗'} ${esc(ESTADOS_PROC[p.id] || p.id)}${p.cumplido === null ? ' (no se presentó la situación)' : ''}</li>`).join('');
    const sig = siguiente(r.escenario);
    $('infCont').innerHTML = `
      <h2 id="infTitulo">Informe · ${esc(r.titulo)}</h2>
      <p style="margin-top:0">${r.nombre ? `${esc(r.nombre)} · ` : ''}${new Date(r.fecha).toLocaleString('es-UY')}${r.tiempoS !== undefined ? ` · tiempo ${m.fmtTime(r.tiempoS)}${r.tObjetivo ? ` (objetivo ${m.fmtTime(r.tObjetivo)})` : ''}` : ''}</p>
      <div class="inf-top"><div class="ring" style="--p:${r.total};--c:${color}"><span>${r.total}</span></div>
        <div><p class="veredicto" style="color:${color}">${esc(veredicto)}</p>
        <p style="margin:0">${r.tipo === 'conocimiento' ? `${r.aciertos} de ${r.preguntas} respuestas correctas. Aprobación: ${r.umbral} %.` : `Aprobación: ${r.umbral} puntos, sin infracciones críticas y con seguridad ≥ ${PESOS.seguridad / 2}.`}</p>
        ${r.fortalezas?.length ? `<p style="margin:4px 0 0"><b>Fortalezas:</b> ${r.fortalezas.map(esc).join(', ')}</p>` : ''}
        ${r.aPracticar?.length ? `<p style="margin:4px 0 0"><b>Para practicar:</b> ${r.aPracticar.map(esc).join(', ')}</p>` : ''}</div></div>
      ${cats ? `<h3>Puntaje por categoría</h3><div class="bars">${cats}</div>` : ''}
      ${comps ? `<h3>Competencias</h3><div class="bars">${comps}</div>` : ''}
      ${procs ? `<h3>Procedimientos</h3><ul style="list-style:none;padding-left:0">${procs}</ul>` : ''}
      ${r.detalle ? `<h3>Detalle</h3>${r.detalle}` : ''}
      ${errores ? `<h3>Errores y cómo corregirlos</h3>${errores}` : r.tipo === 'conocimiento' ? '' : '<h3>Errores</h3><p>No se registraron infracciones.</p>'}
      <p style="font-size:12px">Los umbrales del simulador (velocidades, alturas, índice de estabilidad) son parámetros pedagógicos: cada depósito define los suyos.</p>
      <div class="d-acc">
        <button class="btn" data-a="print">Imprimir o PDF</button>
        <button class="btn" data-a="menu">Menú</button>
        <button class="btn" data-a="re">Repetir</button>
        ${sig ? `<button class="btn primary" data-a="sig">Siguiente: ${esc(sig.titulo)}</button>` : ''}
      </div>`;
    $('infCont').querySelector('[data-a=print]').onclick = () => print();
    $('infCont').querySelector('[data-a=menu]').onclick = () => { $('informe').close(); mostrarMenu(); };
    $('infCont').querySelector('[data-a=re]').onclick = () => { $('informe').close(); abrir(porId(r.escenario)); };
    const bs = $('infCont').querySelector('[data-a=sig]');
    if (bs) bs.onclick = () => { $('informe').close(); abrir(sig); };
    $('informe').showModal();
  }
  function siguiente(id) {
    const i = ESCENARIOS.findIndex((e) => e.id === id);
    const e = ESCENARIOS[i + 1];
    return e && e.modulo === ESCENARIOS[i].modulo ? e : null;
  }

  function mostrarHistorial() {
    const xs = historial.todos().slice().reverse();
    const comp = historial.competencias();
    const filas = xs.slice(0, 40).map((r) => `<tr><td>${new Date(r.fecha).toLocaleDateString('es-UY')}</td><td>${esc(r.titulo)}</td><td>${r.total}</td>
      <td>${r.invalidada ? 'Invalidado' : r.aprobado ? 'Aprobado' : r.completo ? 'No aprobado' : 'Incompleto'}</td></tr>`).join('');
    $('hiCont').innerHTML = `<h2 id="hiTitulo">Historial e informe del estudiante</h2>
      ${comp ? `<h3>Competencias (promedio de los últimos escenarios de conducción)</h3><div class="bars">${Object.entries(comp).map(([k, v]) => `<div class="bar"><span>${COMPETENCIAS[k]}</span><span class="t"><i style="width:${v}%"></i></span><b>${v} %</b></div>`).join('')}</div>` : ''}
      <h3>Resumen por módulo</h3>
      <ul>${MODULOS.map((md) => { const es = ESCENARIOS.filter((e) => e.modulo === md.n); const ap = es.filter((e) => historial.mejor(e.id)?.aprobado).length; return `<li>${esc(md.titulo)}: ${ap} de ${es.length} aprobados</li>`; }).join('')}</ul>
      <h3>Últimos resultados</h3>
      ${filas ? `<table class="hist"><thead><tr><th>Fecha</th><th>Actividad</th><th>Puntos</th><th>Resultado</th></tr></thead><tbody>${filas}</tbody></table>` : '<p>Todavía no hay resultados.</p>'}
      <div class="d-acc"><button class="btn" data-a="json">Descargar datos (JSON)</button><button class="btn primary" data-a="ok">Cerrar</button></div>`;
    $('hiCont').querySelector('[data-a=ok]').onclick = () => $('historial').close();
    $('hiCont').querySelector('[data-a=json]').onclick = () => {
      const blob = new Blob([JSON.stringify({ app: 'autoelevador-academy', version: 1, nombre: cfg.nombre || null, resultados: historial.todos() }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'autoelevador-academy-historial.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('historial').showModal();
  }

  /* =================================================================== cuadro a cuadro */
  function cuadro(dt, t) {
    escuela.cuadro(dt, t);
    if (!st.esc || st.esc.tipo === 'escuela') return;
    const body = m.bodyBox();
    peatones.actualizar(st.corriendo ? dt : 0, (pos) => m.distToObb(body, pos.x, pos.z) < 0.9);
    const kmh = Math.abs(S.v) * 3.6;
    sonido.actualizar(dt, { kmh, encendido: S.key && st.corriendo, hidraulica: Math.abs(S.liftIn) > 0.05, reversa: S.shuttle === 'R' && S.v < -0.05 });
    if (!st.corriendo) return;
    st.tiempo = (performance.now() - st.t0) / 1000;

    // procedimientos durante la marcha
    const h = m.forkHeight();
    if (!st.movido && Math.abs(S.v) > 0.2) {
      st.movido = true;
      st.ev?.procedimiento('arranque', h < 0.3 && S.tilt <= 0.02 && !st.sinLlave && !S.carried || (!!S.carried && h < 0.45));
    }
    if (S.carried && kmh > 2) {
      const d = Math.abs(S.v) * dt;
      st.cargaDist += d;
      if (h <= 0.40) st.cargaBaja += d;
      if (S.tilt <= -0.017) st.cargaAtras += d;
    }

    // foto para el monitor de seguridad
    const snap = {
      v: S.v, aLong: S.aLong, aLat: S.aLat, alturaHorquilla: h, tilt: S.tilt, elevando: S.liftIn > 0.05 && !!S.carried,
      carga: S.carried ? { kg: S.carried.kg, alto: S.carried.height } : null,
      enPasillo: dentroRect(m.PASILLO, body.cx, body.cz),
      enSenda: esquinas(body).some(([x, z]) => dentroRect(m.SENDA, x, z)),
      cruce: st.cruce ? estadoCruce(body) : null,
      peatonDist: peatones.lista.reduce((a, p) => Math.min(a, Math.max(0, m.distToObb(body, p.pos.x, p.pos.z) - 0.25)), Infinity),
      bocinaHaceS: (performance.now() - S.horn) / 1000,
    };
    for (const e of st.mon.actualizar(dt, snap)) {
      if (e.tipo === 'infraccion') aplicarInfraccion(e.id, e.datos);
      else if (e.tipo === 'procedimiento') st.ev?.procedimiento(e.id, e.ok);
    }
    if (!st.corriendo) return;

    // slalom (misma regla del piloto original: el eje delantero pasa el cono en X, el lado lo da Z)
    const p = pasoActual();
    if (p?.tipo === 'slalom') {
      const c = m.world.cones[st.slalom.next];
      if (c && Math.abs(S.pos.x - c.home.x) < 0.3 && Math.abs(S.pos.z - c.home.z) < 3.2) {
        const side = Math.sign(S.pos.z - c.home.z) || 1;
        if (st.slalom.side && side === st.slalom.side) infraccion('ladoCono', {}, true);
        st.slalom.side = side; st.slalom.next++;
      }
    }
    if (p) { const r = checkPaso(p); if (r.ok) avanzarPaso(r); }

    // marcadores de ayuda
    actualizarMarcadores();
    // interfaz
    st.hudT += dt;
    if (st.hudT > 0.2) {
      st.hudT = 0;
      const seg = st.mon.estado;
      $('seg').dataset.n = seg.nivel;
      $('segTxt').textContent = seg.motivo || 'Operación segura';
      $('estab').value = Math.min(1, seg.indice);
      $('sTime').textContent = m.fmtTime(st.tiempo);
      actualizarPuntaje();
    }
  }
  function actualizarMarcadores() {
    const p = pasoActual();
    m.markPick.visible = m.markDrop.visible = false;
    const ayudas = st.esc.ayudas !== false && cfg.ayudas;
    if (!p || !ayudas || st.terminado) return;
    if (p.tipo === 'slalom') { const c = m.world.cones[st.slalom.next]; if (c) { m.markDrop.visible = true; m.markDrop.position.copy(c.home); } return; }
    if (p.tipo === 'pasarPor') { m.markDrop.visible = true; m.markDrop.position.set(p.pos[0], 0, p.pos[1]); return; }
    if (!p.pallet) return;
    const pal = m.palletByName(p.pallet);
    if (S.carried !== pal) { m.markPick.visible = true; pal.node.getWorldPosition(m.markPick.position); }
    else { const d = destinoPaso(p); if (d) { m.markDrop.visible = true; m.markDrop.position.copy(d); } }
  }
  const dentroRect = (r, x, z) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
  function esquinas(o) {
    const out = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = sx * o.hx, lz = sz * o.hz;
      out.push([o.cx + lx * o.c + lz * o.s, o.cz - lx * o.s + lz * o.c]);
    }
    return out;
  }
  function estadoCruce(body) {
    const c = st.cruce;
    const banda = m.obb((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, (c.x1 - c.x0) / 2, (c.z1 - c.z0) / 2, 0, 0, 3);
    const dentro = m.overlap(body, banda);
    const dist = dentro ? 0 : Math.min(...esquinas(body).map(([x, z]) => m.distToObb(banda, x, z)), m.distToObb(banda, body.cx, body.cz));
    const zRef = body.cz;
    // alguien cruza «delante» si está en la franja cerca del carril del equipo, o caminando hacia él
    const peatonCruzando = peatones.lista.some((p) => {
      if (p.espera > 0 || p.pos.x < c.x0 - 0.4 || p.pos.x > c.x1 + 0.4 || p.pos.z < c.z0 || p.pos.z > c.z1) return false;
      const dz = zRef - p.pos.z;
      return Math.abs(dz) < 2.2 || (Math.abs(dz) < 4.5 && dz * p.vel.z > 0);
    });
    return { distancia: dist, dentro, peatonCruzando };
  }

  // arranque: menú principal
  mostrarMenu();
  return {
    cuadro, abrir: (id) => abrir(typeof id === 'string' ? porId(id) : id, true), mostrarMenu, terminar,
    get pasoIdx() { return st.pasoIdx; }, get estado() { return st; }, peatones, escuela, sonido,
  };
}

function leerCfg() {
  const def = { sonido: true, ayudas: true, vibra: true, nombre: '', calidad: 'auto' };
  try { return { ...def, ...JSON.parse(localStorage.getItem('aea-config') || '{}') }; } catch { return def; }
}
function guardarCfg(c) { try { localStorage.setItem('aea-config', JSON.stringify(c)); } catch { /* nada */ } }
