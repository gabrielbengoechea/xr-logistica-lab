// Cuerda con física (Verlet) para el cable de seguridad de la caminata.
//
// Antes el cable era una línea de un píxel con una curva fija: no reaccionaba a nada. Ahora es una cuerda de
// nodos que se mueve con inercia: si el astronauta frena, la cuerda sigue un poco y ondula; si pasa por detrás
// de un módulo, se apoya sobre el casco en vez de atravesarlo. Como en una EVA real, el cable sale de un
// carrete que recoge lo que sobra: queda siempre con poca holgura (un 4 % más que la distancia) y nunca se
// enreda en bucles.
//
// La física es pura (sin three.js de por medio): se prueba fuera del navegador. La malla se arma aparte.
import * as THREE from 'three';

export class CuerdaVerlet {
  /**
   * @param {number} nodos
   * @param {{amortiguacion?: number, iteraciones?: number, holgura?: number, minimo?: number}} [o]
   */
  constructor(nodos = 40, { amortiguacion = 0.92, iteraciones = 10, holgura = 1.04, minimo = 0.35 } = {}) {
    this.n = nodos;
    this.p = new Float32Array(nodos * 3);        // posición actual
    this.q = new Float32Array(nodos * 3);        // posición anterior (Verlet: la velocidad es p − q)
    this.amortiguacion = amortiguacion;
    this.iteraciones = iteraciones;
    this.holgura = holgura;
    this.minimo = minimo;
    this.largo = 1;
    this.iniciada = false;
    /** Obstáculos cilíndricos a lo largo de Z: {r, z0, z1}. */
    this.cilindros = [];
    /** Empuja un punto fuera de los obstáculos sueltos: (punto: THREE.Vector3) => void (opcional). */
    this.empujar = null;
  }

  /** Coloca la cuerda recta entre a y b (al empezar o después de un salto). */
  reiniciar(a, b) {
    for (let i = 0; i < this.n; i++) {
      const t = i / (this.n - 1);
      for (let k = 0; k < 3; k++) {
        const v = a[k] + (b[k] - a[k]) * t;
        this.p[i * 3 + k] = v;
        this.q[i * 3 + k] = v;
      }
    }
    this.iniciada = true;
  }

