// Brazo robótico BR-1, sobre la viga dorsal (como el Canadarm2 de la ISS, en chico: 2,4 m de alcance).
//
// Cinco articulaciones: giro de la base (q0), hombro (q1), codo (q2), muñeca (q3) y rotación del efector (q4).
// El operador no mueve articulaciones sueltas: mueve la punta (el efector) en el espacio y el brazo calcula sus
// ángulos (cinemática inversa). El efector siempre mira hacia abajo, que es como se toman las unidades: su
// agarre está arriba.
//
// Física: cada articulación tiene velocidad y aceleración máximas. La aceleración baja con la carga (una unidad
// de 46 kg pesa nada en órbita, pero su masa sí: cuesta arrancarla y frenarla), así que el brazo cargado se
// siente más lento y sigue un poco cuando se suelta el control. Antes de cada movimiento se revisa que ningún
// tramo del brazo se acerque a la estación: si lo haría, el brazo se frena (zona de exclusión).
//
// La parte de cuentas no usa la escena: se prueba fuera del navegador (src/artigas1/brazo.test.js).
import * as THREE from 'three';
import { Armado, COLOR, TIPO } from './exterior.js';

export const MEDIDAS_BRAZO = Object.freeze({ hombro: 0.28, L1: 1.05, L2: 1.05, muneca: 0.30, efector: 0.07 });
/** Límites de cada articulación (radianes). */
export const LIMITES_BRAZO = Object.freeze([[-4.7, 4.7], [-0.3, 2.9], [-2.95, -0.05], [-3.6, 1.4], [-6.6, 6.6]]);
/** Velocidades del control: gruesa y fina (punta en m/s, giro en rad/s, articulaciones en rad/s). */
export const VELOCIDADES_BRAZO = Object.freeze({
  grueso: { punta: 0.14, giro: THREE.MathUtils.degToRad(22), articulacion: THREE.MathUtils.degToRad(26) },
  fino: { punta: 0.035, giro: THREE.MathUtils.degToRad(6), articulacion: THREE.MathUtils.degToRad(9) },
  aceleracion: THREE.MathUtils.degToRad(40),     // rad/s² sin carga
  masaReferencia: 40,                             // kg: con esta carga, la aceleración baja a la mitad
});

const ARRIBA = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Lleva un ángulo a la vuelta más cercana a `cerca`. */
export function cercaDe(a, cerca) {
  return a + Math.round((cerca - a) / (Math.PI * 2)) * Math.PI * 2;
}

export class CinematicaBrazo {
  /** @param {THREE.Vector3} base @param {typeof MEDIDAS_BRAZO} [m] */
  constructor(base, m = MEDIDAS_BRAZO) {
    this.base = base.clone();
    this.m = m;
    this.hombro = base.clone().addScaledVector(ARRIBA, m.hombro);
    this.largoHerramienta = m.muneca + m.efector;
  }

  /**
   * Cinemática directa: dónde queda cada articulación con los ángulos q.
   * @returns {{hombro: THREE.Vector3, codo: THREE.Vector3, muneca: THREE.Vector3, punta: THREE.Vector3, rumbo: number}}
   */
  directa(q, out = { hombro: new THREE.Vector3(), codo: new THREE.Vector3(), muneca: new THREE.Vector3(), punta: new THREE.Vector3(), rumbo: 0 }) {
    const { L1, L2 } = this.m;
    _f.set(Math.sin(q[0]), 0, Math.cos(q[0]));
    const a2 = q[1] + q[2], a3 = a2 + q[3];
    out.hombro.copy(this.hombro);
    out.codo.copy(this.hombro).addScaledVector(_f, L1 * Math.cos(q[1])).addScaledVector(ARRIBA, L1 * Math.sin(q[1]));
    out.muneca.copy(out.codo).addScaledVector(_f, L2 * Math.cos(a2)).addScaledVector(ARRIBA, L2 * Math.sin(a2));
    out.punta.copy(out.muneca).addScaledVector(_f, this.largoHerramienta * Math.cos(a3)).addScaledVector(ARRIBA, this.largoHerramienta * Math.sin(a3));
    out.rumbo = q[0] - q[4];                      // hacia dónde mira el efector (como el giro en Y de una unidad)
    return out;
  }

