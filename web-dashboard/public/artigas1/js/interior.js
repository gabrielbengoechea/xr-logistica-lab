// Realismo del interior: lo que hace que un módulo parezca habitado de verdad.
//
// La auditoría lo marcaba: el interior se veía «de catálogo», demasiado limpio para una estación real, donde hay
// velcro, cables, bolsas de tela y objetos atados por todos lados. Este módulo los agrega a cada módulo:
//  - velcro en tiras y parches, con lapiceras, tijeras, cinta, linternas, tarjetas y bolsitas pegadas;
//  - bolsas de tela acolchadas (tipo CTB) sujetas con elásticos;
//  - mazos de cables con precintos y abrazaderas, cajas de conexión con su luz, y lazos de cable sueltos que se
//    mecen con el aire de la ventilación;
//  - objetos atados con un cordón que flotan despacio (lapicera, linterna, tarjeta);
//  - una laptop en su brazo articulado por módulo de trabajo;
//  - etiquetas de inventario y polvo que flota a la luz.
//
// Nada se atraviesa: antes de poner algo se mide qué parte de cada pared está libre. Cada pared es una grilla de
// 2,5 cm; se marca cada celda donde hay geometría del módulo (equipos, carteles, racks, barandas, terminales,
// pantallas, escotillas cerradas y abiertas) hasta 60 cm de la pared. Solo se usa lo libre, y cada cosa que se
// pone ocupa su lugar. Además se comprueba que haya casco detrás (no se pone nada sobre un hueco).
//
// Costo: por módulo, una llamada de dibujo para todo lo sólido y una para el polvo, que se prenden y apagan con
// su módulo (js/portales.js). Lo que se mueve (cables, objetos atados, polvo) se anima en el shader: la CPU no
// toca vértices cada cuadro.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SistemaColisiones } from './colisiones.js';

/** Lado de la celda de la grilla de cada pared (m). */
export const CELDA = 0.025;
/** Hasta qué distancia de la pared cuenta lo que hay (m): lo que se agrega sobresale menos. */
const ALCANCE = 0.60;
/** Profundidad de los nichos detrás de la pared (racks): también ocupan. */
const NICHO = 0.65;

/**
 * Volumen interior de cada módulo: tramo en Z (m) y apotema del octógono. Los módulos tienen caras largas en
 * x = ±A e y = ±A y chaflanes en las esquinas (ver artigas1-vr/Blender/modulo.py: A = 1,2; HW = 0,975).
 */
export const MODULOS = Object.freeze([
  { letra: 'T', nombre: 'tacuarembo', z0: 3.77, z1: 6.77, A: 1.2, HW: 0.975, trabajo: true },
  // el Nodo tiene dos aberturas en las caras largas: el puerto de acople (+X) y el paso a la Cúpula (-Y)
  { letra: 'N', nombre: 'nodo', z0: 0.91, z1: 3.31, A: 1.2, HW: 0.975, trabajo: true,
    huecos: [[[-0.72, -1.3, 1.45], [0.72, -1.1, 2.77]], [[1.1, -0.72, 1.45], [1.5, 0.72, 2.77]]] },
  { letra: 'R', nombre: 'rivera', z0: -4.65, z1: 0.45, A: 1.2, HW: 0.975, trabajo: false },
  { letra: 'C', nombre: 'colonia', z0: -8.51, z1: -5.11, A: 1.2, HW: 0.975, trabajo: true },
  { letra: 'C', nombre: 'carguero', z0: -11.57, z1: -8.77, A: 1.15, HW: 0.925, trabajo: false },
]);

/** Generador determinista: cada módulo queda igual en cada visita. */
export function crearAzar(semilla) {
  let s = semilla >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.entre = (a, b) => a + (b - a) * f();
  f.elegir = (lista) => lista[Math.floor(f() * lista.length) % lista.length];
  return f;
}

/**
 * Las paredes de un módulo: 8 caras a lo largo (4 largas y 4 chaflanes) y las 2 tapas de los extremos.
 * Cada cara tiene un marco derecho: origen, U (a lo largo), V (a lo ancho) y N (normal hacia adentro),
 * con U × V = N; y su largo en U y V. Un punto local (u, v, h) está en origen + U·u + V·v + N·h.
 */
export function carasDe(m) {
  const { A, HW, z0, z1 } = m;
  const oct = [[HW, A], [A, HW], [A, -HW], [HW, -A], [-HW, -A], [-A, -HW], [-A, HW], [-HW, A]];
  const caras = [];
  for (let i = 0; i < 8; i++) {
    const a = oct[i], b = oct[(i + 1) % 8];
    const U = new THREE.Vector3(0, 0, 1);
    let V = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0);
    const Lv = V.length();
    V.normalize();
    const N = new THREE.Vector3(-(a[0] + b[0]), -(a[1] + b[1]), 0).normalize();
    let origen = new THREE.Vector3(a[0], a[1], z0);
    if (new THREE.Vector3().crossVectors(U, V).dot(N) < 0) { V = V.negate(); origen = new THREE.Vector3(b[0], b[1], z0); }
    caras.push({ tipo: Lv > 1 ? 'larga' : 'chaflan', origen, U, V, N, Lu: z1 - z0, Lv });
  }
  // tapas: la de z0 mira a +Z y la de z1 a -Z
  caras.push({ tipo: 'tapa', origen: new THREE.Vector3(-A, -A, z0), U: new THREE.Vector3(1, 0, 0), V: new THREE.Vector3(0, 1, 0), N: new THREE.Vector3(0, 0, 1), Lu: 2 * A, Lv: 2 * A });
  caras.push({ tipo: 'tapa', origen: new THREE.Vector3(A, -A, z1), U: new THREE.Vector3(-1, 0, 0), V: new THREE.Vector3(0, 1, 0), N: new THREE.Vector3(0, 0, -1), Lu: 2 * A, Lv: 2 * A });
  for (const c of caras) {
    c.nu = Math.ceil(c.Lu / CELDA);
    c.nv = Math.ceil(c.Lv / CELDA);
    c.celdas = new Uint8Array(c.nu * c.nv);
    c.matriz = new THREE.Matrix4().makeBasis(c.U, c.V, c.N).setPosition(c.origen);
  }
  // en las tapas: afuera del octógono no hay pared, y el centro es el paso de la escotilla
  for (const c of caras.filter((k) => k.tipo === 'tapa')) {
    for (let i = 0; i < c.nu; i++) for (let j = 0; j < c.nv; j++) {
      const x = (i + 0.5) * CELDA - A, y = (j + 0.5) * CELDA - A;
      const fuera = Math.abs(x) + Math.abs(y) > A + HW - 0.03 || Math.abs(x) > A - 0.03 || Math.abs(y) > A - 0.03;
      const paso = Math.abs(x) < 0.8 && Math.abs(y) < 0.8;
      if (fuera || paso) c.celdas[i * c.nv + j] = 1;
    }
  }
  // aberturas del casco: ahí no hay pared donde apoyar nada
  const _w = new THREE.Vector3();
  for (const [mn, mx] of m.huecos || []) {
    const caja3 = new THREE.Box3(new THREE.Vector3(...mn), new THREE.Vector3(...mx));
    for (const c of caras) for (let i = 0; i < c.nu; i++) for (let j = 0; j < c.nv; j++) {
      _w.copy(c.origen).addScaledVector(c.U, (i + 0.5) * CELDA).addScaledVector(c.V, (j + 0.5) * CELDA);
      if (caja3.containsPoint(_w)) c.celdas[i * c.nv + j] = 1;
    }
  }
  return caras;
}

/** ¿Está libre el rectángulo [u0, u1] × [v0, v1] de una cara? (con un margen de una celda) */
export function libre(c, u0, u1, v0, v1) {
  const i0 = Math.floor(u0 / CELDA) - 1, i1 = Math.ceil(u1 / CELDA) + 1;
  const j0 = Math.floor(v0 / CELDA) - 1, j1 = Math.ceil(v1 / CELDA) + 1;
  if (i0 < 0 || j0 < 0 || i1 > c.nu || j1 > c.nv) return false;
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (c.celdas[i * c.nv + j]) return false;
  return true;
}

/** Marca como ocupado el rectángulo. */
export function ocupar(c, u0, u1, v0, v1) {
  const i0 = Math.max(0, Math.floor(u0 / CELDA)), i1 = Math.min(c.nu, Math.ceil(u1 / CELDA));
  const j0 = Math.max(0, Math.floor(v0 / CELDA)), j1 = Math.min(c.nv, Math.ceil(v1 / CELDA));
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) c.celdas[i * c.nv + j] = 1;
}

