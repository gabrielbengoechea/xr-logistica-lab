// Sombras del sol sobre el exterior de la estación.
//
// En órbita no hay aire que reparta la luz: lo que no ve el sol queda casi negro, solo con el resplandor azulado
// de la Tierra. Esa sombra dura es lo que más hace creíble el exterior (la viga sobre el casco, las alas sobre
// el radiador, el astronauta sobre la esclusa). Hasta ahora solo se calculaba la sombra de los cascos, con una
// cuenta exacta en el shader; esto agrega la de todo lo demás.
//
// Es un mapa de profundidad visto desde el sol, con una cámara ortográfica ajustada a la estación. Se vuelve a
// dibujar solo cuando algo cambia (el sol, las alas, las antenas, el brazo, el astronauta) y como mucho
// `hz` veces por segundo: casi todo el tiempo cuesta cero. El pase dibuja solo la capa CAPA_SOMBRA, con un
// material mínimo (sin color) y sin la Tierra ni el interior.
import * as THREE from 'three';

/** Capa de three.js de lo que proyecta sombra en el exterior. */
export const CAPA_SOMBRA = 6;
const _cero = new THREE.Vector3();

/** ¿Corre en un visor autónomo (Quest y similares)? Ahí la sombra se muestrea con una sola lectura. */
export const VISOR_AUTONOMO = typeof navigator !== 'undefined' && /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent || '');