  /**
   * Cinemática inversa con el efector mirando hacia abajo.
   * @param {THREE.Vector3} punta  Dónde tiene que quedar la punta del efector.
   * @param {number} rumbo  Giro en Y que tiene que tener el efector.
   * @param {number[]} [previo]  Ángulos actuales: se elige la solución más cercana.
   * @returns {{q: number[], ok: boolean, motivo: string}}
   */
  inversa(punta, rumbo, previo = [0, 1, -2, -0.6, 0]) {
    const { L1, L2 } = this.m;
    _w.copy(punta).addScaledVector(ARRIBA, this.largoHerramienta);   // la muñeca, encima de la punta
    const dx = _w.x - this.hombro.x, dz = _w.z - this.hombro.z, h = _w.y - this.hombro.y;
    const r = Math.hypot(dx, dz);
    let q0 = r < 0.04 ? previo[0] : cercaDe(Math.atan2(dx, dz), previo[0]);
    // si la vuelta más corta pasa el tope de la base, se da la vuelta por el otro lado
    if (q0 > LIMITES_BRAZO[0][1]) q0 -= 2 * Math.PI;
    else if (q0 < LIMITES_BRAZO[0][0]) q0 += 2 * Math.PI;
    const D = Math.hypot(r, h);
    if (D > L1 + L2 - 0.002) return { q: previo.slice(), ok: false, motivo: 'fuera de alcance' };
    if (D < Math.abs(L1 - L2) + 0.05) return { q: previo.slice(), ok: false, motivo: 'demasiado cerca de la base' };
    const c2 = THREE.MathUtils.clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
    const q2 = -Math.acos(c2);                                       // codo arriba
    const q1 = Math.atan2(h, r) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
    const q3 = -Math.PI / 2 - (q1 + q2);
    const q4 = cercaDe(q0 - rumbo, previo[4]);
    const q = [q0, q1, q2, q3, q4];
    for (let i = 0; i < 5; i++) {
      const [a, b] = LIMITES_BRAZO[i];
      if (q[i] < a || q[i] > b) return { q: previo.slice(), ok: false, motivo: `límite de la articulación ${['de la base', 'del hombro', 'del codo', 'de la muñeca', 'del efector'][i]}` };
    }
    return { q, ok: true, motivo: '' };
  }
}

/**
 * Control del brazo: la punta sigue lo que pide el operador y las articulaciones la siguen con sus límites de
 * velocidad y aceleración.
 */
export class ControlBrazo {
  /**
   * @param {CinematicaBrazo} cin
   * @param {{choque?: (puntos: THREE.Vector3[]) => string, pisoY?: number}} [o]
   *   choque: devuelve el nombre de lo que tocaría el brazo en esos puntos, o ''.
   */
  constructor(cin, { choque = null, pisoY = -Infinity } = {}) {
    this.cin = cin;
    this.choque = choque;
    this.pisoY = pisoY;
    this.q = [0, 1.666, -2.442, -0.795, 0];        // plegado sobre la viga (con la base del sitio, punta en 0; 2,62; -3,9)
    this.v = [0, 0, 0, 0, 0];
    this.qMeta = this.q.slice();
    this.fino = false;
    /** Masa de lo que lleva el efector (kg). */
    this.carga = 0;
    /** Por qué se frenó (zona de exclusión, alcance…): '' si nada lo frena. */
    this.bloqueo = '';
    this.choques = 0;
    this.pose = cin.directa(this.q);
    this.objetivo = this.pose.punta.clone();
    this.rumbo = this.pose.rumbo;
    this._puntos = Array.from({ length: 24 }, () => new THREE.Vector3());
    this._pose = { hombro: new THREE.Vector3(), codo: new THREE.Vector3(), muneca: new THREE.Vector3(), punta: new THREE.Vector3(), rumbo: 0 };
  }

  /** Lleva el brazo a una pose sin animar (al armar la escena o en pruebas). */
  fijar(q) {
    this.q = q.slice();
    this.qMeta = q.slice();
    this.v.fill(0);
    this.pose = this.cin.directa(this.q);
    this.objetivo.copy(this.pose.punta);
    this.rumbo = this.pose.rumbo;
  }

  /** ¿Está quieto? (velocidades de las articulaciones casi cero) */
  get quieto() { return this.v.every((x) => Math.abs(x) < 1e-3); }

  /** Pide que la punta vaya a un lugar (con el efector mirando abajo y ese rumbo). */
  irA(punta, rumbo) {
    const r = this.cin.inversa(punta, rumbo, this.qMeta);
    if (!r.ok) return r.motivo;
    this.objetivo.copy(punta);
    this.rumbo = rumbo;
    this.qMeta = r.q;
    return '';
  }