/**
 * Cierra los huecos chicos de la grilla (dilata y después erosiona `r` celdas): una red, una reja o un mazo de
 * barras dejan celdas libres entre sus barrotes, y ahí no tiene que ir nada.
 */
export function cerrarHuecos(c, r = 4) {
  const { nu, nv } = c;
  const pasar = (src, valor) => {
    // por filas y por columnas (separable): una celda toma `valor` si hay alguna con `valor` a menos de r
    const tmp = new Uint8Array(src.length), out = new Uint8Array(src.length);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      let hay = false;
      for (let k = Math.max(0, i - r); k <= Math.min(nu - 1, i + r) && !hay; k++) if (src[k * nv + j] === valor) hay = true;
      tmp[i * nv + j] = hay ? valor : 1 - valor;
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      let hay = false;
      for (let k = Math.max(0, j - r); k <= Math.min(nv - 1, j + r) && !hay; k++) if (tmp[i * nv + k] === valor) hay = true;
      out[i * nv + j] = hay ? valor : 1 - valor;
    }
    return out;
  };
  const dilatada = pasar(c.celdas, 1);
  const cerrada = pasar(dilatada, 0);
  for (let i = 0; i < c.celdas.length; i++) c.celdas[i] = c.celdas[i] | cerrada[i];
}


/**
 * Marca en las caras todo lo que hay cerca de ellas: cada triángulo se muestrea con puntos a menos de una celda
 * de distancia entre sí y cada punto a menos de ALCANCE de la pared (o en su nicho) ocupa su celda.
 * @param {{caras: object[], z0: number, z1: number}[]} modulos
 * @param {THREE.BufferGeometry} geo @param {THREE.Matrix4} matriz
 */
