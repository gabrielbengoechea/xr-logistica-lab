// Módulo 1 · Escuela de operación: componentes sobre el modelo 3D, identificación, placa de capacidad,
// triángulo de estabilidad, inspección previa y principios de operación segura.
import { COMPONENTES, INSPECCION, EQUIPO, FUENTES, capacidadACentro, cgCombinado } from './contenido.js';
import { resultadoConocimiento } from './evaluacion.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mezclar = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const fmt = (n) => Math.round(n).toLocaleString('es-UY');

export function crearEscuela(m, { alTerminar, sonido }) {
  const { THREE } = m;
  const panel = $('escuela'), capa = $('hotspots');
  let act = null, hs = [], tri = null, activo = false;

  function salir() { detener(); document.getElementById('btnMenu').click(); }
  function cabecera(titulo, sub) {
    return `<div class="step" style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)">${esc(sub)}</div><h3>${esc(titulo)}</h3>`;
  }
  function pie(extra = '') { return `<div class="d-acc" style="justify-content:space-between">${extra}<button class="btn" data-a="salir">Salir al menú</button></div>`; }
  function enlazarPie() { panel.querySelector('[data-a=salir]')?.addEventListener('click', salir); }

  /* ---------- puntos sobre el modelo ---------- */
  function crearHotspots(anonimos, alClick) {
    capa.innerHTML = '';
    hs = COMPONENTES.map((c) => {
      const node = m.fk.getObjectByName(c.nodo);
      const b = document.createElement('button');
      b.className = 'hs' + (anonimos ? ' anon' : '');
      b.innerHTML = `<span>${esc(c.nombre)}</span>`;
      b.setAttribute('aria-label', anonimos ? 'Punto del autoelevador' : c.nombre);
      b.addEventListener('click', () => alClick(c, b));
      capa.append(b);
      return { c, node, b, off: new THREE.Vector3(...(c.off || [0, 0, 0])) };
    });
  }
  const _p = new THREE.Vector3();
  function proyectar() {
    const w = innerWidth, h = innerHeight;
    m.camera.updateMatrixWorld();
    for (const x of hs) {
      if (!x.node) { x.b.style.display = 'none'; continue; }
      _p.copy(x.off); x.node.localToWorld(_p);
      _p.project(m.camera);
      const vis = _p.z < 1 && Math.abs(_p.x) < 1.05 && Math.abs(_p.y) < 1.05;
      x.b.style.display = vis ? '' : 'none';
      x.b.style.left = `${(_p.x * 0.5 + 0.5) * w}px`;
      x.b.style.top = `${(-_p.y * 0.5 + 0.5) * h}px`;
    }
  }

  /* ---------- cuestionario genérico ---------- */
  function cuestionario(titulo, sub, preguntas, alFin, intro = '') {
    let i = 0, aciertos = 0;
    const pintar = () => {
      if (i >= preguntas.length) { alFin(aciertos, preguntas.length); return; }
      const q = preguntas[i];
      panel.innerHTML = `${cabecera(titulo, `${sub} · pregunta ${i + 1} de ${preguntas.length}`)}${i === 0 ? intro : ''}<p style="color:var(--ink)"><b>${esc(q.p)}</b></p>
        <div class="opc">${q.o.map((o, k) => `<button data-k="${k}">${esc(o)}</button>`).join('')}</div><div id="qx"></div>${pie()}`;
      enlazarPie();
      enlazarIntro();
      panel.querySelectorAll('.opc button').forEach((b) => b.addEventListener('click', () => {
        const k = +b.dataset.k, ok = k === q.ok;
        if (ok) { aciertos++; sonido.ok(); } else sonido.aviso();
        panel.querySelectorAll('.opc button').forEach((x) => { x.disabled = true; if (+x.dataset.k === q.ok) x.classList.add('ok'); });
        if (!ok) b.classList.add('mal');
        $('qx').innerHTML = `<div class="ficha"><b>${ok ? 'Correcto' : 'No es correcto'}</b>${esc(q.x)}</div><div class="d-acc"><button class="btn primary" data-a="sig">${i + 1 < preguntas.length ? 'Siguiente' : 'Ver resultado'}</button></div>`;
        $('qx').querySelector('[data-a=sig]').onclick = () => { i++; pintar(); };
      }));
    };
    pintar();
  }
  let enlazarIntro = () => {};

  /* ---------- actividades ---------- */
  function componentes() {
    const vistos = new Set();
    const pintarPanel = (c) => {
      panel.innerHTML = `${cabecera(act.titulo, 'Módulo 1 · Escuela de operación')}
        <p>Tocá los puntos sobre el autoelevador. Girá la vista arrastrando y acercate con la rueda o pellizcando.</p>
        ${c ? `<div class="ficha"><b>${esc(c.nombre)}</b><p><b>Qué es:</b> ${esc(c.que)}</p><p><b>Para qué sirve:</b> ${esc(c.para)}</p><p><b>Qué revisar:</b> ${esc(c.revisar)}</p></div>` : ''}
        <p><b>${vistos.size}</b> de ${COMPONENTES.length} componentes vistos (mínimo 10).</p>
        ${pie(`<button class="btn primary" data-a="fin" ${vistos.size >= 10 ? '' : 'disabled'}>Terminar</button>`)}`;
      enlazarPie();
      panel.querySelector('[data-a=fin]').onclick = () => fin(resultadoConocimiento(act, Math.min(10, vistos.size), 10));
    };
    crearHotspots(false, (c, b) => { vistos.add(c.id); b.classList.add('visto'); pintarPanel(c); enfocar(c); });
    pintarPanel(null);
  }

  function identificar() {
    const preguntas = mezclar(COMPONENTES).slice(0, 8);
    let i = 0, aciertos = 0, bloqueado = false;
    const pintar = (msg = '') => {
      if (i >= preguntas.length) { fin(resultadoConocimiento(act, aciertos, preguntas.length)); return; }
      panel.innerHTML = `${cabecera(act.titulo, `Consigna ${i + 1} de ${preguntas.length}`)}
        <p>Tocá sobre el modelo el punto que corresponde a:</p><p style="font-size:20px;color:var(--ink)"><b>${esc(preguntas[i].nombre)}</b></p>
        ${msg}<p>Aciertos: ${aciertos}</p>${pie()}`;
      enlazarPie();
    };
    crearHotspots(true, (c, b) => {
      if (bloqueado || i >= preguntas.length) return;
      const objetivo = preguntas[i];
      const ok = c.id === objetivo.id;
      bloqueado = true;
      if (ok) { aciertos++; sonido.ok(); b.classList.add('ok'); } else { sonido.aviso(); b.classList.add('mal'); hs.find((x) => x.c.id === objetivo.id)?.b.classList.add('ok'); }
      pintar(`<div class="ficha"><b>${ok ? 'Correcto' : `Ese punto es: ${esc(c.nombre)}`}</b>${esc(objetivo.que)}</div>`);
      setTimeout(() => { hs.forEach((x) => x.b.classList.remove('ok', 'mal')); i++; bloqueado = false; pintar(); }, 1800);
    });
    pintar();
  }

  function placa() {
    const intro = `<div class="ficha" style="font-family:ui-monospace,monospace;font-size:13px;border:2px solid var(--ink-2)">
      <b style="font-family:inherit">PLACA DE CAPACIDAD · ${esc(EQUIPO.nombre)}</b>
      Capacidad nominal: ${fmt(EQUIPO.capacidadKg)} kg<br>Centro de carga: ${EQUIPO.centroCargaM * 1000} mm<br>Altura máxima de elevación: ${String(EQUIPO.alturaMaxM).replace('.', ',')} m</div>
      <div class="sl"><label for="slLc">Centro de carga de tu carga</label><output id="oLc"></output><input type="range" id="slLc" min="300" max="1200" step="50" value="600"></div>
      <div class="sl"><label for="slKg">Peso de la carga</label><output id="oKg"></output><input type="range" id="slKg" min="200" max="3200" step="50" value="1500"></div>
      <div class="estado-cg" id="oCap"></div>
      <p style="font-size:12px">Método del momento de OSHA (orientativo): capacidad ≈ ${fmt(EQUIPO.capacidadKg)} × ${EQUIPO.centroCargaM * 1000} ÷ centro de carga. El dato exacto lo da el fabricante.
        <a href="${FUENTES.carga.url}" target="_blank" rel="noopener">${esc(FUENTES.carga.cita)}</a></p>`;
    enlazarIntro = () => {
      const lc = $('slLc'), kg = $('slKg'); if (!lc) return;
      const upd = () => {
        const cap = capacidadACentro(+lc.value / 1000);
        $('oLc').textContent = `${lc.value} mm`; $('oKg').textContent = `${fmt(+kg.value)} kg`;
        const ok = +kg.value <= cap;
        $('oCap').className = `estado-cg ${ok ? 'ok' : 'mal'}`;
        $('oCap').textContent = `Capacidad orientativa: ${fmt(cap)} kg · ${ok ? 'se puede levantar' : 'EXCEDE: no se levanta'}`;
      };
      lc.oninput = kg.oninput = upd; upd();
    };
    cuestionario(act.titulo, 'Módulo 1', act.preguntas, (a, n) => fin(resultadoConocimiento(act, a, n)), intro);
  }

  function triangulo() {
    m.setCamMode('exterior');
    m.orbit.target.set(m.S.pos.x, 0.6, m.S.pos.z);
    m.camera.position.set(m.S.pos.x + 3.5, 6.5, m.S.pos.z + 3.5);
    crearTriangulo();
    const intro = `<p>El punto violeta es el centro de gravedad combinado (equipo + carga); la línea baja hasta el piso. Mientras caiga dentro del triángulo, el equipo es estable.</p>
      <div class="sl"><label for="tKg">Carga</label><output id="toKg"></output><input type="range" id="tKg" min="0" max="3200" step="50" value="900"></div>
      <div class="sl"><label for="tH">Altura de las horquillas</label><output id="toH"></output><input type="range" id="tH" min="0" max="3.3" step="0.05" value="0.15"></div>
      <div class="sl"><label for="tLc">Centro de carga</label><output id="toLc"></output><input type="range" id="tLc" min="400" max="900" step="50" value="600"></div>
      <div class="sl"><label for="tA">Curva (aceleración lateral)</label><output id="toA"></output><input type="range" id="tA" min="0" max="6" step="0.1" value="0"></div>
      <div class="estado-cg" id="toEst"></div>
      <p style="font-size:12px">Modelo simplificado con valores ilustrativos, para entender el concepto. No sirve para calcular cargas reales.
        <a href="${FUENTES.apA.url}" target="_blank" rel="noopener">${esc(FUENTES.apA.cita)}</a></p>`;
    enlazarIntro = () => {
      const ids = ['tKg', 'tH', 'tLc', 'tA']; if (!$('tKg')) return;
      const upd = () => {
        const kg = +$('tKg').value, h = +$('tH').value, lc = +$('tLc').value / 1000, a = +$('tA').value;
        $('toKg').textContent = `${fmt(kg)} kg`; $('toH').textContent = `${h.toFixed(2).replace('.', ',')} m`; $('toLc').textContent = `${lc * 1000} mm`; $('toA').textContent = `${a.toFixed(1).replace('.', ',')} m/s²`;
        m.setForkHeight(h);
        const cg = cgCombinado({ cargaKg: kg, alturaHorquillaM: h, altoCargaM: 1.0, centroCargaM: lc, aLat: a });
        const dentro = actualizarTriangulo(cg);
        $('toEst').className = `estado-cg ${dentro ? 'ok' : 'mal'}`;
        $('toEst').textContent = dentro ? 'Estable: la línea de acción cae dentro del triángulo'
          : cg.vuelcoAdelante ? 'Vuelco hacia adelante: el momento de la carga supera al del contrapeso' : 'Vuelco lateral: la resultante salió por el costado';
      };
      for (const id of ids) $(id).oninput = upd;
      upd();
    };
    cuestionario(act.titulo, 'Módulo 1', act.preguntas, (a, n) => fin(resultadoConocimiento(act, a, n)), intro);
  }

  function crearTriangulo() {
    const g = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: 0x8e7cf0, depthTest: false });
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    const linea = new THREE.Line(lineGeo, mat); linea.renderOrder = 10;
    const relleno = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x8e7cf0, transparent: true, opacity: 0.38, depthTest: false, side: THREE.DoubleSide }));
    const cg = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8e7cf0, depthTest: false }));
    const pie = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), new THREE.MeshBasicMaterial({ color: 0x8e7cf0, depthTest: false }));
    pie.rotation.x = -Math.PI / 2;
    const plomada = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0x8e7cf0, dashSize: 0.06, gapSize: 0.04, depthTest: false }));
    for (const o of [relleno, cg, pie, plomada]) o.renderOrder = 10;
    g.add(relleno, linea, cg, pie, plomada);
    m.fk.add(g);
    // vértices en el marco de la raíz: ruedas delanteras (apoyo) y pivote del eje trasero
    const loc = (n) => { const v = m.fk.getObjectByName(n).getWorldPosition(new THREE.Vector3()); return m.fk.worldToLocal(v).setY(0.02); };
    const A = loc('Wheel_Front_Left'), B = loc('Wheel_Front_Right'), C = loc('Rear_Axle');
    lineGeo.setFromPoints([A, B, C, A]);
    relleno.geometry.setFromPoints([A, B, C]);
    tri = { g, A, B, C, cg, pie, plomada, linea, relleno };
  }
  function actualizarTriangulo(c) {
    const { A, B, C } = tri;
    // en el marco de la raíz: +Z adelante (eje delantero en z ≈ 0), X lateral
    const p = new THREE.Vector3(c.lat, 0.02, c.x + (A.z + B.z) / 2);
    tri.cg.position.set(p.x, c.y, p.z);
    tri.pie.position.set(p.x, 0.03, p.z);
    tri.plomada.geometry.setFromPoints([new THREE.Vector3(p.x, c.y, p.z), new THREE.Vector3(p.x, 0.03, p.z)]);
    tri.plomada.computeLineDistances();
    const dentro = enTriangulo(p, A, B, C) && !c.vuelcoAdelante && !c.vuelcoLateral;
    const col = dentro ? 0x8e7cf0 : 0xff453a;
    for (const o of [tri.cg, tri.pie, tri.relleno]) o.material.color.setHex(col);
    tri.linea.material.color.setHex(col); tri.plomada.material.color.setHex(col);
    return dentro;
  }
  function enTriangulo(p, a, b, c) {
    const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.z - p3.z) - (p2.x - p3.x) * (p1.z - p3.z);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }

  function inspeccion() {
    const fallas = new Set(mezclar(INSPECCION).slice(0, 2).map((x) => x.id));
    const estado = Object.fromEntries(INSPECCION.map((x) => [x.id, { visto: false, juicio: null }]));
    let decision = null;
    const pintar = () => {
      const listos = INSPECCION.every((x) => estado[x.id].juicio);
      panel.innerHTML = `${cabecera(act.titulo, 'Módulo 1 · lista diaria (OSHA 1910.178(q)(7))')}
        <p>Tocá «Revisar» en cada punto, leé lo que se observa y marcalo como <b>Bien</b> o <b>Falla</b>.</p>
        ${INSPECCION.map((x) => { const e = estado[x.id]; return `<div class="insp"><div><b>${esc(x.item)}</b><small>${esc(x.grupo)}</small>
          ${e.visto ? `<small style="color:var(--ink)">Observación: ${esc(fallas.has(x.id) ? x.defecto : x.bien)}</small>` : ''}</div>
          <div class="bt">${e.visto ? `<button class="b" data-i="${x.id}" data-j="bien" aria-pressed="${e.juicio === 'bien'}">Bien</button><button class="m" data-i="${x.id}" data-j="falla" aria-pressed="${e.juicio === 'falla'}">Falla</button>`
            : `<button data-v="${x.id}">Revisar</button>`}</div></div>`; }).join('')}
        ${listos ? `<p style="color:var(--ink);margin-top:12px"><b>¿Habilitás el equipo para el turno?</b></p>
          <div class="opc"><button data-d="si">Sí, está en condiciones</button><button data-d="no">No: lo saco de servicio y reporto las fallas</button></div>` : ''}
        ${pie()}`;
      enlazarPie();
      panel.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { estado[b.dataset.v].visto = true; pintar(); });
      panel.querySelectorAll('[data-j]').forEach((b) => b.onclick = () => { estado[b.dataset.i].juicio = b.dataset.j; pintar(); });
      panel.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { decision = b.dataset.d; cerrar(); });
    };
    const cerrar = () => {
      let aciertos = 0;
      const filas = INSPECCION.map((x) => { const ok = (estado[x.id].juicio === 'falla') === fallas.has(x.id); if (ok) aciertos++; return `<li>${ok ? '✓' : '✗'} ${esc(x.item)}: ${fallas.has(x.id) ? `falla (${esc(x.defecto)})` : 'bien'}</li>`; });
      const decOk = decision === (fallas.size ? 'no' : 'si');
      if (decOk) aciertos += 3;
      const total = INSPECCION.length + 3;
      const r = resultadoConocimiento(act, aciertos, total, {
        detalle: `<ul style="list-style:none;padding-left:0">${filas.join('')}</ul><p>${decOk ? '✓ Decisión correcta: un equipo con fallas no se usa hasta repararlo.' : '✗ Un equipo con fallas se saca de servicio y se reporta; no se habilita (vale 3 puntos).'}</p>`,
      });
      if (!decOk) r.aprobado = false;
      fin(r);
    };
    pintar();
  }

  function principios() {
    cuestionario(act.titulo, 'Módulo 1', act.preguntas, (a, n) => fin(resultadoConocimiento(act, a, n)));
  }

  function enfocar(c) {
    const node = m.fk.getObjectByName(c.nodo); if (!node) return;
    const p = new THREE.Vector3(...(c.off || [0, 0, 0])); node.localToWorld(p);
    m.orbit.target.copy(p);
  }

  function fin(r) { detener(); alTerminar(r); }

  function detener() {
    activo = false; act = null; m.ctl.camLibre = false;
    capa.innerHTML = ''; hs = [];
    panel.innerHTML = '';
    enlazarIntro = () => {};
    if (tri) { m.fk.remove(tri.g); tri = null; m.setForkHeight(0); }
  }

  return {
    iniciar(a) {
      detener(); act = a; activo = true;
      m.setCamMode('exterior');
      m.frameCamera(5.2, 2.2, 2.3);
      m.ctl.camLibre = true;
      ({ componentes, identificar, placa, triangulo, inspeccion, principios })[a.actividad]();
    },
    detener,
    cuadro() { if (activo && hs.length) proyectar(); },
    get activo() { return activo; },
  };
}