  /**
   * Un cuadro de control.
   * @param {number} dt
   * @param {{x?: number, y?: number, z?: number, giro?: number}} [entrada]  De -1 a 1: X e Y y Z del mundo, giro.
   */
  actualizar(dt, entrada = null) {
    const vel = this.fino ? VELOCIDADES_BRAZO.fino : VELOCIDADES_BRAZO.grueso;
    if (entrada && (entrada.x || entrada.y || entrada.z || entrada.giro)) {
      const nuevo = this.objetivo.clone();
      nuevo.x += (entrada.x || 0) * vel.punta * dt;
      nuevo.y += (entrada.y || 0) * vel.punta * dt;
      nuevo.z += (entrada.z || 0) * vel.punta * dt;
      nuevo.y = Math.max(nuevo.y, this.pisoY);
      const rumbo = this.rumbo + (entrada.giro || 0) * vel.giro * dt;
      const motivo = this.irA(nuevo, rumbo);
      if (motivo) this.bloqueo = motivo;
    }
    // servo de cada articulación: velocidad proporcional al error, con tope de velocidad y de aceleración
    const acel = VELOCIDADES_BRAZO.aceleracion / (1 + this.carga / VELOCIDADES_BRAZO.masaReferencia);
    const nueva = this.q.slice();
    for (let i = 0; i < 5; i++) {
      const deseada = THREE.MathUtils.clamp((this.qMeta[i] - this.q[i]) * 2.6, -vel.articulacion, vel.articulacion);
      const dv = THREE.MathUtils.clamp(deseada - this.v[i], -acel * dt, acel * dt);
      this.v[i] += dv;
      nueva[i] = this.q[i] + this.v[i] * dt;
    }
    // zona de exclusión: antes de moverse, ¿algún tramo quedaría pegado a la estación?
    // quieto no hace falta preguntar (ahorra ~20 consultas de colisión por cuadro)
    let mueve = false;
    for (let i = 0; i < 5; i++) if (Math.abs(nueva[i] - this.q[i]) > 1e-7) { mueve = true; break; }
    const tocaria = this.choque && mueve ? this.choque(this._muestras(nueva)) : '';
    if (tocaria) {
      this.v.fill(0);
      this.qMeta = this.q.slice();
      this.pose = this.cin.directa(this.q);
      this.objetivo.copy(this.pose.punta);
      this.rumbo = this.pose.rumbo;
      if (this.bloqueo !== `zona de exclusión: ${tocaria}`) this.choques++;
      this.bloqueo = `zona de exclusión: ${tocaria}`;
      return false;
    }
    this.q = nueva;
    this.pose = this.cin.directa(this.q, this._pose);
    if (this.bloqueo.startsWith('zona') && entrada && (entrada.x || entrada.y || entrada.z)) this.bloqueo = '';
    if (!this.bloqueo.startsWith('zona') && this.quieto) this.bloqueo = '';
    return true;
  }

  /** Puntos a lo largo de los dos tramos y la muñeca (sin la base, que está apoyada en la viga). */
  _muestras(q) {
    const p = this.cin.directa(q, { hombro: new THREE.Vector3(), codo: new THREE.Vector3(), muneca: new THREE.Vector3(), punta: new THREE.Vector3(), rumbo: 0 });
    let k = 0;
    const tramo = (a, b, n, desde = 0) => {
      for (let i = 0; i < n; i++) {
        const t = desde + (1 - desde) * (i + 0.5) / n;
        this._puntos[k++].lerpVectors(a, b, t);
      }
    };
    tramo(p.hombro, p.codo, 8, 0.2);
    tramo(p.codo, p.muneca, 9);
    tramo(p.muneca, p.punta, 3, 0.0);
    return this._puntos.slice(0, k);
  }
}

// ------------------------------------------------------------------------------------------------ malla

/**
 * Malla del brazo con la misma jerarquía que la cinemática: base (q0) → hombro (q1) → codo (q2) → muñeca (q3) →
 * efector (q4). Lo que lleva el efector se cuelga de `efector` (con `colgar`).
 * @param {THREE.Material} material  El del exterior (recibe sol y sombra).
 * @param {THREE.Vector3} base
 */