export function registrarGeometria(modulos, geo, matriz) {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const idx = geo.getIndex();
  const n = idx ? idx.count : pos.count;
  const arr = pos.array, st = pos.isInterleavedBufferAttribute ? pos.data.stride : 3, off = pos.isInterleavedBufferAttribute ? pos.offset : 0;
  const e = matriz.elements;
  const identidad = matriz.equals(IDENTIDAD);
  // números sueltos de cada cara, para no crear objetos en el lazo

  const P = new Float64Array(9);
  const punto = (k, i) => {
    const b = i * st + off;
    const x = arr[b], y = arr[b + 1], z = arr[b + 2];
    if (identidad) { P[k] = x; P[k + 1] = y; P[k + 2] = z; return; }
    P[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
    P[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    P[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
  for (let t = 0; t + 2 < n; t += 3) {
    punto(0, idx ? idx.getX(t) : t); punto(3, idx ? idx.getX(t + 1) : t + 1); punto(6, idx ? idx.getX(t + 2) : t + 2);
    const zMin = Math.min(P[2], P[5], P[8]), zMax = Math.max(P[2], P[5], P[8]);
    for (let im = 0; im < modulos.length; im++) {
     const m = modulos[im];
     if (zMax < m.z0 - 0.05 || zMin > m.z1 + 0.05) continue;
     for (let ic = 0; ic < m.caras.length; ic++) {
      const c = m.caras[ic], o = c.origen, U = c.U, V = c.V, N = c.N;
      const ax = P[0] - o.x, ay = P[1] - o.y, az = P[2] - o.z;
      const bx = P[3] - o.x, by = P[4] - o.y, bz = P[5] - o.z;
      const cx = P[6] - o.x, cy = P[7] - o.y, cz = P[8] - o.z;
      const da = ax * N.x + ay * N.y + az * N.z, db = bx * N.x + by * N.y + bz * N.z, dc = cx * N.x + cy * N.y + cz * N.z;
      if ((da > ALCANCE && db > ALCANCE && dc > ALCANCE) || (da < -NICHO && db < -NICHO && dc < -NICHO)) continue;
      const ua = ax * U.x + ay * U.y + az * U.z, ub = bx * U.x + by * U.y + bz * U.z, uc = cx * U.x + cy * U.y + cz * U.z;
      if ((ua < 0 && ub < 0 && uc < 0) || (ua > c.Lu && ub > c.Lu && uc > c.Lu)) continue;
      const va = ax * V.x + ay * V.y + az * V.z, vb = bx * V.x + by * V.y + bz * V.z, vc = cx * V.x + cy * V.y + cz * V.z;
      if ((va < 0 && vb < 0 && vc < 0) || (va > c.Lv && vb > c.Lv && vc > c.Lv)) continue;
      const celdas = c.celdas, nu = c.nu, nv = c.nv, inv = 1 / CELDA;
      const marcar = (u, v, d) => {
        if (d < -NICHO || d > ALCANCE) return;
        const iu = Math.floor(u * inv), iv = Math.floor(v * inv);
        if (iu >= 0 && iv >= 0 && iu < nu && iv < nv) celdas[iu * nv + iv] = 1;
      };
      // bordes: con pasos de una celda (así las piezas finas, como un cable, no se pierden)
      const lado = (u0, v0, d0, u1, v1, d1) => {
        const k = Math.min(400, Math.ceil(Math.max(Math.abs(u1 - u0), Math.abs(v1 - v0)) * inv) + 1);
        for (let i = 0; i <= k; i++) { const w = i / k; marcar(u0 + (u1 - u0) * w, v0 + (v1 - v0) * w, d0 + (d1 - d0) * w); }
      };
      lado(ua, va, da, ub, vb, db); lado(ub, vb, db, uc, vc, dc); lado(uc, vc, dc, ua, va, da);
      // adentro: el centro de cada celda de la caja del triángulo, con coordenadas baricéntricas
      const den = (vb - vc) * (ua - uc) + (uc - ub) * (va - vc);
      if (Math.abs(den) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor(Math.min(ua, ub, uc) * inv)), i1 = Math.min(nu - 1, Math.floor(Math.max(ua, ub, uc) * inv));
      const j0 = Math.max(0, Math.floor(Math.min(va, vb, vc) * inv)), j1 = Math.min(nv - 1, Math.floor(Math.max(va, vb, vc) * inv));
      for (let i = i0; i <= i1; i++) {
        const u = (i + 0.5) * CELDA;
        for (let j = j0; j <= j1; j++) {
          const v = (j + 0.5) * CELDA;
          const wa = ((vb - vc) * (u - uc) + (uc - ub) * (v - vc)) / den;
          const wb = ((vc - va) * (u - uc) + (ua - uc) * (v - vc)) / den;
          const wc = 1 - wa - wb;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const d = da * wa + db * wb + dc * wc;
          if (d >= -NICHO && d <= ALCANCE) celdas[i * nv + j] = 1;
        }
      }
     }
    }
  }
}
const IDENTIDAD = new THREE.Matrix4();

// ------------------------------------------------------------------------------------------------ armado

const COL = {
  velcro: 0x55585e, velcro2: 0x2a2c30, velcroClaro: 0xb9bcc0, nomex: 0xdfd9ca, nomex2: 0xe8e3d6, celeste: 0xa9bccd, gris: 0x8d939b,
  grisOsc: 0x4a4f56, negro: 0x1c1d20, blanco: 0xf1f0ec, azul: 0x2f5fa8, rojo: 0xb5302a, naranja: 0xe0742a,
  amarillo: 0xe8c020, verde: 0x2fa24a, plata: 0xc9ccd0, cinta: 0x9a9fa6, papel: 0xf4f2ea, tinta: 0x2a2d33,
  pantalla: 0x3f7fd0, luzVerde: 0x46e070, luzAmbar: 0xffb030, cable: [0x1c1d20, 0x5d636b, 0x2f5fa8, 0xe0742a, 0xe9e7e1, 0x8a2a24],
};
const _col = new THREE.Color();

/** Junta piezas con sus atributos (color, movimiento, brillo, pivote) en una sola geometría. */
class Armado {
  constructor() { this.partes = []; }

  /**
   * @param {THREE.BufferGeometry} g  Geometría en coordenadas de la cara (o del mundo si matriz es null).
   * @param {number} color
   * @param {{mov?: number|((i: number, n: number) => number), fase?: number, brillo?: number, pivote?: THREE.Vector3|null, ao?: boolean}} o
   *   mov: cuánto se mece (0 fijo, 1 lo máximo); puede ser una función del índice de vértice (sobre la geometría
   *   con índice, antes de abrirla). pivote: si hay, la pieza además gira despacio alrededor de él (objetos atados).
   */
  sumar(g, color, matriz, o = {}) {
    const { mov = 0, fase = 0, brillo = 0, pivote = null, ao = true } = o;
    const nOrig = g.getAttribute('position').count;
    const movV = new Float32Array(nOrig);
    for (let i = 0; i < nOrig; i++) movV[i] = typeof mov === 'function' ? mov(i, nOrig) : mov;
    g.setAttribute('aMov', new THREE.BufferAttribute(movV, 1));
    for (const nombre of Object.keys(g.attributes)) if (!['position', 'normal', 'aMov'].includes(nombre)) g.deleteAttribute(nombre);
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    // contacto con la pared: los vértices pegados a ella quedan algo más oscuros (sombra de contacto barata)
    const pos = geo.getAttribute('position');
    const n = pos.count;
    _col.setHex(color, THREE.SRGBColorSpace);
    const colores = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const h = pos.getZ(i);
      const k = ao ? 0.62 + 0.38 * THREE.MathUtils.smoothstep(h, 0, 0.035) : 1;
      colores[i * 3] = _col.r * k; colores[i * 3 + 1] = _col.g * k; colores[i * 3 + 2] = _col.b * k;
    }
    if (matriz) geo.applyMatrix4(matriz);
    geo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
    geo.setAttribute('aFase', new THREE.BufferAttribute(new Float32Array(n).fill(fase), 1));
    geo.setAttribute('aBrillo', new THREE.BufferAttribute(new Float32Array(n).fill(brillo), 1));
    const piv = new Float32Array(n * 4);
    if (pivote) for (let i = 0; i < n; i++) { piv[i * 4] = pivote.x; piv[i * 4 + 1] = pivote.y; piv[i * 4 + 2] = pivote.z; piv[i * 4 + 3] = 1; }
    geo.setAttribute('aPivote', new THREE.BufferAttribute(piv, 4));
    this.partes.push(geo);
    return this;
  }

  terminar() {
    if (!this.partes.length) return null;
    let total = 0;
    for (const p of this.partes) total += p.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    for (const [nombre, tam] of [['position', 3], ['normal', 3], ['color', 3], ['aMov', 1], ['aFase', 1], ['aBrillo', 1], ['aPivote', 4]]) {
      const arr = new Float32Array(total * tam);
      let o = 0;
      for (const p of this.partes) { const a = p.getAttribute(nombre).array; arr.set(a, o); o += a.length; }
      g.setAttribute(nombre, new THREE.BufferAttribute(arr, tam));
    }
    for (const p of this.partes) p.dispose();
    this.partes = [];
    g.computeBoundingSphere();
    return g;
  }
}

// --- formas básicas en coordenadas de la cara (x = u, y = v, z = altura sobre la pared)

const caja = (w, d, h, x, y, z, giro = 0) => new THREE.BoxGeometry(w, d, h).rotateZ(giro).translate(x, y, z);
/** Cilindro entre dos puntos. */
function barra(p0, p1, r, lados = 6) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const g = new THREE.CylinderGeometry(r, r, dir.length(), lados, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  return g.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
}
/** Tubo por una curva; `mov(t)` da cuánto se mece cada anillo según su posición (0 a 1) en la curva. */
function tubo(puntos, r, segmentos, mov = null, lados = 5) {
  const curva = new THREE.CatmullRomCurve3(puntos, false, 'centripetal');
  const g = new THREE.TubeGeometry(curva, segmentos, r, lados, false);
  const f = mov ? (i) => mov(Math.floor(i / (lados + 1)) / segmentos) : 0;
  return { g, f };
}
/** Anillo plano (rollo de cinta): un torno de un rectángulo, con el eje en Z. */
const rollo = (rIn, rOut, alto, lados = 16) => new THREE.LatheGeometry(
  [new THREE.Vector2(rIn, 0), new THREE.Vector2(rOut, 0), new THREE.Vector2(rOut, alto), new THREE.Vector2(rIn, alto), new THREE.Vector2(rIn, 0)], lados,
).rotateX(Math.PI / 2);

// ------------------------------------------------------------------------------------------------ objetos chicos

/** Objetos que van pegados al velcro, centrados en (0, 0) y apoyados en z = 0. Devuelven [ancho, alto] de huella. */
const PEQUENOS = {
  lapicera(a, m, az, extra) {
    const color = az.elegir([COL.azul, COL.negro, COL.rojo, COL.blanco]);
    const tapa = az.elegir([COL.negro, COL.azul, COL.grisOsc]);
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(barra(new THREE.Vector3(-0.065, 0, 0.0045), new THREE.Vector3(0.045, 0, 0.0045), 0.0045, 7), color);
    g(barra(new THREE.Vector3(0.045, 0, 0.0045), new THREE.Vector3(0.078, 0, 0.0045), 0.0052, 7), tapa);
    g(caja(0.03, 0.003, 0.002, 0.058, 0.0055, 0.0085), tapa);
    g(new THREE.ConeGeometry(0.0045, 0.012, 6).rotateZ(Math.PI / 2).translate(-0.071, 0, 0.0045), COL.plata);
    return [0.16, 0.02];
  },
  marcador(a, m, az, extra) {
    const tapa = az.elegir([COL.rojo, COL.azul, COL.verde, COL.negro]);
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(barra(new THREE.Vector3(-0.06, 0, 0.0065), new THREE.Vector3(0.03, 0, 0.0065), 0.0065, 8), COL.negro);
    g(barra(new THREE.Vector3(0.03, 0, 0.0065), new THREE.Vector3(0.065, 0, 0.0065), 0.007, 8), tapa);
    g(caja(0.05, 0.0002, 0.006, -0.015, 0.0066, 0.0065), COL.blanco);
    return [0.14, 0.025];
  },
  tijera(a, m, az, extra) {
    const mango = az.elegir([COL.naranja, COL.negro, COL.azul]);
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(caja(0.085, 0.009, 0.0025, -0.03, 0.004, 0.003, 0.07), COL.plata);
    g(caja(0.085, 0.009, 0.0025, -0.03, -0.004, 0.0055, -0.07), COL.plata);
    for (const s of [1, -1]) g(new THREE.TorusGeometry(0.013, 0.0035, 5, 10).translate(0.032, s * 0.014, 0.004), mango);
    g(new THREE.CylinderGeometry(0.003, 0.003, 0.008, 6).rotateX(Math.PI / 2).translate(0.012, 0, 0.004), COL.grisOsc);
    return [0.13, 0.05];
  },
  cinta(a, m, az, extra) {
    const color = az.elegir([COL.cinta, COL.cinta, COL.amarillo, COL.blanco]);
    a.sumar(rollo(0.024, 0.042, 0.028), color, m, extra);
    a.sumar(caja(0.012, 0.03, 0.0008, 0.046, -0.01, 0.014, 0.4), color, m, extra);   // punta que cuelga
    return [0.1, 0.1];
  },
  linterna(a, m, az, extra) {
    const g = (geo, c, b = 0) => a.sumar(geo.rotateZ(extra.giro), c, m, { ...extra, brillo: b });
    g(barra(new THREE.Vector3(-0.055, 0, 0.012), new THREE.Vector3(0.035, 0, 0.012), 0.012, 8), COL.negro);
    g(barra(new THREE.Vector3(0.035, 0, 0.012), new THREE.Vector3(0.062, 0, 0.012), 0.016, 8), COL.grisOsc);
    g(new THREE.CircleGeometry(0.013, 10).rotateY(Math.PI / 2).translate(0.0625, 0, 0.012), 0xfff2c0, 0.6);
    g(caja(0.012, 0.006, 0.004, -0.01, 0, 0.025), COL.naranja);
    return [0.14, 0.04];
  },
  tarjeta(a, m, az, extra) {
    const banda = az.elegir([COL.azul, COL.rojo, COL.amarillo, COL.verde]);
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(caja(0.10, 0.14, 0.002, 0, 0, 0.001), COL.papel);
    g(caja(0.09, 0.018, 0.0006, 0, 0.052, 0.0023), banda);
    for (let k = 0; k < 6; k++) g(caja(az.entre(0.04, 0.08), 0.004, 0.0004, -0.005, 0.03 - k * 0.014, 0.0023), COL.tinta);
    g(new THREE.TorusGeometry(0.004, 0.0012, 4, 8).translate(0.04, 0.062, 0.0025), COL.plata);
    return [0.12, 0.16];
  },
  bolsita(a, m, az, extra) {
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(caja(0.13, 0.10, 0.007, 0, 0, 0.0035), 0xc9d4dc);
    g(caja(0.13, 0.006, 0.002, 0, 0.042, 0.0075), az.elegir([COL.azul, COL.rojo]));
    for (let k = 0; k < 3; k++) g(caja(az.entre(0.02, 0.04), az.entre(0.012, 0.03), 0.006, az.entre(-0.04, 0.04), az.entre(-0.03, 0.02), 0.007), az.elegir([COL.blanco, COL.naranja, COL.grisOsc, COL.verde]));
    return [0.15, 0.12];
  },
  comida(a, m, az, extra) {
    const g = (geo, c) => a.sumar(geo.rotateZ(extra.giro), c, m, extra);
    g(caja(0.10, 0.13, 0.012, 0, 0, 0.006), COL.plata);
    g(caja(0.10, 0.012, 0.004, 0, 0.065, 0.004), 0xb8bcc1);
    g(caja(0.07, 0.05, 0.0008, 0, 0.0, 0.0124), az.elegir([0xd8d2b0, 0xe9e4d6]));
    g(caja(0.05, 0.006, 0.0005, 0, 0.012, 0.0129), az.elegir([COL.rojo, COL.verde, COL.azul]));
    return [0.12, 0.15];
  },
};
const PEQUENOS_TIPOS = ['lapicera', 'lapicera', 'marcador', 'tijera', 'cinta', 'linterna', 'tarjeta', 'bolsita', 'comida'];

// ------------------------------------------------------------------------------------------------ generador

/**
 * Agrega el realismo del interior.
 * @param {{
 *   ocupantes: THREE.Object3D[],          // todo lo fijo de los módulos (lotes de la estación, terminales, pantallas)
 *   escotillas: {malla: THREE.Mesh, cerrada: THREE.Vector3, abierta: THREE.Vector3}[],
 *   casco: {puntoMasCercano: (p: THREE.Vector3, d: number, out: THREE.Vector3) => number},
 *   extras?: {geometria: THREE.BufferGeometry, matriz: THREE.Matrix4}[],   // lo que se mueve: cada posición que toma
 *   evitar?: {centro: THREE.Vector3, radio: number}[],   // objetos sueltos y herramientas en reposo
 *   material: THREE.Material,             // material base (estándar con colores por vértice)
 * }} o
 */
export function crearRealismoInterior({ ocupantes, escotillas, casco, extras = [], evitar = [], material }) {
  const reloj = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  const tiempos = {};
  let t0 = reloj();
  const modulos = MODULOS.map((m) => ({ ...m, caras: carasDe(m) }));
  // 1. qué está ocupado
  for (const raiz of ocupantes) {
    raiz.updateMatrixWorld(true);
    raiz.traverse((o) => { if (o.isMesh && o.geometry && !/_estructura$/.test(o.material?.name || '')) registrarGeometria(modulos, o.geometry, o.matrixWorld); });
  }
  const mDoor = new THREE.Matrix4();
  for (const e of escotillas) {
    const malla = e.malla;
    for (const p of [e.cerrada, e.abierta]) {
      mDoor.compose(p, malla.quaternion, malla.scale);
      registrarGeometria(modulos, malla.geometry, mDoor);
    }
  }
  for (const e of extras) registrarGeometria(modulos, e.geometria, e.matriz);
  tiempos.ocupacion = reloj() - t0; t0 = reloj();
  for (const m of modulos) for (const c of m.caras) cerrarHuecos(c);
  tiempos.cierre = reloj() - t0; t0 = reloj();
  // 2. qué se agrega
  const colisiones = new SistemaColisiones(0.5);
  const porLetra = new Map();
  const contador = {};
  modulos.forEach((m, im) => {
    let a = porLetra.get(m.letra);
    if (!a) { a = { armado: new Armado(), polvo: [], m }; porLetra.set(m.letra, a); }
    const az = crearAzar(20261128 + im * 7919);
    const r = poblarModulo(m, a.armado, az, casco, colisiones, evitar);
    contador[m.nombre] = r;
    a.polvo.push(...polvoDe(m, az));
  });
  colisiones.construir();
  tiempos.poblar = reloj() - t0; t0 = reloj();

  const uniforms = { uTiempo: { value: 0 } };
  const mat = conMovimiento(material, uniforms);
  const matPolvo = materialPolvo(uniforms);
  const mallas = [];
  for (const [letra, a] of porLetra) {
    const g = a.armado.terminar();
    if (g) {
      const malla = new THREE.Mesh(g, mat);
      malla.name = `Lote_${letra}_Realismo`;
      malla.matrixAutoUpdate = false;
      malla.frustumCulled = false;                      // se mueve en el shader: la esfera de la geometría no alcanza
      mallas.push(malla);
    }
    const gp = new THREE.BufferGeometry();
    gp.setAttribute('position', new THREE.Float32BufferAttribute(a.polvo.flatMap((p) => [p.x, p.y, p.z]), 3));
    gp.setAttribute('aFase', new THREE.Float32BufferAttribute(a.polvo.map((p) => p.w), 1));
    const puntos = new THREE.Points(gp, matPolvo);
    puntos.name = `Lote_${letra}_Polvo`;
    puntos.frustumCulled = false;
    puntos.renderOrder = 3;
    mallas.push(puntos);
  }
  tiempos.mallas = reloj() - t0;
  return {
    mallas, colisiones, contador, modulos, tiempos,
    /** @param {number} dt */
    actualizar(dt) { uniforms.uTiempo.value = (uniforms.uTiempo.value + dt) % 3600; },
  };
}

/** Puntos de polvo: pocos, chicos, en el volumen del pasillo. */
function polvoDe(m, az) {
  const n = Math.round((m.z1 - m.z0) * 28);
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector4(az.entre(-0.95, 0.95), az.entre(-0.95, 0.95), az.entre(m.z0 + 0.1, m.z1 - 0.1), az());
    out.push(p);
  }
  return out;
}

/** Cuántas cosas de cada tipo se pusieron (para el informe y las pruebas). */
function nuevoConteo() { return { cables: 0, velcro: 0, objetos: 0, bolsas: 0, redes: 0, mangueras: 0, hojas: 0, atados: 0, lazos: 0, laptops: 0, etiquetas: 0, lugares: [] }; }

const _q = new THREE.Vector3(), _hit = new THREE.Vector3();
/** ¿Hay casco (o un equipo pegado a él) detrás de cada esquina de la huella? */
function hayPared(c, casco, u0, u1, v0, v1) {
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1], [(u0 + u1) / 2, (v0 + v1) / 2]]) {
    _q.copy(c.origen).addScaledVector(c.U, u).addScaledVector(c.V, v).addScaledVector(c.N, 0.02);
    if (casco.puntoMasCercano(_q, 0.06, _hit) === Infinity) return false;
  }
  return true;
}
/** Punto del mundo de una posición local de la cara. */
const enMundo = (c, u, v, h) => c.origen.clone().addScaledVector(c.U, u).addScaledVector(c.V, v).addScaledVector(c.N, h);

