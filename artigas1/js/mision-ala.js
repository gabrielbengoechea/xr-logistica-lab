// Misión «Cambio de la unidad de conmutación del ala solar»: el mundo físico de la misión.
//
// La unidad de conmutación de potencia (UCP) del ala cenit falló. Hay que cambiarla por el repuesto que espera
// en la plataforma de repuestos, como se hace en la ISS con una ORU (unidad reemplazable en órbita):
//   1. desde la Cúpula, bloquear el ala (que no gire ni entregue tensión) y llevar el repuesto con el brazo;
//   2. en una caminata: aflojar los cuatro bulones, desenchufar, sacar la unidad vieja y dejarla en el soporte,
//      tomar el repuesto del brazo, colocarlo sobre las guías, ajustar los bulones en cruz con el torque justo,
//      enchufar y verificar;
//   3. de vuelta en la Cúpula, devolver la unidad vieja a la plataforma (logística inversa) y desbloquear el ala.
//
// Este archivo tiene las piezas y sus reglas físicas (dónde está cada unidad, cuánto ajustó cada bulón, si el
// conector está enchufado). Lo que es paso, error y puntaje lo decide la actividad (js/misiones.js), que recibe
// los eventos que se emiten acá. La parte de reglas pura (torque y patrón en cruz) se prueba fuera del navegador.
import * as THREE from 'three';
import { Armado, COLOR, SITIO_ALA, TIPO, UCP } from './exterior.js';
import { COLORES, PanelVR } from './paneles.js';

/** Números de serie: la que falló y el repuesto. Quedan en el informe y en el manifiesto de retorno. */
export const SERIES = Object.freeze({ falla: 'UCP-0417', repuesto: 'UCP-0582' });
/** Torque de los bulones (N·m): ventana correcta y cuánto sube por segundo con el gatillo apretado. */
export const TORQUE = Object.freeze({ minimo: 22, maximo: 28, ritmo: 7, segundosAflojar: 1.4 });   // N·m y N·m/s: valores de juego, elegidos para que se pueda acertar con el gatillo
/** Bulones en la cara de arriba de la unidad (coordenadas de la unidad) y orden en cruz para ajustarlos. */
export const BULONES = Object.freeze([
  new THREE.Vector3(-0.115, UCP.alto / 2, -0.145), new THREE.Vector3(0.115, UCP.alto / 2, -0.145),
  new THREE.Vector3(0.115, UCP.alto / 2, 0.145), new THREE.Vector3(-0.115, UCP.alto / 2, 0.145),
]);
export const ORDEN_CRUZ = Object.freeze([0, 2, 1, 3]);
/** Altura del agarre (desde el centro de la unidad hasta la punta del efector cuando la toma). */
export const ALTO_AGARRE = UCP.alto / 2 + 0.06;
/** Tolerancias del brazo para capturar y soltar (m y radianes). */
export const TOLERANCIA_BRAZO = Object.freeze({ distancia: 0.045, giro: THREE.MathUtils.degToRad(9), apoyo: 0.04 });
/** Lugares donde se apoya una unidad. */
export const LUGARES = Object.freeze({
  puesto: { posicion: SITIO_ALA.puesto, nombre: 'puesto del ala' },
  soporte: { posicion: SITIO_ALA.soporte, nombre: 'soporte temporal' },
  repuesto: { posicion: SITIO_ALA.repuesto, nombre: 'lugar del repuesto (plataforma)' },
  retorno: { posicion: SITIO_ALA.retorno, nombre: 'lugar de retorno (plataforma)' },
});

/**
 * Bulones de una unidad: torque de cada uno y orden en que se ajustan. Pura: sin three.js ni escena.
 * - Para aflojar, se mantiene la llave sobre el bulón: en `segundosAflojar` queda flojo (cualquier orden).
 * - Para ajustar, con el gatillo el torque sube `ritmo` N·m por segundo. Al soltar, si quedó entre el mínimo y
 *   el máximo, el bulón está ajustado. Si pasa del máximo es un sobretorque: el bulón queda dañado para la
 *   evaluación (se puede seguir, pero cuenta como error). Hay que respetar el orden en cruz.
 */
export class SecuenciaBulones {
  constructor(ajustados = true) {
    this.torque = BULONES.map(() => (ajustados ? 25 : 0));
    this.estado = BULONES.map(() => (ajustados ? 'ajustado' : 'flojo'));   // flojo | parcial | ajustado | sobretorque
    this.avanceAflojar = BULONES.map(() => 0);
    this.errores = [];
  }

  get todosFlojos() { return this.estado.every((e) => e === 'flojo'); }
  get todosAjustados() { return this.estado.every((e) => e === 'ajustado' || e === 'sobretorque'); }
  /** Siguiente bulón que toca ajustar en el patrón en cruz (o -1). */
  get siguiente() {
    for (const i of ORDEN_CRUZ) if (this.estado[i] !== 'ajustado' && this.estado[i] !== 'sobretorque') return i;
    return -1;
  }