export function crearMallaBrazo(material, base, m = MEDIDAS_BRAZO) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const raiz = new THREE.Group();
  raiz.name = 'Brazo_BR1';
  raiz.position.copy(base);
  const malla = (a) => { const o = new THREE.Mesh(a.terminar(), material); o.frustumCulled = false; return o; };
  // Todas las piezas son cilindros cerrados (con tapas): antes eran tubos abiertos y por las articulaciones se veía
  // el interior hueco. Cada articulación es una carcasa con tapas, bridas y el tramo entra en ella con un cono.
  // base giratoria (q0): pie fijo, torreta y aro de la junta
  const ab = new Armado();
  ab.cilindro(V(0, -0.01, 0), V(0, 0.05, 0), 0.15, COLOR.gris, 20, TIPO.metal);                      // brida de la base
  ab.cilindro(V(0, 0.05, 0), V(0, m.hombro - 0.1, 0), 0.115, COLOR.blanco, 20, TIPO.metal, 0.1);     // torreta (un poco cónica)
  ab.sumar(new THREE.TorusGeometry(0.118, 0.012, 6, 24).rotateX(Math.PI / 2), COLOR.gris, TIPO.metal, new THREE.Matrix4().makeTranslation(0, 0.07, 0));
  ab.cilindro(V(0, m.hombro - 0.1, 0), V(0, m.hombro - 0.07, 0), 0.105, COLOR.oscuro, 20, TIPO.metal);  // junta de giro
  ab.caja(0.06, 0.05, 0.03, COLOR.oscuro, [0.0, 0.14, 0.115], [0, 0, 0], TIPO.metal);               // conector de la base
  for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; ab.cilindro(V(Math.cos(t) * 0.13, 0.05, Math.sin(t) * 0.13), V(Math.cos(t) * 0.13, 0.062, Math.sin(t) * 0.13), 0.009, COLOR.acero, 6, TIPO.metal); }
  raiz.add(malla(ab));
  // hombro (q1): carcasa transversal y primer tramo, hacia +Z local
  const hombro = new THREE.Group();
  hombro.position.set(0, m.hombro, 0);
  const a1 = new Armado();
  a1.cilindro(V(-0.105, 0, 0), V(0.105, 0, 0), 0.088, COLOR.gris, 20, TIPO.metal);
  for (const x of [-1, 1]) {
    a1.cilindro(V(x * 0.105, 0, 0), V(x * 0.125, 0, 0), 0.094, COLOR.oscuro, 20, TIPO.metal);        // tapa con brida
    a1.cilindro(V(x * 0.125, 0, 0), V(x * 0.135, 0, 0), 0.05, COLOR.acero, 14, TIPO.metal);         // cubo del motor
  }
  a1.cilindro(V(0, 0, 0.05), V(0, 0, 0.16), 0.075, COLOR.gris, 16, TIPO.metal, 0.058);               // cono de entrada
  a1.cilindro(V(0, 0, 0.16), V(0, 0, m.L1 - 0.16), 0.058, COLOR.blanco, 16, TIPO.metal);
  a1.cilindro(V(0, 0, m.L1 - 0.16), V(0, 0, m.L1 - 0.05), 0.058, COLOR.gris, 16, TIPO.metal, 0.07);
  for (const z of [0.16, m.L1 / 2, m.L1 - 0.16]) a1.cilindro(V(0, 0, z - 0.008), V(0, 0, z + 0.008), 0.062, COLOR.gris, 16, TIPO.metal);   // bridas
  a1.caja(0.006, 0.05, 0.42, COLOR.amarillo, [0.059, 0, m.L1 / 2], [0, 0, 0], TIPO.metal);            // franja de identificación
  a1.cilindro(V(0.05, 0.045, 0.18), V(0.05, 0.045, m.L1 - 0.18), 0.008, COLOR.oscuro, 6, TIPO.metal);  // cableado
  hombro.add(malla(a1));
  raiz.add(hombro);
  // codo (q2) y segundo tramo
  const codo = new THREE.Group();
  codo.position.set(0, 0, m.L1);
  const a2 = new Armado();
  a2.cilindro(V(-0.095, 0, 0), V(0.095, 0, 0), 0.078, COLOR.gris, 20, TIPO.metal);
  for (const x of [-1, 1]) {
    a2.cilindro(V(x * 0.095, 0, 0), V(x * 0.113, 0, 0), 0.084, COLOR.oscuro, 20, TIPO.metal);
    a2.cilindro(V(x * 0.113, 0, 0), V(x * 0.122, 0, 0), 0.045, COLOR.acero, 14, TIPO.metal);
  }
  a2.cilindro(V(0, 0, 0.05), V(0, 0, 0.15), 0.068, COLOR.gris, 16, TIPO.metal, 0.053);
  a2.cilindro(V(0, 0, 0.15), V(0, 0, m.L2 - 0.12), 0.053, COLOR.blanco, 16, TIPO.metal);
  a2.cilindro(V(0, 0, m.L2 - 0.12), V(0, 0, m.L2 - 0.04), 0.053, COLOR.gris, 16, TIPO.metal, 0.062);
  for (const z of [0.15, m.L2 / 2, m.L2 - 0.12]) a2.cilindro(V(0, 0, z - 0.007), V(0, 0, z + 0.007), 0.057, COLOR.gris, 16, TIPO.metal);
  a2.cilindro(V(-0.05, 0.04, 0.16), V(-0.05, 0.04, m.L2 - 0.14), 0.008, COLOR.oscuro, 6, TIPO.metal);
  // cámara y luz del codo
  a2.caja(0.06, 0.05, 0.08, COLOR.blanco, [0, 0.085, 0.12], [0, 0, 0], TIPO.metal);
  a2.sumar(new THREE.CircleGeometry(0.014, 10), COLOR.vidrio, TIPO.vidrio, new THREE.Matrix4().makeTranslation(0, 0.085, 0.161));
  codo.add(malla(a2));
  hombro.add(codo);
  // muñeca (q3): carcasa con tapas y tramo corto de la herramienta
  const muneca = new THREE.Group();
  muneca.position.set(0, 0, m.L2);
  const a3 = new Armado();
  a3.cilindro(V(-0.08, 0, 0), V(0.08, 0, 0), 0.066, COLOR.gris, 18, TIPO.metal);
  for (const x of [-1, 1]) a3.cilindro(V(x * 0.08, 0, 0), V(x * 0.095, 0, 0), 0.07, COLOR.oscuro, 18, TIPO.metal);
  a3.cilindro(V(0, 0, 0.04), V(0, 0, m.muneca - 0.02), 0.058, COLOR.gris, 16, TIPO.metal);
  a3.cilindro(V(0, 0, m.muneca - 0.02), V(0, 0, m.muneca), 0.066, COLOR.oscuro, 16, TIPO.metal);      // brida del efector
  a3.caja(0.05, 0.045, 0.07, COLOR.blanco, [0.075, 0, m.muneca * 0.55], [0, 0, 0], TIPO.metal);       // cámara del efector
  a3.sumar(new THREE.CircleGeometry(0.015, 10).rotateY(Math.PI / 2), COLOR.vidrio, TIPO.vidrio, new THREE.Matrix4().makeTranslation(0.101, 0, m.muneca * 0.55));
  muneca.add(malla(a3));
  codo.add(muneca);
  // efector (q4): rota sobre su eje; el agarre (lazo) está en la punta
  const efector = new THREE.Group();
  efector.position.set(0, 0, m.muneca);
  const a4 = new Armado();
  a4.cilindro(V(0, 0, 0), V(0, 0, m.efector - 0.01), 0.07, COLOR.oscuro, 18, TIPO.metal);
  a4.cilindro(V(0, 0, m.efector - 0.012), V(0, 0, m.efector), 0.048, COLOR.acero, 14, TIPO.metal);   // boca del lazo
  a4.sumar(new THREE.TorusGeometry(0.06, 0.008, 6, 20), COLOR.amarillo, TIPO.metal, new THREE.Matrix4().makeTranslation(0, 0, m.efector - 0.008));
  a4.caja(0.01, 0.03, 0.03, COLOR.amarillo, [0.075, 0, m.efector * 0.5], [0, 0, 0], TIPO.metal);     // marca del rumbo (+X)
  efector.add(malla(a4));
  muneca.add(efector);
  // lo que cuelga del efector: queda con su +Y hacia la muñeca y su +X hacia la marca
  const enganche = new THREE.Group();
  enganche.position.set(0, 0, m.efector);
  enganche.rotation.x = -Math.PI / 2;
  efector.add(enganche);
  const camaraEfector = new THREE.PerspectiveCamera(62, 1.6, 0.03, 60);
  camaraEfector.position.set(0.075, 0, m.muneca * 0.55);
  camaraEfector.rotation.y = Math.PI;                         // la cámara mira por su -Z: así mira hacia la punta (+Z)
  muneca.add(camaraEfector);
  return {
    raiz, hombro, codo, muneca, efector, enganche, camaraEfector,
    /** Lo que se mueve (para la sombra). */
    moviles: [raiz, hombro, codo, muneca, efector],
    aplicar(q) {
      raiz.rotation.y = q[0];
      hombro.rotation.x = -q[1];
      codo.rotation.x = -q[2];
      muneca.rotation.x = -q[3];
      efector.rotation.z = q[4];
    },
  };
}