/** Busca un lugar libre de w × d en la cara; si lo encuentra, lo ocupa y devuelve su centro (u, v). */
function buscarLugar(c, az, w, d, casco, intentos = 24, borde = 0.04) {
  if (c.Lu - 2 * borde < w || c.Lv - 2 * borde < d) return null;
  for (let k = 0; k < intentos; k++) {
    const u = az.entre(borde + w / 2, c.Lu - borde - w / 2), v = az.entre(borde + d / 2, c.Lv - borde - d / 2);
    if (!libre(c, u - w / 2, u + w / 2, v - d / 2, v + d / 2)) continue;
    // lo chico va siempre sobre pared (las aberturas ya están marcadas); lo grande se confirma contra el casco
    if (casco && w * d > 0.05 && !hayPared(c, casco, u - w / 2, u + w / 2, v - d / 2, v + d / 2)) continue;
    ocupar(c, u - w / 2, u + w / 2, v - d / 2, v + d / 2);
    return { u, v };
  }
  return null;
}

/** Matriz de la cara desplazada a (u, v) y girada `giro` sobre la normal. */
function marco(c, u, v, giro = 0) {
  return c.matriz.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, 0)).multiply(new THREE.Matrix4().makeRotationZ(giro));
}

function poblarModulo(m, a, az, casco, colisiones, evitar) {
  const n = nuevoConteo();
  const largas = m.caras.filter((c) => c.tipo === 'larga');
  const chaflanes = m.caras.filter((c) => c.tipo === 'chaflan');
  const tapas = m.caras.filter((c) => c.tipo === 'tapa');

  // ---- mazos de cables a lo largo: en los chaflanes y cerca de los bordes de las caras largas
  for (const c of [...chaflanes, ...largas]) {
    const bandas = c.tipo === 'chaflan' ? [c.Lv / 2] : [0.07, c.Lv - 0.07];
    for (const v of bandas) if (az() < (c.tipo === 'chaflan' ? 0.9 : 0.8)) n.cables += mazo(a, c, v, az, casco);
  }
  // ---- manguera de ventilación corrugada a lo largo de una cara larga
  if (m.trabajo) for (const c of [...largas].sort(() => az() - 0.5)) {
    const donde = manguera(a, c, az, casco);
    if (donde) { n.mangueras++; n.lugares.push({ tipo: 'manguera', posicion: enMundo(c, donde.u, donde.v, 0.05), normal: c.N.clone() }); break; }
  }
  // ---- redes elásticas con cosas detrás
  for (const c of largas) {
    if (az() < 0.35) continue;
    const w = az.entre(0.4, 0.55), d = az.entre(0.3, 0.4);
    const lugar = buscarLugar(c, az, w + 0.04, d + 0.04, casco, 12);
    if (!lugar) continue;
    red(a, c, lugar.u, lugar.v, w, d, az);
    n.lugares.push({ tipo: 'red', posicion: enMundo(c, lugar.u, lugar.v, 0.06), normal: c.N.clone() });
    colisiones.agregarCaja(new THREE.Box3(new THREE.Vector3(-w / 2, -d / 2, 0), new THREE.Vector3(w / 2, d / 2, 0.11)), marco(c, lugar.u, lugar.v));
    n.redes++;
  }
  // ---- laptop en su brazo (módulos de trabajo)
  if (m.trabajo) {
    for (const c of [...largas].sort(() => az() - 0.5)) {
      const lugar = buscarLugar(c, az, 0.42, 0.38, casco, 30, 0.12);
      if (!lugar) continue;
      laptop(a, c, lugar.u, lugar.v, az);
      n.lugares.push({ tipo: 'laptop', posicion: enMundo(c, lugar.u, lugar.v, 0.2), normal: c.N.clone() });
      const mm = marco(c, lugar.u, lugar.v);
      colisiones.agregarCaja(new THREE.Box3(new THREE.Vector3(-0.2, -0.18, 0), new THREE.Vector3(0.2, 0.18, 0.34)), mm);
      n.laptops++;
      break;
    }
  }
  // ---- bolsas de tela con elásticos
  for (const c of largas) {
    for (let k = 0; k < 5; k++) {
      const chica = az() < 0.4;                                  // también bolsitas de 25 × 18 cm
      const w = chica ? az.entre(0.22, 0.3) : az.entre(0.38, 0.52), d = chica ? az.entre(0.15, 0.2) : az.entre(0.24, 0.34), h = chica ? az.entre(0.06, 0.09) : az.entre(0.10, 0.17);
      const lugar = buscarLugar(c, az, w + 0.12, d + 0.04, casco, 14);
      if (!lugar) continue;
      bolsa(a, c, lugar.u, lugar.v, w, d, h, az);
      n.lugares.push({ tipo: 'bolsa', posicion: enMundo(c, lugar.u, lugar.v, h), normal: c.N.clone() });
      colisiones.agregarCaja(new THREE.Box3(new THREE.Vector3(-w / 2, -d / 2, 0), new THREE.Vector3(w / 2, d / 2, h)), marco(c, lugar.u, lugar.v));
      n.bolsas++;
    }
  }
  // ---- objetos atados con un cordón, flotando (lejos de los sueltos del juego)
  let atados = 0;
  for (const c of [...largas].sort(() => az() - 0.5)) {
    if (atados >= 2) break;
    const lugar = buscarLugar(c, az, 0.05, 0.05, casco, 20, 0.2);
    if (!lugar) continue;
    const h = az.entre(0.14, 0.24);
    const centro = enMundo(c, lugar.u + 0.06, lugar.v + 0.04, h);
    if (evitar.some((e) => e.centro.distanceTo(centro) < e.radio + 0.25)) continue;
    atado(a, c, lugar.u, lugar.v, h, az);
    n.lugares.push({ tipo: 'atado', posicion: centro, normal: c.N.clone() });
    atados++;
  }
  n.atados = atados;
  // ---- hojas de procedimiento pegadas con cinta
  for (const c of [...largas, ...tapas]) {
    for (let k = 0; k < (c.tipo === 'larga' ? 2 : 1); k++) {
      const giro = az.entre(-0.08, 0.08);
      const lugar = buscarLugar(c, az, 0.24, 0.32, casco, 10);
      if (!lugar) continue;
      hoja(a, c, lugar.u, lugar.v, giro, az);
      n.hojas++;
    }
  }
  // ---- velcro: tiras largas y parches, con cosas pegadas
  for (const c of [...largas, ...tapas, ...chaflanes]) {
    const tiras = c.tipo === 'larga' ? 3 : c.tipo === 'tapa' ? 2 : 1;
    for (let k = 0; k < tiras; k++) {
      const largo = az.entre(0.25, c.tipo === 'chaflan' ? 0.5 : 0.7);
      const vertical = c.tipo === 'tapa' && az() < 0.5;
      const [w, d] = vertical ? [0.026, largo] : [largo, 0.026];
      const lugar = buscarLugar(c, az, w, d, casco, 16);
      if (!lugar) continue;
      a.sumar(caja(w, d, 0.003, 0, 0, 0.0015), az.elegir([COL.velcro, COL.velcroClaro, COL.velcroClaro]), marco(c, lugar.u, lugar.v));
      n.velcro++;
    }
    const parches = c.tipo === 'larga' ? 18 : c.tipo === 'tapa' ? 9 : 3;
    for (let k = 0; k < parches; k++) {
      const tipo = az.elegir(PEQUENOS_TIPOS);
      const giro = az() < 0.5 ? az.entre(-0.4, 0.4) : Math.PI / 2 + az.entre(-0.4, 0.4);
      // la huella del objeto girado, aproximada por su caja envolvente
      const base = { lapicera: [0.16, 0.02], marcador: [0.14, 0.025], tijera: [0.13, 0.05], cinta: [0.1, 0.1], linterna: [0.14, 0.04], tarjeta: [0.12, 0.16], bolsita: [0.15, 0.12], comida: [0.12, 0.15] }[tipo];
      const cw = Math.abs(base[0] * Math.cos(giro)) + Math.abs(base[1] * Math.sin(giro));
      const cd = Math.abs(base[0] * Math.sin(giro)) + Math.abs(base[1] * Math.cos(giro));
      const lugar = buscarLugar(c, az, cw + 0.02, cd + 0.02, casco, 10);
      if (!lugar) continue;
      const mm = marco(c, lugar.u, lugar.v);
      a.sumar(caja(cw * 0.6, cd * 0.6, 0.003, 0, 0, 0.0015), COL.velcro, mm);
      PEQUENOS[tipo](a, mm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.003)), az, { giro });
      n.objetos++;
    }
    // ---- etiquetas de inventario con código de barras
    const etiquetas = c.tipo === 'larga' ? 8 : c.tipo === 'tapa' ? 4 : 1;
    for (let k = 0; k < etiquetas; k++) {
      const lugar = buscarLugar(c, az, 0.07, 0.035, casco, 8);
      if (!lugar) continue;
      const mm = marco(c, lugar.u, lugar.v);
      a.sumar(caja(0.065, 0.03, 0.0008, 0, 0, 0.0004), COL.blanco, mm, { ao: false });
      for (let b = 0; b < 6; b++) a.sumar(caja(az.entre(0.002, 0.005), 0.016, 0.0003, -0.024 + b * 0.0085, 0.003, 0.00095), COL.tinta, mm, { ao: false });
      a.sumar(caja(0.05, 0.003, 0.0003, 0, -0.01, 0.00095), COL.tinta, mm, { ao: false });
      n.etiquetas++;
    }
  }
  // ---- lazos de cable sueltos entre dos cajas de conexión (se mecen con la ventilación)
  let lazos = 0;
  for (const c of [...largas, ...tapas].sort(() => az() - 0.5)) {
    if (lazos >= 3) break;
    const L = az.entre(0.25, 0.4);
    const lugar = buscarLugar(c, az, L + 0.1, 0.16, casco, 16);
    if (!lugar) continue;
    // el lazo sale hacia afuera: necesita ese espacio libre hasta 22 cm de la pared (ya medido en la grilla)
    lazo(a, c, lugar.u, lugar.v, L, az);
    n.lugares.push({ tipo: 'lazo', posicion: enMundo(c, lugar.u, lugar.v, 0.1), normal: c.N.clone() });
    lazos++;
  }
  n.lazos = lazos;
  return n;
}