  /** Mantener la llave sobre un bulón ajustado: lo afloja. Devuelve 'flojo' cuando termina. */
  aflojar(i, dt) {
    if (this.estado[i] === 'flojo') return '';
    this.avanceAflojar[i] = Math.min(1, this.avanceAflojar[i] + dt / TORQUE.segundosAflojar);
    this.torque[i] = 25 * (1 - this.avanceAflojar[i]);
    if (this.avanceAflojar[i] >= 1) {
      this.estado[i] = 'flojo';
      this.torque[i] = 0;
      return 'flojo';
    }
    return '';
  }

  /**
   * Ajustar con el gatillo apretado (`apretando`) o soltarlo. Devuelve un evento: '' | 'orden' (no es el que
   * sigue en la cruz) | 'sobretorque' | 'ajustado' | 'corto' (se soltó antes del mínimo).
   */
  ajustar(i, dt, apretando) {
    const e = this.estado[i];
    if (e === 'ajustado' || e === 'sobretorque') return '';
    if (apretando) {
      if (this.siguiente !== i && this.torque[i] === 0) { this.errores.push('orden'); return 'orden'; }
      this.estado[i] = 'parcial';
      this.torque[i] += TORQUE.ritmo * dt;
      if (this.torque[i] > TORQUE.maximo) {
        this.estado[i] = 'sobretorque';
        this.errores.push('sobretorque');
        return 'sobretorque';
      }
      return '';
    }
    if (e !== 'parcial') return '';
    if (this.torque[i] >= TORQUE.minimo) { this.estado[i] = 'ajustado'; return 'ajustado'; }
    return 'corto';
  }
}

// ------------------------------------------------------------------------------------------------ piezas

/**
 * Rótulo con el número de serie y los números del orden en cruz, en una sola malla y un solo lienzo: dos caras
 * (la tapa con los números y el frente -Z con el rótulo) que comparten textura. Así cada unidad suma una malla.
 */
function etiquetas(serie, falla) {
  const { ancho: w, alto: h, largo: l } = UCP;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  // izquierda (256 × 256): la tapa vista desde arriba, transparente salvo los números
  const enTapa = (x, z) => [128 + (x / (w / 2)) * 128, 128 + (z / (l / 2)) * 128];
  ORDEN_CRUZ.forEach((iBulon, k) => {
    const b = BULONES[iBulon];
    const [u, v] = enTapa(b.x * 0.62, b.z * 0.78);
    ctx.fillStyle = '#1c1d20'; ctx.beginPath(); ctx.arc(u, v, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fcd116'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(k + 1), u, v + 1);
  });
  // derecha arriba (256 × 96): el rótulo
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e9e6dc'; ctx.fillRect(256, 0, 256, 96);
  ctx.fillStyle = falla ? '#b5302a' : '#2f5fa8'; ctx.fillRect(256, 0, 256, 22);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText(falla ? 'UCP · FALLA REPORTADA' : 'UCP · REPUESTO', 266, 17);
  ctx.fillStyle = '#1c1d20'; ctx.font = 'bold 34px monospace'; ctx.fillText(serie, 268, 62);
  for (let i = 0; i < 40; i++) ctx.fillRect(268 + i * 5.8, 70, (i * 7) % 3 + 1, 20);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  // tapa: y = h/2 + 1,5 mm; u crece con x, v (lienzo hacia abajo) crece con z
  const y = h / 2 + 0.0015, zf = -l / 2 - 0.003;
  const pos = [
    -w / 2, y, -l / 2, w / 2, y, -l / 2, w / 2, y, l / 2, -w / 2, y, l / 2,
    // frente -Z, visto desde afuera (x crece hacia la izquierda del que mira)
    0.075, -0.038, zf, -0.075, -0.038, zf, -0.075, 0.018, zf, 0.075, 0.018, zf,
  ];
  const uv = [0, 1, 0.5, 1, 0.5, 0, 0, 0, 0.5, 0.625, 1, 0.625, 1, 1, 0.5, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, color: 0xd0d0d0, alphaTest: 0.5, side: THREE.DoubleSide }));
  m.name = 'Etiquetas_UCP';
  return m;
}

/**
 * Los cuatro bulones cautivos en una sola malla: se reescriben los vértices solo cuando cambia su estado (suben
 * 1,5 cm flojos y giran con el torque). Una malla en lugar de cuatro: menos llamadas de dibujo en el Quest.
 */
class BulonesUCP {
  constructor(material) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const b = new Armado();
    b.tubo(V(0, 0, 0), V(0, 0.016, 0), 0.011, COLOR.acero, 6, TIPO.metal);
    b.disco(0.015, 0.006, COLOR.oscuro, V(0, 0.003, 0), V(0, 1, 0), 6, TIPO.metal);
    const uno = b.terminar().toNonIndexed();
    this.n = uno.attributes.position.count;
    const g = new THREE.BufferGeometry();
    for (const [nombre, attr] of Object.entries(uno.attributes)) {
      const arr = new attr.array.constructor(attr.array.length * 4);
      for (let k = 0; k < 4; k++) arr.set(attr.array, k * attr.array.length);
      g.setAttribute(nombre, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
    }
    this.basePos = uno.attributes.position.array.slice();
    this.baseNor = uno.attributes.normal ? uno.attributes.normal.array.slice() : null;
    this.malla = new THREE.Mesh(g, material);
    this.malla.name = 'Bulones_UCP';
    this._clave = '';
    this.ubicar([0, 0, 0, 0], [0, 0, 0, 0]);
  }