export class SombraSolar {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} escena
   * @param {{tam?: number, hz?: number}} [o]
   */
  constructor(renderer, escena, { tam = 2048, hz = 5 } = {}) {
    this.renderer = renderer;
    this.escena = escena;
    this.tam = tam;
    this.intervalo = 1 / hz;
    const profundidad = new THREE.DepthTexture(tam, tam);
    profundidad.type = THREE.UnsignedIntType;
    profundidad.compareFunction = THREE.LessEqualCompare;   // muestreo con comparación: filtrado en el hardware
    profundidad.minFilter = THREE.LinearFilter;
    profundidad.magFilter = THREE.LinearFilter;
    this.objetivo = new THREE.WebGLRenderTarget(tam, tam, {
      format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: true, depthTexture: profundidad,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
    });
    this.camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    this.camara.layers.set(CAPA_SOMBRA);
    this.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    /** Uniformes que comparten los materiales que reciben sombra. */
    this.uniforms = {
      uSombraMapa: { value: profundidad },
      uSombraMatriz: { value: new THREE.Matrix4() },
      uSombraTexel: { value: 1 / tam },
      uSombraActiva: { value: 0 },
    };
    this._caja = new THREE.Box3();
    this._firma = NaN;
    this._reloj = Infinity;
    this.dibujos = 0;
    this._bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  }

  /** Marca un objeto (y todo lo que tiene adentro) como proyector de sombra. */
  proyectar(objeto) {
    objeto.traverse((o) => o.layers.enable(CAPA_SOMBRA));
  }

  /** Caja del mundo que tiene que cubrir el mapa (la estación con sus alas). */
  cubrir(caja) {
    this._caja.copy(caja);
  }

  /**
   * Firma de lo que se mueve: si cambia, hay que volver a dibujar. Es un número entero hecho con valores
   * redondeados: el sol cada 0,25° y cada objeto móvil cada 1 cm y cada ~0,6°. Así un ala que sigue al sol con
   * un movimiento imperceptible no obliga a redibujar en cada cuadro: el mapa se rehace solo cuando el cambio se
   * llegaría a ver. (Antes se redibujaba 5 veces por segundo sin parar: eran los tirones del exterior.)
   */
  static firma(sol, moviles) {
    const q = (v, paso) => Math.round(v / paso);
    let f = q(sol.x, 0.0044) * 73856093 ^ q(sol.y, 0.0044) * 19349663 ^ q(sol.z, 0.0044) * 83492791;
    let k = 1;
    for (const o of moviles) {
      k++;
      if (!o || !o.visible) continue;
      const e = o.matrixWorld.elements;
      const h = (q(e[0], 0.01) * 31 + q(e[2], 0.01) * 37 + q(e[5], 0.01) * 41 + q(e[8], 0.01) * 43 + q(e[9], 0.01) * 47
        + q(e[12], 0.01) * 53 + q(e[13], 0.01) * 59 + q(e[14], 0.01) * 61) | 0;
      f = (f ^ Math.imul(h, 2654435761 + k * 2)) | 0;
    }
    return f;
  }

  /**
   * Vuelve a dibujar el mapa si cambió algo. Lo rápido (el brazo, lo que lleva) como mucho `hz` veces por
   * segundo; el sol y lo lento (las alas mientras se orientan, las antenas) como mucho una vez por segundo: una
   * sombra que se corre medio grado cada un segundo no se nota, y cada redibujo es un pase entero de la estación.
   * @param {number} dt @param {THREE.Vector3} sol  Hacia el sol (unitario). @param {THREE.Object3D[]} moviles
   * @param {THREE.Object3D[]} [lentos]
   * @returns {boolean} true si dibujó.
   */
  actualizar(dt, sol, moviles, lentos = []) {
    this._reloj += dt;
    this._relojLento = (this._relojLento ?? Infinity) + dt;
    const rapida = SombraSolar.firma(_cero, moviles);
    const lenta = SombraSolar.firma(sol, lentos);
    const cambioRapido = rapida !== this._firma && this._reloj >= this.intervalo;
    const cambioLento = lenta !== this._firmaLenta && this._relojLento >= 1;
    if (!cambioRapido && !cambioLento) return false;
    this._firma = rapida;
    this._firmaLenta = lenta;
    this._reloj = 0;
    this._relojLento = 0;
    this.dibujar(sol);
    return true;
  }

  /** Ajusta la cámara del sol a la caja y dibuja la profundidad. */
  dibujar(sol) {
    const c = this._caja.getCenter(new THREE.Vector3());
    const radio = this._caja.getSize(new THREE.Vector3()).length() / 2;
    const cam = this.camara;
    cam.position.copy(c).addScaledVector(sol, radio + 5);
    cam.up.set(0, 0, 1);
    if (Math.abs(sol.z) > 0.95) cam.up.set(0, 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    // ventana ajustada a las 8 esquinas de la caja vistas desde el sol (aprovecha mejor la resolución)
    const inv = cam.matrixWorldInverse;
    const p = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? this._caja.max.x : this._caja.min.x, i & 2 ? this._caja.max.y : this._caja.min.y, i & 4 ? this._caja.max.z : this._caja.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    cam.left = x0 - 0.2; cam.right = x1 + 0.2; cam.bottom = y0 - 0.2; cam.top = y1 + 0.2;
    cam.near = Math.max(0.05, -z1 - 0.5); cam.far = -z0 + 0.5;
    cam.updateProjectionMatrix();
    this.uniforms.uSombraMatriz.value.multiplyMatrices(this._bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.uniforms.uSombraTexel.value = 1 / this.tam;

    const r = this.renderer;
    const antes = { objetivo: r.getRenderTarget(), xr: r.xr.enabled, fondo: this.escena.background, override: this.escena.overrideMaterial, auto: r.autoClear };
    // en el visor three reemplaza la cámara por la del casco: el pase de sombra va con XR apagado un instante
    r.xr.enabled = false;
    this.escena.background = null;
    this.escena.overrideMaterial = this.material;
    r.setRenderTarget(this.objetivo);
    r.autoClear = true;
    r.clear(true, true, false);
    r.render(this.escena, cam);
    r.setRenderTarget(antes.objetivo);
    r.xr.enabled = antes.xr;
    r.autoClear = antes.auto;
    this.escena.background = antes.fondo;
    this.escena.overrideMaterial = antes.override;
    this.uniforms.uSombraActiva.value = 1;
    this.dibujos++;
  }

  dispose() {
    this.objetivo.dispose();
    this.material.dispose();
  }
}

/**
 * GLSL para leer el mapa: devuelve 1 iluminado y 0 en sombra, con 5 muestras filtradas (bordes suaves de unos
 * 3 cm, como la penumbra de un sol de medio grado a pocos metros). `n` es la normal que mira a la cámara; el
 * punto se corre sobre ella para que una cara no se sombree a sí misma (acné).
 */
export const GLSL_SOMBRA = `
  uniform sampler2DShadow uSombraMapa;
  uniform mat4 uSombraMatriz;
  uniform float uSombraTexel;
  uniform float uSombraActiva;
  float sombraMapa(vec3 w, vec3 n, float ns) {
    if (uSombraActiva < 0.5) return 1.0;
    vec3 p = w + n * (0.025 + 0.035 * (1.0 - clamp(ns, 0.0, 1.0)));
    vec4 s = uSombraMatriz * vec4(p, 1.0);
    if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
    float z = s.z - 0.0006;
    float t = uSombraTexel * 1.5;
  #ifdef SOMBRA_LIVIANA
    // visor autónomo: una sola muestra (el filtrado del hardware ya promedia 2 × 2): 5 veces menos lecturas
    return texture(uSombraMapa, vec3(s.xy, z));
  #else
    float suma = texture(uSombraMapa, vec3(s.xy, z)) * 2.0;
    suma += texture(uSombraMapa, vec3(s.xy + vec2(t, t * 0.4), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(-t * 0.4, t), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(-t, -t * 0.4), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(t * 0.4, -t), z));
    return suma / 6.0;
  #endif
  }
`;

/**
 * Cuánto sol le llega a un punto: 0 si la Tierra lo tapa (eclipse orbital), 1 a pleno sol, con una franja suave
 * que hace de penumbra y de luz rojiza que cruza la atmósfera.
 * @param {THREE.Vector3} punto @param {THREE.Vector3} sol @param {{centro: THREE.Vector3, radio: number}} tierra
 */
export function luzDelSol(punto, sol, tierra) {
  const ox = tierra.centro.x - punto.x, oy = tierra.centro.y - punto.y, oz = tierra.centro.z - punto.z;
  const delante = ox * sol.x + oy * sol.y + oz * sol.z;          // cuánto avanza el rayo hacia el sol hasta el centro
  if (delante <= 0) return 1;                                    // la Tierra queda detrás: no tapa
  const d2 = ox * ox + oy * oy + oz * oz - delante * delante;     // distancia del rayo al centro, al cuadrado
  const d = Math.sqrt(Math.max(0, d2));
  const r = tierra.radio;
  return THREE.MathUtils.smoothstep(d, r * 0.998, r * 1.012);
}