/** Manguera de ventilación corrugada: corre a lo largo de la cara y entra a una toma en cada punta. */
function manguera(a, c, az, casco) {
  const r = az.entre(0.032, 0.042);
  const medio = r + 0.06;
  for (let k = 0; k < 14; k++) {
    const v = az.entre(medio + 0.02, c.Lv - medio - 0.02);
    // el tramo libre más largo de esa banda
    let mejor = null, inicio = null;
    for (let u = 0.1; u <= c.Lu - 0.1; u += CELDA) {
      const ok = libre(c, u, u + CELDA, v - medio, v + medio);
      if (ok && inicio === null) inicio = u;
      if ((!ok || u + CELDA > c.Lu - 0.1) && inicio !== null) { if (!mejor || u - inicio > mejor[1] - mejor[0]) mejor = [inicio, u]; inicio = null; }
    }
    if (!mejor || mejor[1] - mejor[0] < 0.8) continue;
    const u0 = mejor[0] + 0.08, u1 = mejor[1] - 0.08;
    if (!hayPared(c, casco, u0, u1, v - r, v + r)) continue;
    ocupar(c, u0 - 0.08, u1 + 0.08, v - medio, v + medio);
    // dos tomas en la pared y la manguera entre ellas, con una panza suave (no va tensa)
    const pts = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const altura = i === 0 || i === n ? r + 0.02 : r + 0.02 + Math.sin(Math.PI * t) * 0.035;
      pts.push(new THREE.Vector3(u0 + (u1 - u0) * t, v + Math.sin(t * 5.0 + k) * 0.03 * Math.sin(Math.PI * t), altura));
    }
    const segs = Math.round((u1 - u0) / 0.018);
    const lados = 10;
    const curva = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.TubeGeometry(curva, segs, r, lados, false);
    const p = g.getAttribute('position');
    const centro = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const anillo = Math.floor(i / (lados + 1));
      curva.getPointAt(anillo / segs, centro);
      q.fromBufferAttribute(p, i).sub(centro).multiplyScalar(anillo % 2 ? 1.0 : 0.88);   // corrugado
      p.setXYZ(i, centro.x + q.x, centro.y + q.y, centro.z + q.z);
    }
    a.sumar(g, az.elegir([0xd8dadc, 0xc4c8cc, 0xe6e2d8]), c.matriz);
    for (const [u, sgn] of [[u0, -1], [u1, 1]]) {
      a.sumar(caja(0.05, 0.14, 0.12, u + sgn * 0.02, v, 0.06), COL.gris, c.matriz);                        // toma
      a.sumar(barra(new THREE.Vector3(u - sgn * 0.01, v, r + 0.02), new THREE.Vector3(u + sgn * 0.01, v, r + 0.02), r * 1.15, 12), COL.grisOsc, c.matriz);   // abrazadera
      for (let j = 0; j < 4; j++) a.sumar(caja(0.012, 0.13, 0.004, u + sgn * 0.02, v, 0.121 - j * 0.0), COL.grisOsc, c.matriz);
    }
    // soportes en el medio
    for (let t = 0.33; t < 0.9; t += 0.33) {
      const u = u0 + (u1 - u0) * t;
      a.sumar(caja(0.02, r * 2 + 0.03, 0.006, u, v, 0.003), COL.grisOsc, c.matriz);
    }
    return { u: (u0 + u1) / 2, v };
  }
  return null;
}