  /** @param {number[]} alturas  Lo que sube cada bulón (m). @param {number[]} giros  Su giro (rad). */
  ubicar(alturas, giros) {
    const clave = alturas.map((a) => a.toFixed(4)).join() + giros.map((a) => a.toFixed(2)).join();
    if (clave === this._clave) return;
    this._clave = clave;
    const P = this.malla.geometry.attributes.position, N = this.malla.geometry.attributes.normal;
    for (let k = 0; k < 4; k++) {
      const c = Math.cos(giros[k]), sn = Math.sin(giros[k]), o = BULONES[k];
      for (let i = 0; i < this.n; i++) {
        const j = i * 3, x = this.basePos[j], z = this.basePos[j + 2], d = (k * this.n + i) * 3;
        P.array[d] = o.x + x * c + z * sn;
        P.array[d + 1] = o.y + alturas[k] + this.basePos[j + 1];
        P.array[d + 2] = o.z - x * sn + z * c;
        if (N && this.baseNor) {
          const nx = this.baseNor[j], nz = this.baseNor[j + 2];
          N.array[d] = nx * c + nz * sn; N.array[d + 1] = this.baseNor[j + 1]; N.array[d + 2] = -nx * sn + nz * c;
        }
      }
    }
    P.needsUpdate = true;
    if (N) N.needsUpdate = true;
    this.malla.geometry.computeBoundingSphere();
  }
}

/**
 * Una unidad de conmutación: caja de 0,30 × 0,22 × 0,36 m con manta térmica, marco, dos manijas, el agarre del
 * brazo arriba (con la marca de rumbo hacia +X), los cuatro bulones cautivos, el enchufe del lado +X y su rótulo.
 */
export function crearUCP(material, serie, falla) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const { ancho: w, alto: h, largo: l } = UCP;
  const grupo = new THREE.Group();
  grupo.name = `UCP_${serie}`;
  const a = new Armado();
  a.caja(w, h, l, COLOR.beta, [0, 0, 0], [0, 0, 0], TIPO.manta);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.caja(0.016, 0.016, l + 0.004, COLOR.aluminio, [x * w / 2, y * h / 2, 0], [0, 0, 0], TIPO.metal);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.caja(0.016, h + 0.004, 0.016, COLOR.aluminio, [x * w / 2, 0, z * l / 2], [0, 0, 0], TIPO.metal);
  // manijas en las caras ±Z (por donde la agarra el astronauta)
  for (const s of [-1, 1]) {
    a.tubo(V(-0.08, 0.03, s * (l / 2 + 0.002)), V(-0.08, 0.03, s * (l / 2 + 0.045)), 0.008, COLOR.amarillo, 6, TIPO.metal);
    a.tubo(V(0.08, 0.03, s * (l / 2 + 0.002)), V(0.08, 0.03, s * (l / 2 + 0.045)), 0.008, COLOR.amarillo, 6, TIPO.metal);
    a.tubo(V(-0.08, 0.03, s * (l / 2 + 0.045)), V(0.08, 0.03, s * (l / 2 + 0.045)), 0.008, COLOR.amarillo, 6, TIPO.metal);
  }
  // agarre del brazo: base, poste y disco con la marca de rumbo
  a.disco(0.05, 0.012, COLOR.gris, V(0, h / 2 + 0.006, 0), V(0, 1, 0), 14, TIPO.metal);
  a.tubo(V(0, h / 2 + 0.012, 0), V(0, h / 2 + 0.055, 0), 0.012, COLOR.acero, 8, TIPO.metal);
  a.disco(0.032, 0.006, COLOR.oscuro, V(0, h / 2 + 0.057, 0), V(0, 1, 0), 14, TIPO.metal);
  a.caja(0.05, 0.004, 0.008, COLOR.blanco, [0.024, h / 2 + 0.061, 0], [0, 0, 0], TIPO.metal);
  // enchufe en la cara +X
  a.disco(0.03, 0.02, COLOR.oscuro, V(w / 2 + 0.01, -0.01, 0.06), V(1, 0, 0), 12, TIPO.metal);
  a.caja(0.004, 0.06, 0.1, COLOR.aluminio, [w / 2 + 0.002, -0.01, 0.06], [0, 0, 0], TIPO.metal);
  const cuerpo = new THREE.Mesh(a.terminar(), material);
  grupo.add(cuerpo);
  // bulones cautivos (una malla) y etiquetas (otra malla, un lienzo)
  const bulones = new BulonesUCP(material);
  grupo.add(bulones.malla);
  grupo.add(etiquetas(serie, falla));
  // luz de estado: roja en la que falló, apagada en el repuesto (verde cuando funciona)
  const luz = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: falla ? 0xff3020 : 0x30363c }));
  luz.position.set(w / 2 - 0.03, h / 2 + 0.004, -l / 2 + 0.03);
  grupo.add(luz);
  return { grupo, bulones, luz };
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

/**
 * El mundo de la misión: las dos unidades, los lugares, el conector, el bloqueo del ala y lo que hacen el brazo y
 * las manos del astronauta con todo eso.
 */
