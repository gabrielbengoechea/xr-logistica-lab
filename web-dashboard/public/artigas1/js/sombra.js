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
   * Firma de lo que se mueve: si cambia, hay que volver a dibujar. Se le pasan los objetos móviles; se suman sus
   * matrices de mundo y la dirección del sol.
   */
  static firma(sol, moviles) {
    let f = sol.x * 13.1 + sol.y * 7.7 + sol.z * 3.3;
    for (const o of moviles) {
      if (!o || !o.visible) continue;
      const e = o.matrixWorld.elements;
      f += e[0] * 1.3 + e[2] * 2.1 + e[5] * 0.7 + e[8] * 1.7 + e[12] * 0.91 + e[13] * 1.13 + e[14] * 0.57;
    }
    return f;
  }

  /**
   * Vuelve a dibujar el mapa si cambió algo (como mucho `hz` veces por segundo).
   * @param {number} dt @param {THREE.Vector3} sol  Hacia el sol (unitario). @param {THREE.Object3D[]} moviles
   * @returns {boolean} true si dibujó.
   */
  actualizar(dt, sol, moviles) {
    this._reloj += dt;
    const firma = SombraSolar.firma(sol, moviles);
    if (Math.abs(firma - this._firma) < 1e-5 || this._reloj < this.intervalo) return false;
    this._firma = firma;
    this._reloj = 0;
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
    float suma = texture(uSombraMapa, vec3(s.xy, z)) * 2.0;
    suma += texture(uSombraMapa, vec3(s.xy + vec2(t, t * 0.4), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(-t * 0.4, t), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(-t, -t * 0.4), z));
    suma += texture(uSombraMapa, vec3(s.xy + vec2(t * 0.4, -t), z));
    return suma / 6.0;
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