/** Red elástica sobre la pared, con lo que guarda detrás (bolsitas, rollos, una linterna). */
function red(a, c, u, v, w, d, az) {
  const mm = marco(c, u, v, 0);
  // lo de adentro, pegado a la pared
  for (let k = 0; k < 4; k++) {
    const x = az.entre(-w / 2 + 0.08, w / 2 - 0.08), y = az.entre(-d / 2 + 0.06, d / 2 - 0.06);
    const tipo = az.elegir(['bolsita', 'comida', 'cinta', 'linterna', 'tarjeta']);
    PEQUENOS[tipo](a, mm.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.0)), az, { giro: az.entre(-1, 1) });
  }
  a.sumar(caja(az.entre(0.12, 0.18), az.entre(0.08, 0.12), 0.07, az.entre(-0.05, 0.05), az.entre(-0.05, 0.05), 0.035), az.elegir([COL.nomex, COL.celeste]), mm);
  // marco y cordones de la red (con la panza que le da lo que guarda)
  const alto = (x, y) => 0.06 + 0.035 * (1 - (2 * x / w) ** 2) * (1 - (2 * y / d) ** 2);
  for (const [x0, y0, x1, y1] of [[-w / 2, -d / 2, w / 2, -d / 2], [w / 2, -d / 2, w / 2, d / 2], [w / 2, d / 2, -w / 2, d / 2], [-w / 2, d / 2, -w / 2, -d / 2]]) {
    a.sumar(barra(new THREE.Vector3(x0, y0, 0.012), new THREE.Vector3(x1, y1, 0.012), 0.008, 5), COL.grisOsc, mm);
  }
  for (const [x, y] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) a.sumar(caja(0.03, 0.03, 0.012, x, y, 0.006), COL.negro, mm);
  const paso = 0.06;
  for (let x = -w / 2 + paso; x < w / 2 - 0.01; x += paso) {
    const pts = []; for (let i = 0; i <= 6; i++) { const y = -d / 2 + d * i / 6; pts.push(new THREE.Vector3(x, y, i === 0 || i === 6 ? 0.012 : alto(x, y))); }
    a.sumar(tubo(pts, 0.0022, 10, null, 4).g, COL.negro, mm);
  }
  for (let y = -d / 2 + paso; y < d / 2 - 0.01; y += paso) {
    const pts = []; for (let i = 0; i <= 6; i++) { const x = -w / 2 + w * i / 6; pts.push(new THREE.Vector3(x, y, i === 0 || i === 6 ? 0.012 : alto(x, y) + 0.003)); }
    a.sumar(tubo(pts, 0.0022, 10, null, 4).g, COL.negro, mm);
  }
}

/** Hoja de procedimiento pegada con cinta en las esquinas. */
function hoja(a, c, u, v, giro, az) {
  const mm = marco(c, u, v, giro);
  a.sumar(caja(0.21, 0.297, 0.0006, 0, 0, 0.0003), COL.papel, mm, { ao: false });
  a.sumar(caja(0.18, 0.02, 0.0003, 0, 0.12, 0.0008), az.elegir([COL.azul, COL.rojo, COL.tinta]), mm, { ao: false });
  for (let k = 0; k < 14; k++) {
    const sangria = k % 4 === 0 ? 0 : 0.012;
    a.sumar(caja(az.entre(0.08, 0.16) - sangria, 0.003, 0.0003, -0.02 + sangria / 2, 0.095 - k * 0.0145, 0.0008), COL.tinta, mm, { ao: false });
  }
  a.sumar(caja(0.04, 0.04, 0.0003, 0.06, -0.11, 0.0008), COL.tinta, mm, { ao: false });            // un diagrama
  for (const [x, y] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) a.sumar(caja(0.035, 0.015, 0.0006, x * 0.1, y * 0.145, 0.0009, x * y * 0.6), 0xd9d4bf, mm, { ao: false });
}

/** Caja de conexión con su luz de estado. */
function cajaConexion(a, mm, az) {
  a.sumar(caja(0.07, 0.055, 0.032, 0, 0, 0.016), az.elegir([COL.gris, COL.grisOsc, COL.blanco]), mm);
  a.sumar(caja(0.05, 0.035, 0.002, 0, 0, 0.033), COL.grisOsc, mm);
  a.sumar(new THREE.SphereGeometry(0.0045, 6, 4).translate(0.022, 0.016, 0.033), az() < 0.8 ? COL.luzVerde : COL.luzAmbar, mm, { brillo: 1.4 });
  for (const s of [-1, 1]) a.sumar(new THREE.CylinderGeometry(0.003, 0.003, 0.004, 6).rotateX(Math.PI / 2).translate(s * 0.03, -0.02, 0.033), COL.plata, mm);
}