export class MundoAla {
  /**
   * @param {object} o
   * @param {THREE.Object3D} o.grupo   Donde se cuelgan las piezas (el grupo del exterior).
   * @param {THREE.Material} o.material
   * @param {import('./flotantes.js').SistemaFlotantes} o.flotantes
   * @param {ReturnType<import('./brazo.js').crearMallaBrazo>} o.malla
   * @param {import('./brazo.js').ControlBrazo} o.control
   * @param {import('./exterior.js').SolarPanelController} o.paneles
   * @param {(tipo: string, datos?: object) => void} o.emitir
   */
  constructor({ grupo, material, flotantes, malla, control, paneles, emitir }) {
    this.grupo = grupo;
    this.flotantes = flotantes;
    this.malla = malla;
    this.control = control;
    this.paneles = paneles;
    this.emitir = emitir;
    this.unidades = {};
    for (const [clave, serie] of Object.entries(SERIES)) {
      const u = crearUCP(material, serie, clave === 'falla');
      u.grupo.userData.mision = true;
      grupo.add(u.grupo);
      const f = flotantes.agregar(u.grupo, 0.2, { tipo: 'ucp', fijo: true, datos: { serie, clave } });
      f.masa = UCP.masa;
      f.vacio = true;
      u.flotante = f;
      u.serie = serie;
      u.clave = clave;
      u.lugar = null;
      u.bulones2 = new SecuenciaBulones(true);
      this.unidades[clave] = u;
    }
    this.ocupado = { puesto: null, soporte: null, repuesto: null, retorno: null };
    this.enBrazo = null;
    this.conectado = true;
    this.alaBloqueada = false;
    this.verificada = false;
    /** Conector suelto del cable: se enchufa en la unidad del puesto. */
    const c = new Armado();
    c.tubo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 0, 0), 0.022, COLOR.oscuro, 10, TIPO.metal);
    c.tubo(new THREE.Vector3(0.05, 0, 0), new THREE.Vector3(0.08, 0, 0), 0.014, COLOR.gris, 8, TIPO.metal);
    c.caja(0.015, 0.05, 0.012, COLOR.amarillo, [0.03, 0, 0.022], [0, 0, 0], TIPO.metal);
    this.conector = new THREE.Mesh(c.terminar(), material);
    this.conector.name = 'Conector_UCP';
    this.conector.userData.mision = true;
    grupo.add(this.conector);
    this.luzAla = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3ecf6e }));
    this.luzAla.position.set(-0.08, 2.735, -6.488);
    this.luzAla.userData.mision = true;
    grupo.add(this.luzAla);
    this._agarreConector = new WeakMap();
    // torquímetro: cartel chico sobre el bulón que se está trabajando
    this._lectura = null;
    this.cartelTorque = new PanelVR({ ancho: 0.22, alto: 0.11, px: 440, nombre: 'Torquimetro', dibujar: (ctx) => this._dibujarTorque(ctx) });
    this.cartelTorque.interactivo = false;
    const mt = this.cartelTorque.malla.material;
    mt.depthTest = false; mt.depthWrite = false; mt.transparent = true;
    this.cartelTorque.malla.renderOrder = 990;
    this.cartelTorque.malla.visible = false;
    this.cartelTorque.malla.userData.mision = true;
    grupo.add(this.cartelTorque.malla);
    this.reiniciar();
  }

  /** Deja todo como al empezar la misión: la vieja en el puesto, el repuesto en la plataforma. */
  reiniciar() {
    this.soltarDelBrazo();
    for (const k of Object.keys(this.ocupado)) this.ocupado[k] = null;
    this.colocar(this.unidades.falla, 'puesto');
    this.colocar(this.unidades.repuesto, 'repuesto');
    this.unidades.falla.bulones2 = new SecuenciaBulones(true);
    this.unidades.repuesto.bulones2 = new SecuenciaBulones(false);
    this.unidades.repuesto.luz.material.color.set(0x30363c);
    this.conectado = true;
    this.verificada = false;
    this._enEntrega = false;
    this.bloquearAla(false, true);
    this._ubicarConector();
    this._bulonesVisibles();
  }

  /** Pone una unidad apoyada en un lugar (fija, alineada a sus guías). */
  colocar(u, lugar) {
    if (u.lugar && this.ocupado[u.lugar] === u) this.ocupado[u.lugar] = null;
    const f = u.flotante;
    if (f.mano) { f.mano.sostiene = null; f.mano = null; }
    f.posicion.copy(LUGARES[lugar].posicion);
    f.malla.quaternion.identity();
    f.casa.copy(f.posicion);
    f.velocidad.set(0, 0, 0);
    f.libre = false;
    f.fijo = true;
    f.bloqueado = false;
    u.lugar = lugar;
    this.ocupado[lugar] = u;
  }

  /** La unidad que está en un lugar (o null). */
  en(lugar) { return this.ocupado[lugar]; }

  /**
   * Traba o libera el ala. Trabar no es instantáneo: la junta la lleva primero a la posición de estacionamiento
   * (de canto a la viga, lejos del brazo) y recién ahí queda trabada. Mientras va, la luz está en ámbar.
   */
  bloquearAla(si, silencioso = false) {
    if (si) {
      if (this.alaBloqueada || this.paneles.estacionando) return;
      this.luzAla.material.color.set(0xffb020);
      const llegar = () => {
        this.alaBloqueada = true;
        this.luzAla.material.color.set(0xff3a20);
        if (!silencioso) this.emitir('ala_bloqueada', { conectado: this.conectado, instalada: this.instalada });
      };
      if (silencioso) { this.paneles.estacionar(); this.paneles.angulo = this.paneles.destinoEstacion; this.paneles.actualizar(0); llegar(); }
      else { this.paneles.estacionar(llegar); if (!silencioso) this.emitir('ala_estacionando', {}); }
      return;
    }
    const estaba = this.alaBloqueada || this.paneles.estacionando;
    this.alaBloqueada = false;
    this.paneles.liberar();
    this.luzAla.material.color.set(0x3ecf6e);
    if (!silencioso && estaba) this.emitir('ala_desbloqueada', { conectado: this.conectado, instalada: this.instalada });
  }

  /** ¿La junta está llevando el ala a estacionar? */
  get estacionando() { return this.paneles.estacionando; }

  /** ¿Está el repuesto instalado, ajustado, enchufado y verificado? */
  get instalada() {
    const u = this.en('puesto');
    return !!u && u.clave === 'repuesto' && u.bulones2.todosAjustados && this.conectado && this.verificada;
  }

  /** Potencia del ala (kW): cero bloqueada o sin una unidad que funcione. */
  get potencia() {
    if (this.alaBloqueada) return 0;
    return this.instalada ? 11.6 : 0;                 // kW: valor de juego (estimación de un ala chica), no de un equipo real
  }

  // -------------------------------------------------------------------------------------------- brazo

  /** Punto del agarre (arriba) de una unidad, en el mundo. */
  agarreDe(u, out = new THREE.Vector3()) {
    u.flotante.malla.updateWorldMatrix(true, false);
    return out.set(0, ALTO_AGARRE, 0).applyMatrix4(u.flotante.malla.matrixWorld);
  }

  /** Rumbo (giro en Y) de una unidad. */
  rumboDe(u) {
    _v.set(1, 0, 0).applyQuaternion(u.flotante.malla.getWorldQuaternion(_q));
    return Math.atan2(-_v.z, _v.x);
  }

  /** La unidad más cercana a la punta del brazo y cuánto le falta (para el panel). */
  alineacion() {
    const punta = this.control.pose.punta;
    let mejor = null;
    for (const u of Object.values(this.unidades)) {
      if (u === this.enBrazo || u.flotante.mano) continue;
      const g = this.agarreDe(u);
      const d = g.distanceTo(punta);
      if (!mejor || d < mejor.distancia) {
        const dif = Math.abs(((this.control.pose.rumbo - this.rumboDe(u)) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
        mejor = { u, distancia: d, delta: g.clone().sub(punta), giro: dif };
      }
    }
    return mejor;
  }

  /** Capturar con el brazo la unidad que tiene debajo. Devuelve '' o por qué no. */
  capturar() {
    if (this.enBrazo) return 'El brazo ya lleva una unidad';
    if (!this.control.quieto) return 'Esperá a que el brazo esté quieto';
    const a = this.alineacion();
    if (!a || a.distancia > 0.25) return 'No hay ninguna unidad debajo del efector';
    if (a.distancia > TOLERANCIA_BRAZO.distancia) return `Desalineado ${(a.distancia * 100).toFixed(1)} cm (máximo ${(TOLERANCIA_BRAZO.distancia * 100).toFixed(1)} cm)`;
    if (a.giro > TOLERANCIA_BRAZO.giro) return `Giro desalineado ${THREE.MathUtils.radToDeg(a.giro).toFixed(0)}° (máximo ${THREE.MathUtils.radToDeg(TOLERANCIA_BRAZO.giro).toFixed(0)}°)`;
    const u = a.u;
    if (u.lugar === 'puesto' && !u.bulones2.todosFlojos) return 'La unidad está abulonada al puesto';
    if (u.lugar && this.ocupado[u.lugar] === u) this.ocupado[u.lugar] = null;
    const lugar = u.lugar;
    u.lugar = null;
    this.enBrazo = u;
    u.flotante.bloqueado = false;                       // el astronauta la puede tomar del brazo
    u.flotante.fijo = true;
    this.control.carga = UCP.masa;
    this._seguirBrazo();                                // queda centrada bajo el efector, alineada a su marca
    this.emitir('captura', { serie: u.serie, clave: u.clave, desde: lugar });
    return '';
  }

  /** Soltar la unidad que lleva el brazo: solo sobre un lugar libre, con la unidad apoyada en sus guías. */
  soltar() {
    const u = this.enBrazo;
    if (!u) return 'El brazo no lleva nada';
    if (!this.control.quieto) return 'Esperá a que el brazo esté quieto';
    const centro = u.flotante.malla.getWorldPosition(new THREE.Vector3());
    let lugar = null;
    for (const [k, l] of Object.entries(LUGARES)) if (centro.distanceTo(l.posicion) < TOLERANCIA_BRAZO.apoyo && !this.ocupado[k]) lugar = k;
    if (!lugar) {
      const cerca = Object.entries(LUGARES).map(([k, l]) => [k, centro.distanceTo(l.posicion)]).sort((x, y) => x[1] - y[1])[0];
      if (cerca[1] < 0.3) return `Bajala sobre las guías: faltan ${(cerca[1] * 100).toFixed(1)} cm`;
      return 'No se suelta una unidad en el vacío: solo apoyada en un lugar con guías, o cuando el astronauta la tomó';
    }
    const giro = Math.abs(((this.rumboDe(u)) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
    if (giro > TOLERANCIA_BRAZO.giro) return `Girala hasta alinearla con las guías (${THREE.MathUtils.radToDeg(giro).toFixed(0)}°)`;
    this.soltarDelBrazo();
    this.colocar(u, lugar);
    this.emitir('apoyada', { serie: u.serie, clave: u.clave, lugar, por: 'brazo' });
    return '';
  }

  /** Desengancha del brazo lo que lleve (sin colocarlo en ningún lado). */
  soltarDelBrazo() {
    const u = this.enBrazo;
    if (!u) return null;
    this.enBrazo = null;
    this.control.carga = 0;
    return u;
  }

  // -------------------------------------------------------------------------------------------- astronauta

  /** El astronauta tomó una unidad (js/flotantes.js → alTomar). */
  tomada(f) {
    const u = Object.values(this.unidades).find((x) => x.flotante === f);
    if (!u) return;
    if (this.enBrazo === u) {
      // el brazo la suelta cuando el astronauta la tiene firme (en la ISS lo pide por radio)
      this.soltarDelBrazo();
      this.emitir('tomada_del_brazo', { serie: u.serie, clave: u.clave });
      return;
    }
    if (u.lugar === 'puesto' && (!u.bulones2.todosFlojos || this.conectado)) {
      // abulonada o enchufada: no sale; vuelve a su lugar y se avisa por qué
      this.colocar(u, 'puesto');
      this.emitir('trabada', { serie: u.serie, motivo: !u.bulones2.todosFlojos ? 'bulones' : 'conector' });
      return;
    }
    if (u.lugar && this.ocupado[u.lugar] === u) this.ocupado[u.lugar] = null;
    const desde = u.lugar;
    u.lugar = null;
    this.emitir('tomada', { serie: u.serie, clave: u.clave, desde });
  }

  /** El astronauta soltó una unidad: si está sobre un lugar libre y bien orientada, queda apoyada. */
  soltada(f) {
    const u = Object.values(this.unidades).find((x) => x.flotante === f);
    if (!u) return;
    let mejor = null;
    for (const [k, l] of Object.entries(LUGARES)) {
      if (this.ocupado[k]) continue;
      const d = f.posicion.distanceTo(l.posicion);
      if (d < 0.14 && (!mejor || d < mejor.d)) mejor = { k, d };
    }
    if (mejor) {
      // ¿orientada? el lado largo tiene que ir a lo largo de la viga (Z) y con la tapa hacia arriba
      _v.set(0, 1, 0).applyQuaternion(f.malla.quaternion);
      const arriba = _v.y;
      _v.set(0, 0, 1).applyQuaternion(f.malla.quaternion);
      const largo = Math.abs(_v.z);
      if (arriba > 0.85 && largo > 0.85) {
        this.colocar(u, mejor.k);
        // si quedó girada 180°, se acomoda igual (es simétrica para las guías)
        this.emitir('apoyada', { serie: u.serie, clave: u.clave, lugar: mejor.k, por: 'astronauta' });
        return;
      }
      this.emitir('mal_orientada', { serie: u.serie, lugar: mejor.k });
    }
    this.emitir('suelta', { serie: u.serie });
  }

  // -------------------------------------------------------------------------------------------- herramientas

  /** Bulón (de la unidad del puesto) más cercano a un punto, con su posición en el mundo. */
  bulonCercano(p, alcance = 0.05) {
    const u = this.en('puesto');
    if (!u) return null;
    u.flotante.malla.updateWorldMatrix(true, false);
    let mejor = null;
    BULONES.forEach((b, i) => {
      const w = b.clone().applyMatrix4(u.flotante.malla.matrixWorld);
      const d = w.distanceTo(p);
      if (d < alcance && (!mejor || d < mejor.d)) mejor = { i, d, posicion: w, u };
    });
    return mejor;
  }

  /**
   * Trabajo con la llave sobre los bulones de la unidad del puesto. La unidad vieja se afloja; el repuesto se
   * ajusta en cruz con torque. Devuelve el torque y el bulón que se está trabajando (para el cartel).
   */
  usarLlave(dt, punta, apretando) {
    const b = this.bulonCercano(punta);
    if (!b) { this._soltarLlave(dt); return null; }
    const u = b.u, s = u.bulones2;
    if (u.clave === 'falla') {
      if (!apretando) return { ...b, torque: s.torque[b.i], estado: s.estado[b.i] };
      if (!this.alaBloqueada) { this.emitir('riesgo', { motivo: 'ala_sin_bloquear' }); return { ...b, torque: s.torque[b.i], estado: s.estado[b.i] }; }
      if (s.aflojar(b.i, dt) === 'flojo') {
        this.emitir('bulon_flojo', { serie: u.serie, bulon: b.i, flojos: s.estado.filter((e) => e === 'flojo').length });
        this._bulonesVisibles();
      }
    } else {
      const ev = s.ajustar(b.i, dt, apretando);
      this._trabajando = { u, i: b.i };
      if (ev === 'orden') this.emitir('bulon_orden', { bulon: b.i, siguiente: s.siguiente });
      if (ev === 'sobretorque') this.emitir('sobretorque', { bulon: b.i, torque: s.torque[b.i] });
      if (ev === 'ajustado') this.emitir('bulon_ajustado', { serie: u.serie, bulon: b.i, torque: s.torque[b.i], ajustados: s.estado.filter((e) => e === 'ajustado' || e === 'sobretorque').length });
      if (ev === 'corto') this.emitir('bulon_corto', { bulon: b.i, torque: s.torque[b.i] });
      this._bulonesVisibles();
    }
    return { ...b, torque: s.torque[b.i], estado: s.estado[b.i] };
  }

  /** Si se alejó la llave con el gatillo apretado sobre un bulón a medio ajustar, se evalúa como si se soltara. */
  _soltarLlave(dt) {
    if (!this._trabajando) return;
    const { u, i } = this._trabajando;
    this._trabajando = null;
    const ev = u.bulones2.ajustar(i, dt, false);
    if (ev === 'ajustado') this.emitir('bulon_ajustado', { serie: u.serie, bulon: i, torque: u.bulones2.torque[i], ajustados: u.bulones2.estado.filter((e) => e === 'ajustado' || e === 'sobretorque').length });
    if (ev === 'corto') this.emitir('bulon_corto', { bulon: i, torque: u.bulones2.torque[i] });
  }

  /** Muestra el torquímetro sobre el bulón (lo llama el juego mientras la llave está sobre uno). */
  mostrarTorque(lectura, camara) {
    const c = this.cartelTorque;
    const antes = this._lectura;
    this._lectura = lectura;
    c.malla.visible = true;
    const cab = camara.getWorldPosition(new THREE.Vector3());
    const d = cab.clone().sub(lectura.posicion).normalize();
    c.malla.position.copy(lectura.posicion).addScaledVector(d, 0.12).add(new THREE.Vector3(0, 0.09, 0));
    c.malla.lookAt(cab);
    if (!antes || Math.abs(antes.torque - lectura.torque) > 0.2 || antes.i !== lectura.i || antes.estado !== lectura.estado) c.redibujar();
  }

  ocultarTorque() {
    this.cartelTorque.malla.visible = false;
    this._lectura = null;
  }

  _dibujarTorque(ctx) {
    const L = this._lectura;
    const W = 440, H = 220;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(10, 16, 26, 0.92)';
    ctx.fillRect(0, 0, W, H);
    if (!L) return;
    const s = L.u.bulones2;
    const orden = ORDEN_CRUZ.indexOf(L.i) + 1;
    ctx.fillStyle = COLORES.blanco;
    ctx.font = 'bold 30px sans-serif';
    const aflojando = L.u.clave === 'falla';
    ctx.fillText(aflojando ? `Bulón ${orden} · aflojar` : `Bulón ${orden} · siguiente: ${s.siguiente >= 0 ? ORDEN_CRUZ.indexOf(s.siguiente) + 1 : '—'}`, 18, 42);
    // barra de torque: ventana verde entre el mínimo y el máximo
    const x0 = 18, x1 = W - 18, y0 = 70, alto = 50, max = 34;
    const X = (t) => x0 + (x1 - x0) * Math.min(1, t / max);
    ctx.fillStyle = '#2a3140'; ctx.fillRect(x0, y0, x1 - x0, alto);
    ctx.fillStyle = 'rgba(62, 207, 110, 0.45)'; ctx.fillRect(X(TORQUE.minimo), y0, X(TORQUE.maximo) - X(TORQUE.minimo), alto);
    ctx.fillStyle = L.estado === 'sobretorque' ? COLORES.rojo : L.torque >= TORQUE.minimo ? COLORES.verde : COLORES.amarillo;
    ctx.fillRect(x0, y0 + 10, X(L.torque) - x0, alto - 20);
    ctx.fillStyle = COLORES.blanco;
    ctx.font = 'bold 36px monospace';
    ctx.fillText(`${L.torque.toFixed(1)} N·m`, 18, 170);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = COLORES.gris;
    ctx.fillText(aflojando ? 'gatillo hasta que suba' : `soltá entre ${TORQUE.minimo} y ${TORQUE.maximo}`, 200, 168);
    const estado = { ajustado: '✔ ajustado', sobretorque: '✖ sobretorque', flojo: 'flojo', parcial: '' }[L.estado] || '';
    ctx.fillStyle = L.estado === 'sobretorque' ? COLORES.rojo : COLORES.verde;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(estado, 18, 205);
  }

  /** Bulones flojos: suben 1,5 cm (son cautivos: no se pierden). */
  _bulonesVisibles() {
    for (const u of Object.values(this.unidades)) {
      const S = u.bulones2;
      u.bulones.ubicar(
        S.estado.map((e, i) => (e === 'flojo' ? 0.015 : e === 'parcial' ? 0.007 * (1 - S.torque[i] / TORQUE.maximo) : 0)),
        S.torque.map((t) => t * 0.25),
      );
    }
  }

  /** Posición del enchufe de la placa del puesto (lado +X). */
  get puntoEnchufe() {
    return new THREE.Vector3(SITIO_ALA.puesto.x + UCP.ancho / 2 + 0.02, SITIO_ALA.puesto.y - 0.01, SITIO_ALA.puesto.z + 0.06);
  }

  /**
   * Conector: con la mano vacía cerca, el grip cerrado 0,7 s lo desenchufa (o lo enchufa si está suelto y hay una
   * unidad en el puesto). Devuelve el avance (0 a 1) de la mano que lo está trabajando, para mostrarlo.
   */
  usarConector(dt, manos) {
    let avance = 0;
    const enchufe = this.puntoEnchufe;
    for (const m of manos) {
      if (m.sostiene || !m.posicion) continue;
      const cerca = m.posicion.distanceTo(this.conector.position) < 0.09 || m.posicion.distanceTo(enchufe) < 0.08;
      let t = this._agarreConector.get(m) || 0;
      t = cerca && m.cerrada ? t + dt : 0;
      this._agarreConector.set(m, t);
      avance = Math.max(avance, Math.min(1, t / 0.7));
      if (t >= 0.7) {
        this._agarreConector.set(m, -10);               // no repite hasta abrir la mano
        const u = this.en('puesto');
        if (this.conectado) {
          if (!this.alaBloqueada) { this.emitir('riesgo', { motivo: 'ala_sin_bloquear' }); continue; }
          this.conectado = false;
          this.emitir('desconectado', { serie: u ? u.serie : '' });
        } else if (u) {
          if (u.clave === 'repuesto' && !u.bulones2.todosAjustados) { this.emitir('conector_antes', {}); continue; }
          this.conectado = true;
          this.emitir('conectado', { serie: u.serie });
        }
        this._ubicarConector();
      }
    }
    return avance;
  }

  _ubicarConector() {
    const e = this.puntoEnchufe;
    if (this.conectado && this.en('puesto')) this.conector.position.copy(e);
    else this.conector.position.set(e.x + 0.07, e.y + 0.05, e.z + 0.12);   // cuelga de su cable, a un costado
    this.conector.rotation.set(0, 0, 0);
  }

  /** Verificación con el inspector: lo llama la inspección del punto «ucp_prueba». */
  verificar() {
    const u = this.en('puesto');
    if (!u || u.clave !== 'repuesto' || !u.bulones2.todosAjustados || !this.conectado) {
      this.emitir('verificacion_fallida', { motivo: !u || u.clave !== 'repuesto' ? 'sin_repuesto' : !u.bulones2.todosAjustados ? 'bulones' : 'conector' });
      return false;
    }
    this.verificada = true;
    u.luz.material.color.set(0x3ecf6e);
    this.emitir('verificada', { serie: u.serie, tension: 160, corriente: 0 });   // 160 V: valor de juego
    return true;
  }

  /**
   * La unidad que lleva el brazo sigue al efector. Queda en el grupo del exterior (no se cuelga del brazo) para
   * que su posición siga siendo del mundo, que es lo que usan las manos y las colisiones.
   */
  _seguirBrazo() {
    const u = this.enBrazo;
    if (!u) return;
    const e = this.malla.enganche;
    e.updateWorldMatrix(true, false);
    _m.makeTranslation(0, -ALTO_AGARRE, 0).premultiply(e.matrixWorld);
    _m.decompose(u.flotante.posicion, u.flotante.malla.quaternion, _v);
    u.flotante.casa.copy(u.flotante.posicion);
  }

  /** Cada cuadro: una unidad suelta en el vacío no se frena (no hay aire); su cordón de seguridad la retiene. */
  actualizar(dt) {
    this._seguirBrazo();
    // el repuesto llegó al punto de entrega (con el brazo quieto)
    const r = this.unidades.repuesto;
    if (this.enBrazo === r && this.control.quieto && r.flotante.posicion.distanceTo(SITIO_ALA.entrega) < 0.3) {
      if (!this._enEntrega) { this._enEntrega = true; this.emitir('en_entrega', { serie: r.serie }); }
    } else if (this.enBrazo !== r) this._enEntrega = false;
    for (const u of Object.values(this.unidades)) {
      const f = u.flotante;
      if (f.mano || f.fijo || this.enBrazo === u) { u._avisoCordon = false; continue; }
      const d = f.posicion.distanceTo(SITIO_ALA.soporte);
      if (d > 1.2) {
        // el cordón la frena y la trae de vuelta, como cuando un objeto queda colgando de su amarre
        _v.subVectors(SITIO_ALA.soporte, f.posicion).normalize();
        const hacia = f.velocidad.dot(_v);
        if (hacia < 0.05) f.velocidad.addScaledVector(_v, (0.05 - hacia) * Math.min(1, dt * 3));
        if (!u._avisoCordon) { u._avisoCordon = true; this.emitir('cordon', { serie: u.serie }); }
      }
    }
  }
}