  /**
   * Un paso de simulación con los extremos fijos en a (anclaje) y b (cintura).
   * @param {number} dt @param {number[]} a @param {number[]} b
   */
  paso(dt, a, b) {
    const n = this.n, p = this.p, q = this.q;
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    // el carrete recoge: largo un poco mayor que la distancia
    this.largo = Math.max(this.minimo, dist * this.holgura + 0.15);
    if (!this.iniciada || !Number.isFinite(p[0])) this.reiniciar(a, b);
    // si la cintura saltó (teletransporte, esclusa), la cuerda se rearma recta
    const ultimo = (n - 1) * 3;
    if (Math.hypot(p[ultimo] - b[0], p[ultimo + 1] - b[1], p[ultimo + 2] - b[2]) > 1.5) this.reiniciar(a, b);
    const k = Math.pow(this.amortiguacion, dt * 60);
    // integración: sin gravedad (estamos en caída libre con la estación), solo inercia amortiguada
    for (let i = 1; i < n - 1; i++) {
      for (let c = 0; c < 3; c++) {
        const j = i * 3 + c;
        const v = (p[j] - q[j]) * k;
        q[j] = p[j];
        p[j] += v;
      }
    }
    const seg = this.largo / (n - 1);
    for (let it = 0; it < this.iteraciones; it++) {
      for (let c = 0; c < 3; c++) { p[c] = a[c]; p[ultimo + c] = b[c]; }
      for (let i = 0; i < n - 1; i++) {
        const i0 = i * 3, i1 = i0 + 3;
        const dx = p[i1] - p[i0], dy = p[i1 + 1] - p[i0 + 1], dz = p[i1 + 2] - p[i0 + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const corr = (d - seg) / d;
        // los extremos no se mueven: el nodo vecino corrige todo
        const w0 = i === 0 ? 0 : i + 1 === n - 1 ? 1 : 0.5;
        const w1 = i + 1 === n - 1 ? 0 : i === 0 ? 1 : 0.5;
        p[i0] += dx * corr * w0; p[i0 + 1] += dy * corr * w0; p[i0 + 2] += dz * corr * w0;
        p[i1] -= dx * corr * w1; p[i1 + 1] -= dy * corr * w1; p[i1 + 2] -= dz * corr * w1;
      }
      // obstáculos: la cuerda se apoya sobre el casco en lugar de atravesarlo
      const ultima = it === this.iteraciones - 1;
      for (let i = 1; i < n - 1; i++) this._fuera(i, ultima);
    }
    for (let c = 0; c < 3; c++) { p[c] = a[c]; p[ultimo + c] = b[c]; }
  }

  _fuera(i, conEmpuje) {
    const p = this.p, j = i * 3;
    for (const cl of this.cilindros) {
      const z = p[j + 2];
      if (z < cl.z0 || z > cl.z1) continue;
      const r = Math.hypot(p[j], p[j + 1]);
      if (r < cl.r && r > 1e-4) {
        const f = cl.r / r;
        p[j] *= f; p[j + 1] *= f;
      }
    }
    if (conEmpuje && this.empujar) {
      _t.set(p[j], p[j + 1], p[j + 2]);
      this.empujar(_t);
      p[j] = _t.x; p[j + 1] = _t.y; p[j + 2] = _t.z;
    }
  }

  /** Cuánto se mueven los nodos (m por paso): sirve para saber si la cuerda está quieta. */
  get agitacion() {
    let s = 0;
    for (let i = 3; i < this.p.length - 3; i++) s = Math.max(s, Math.abs(this.p[i] - this.q[i]));   // sin los extremos fijos
    return s;
  }
}
const _t = new THREE.Vector3();

/**
 * Malla de tubo para la cuerda: anillos de `lados` vértices por nodo, que se actualizan en cada cuadro.
 * @param {CuerdaVerlet} cuerda @param {number} radio @param {THREE.Material} material
 * @param {(g: THREE.BufferGeometry, n: number) => void} [atributos]  Para sumar atributos que pida el material.
 */
export function crearMallaCuerda(cuerda, radio, material, atributos = null, lados = 6) {
  const n = cuerda.n;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * lados * 3), nor = new Float32Array(n * lados * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const idx = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < lados; k++) {
    const a = i * lados + k, b = i * lados + ((k + 1) % lados), c = a + lados, d = b + lados;
    idx.push(a, c, b, b, c, d);
  }
  g.setIndex(idx);
  if (atributos) atributos(g, n * lados);
  const malla = new THREE.Mesh(g, material);
  malla.frustumCulled = false;
  const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), ref = new THREE.Vector3(0, 1, 0), prev = new THREE.Vector3();
  /** Copia la forma de la cuerda a la malla (marco que se transporta de un nodo al siguiente: no se retuerce). */
  malla.actualizarForma = () => {
    const p = cuerda.p;
    prev.copy(ref);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1) * 3, i1 = Math.min(n - 1, i + 1) * 3;
      t.set(p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]).normalize();
      u.crossVectors(t, prev);
      if (u.lengthSq() < 1e-8) u.crossVectors(t, Math.abs(t.x) < 0.9 ? _x : _y);
      u.normalize();
      w.crossVectors(u, t).normalize();
      prev.copy(w);
      for (let k = 0; k < lados; k++) {
        const ang = (k / lados) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = u.x * cs + w.x * sn, ny = u.y * cs + w.y * sn, nz = u.z * cs + w.z * sn;
        const o = (i * lados + k) * 3;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        pos[o] = p[i * 3] + nx * radio; pos[o + 1] = p[i * 3 + 1] + ny * radio; pos[o + 2] = p[i * 3 + 2] + nz * radio;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  };
  return malla;
}
const _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);