/** Mazo de cables a lo largo de U, en la banda v, por los tramos libres. Devuelve cuántos tramos puso. */
function mazo(a, c, v, az, casco) {
  const cuantos = 3 + Math.floor(az() * 3);
  const radios = Array.from({ length: cuantos }, () => az.entre(0.0028, 0.0055));
  const ancho = radios.reduce((s, r) => s + 2 * r, 0) + 0.004;
  const alto = Math.max(...radios) * 2 + 0.004;
  // tramos libres a lo largo de la banda
  const tramos = [];
  let inicio = null;
  for (let u = 0.05; u <= c.Lu - 0.05; u += CELDA) {
    const ok = libre(c, u, u + CELDA, v - ancho / 2 - 0.01, v + ancho / 2 + 0.01);
    if (ok && inicio === null) inicio = u;
    if ((!ok || u + CELDA > c.Lu - 0.05) && inicio !== null) { if (u - inicio > 0.45) tramos.push([inicio + 0.06, u - 0.06]); inicio = null; }
  }
  if (!tramos.length) return 0;
  const colores = radios.map(() => az.elegir(COL.cable));
  for (const [u0, u1] of tramos) {
    ocupar(c, u0 - 0.05, u1 + 0.05, v - ancho / 2 - 0.01, v + ancho / 2 + 0.01);
    let y = v - ancho / 2 + 0.002;
    radios.forEach((r, k) => {
      y += r;
      const pts = [];
      for (let u = u0; u <= u1 + 1e-6; u += Math.min(0.3, (u1 - u0) / 3)) pts.push(new THREE.Vector3(u, y + az.entre(-0.0012, 0.0012), r + 0.002 + az.entre(0, 0.0015)));
      if (pts[pts.length - 1].x < u1) pts.push(new THREE.Vector3(u1, y, r + 0.002));
      const segs = Math.max(4, Math.round((u1 - u0) / 0.12));
      a.sumar(tubo(pts, r, segs, null, 4).g, colores[k], c.matriz);
      y += r;
    });
    // precintos y abrazaderas
    for (let u = u0 + az.entre(0.1, 0.2); u < u1 - 0.05; u += az.entre(0.24, 0.34)) {
      a.sumar(caja(0.006, ancho + 0.004, alto + 0.002, u, v, alto / 2 + 0.001), az() < 0.7 ? COL.negro : COL.blanco, c.matriz);
    }
    for (let u = u0 + 0.05; u < u1; u += 0.5) {
      a.sumar(caja(0.022, ancho + 0.022, 0.004, u, v, alto + 0.003), COL.gris, c.matriz);
      for (const s of [-1, 1]) a.sumar(new THREE.CylinderGeometry(0.003, 0.003, 0.004, 6).rotateX(Math.PI / 2).translate(u, v + s * (ancho / 2 + 0.007), alto + 0.006), COL.plata, c.matriz);
    }
    // cajas en las puntas, donde entran los cables
    if (az() < 0.6 && libre(c, u1 + 0.005, u1 + 0.085, v - 0.04, v + 0.04)) { ocupar(c, u1, u1 + 0.09, v - 0.04, v + 0.04); cajaConexion(a, marco(c, u1 + 0.045, v), az); }
    if (az() < 0.4 && libre(c, u0 - 0.085, u0 - 0.005, v - 0.04, v + 0.04)) { ocupar(c, u0 - 0.09, u0, v - 0.04, v + 0.04); cajaConexion(a, marco(c, u0 - 0.045, v), az); }
  }
  return tramos.length;
}

/** Bolsa de tela acolchada, sujeta a la pared con dos elásticos cruzados. */
function bolsa(a, c, u, v, w, d, h, az) {
  const mm = marco(c, u, v, az() < 0.5 ? 0 : Math.PI);
  const color = az() < 0.75 ? az.elegir([COL.nomex, COL.nomex2]) : az.elegir([COL.celeste, 0xb9bdb2]);
  const g = new THREE.BoxGeometry(w, d, h, 8, 6, 3);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const qx = p.getX(i) / (w / 2), qy = p.getY(i) / (d / 2), qz = (p.getZ(i) + h / 2) / h;   // qz de 0 (pared) a 1
    const cx = 1 - qx * qx, cy = 1 - qy * qy;
    const lomo = 0.22 * h * cx * cy * qz;                       // la tela se infla arriba
    const panza = 1 + 0.07 * Math.sin(Math.PI * qz) * Math.min(cx + 0.3, 1) * Math.min(cy + 0.3, 1);
    const arruga = 0.006 * Math.sin(qx * 9.0 + qy * 3.0) * Math.sin(qy * 7.0 - qx * 2.0) * qz;   // la tela no es lisa
    p.setXYZ(i, p.getX(i) * (1 + 0.05 * cy * qz) * panza, p.getY(i) * (1 + 0.05 * cx * qz) * panza, p.getZ(i) + h / 2 + lomo + arruga);
  }
  for (const nombre of ['normal', 'uv']) g.deleteAttribute(nombre);
  const suave = mergeVertices(g, 1e-4);                         // normales suaves: tela, no caja
  suave.computeVertexNormals();
  a.sumar(suave, color, mm);
  const tope = h * 1.22;
  // costura de borde, manijas, bolsillo de la etiqueta y solapa de velcro
  const costura = [];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) costura.push(new THREE.Vector3(x * w * 0.5, y * d * 0.5, h * 0.97));
  for (let k = 0; k < 4; k++) a.sumar(barra(costura[k], costura[k + 1], 0.004, 4), new THREE.Color(color).multiplyScalar(0.82).getHex(), mm);
  for (const s of [-1, 1]) {
    const pts = [new THREE.Vector3(s * w * 0.52, -0.035, h * 0.6), new THREE.Vector3(s * (w * 0.52 + 0.03), 0, h * 0.62), new THREE.Vector3(s * w * 0.52, 0.035, h * 0.6)];
    a.sumar(tubo(pts, 0.006, 6, null, 4).g, COL.grisOsc, mm);
  }
  a.sumar(caja(0.13, 0.085, 0.003, -w * 0.12, 0, tope + 0.0015), COL.blanco, mm, { ao: false });
  a.sumar(caja(0.13, 0.014, 0.0008, -w * 0.12, 0.032, tope + 0.0035), az.elegir([COL.azul, COL.rojo, COL.amarillo, COL.verde]), mm, { ao: false });
  for (let b = 0; b < 12; b++) a.sumar(caja(az.entre(0.0015, 0.004), 0.03, 0.0005, -w * 0.12 - 0.045 + b * 0.0075, -0.012, tope + 0.0033), COL.tinta, mm, { ao: false });
  a.sumar(caja(w * 0.22, d * 0.8, 0.004, w * 0.3, 0, tope - 0.004), COL.velcro, mm);
  // elásticos: de un enganche en la pared, abrazando la bolsa, a otro enganche. El recorrido se calcula sobre la
  // misma forma inflada de la tela (lados con panza y lomo arriba), con un margen: antes eran 5 puntos sueltos
  // y el elástico cortaba la panza y la esquina de arriba de la bolsa.
  const sup = (qx, qy, qz) => {
    const cx = 1 - qx * qx, cy = 1 - qy * qy;
    const lomo = 0.22 * h * cx * cy * qz;
    const panza = 1 + 0.07 * Math.sin(Math.PI * qz) * Math.min(cx + 0.3, 1) * Math.min(cy + 0.3, 1);
    return new THREE.Vector3(qx * (w / 2) * (1 + 0.05 * cy * qz) * panza, qy * (d / 2) * (1 + 0.05 * cx * qz) * panza, qz * h + lomo);
  };
  const margen = 0.0042 + 0.008;                                 // radio del elástico + arrugas de la tela
  for (const s of [-1, 1]) {
    const qy0 = s * 0.56, qy1 = -s * 0.56;                       // cruza en diagonal, como antes
    const qyEn = (t) => qy0 + (qy1 - qy0) * t;                   // t de 0 (lado -X) a 1 (lado +X)
    const pts = [];
    const x0 = -w / 2 - 0.05, x1 = w / 2 + 0.05;
    pts.push(new THREE.Vector3(x0, qy0 * d / 2, 0.008));
    for (const qz of [0.2, 0.45, 0.7, 0.9]) pts.push(sup(-1, qy0, qz).add(new THREE.Vector3(-margen, 0, 0)));
    for (const qx of [-0.92, -0.7, -0.4, 0, 0.4, 0.7, 0.92]) {
      const t = (qx + 1) / 2;
      pts.push(sup(qx, qyEn(t), 1).add(new THREE.Vector3(qx * margen * 0.6, 0, margen)));
    }
    for (const qz of [0.9, 0.7, 0.45, 0.2]) pts.push(sup(1, qy1, qz).add(new THREE.Vector3(margen, 0, 0)));
    pts.push(new THREE.Vector3(x1, qy1 * d / 2, 0.008));
    a.sumar(tubo(pts, 0.0042, 40, null, 5).g, COL.negro, mm);
    for (const [x, y] of [[x0, qy0 * d / 2], [x1, qy1 * d / 2]]) {
      a.sumar(new THREE.TorusGeometry(0.009, 0.0025, 4, 8).rotateX(Math.PI / 2).translate(x, y, 0.009), COL.amarillo, mm);
      a.sumar(caja(0.02, 0.02, 0.004, x, y, 0.002), COL.grisOsc, mm);
    }
  }
}

/** Laptop en un brazo articulado. */
function laptop(a, c, u, v, az) {
  const giro = c.tipo === 'larga' ? az.entre(-0.3, 0.3) : 0;
  const mm = marco(c, u, v, giro);
  a.sumar(caja(0.10, 0.10, 0.012, -0.12, 0, 0.006), COL.grisOsc, mm);                     // placa de montaje
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.sumar(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 6).rotateX(Math.PI / 2).translate(-0.12 + x * 0.04, y * 0.04, 0.014), COL.plata, mm);
  const p0 = new THREE.Vector3(-0.12, 0, 0.012), codo = new THREE.Vector3(-0.05, 0.02, 0.15), p2 = new THREE.Vector3(0.05, 0, 0.2);
  a.sumar(barra(p0, codo, 0.014, 8), COL.gris, mm);
  a.sumar(barra(codo, p2, 0.012, 8), COL.gris, mm);
  for (const q of [p0, codo, p2]) a.sumar(new THREE.SphereGeometry(0.019, 8, 6).translate(q.x, q.y, q.z), COL.grisOsc, mm);
  // laptop: base y pantalla abierta a ~110°
  const base = new THREE.Matrix4().makeTranslation(0.05, 0, 0.215).multiply(new THREE.Matrix4().makeRotationY(-0.25));
  const mb = mm.clone().multiply(base);
  a.sumar(caja(0.32, 0.23, 0.02, 0, 0, 0.01), COL.negro, mb);
  a.sumar(caja(0.27, 0.11, 0.002, 0, 0.03, 0.021), 0x2c2e33, mb);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) a.sumar(caja(0.017, 0.017, 0.002, -0.12 + i * 0.022, 0.065 - j * 0.023, 0.0225), 0x3a3d43, mb);
  a.sumar(caja(0.08, 0.05, 0.001, 0, -0.07, 0.0205), 0x30333a, mb);
  a.sumar(new THREE.SphereGeometry(0.0035, 6, 4).translate(0, -0.0, 0.023), COL.rojo, mb);   // el puntero rojo del teclado
  const mp = mb.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.115, 0.02)).multiply(new THREE.Matrix4().makeRotationX(1.92));
  a.sumar(caja(0.32, 0.21, 0.008, 0, 0.105, 0.004), COL.negro, mp);
  // la cara de adentro de la tapa (la que mira al teclado) es +Z: ahí va la pantalla, encendida
  a.sumar(caja(0.29, 0.18, 0.001, 0, 0.105, 0.0085), COL.pantalla, mp, { brillo: 1.6, ao: false });
  a.sumar(caja(0.29, 0.016, 0.0006, 0, 0.187, 0.0093), 0x6fa0e0, mp, { brillo: 1.2, ao: false });
  for (let k = 0; k < 7; k++) a.sumar(caja(az.entre(0.08, 0.22), 0.006, 0.0006, -0.04 + az.entre(-0.02, 0.02), 0.16 - k * 0.018, 0.0093), k === 2 ? COL.luzVerde : 0xd8e6f6, mp, { brillo: 1.2, ao: false });
  // cable de la laptop a la pared, con su lazo
  const pts = [new THREE.Vector3(0.2, -0.08, 0.2), new THREE.Vector3(0.22, -0.12, 0.12), new THREE.Vector3(0.15, -0.16, 0.05), new THREE.Vector3(0.08, -0.17, 0.006)];
  const { g, f } = tubo(pts, 0.003, 14, (t) => Math.sin(Math.PI * t) * 0.5, 4);
  a.sumar(g, COL.negro, mm, { mov: f, fase: az() });
}

/** Objeto atado a la pared con un cordón, que flota y gira despacio. */
function atado(a, c, u, v, h, az) {
  const mm = marco(c, u, v);
  const fase = az();
  a.sumar(caja(0.05, 0.05, 0.003, 0, 0, 0.0015), COL.velcro, mm);
  a.sumar(new THREE.TorusGeometry(0.006, 0.0018, 4, 8).translate(0, 0, 0.006), COL.plata, mm);
  const extremo = new THREE.Vector3(0.06, 0.04, h);
  // cordón: de la pared al objeto, con la panza que da la holgura (se mece más cuanto más lejos de la pared)
  const pts = [new THREE.Vector3(0, 0, 0.006), new THREE.Vector3(0.05, -0.01, h * 0.45), extremo.clone().add(new THREE.Vector3(-0.01, 0.0, -0.01)), extremo];
  const { g, f } = tubo(pts, 0.0016, 16, (t) => t, 4);
  a.sumar(g, az.elegir([COL.naranja, COL.azul, COL.negro]), mm, { mov: f, fase });
  const tipo = az.elegir(['lapicera', 'linterna', 'tarjeta', 'marcador']);
  const pivoteMundo = extremo.clone().applyMatrix4(mm);
  const mo = mm.clone().multiply(new THREE.Matrix4().makeTranslation(extremo.x + 0.05, extremo.y, extremo.z))
    .multiply(new THREE.Matrix4().makeRotationY(az.entre(-0.8, 0.8))).multiply(new THREE.Matrix4().makeRotationX(az.entre(-0.6, 0.6)));
  PEQUENOS[tipo](a, mo, az, { giro: 0, mov: 1, fase, pivote: pivoteMundo, ao: false });
}

/** Lazo de cable suelto entre dos cajas de conexión: sale de la pared y vuelve. */
function lazo(a, c, u, v, L, az) {
  const fase = az();
  cajaConexion(a, marco(c, u - L / 2, v), az);
  cajaConexion(a, marco(c, u + L / 2, v), az);
  const salto = az.entre(0.1, 0.18), lado = az.entre(-0.045, 0.045);
  const pts = [new THREE.Vector3(u - L / 2 + 0.02, v, 0.034), new THREE.Vector3(u - L * 0.3, v + lado, salto * 0.8), new THREE.Vector3(u, v + lado * 1.4, salto),
    new THREE.Vector3(u + L * 0.3, v + lado, salto * 0.8), new THREE.Vector3(u + L / 2 - 0.02, v, 0.034)];
  const { g, f } = tubo(pts, az.entre(0.0035, 0.005), 24, (t) => Math.sin(Math.PI * t), 5);
  a.sumar(g, az.elegir(COL.cable), c.matriz, { mov: f, fase });
}

// ------------------------------------------------------------------------------------------------ materiales

/**
 * Suma al material el movimiento de lo que flota: cables y cordones se mecen (aMov), los objetos atados
 * además giran despacio alrededor de su punto de enganche (aPivote) y las pantallas y luces brillan (aBrillo).
 * Movimiento lento (períodos de 15 a 40 s) y de pocos centímetros: se nota sin marear.
 */
export function conMovimiento(material, uniforms) {
  const m = material;
  const previo = m.onBeforeCompile;
  m.vertexColors = true;
  m.onBeforeCompile = (shader, renderer) => {
    if (previo) previo.call(m, shader, renderer);
    shader.uniforms.uTiempo = uniforms.uTiempo;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTiempo;
attribute float aMov;
attribute float aFase;
attribute float aBrillo;
attribute vec4 aPivote;
varying float vBrillo;
mat3 artigasGiro(float fase) {
  float t = uTiempo + fase * 40.0;
  float a = sin(t * 0.21 + fase * 6.3) * 0.22, b = sin(t * 0.16 + fase * 2.1) * 0.16;
  float ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  return mat3(ca, 0.0, -sa, 0.0, 1.0, 0.0, sa, 0.0, ca) * mat3(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
if (aPivote.w > 0.5) objectNormal = artigasGiro(aFase) * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vBrillo = aBrillo;
if (aPivote.w > 0.5) transformed = aPivote.xyz + artigasGiro(aFase) * (transformed - aPivote.xyz);
{
  // un objeto atado se mueve entero (la fase sale de su pivote); un cable, con una onda a lo largo
  float t = uTiempo + aFase * 40.0;
  vec3 ref = aPivote.w > 0.5 ? aPivote.xyz : transformed;
  transformed += vec3(sin(t * 0.37 + ref.z * 2.0), sin(t * 0.29 + 1.7), sin(t * 0.23 + 0.6 + ref.x * 2.0)) * 0.022 * aMov;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrillo;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBrillo;');
  };
  const clave = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => `${clave()}-artigas-realismo`;
  m.needsUpdate = true;
  return m;
}

/** Polvo: puntos chicos y tenues que derivan despacio y brillan un poco a la luz de las tiras. */
function materialPolvo(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTiempo: uniforms.uTiempo },
    vertexShader: `
      uniform float uTiempo;
      attribute float aFase;
      varying float vAlfa;
      void main() {
        float t = uTiempo * 0.05 + aFase * 100.0;
        vec3 p = position + vec3(sin(t * 0.9), sin(t * 0.7 + 2.0), sin(t * 0.5 + 4.0)) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = clamp(5.0 / max(d, 0.2), 1.0, 4.0);
        vAlfa = (0.25 + 0.2 * sin(t * 3.0 + aFase * 30.0)) * smoothstep(3.2, 0.6, d);
      }`,
    fragmentShader: `
      varying float vAlfa;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.1, length(c)) * vAlfa;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * a, a);
      }`,
  });
}
