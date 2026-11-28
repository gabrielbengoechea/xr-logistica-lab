// Entorno orbital: la Tierra al atardecer, la atmósfera, el sol y el campo de estrellas.
//
// La Tierra no depende de la malla para verse redonda. La malla (un casquete liviano) solo marca qué píxeles
// hay que calcular; en cada píxel el shader cruza el rayo de la cámara con una esfera matemática. Así:
//  - la silueta es un círculo perfecto, sin facetas, con el borde suavizado;
//  - la normal, el terminador día/noche y la bruma se calculan por píxel sobre la esfera, no interpolando
//    entre vértices (esa interpolación, con triángulos de 65 m a 63 m de la cámara, era la «sombra poligonal»);
//  - la atmósfera sale del mismo rayo: no hace falta una segunda esfera transparente.
//
// Geografía: dos capas en proyección azimutal de Lambert centrada en el nadir (ver artigas1-vr/Blender/tierra.py),
// cada una con textura de día y de luces nocturnas. Las luces usan las mismas coordenadas que el terreno, así
// que quedan pegadas a la superficie. Costo: 1 llamada de dibujo para la Tierra y la atmósfera, 1 para las
// estrellas y 1 para el sol. Por píxel, la capa de detalle, las nubes y el resto de la superficie se calculan
// solo donde hacen falta (ver el shader): desde afuera la Tierra ocupa media pantalla y era lo más caro.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

/** Centro y radio de la Tierra en el mundo: 400 km de altura a escala (63 m sobre una esfera de 1000 m). */
export const TIERRA = { centro: new THREE.Vector3(0, -1065.2944, 2.11), radio: 1000 };
/** Radio angular de cada capa de textura (grados). Tienen que coincidir con tierra.py. */
const RADIO_BASE = 30.0;
const RADIO_DETALLE = 5.5;
const rho = (grados) => 2 * Math.sin(THREE.MathUtils.degToRad(grados) / 2);

/**
 * Dirección hacia el sol, en el mundo (Y arriba, este = +X, norte = -Z; la estación mira al nadir en -Y).
 * Atardecer de noviembre en el Río de la Plata: el sol se pone por el oeste-suroeste (acimut ~249°) y ya
 * está 2,5° bajo el horizonte del suelo. A 400 km de altura la estación lo sigue viendo, bajo, sobre el limbo.
 */
export const SOL = (() => {
  const altura = THREE.MathUtils.degToRad(-2.5);
  const horizontal = new THREE.Vector3(-0.934, 0, 0.358).normalize();
  return horizontal.multiplyScalar(Math.cos(altura)).add(new THREE.Vector3(0, Math.sin(altura), 0)).normalize();
})();
/**
 * Color de la luz del sol que llega a la estación. Abajo, en el Río de la Plata, ya se puso; pero a 400 km de
 * altura el horizonte baja unos 20°, así que la estación lo ve a ~17° y su luz no cruza la atmósfera de canto:
 * llega casi blanca. (Antes era anaranjada, como en el suelo, y el exterior se veía de cartón.)
 */
export const COLOR_SOL = new THREE.Color(1.0, 0.965, 0.915);

const VERT_TIERRA = `
  varying vec3 vMundo;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vMundo = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const FRAG_TIERRA = `
  precision highp float;
  uniform vec3 uCentro;
  uniform float uRadio;
  uniform vec3 uSol;
  uniform mat3 uGiro;            // mundo -> marco de la textura (incluye la deriva de la órbita)
  uniform sampler2D uBaseDia;
  uniform sampler2D uBaseNoche;
  uniform sampler2D uDetDia;
  uniform sampler2D uDetNoche;
  uniform vec2 uRho;             // radio de cada capa en el plano de Lambert (base, detalle)
  varying vec3 vMundo;

  const float ALTURA_ATM = 0.0042;                 // altura de escala visual de la atmósfera, en radios (~27 km)
  const vec3 AZUL = vec3(0.26, 0.50, 1.0);
  const vec3 NARANJA = vec3(1.0, 0.42, 0.12);

  // Nubes: ruido de valor en 3D sobre la esfera, en el marco de la textura (giran con la Tierra). Tres octavas,
  // estiradas en el sentido de los paralelos como los frentes de latitudes medias. No son datos meteorológicos.
  float azarN(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float ruidoN(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(azarN(i), azarN(i + vec3(1, 0, 0)), f.x), mix(azarN(i + vec3(0, 1, 0)), azarN(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(azarN(i + vec3(0, 0, 1)), azarN(i + vec3(1, 0, 1)), f.x), mix(azarN(i + vec3(0, 1, 1)), azarN(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float nubes(vec3 nl, float fino) {
    vec3 q = nl * vec3(1.0, 1.0, 1.8);
    float v = ruidoN(q * 14.0) * 0.55 + ruidoN(q * 37.0 + 3.1) * 0.30;
    v += ruidoN(q * 95.0 + 7.7) * 0.15 * (1.0 - smoothstep(0.004, 0.02, fino));   // la octava fina se apaga lejos
    return smoothstep(0.50, 0.74, v);
  }

  // color del cielo visto desde afuera según el sol en ese punto: azul de día, franja cálida en el terminador
  vec3 cieloEn(float mu) {
    float dia = smoothstep(-0.10, 0.25, mu);
    float ocaso = exp(-pow((mu - 0.03) / 0.075, 2.0));
    return AZUL * dia + NARANJA * ocaso * 0.55 + vec3(0.05, 0.07, 0.16) * smoothstep(-0.35, -0.05, mu) * (1.0 - dia);
  }

  void main() {
    vec3 o = (cameraPosition - uCentro) / uRadio;   // cámara en radios terrestres
    vec3 r = normalize(vMundo - cameraPosition);
    float b = dot(o, r);
    if (b > 0.0) discard;                            // la Tierra queda detrás
    float oo = dot(o, o);
    float p = sqrt(max(oo - b * b, 0.0));           // distancia mínima del rayo al centro (1 = roza la superficie)
    float fino = max(fwidth(p), 1e-5);
    float cobertura = 1.0 - smoothstep(1.0 - fino, 1.0 + fino, p);

    // ---- superficie: punto de la esfera que ve este píxel
    float t = -b - sqrt(max(1.0 - p * p, 0.0));
    vec3 n = normalize(o + r * t);
    float mu = dot(n, uSol);
    vec3 nl = uGiro * n;                             // este, arriba (nadir), sur
    vec2 plano = sqrt(2.0 / (1.0 + max(nl.y, -0.9))) * vec2(nl.x, -nl.z);
    vec2 uvB = 0.5 + plano / (2.0 * uRho.x);
    vec2 uvD = 0.5 + plano / (2.0 * uRho.y);
    // La capa base se lee siempre, fuera de los «if»: el horizonte (la vista más rasante) queda con su filtrado
    // de siempre. La de detalle (Uruguay y el Río de la Plata, cerca del nadir) solo donde se usa: sus derivadas
    // se toman acá, con todos los píxeles juntos, porque adentro de un «if» no valen y el mip saldría mal. Lo
    // demás de la superficie (detalle, nubes, brillo, bruma) se salta fuera del disco, en la franja de atmósfera.
    vec3 baseDia = texture2D(uBaseDia, uvB).rgb;
    vec2 baseNoche = texture2D(uBaseNoche, uvB).rg;
    vec2 dxD = dFdx(uvD), dyD = dFdy(uvD);
    float finoN = fwidth(nl.x) + fwidth(nl.y);
    float enDetalle = 1.0 - smoothstep(0.78, 0.97, length(plano) / uRho.y);
    float pesoNube = smoothstep(1.05, 1.7, length(plano) / uRho.y) * 0.75;
    vec3 color = vec3(0.0);
    float rasante = pow(1.0 - max(dot(n, -r), 0.0), 4.0);
    if (cobertura > 0.0) {
      vec3 albedo = baseDia;
      vec2 nocheAgua = baseNoche;
      if (enDetalle > 0.0) {
        albedo = mix(albedo, textureGrad(uDetDia, uvD, dxD, dyD).rgb, enDetalle);
        nocheAgua = mix(nocheAgua, textureGrad(uDetNoche, uvD, dxD, dyD).rg, enDetalle);
      }
      float luz = pow(nocheAgua.r, 2.6);               // rojo: luces urbanas (la textura guarda la raíz; algo más de contraste)
      float agua = nocheAgua.g;                        // verde: mar, ríos, lagos y embalses
      // nubes sutiles fuera de la zona de detalle: Uruguay, el Río de la Plata y Buenos Aires quedan despejados
      float nube = pesoNube > 0.0 ? nubes(nl, finoN) * pesoNube : 0.0;
      albedo = mix(albedo, vec3(0.50, 0.51, 0.53), nube);
      agua *= 1.0 - nube;
      luz *= 1.0 - 0.8 * nube;

      float dia = smoothstep(-0.08, 0.22, mu);
      vec3 colorSol = mix(vec3(1.0, 0.40, 0.14), vec3(1.0, 0.96, 0.90), smoothstep(0.0, 0.32, mu));
      color = albedo * colorSol * dia * 2.1;
      // crepúsculo: el terreno recibe la luz del cielo y el agua lo refleja (por eso ríos y embalses se destacan)
      float crepusculo = smoothstep(-0.30, 0.0, mu) * (1.0 - dia);
      color += mix(albedo * vec3(0.40, 0.41, 0.47), vec3(0.050, 0.075, 0.140) + albedo * 0.10, agua) * crepusculo;
      color += vec3(1.0, 0.62, 0.34) * agua * dia * (1.0 - dia) * 0.10;                       // reflejo cálido en el terminador
      color += albedo * 0.012;
      // brillo del sol sobre el agua (mar, Río de la Plata, embalses): un reflejo concentrado y un lustre ancho y
      // débil alrededor. Solo en el lado iluminado; con el sol bajo queda cálido y cerca del borde, como en las
      // fotos desde la órbita. La tierra firme no brilla.
      vec3 medio = normalize(uSol - r);
      float nh = max(dot(n, medio), 0.0);
      float brillo = (pow(nh, 220.0) * 0.9 + pow(nh, 24.0) * 0.05) * agua * smoothstep(-0.02, 0.10, mu);
      color += colorSol * brillo;
      float noche = smoothstep(0.03, -0.09, mu);       // las ciudades se encienden a medida que entran en la noche
      color += vec3(1.0, 0.60, 0.24) * luz * noche * 3.0;
      // bruma: más atmósfera cuanto más rasante se mira
      vec3 cielo = cieloEn(mu);
      color = mix(color, cielo, rasante * 0.62) + cielo * 0.03;
    }

    // ---- atmósfera por fuera del disco: se apaga con la altura del rayo
    vec3 nAtm = normalize(o - r * b);
    float densidad = exp(-max(p - 1.0, 0.0) / ALTURA_ATM);
    float haciaElSol = pow(max(dot(r, uSol), 0.0), 10.0);                                    // resplandor del ocaso
    vec3 atm = (cieloEn(dot(nAtm, uSol)) * 1.15 + vec3(1.0, 0.50, 0.18) * haciaElSol * 1.6) * densidad;
    color += vec3(1.0, 0.46, 0.16) * haciaElSol * rasante * 0.5;
    float alfaAtm = clamp(densidad * 0.9, 0.0, 1.0);

    gl_FragColor = vec4(mix(atm, color, cobertura), mix(alfaAtm, 1.0, cobertura));   // color premultiplicado
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Carga las cuatro texturas de la Tierra.
 * @param {THREE.LoadingManager} manager
 * @param {number} anisotropia
 */
/**
 * Texturas de la Tierra. Primero prueba las KTX2 (Basis Universal: en el visor quedan comprimidas en la GPU, en
 * ASTC, y ocupan una cuarta parte o menos que una WebP descomprimida); si el navegador no puede, o con
 * `?ktx2=no` en la dirección, usa las WebP de siempre. Las KTX2 salen de artigas1-vr/Tools/texturas-ktx2.
 * @param {THREE.LoadingManager} manager
 * @param {number} anisotropia
 * @param {THREE.WebGLRenderer|null} renderer  Hace falta para saber qué formatos comprimidos acepta la GPU.
 */
export function cargarTexturasTierra(manager, anisotropia = 4, renderer = null) {
  const loader = new THREE.TextureLoader(manager);
  const sinKtx2 = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ktx2') === 'no';
  const ktx2 = renderer && !sinKtx2 ? new KTX2Loader(manager).setTranscoderPath('./vendor/addons/libs/basis/').detectSupport(renderer) : null;
  const una = async (nombre, color) => {
    let t = null;
    if (ktx2) {
      try { t = await ktx2.loadAsync(`./${nombre}.ktx2`); } catch (e) { console.warn(`${nombre}.ktx2: ${e.message}; se usa la WebP`); }
    }
    if (!t) t = await loader.loadAsync(`./${nombre}.webp`);
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;   // la de noche lleva datos, no color
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = anisotropia;                      // la Tierra se mira casi siempre de costado
    t.needsUpdate = true;
    return t;
  };
  return Promise.all([
    una('tierra_base_dia', true), una('tierra_base_noche', false),
    una('tierra_detalle_dia', true), una('tierra_detalle_noche', false),
  ]).then(([baseDia, baseNoche, detDia, detNoche]) => {
    if (ktx2) ktx2.dispose();                        // libera los workers del transcodificador
    return { baseDia, baseNoche, detDia, detNoche, formato: baseDia.isCompressedTexture ? 'ktx2' : 'webp' };
  });
}

function crearTierra(tex) {
  const giro = new THREE.Matrix3();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCentro: { value: TIERRA.centro.clone() },
      uRadio: { value: TIERRA.radio },
      uSol: { value: SOL.clone() },
      uGiro: { value: giro },
      uBaseDia: { value: tex.baseDia },
      uBaseNoche: { value: tex.baseNoche },
      uDetDia: { value: tex.detDia },
      uDetNoche: { value: tex.detNoche },
      uRho: { value: new THREE.Vector2(rho(RADIO_BASE), rho(RADIO_DETALLE)) },
    },
    vertexShader: VERT_TIERRA,
    fragmentShader: FRAG_TIERRA,
    transparent: true,                               // se dibuja después de la estación: solo los píxeles que se ven
    depthWrite: false,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  // Casquete que envuelve la esfera y su atmósfera vistas desde la estación (24° alrededor del nadir, 3 % más alto).
  const g = new THREE.SphereGeometry(TIERRA.radio * 1.03, 72, 18, 0, Math.PI * 2, 0, THREE.MathUtils.degToRad(24));
  const malla = new THREE.Mesh(g, material);
  malla.position.copy(TIERRA.centro);
  malla.name = 'Tierra';
  malla.frustumCulled = false;
  malla.renderOrder = -1;
  malla.matrixAutoUpdate = false;
  malla.updateMatrix();
  return { malla, giro };
}

/**
 * Campo de estrellas: una sola llamada de dibujo. Puntos chicos (1 a 2,6 px) con brillo y tinte propios;
 * un tercio se concentra en una banda inclinada, como la Vía Láctea, para que el cielo no sea uniforme.
 */
export function crearEstrellas(cantidad = 4200, radio = 2300) {
  // generador determinista: las estrellas quedan en el mismo lugar en cada visita
  let s = 20261112;
  const azar = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const pos = new Float32Array(cantidad * 3);
  const dato = new Float32Array(cantidad * 2);       // brillo, tinte
  const polo = new THREE.Vector3(0.48, 0.62, 0.62).normalize();   // eje de la banda
  const u = new THREE.Vector3(1, 0, 0).cross(polo).normalize();
  const w = new THREE.Vector3().crossVectors(polo, u);
  const v = new THREE.Vector3();
  for (let i = 0; i < cantidad; i++) {
    const enBanda = azar() < 0.34;
    const a = azar() * Math.PI * 2;
    // altura sobre el plano: uniforme en toda la esfera o apretada contra la banda
    const y = enBanda ? (azar() + azar() + azar() - 1.5) * 0.22 : azar() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    v.copy(u).multiplyScalar(Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r).addScaledVector(polo, y).multiplyScalar(radio);
    pos[i * 3] = v.x;
    pos[i * 3 + 1] = v.y;
    pos[i * 3 + 2] = v.z;
    dato[i * 2] = Math.pow(azar(), enBanda ? 7 : 5);  // muchas tenues, pocas brillantes
    dato[i * 2 + 1] = azar();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aDato', new THREE.BufferAttribute(dato, 2));
  const m = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    uniforms: { uEscala: { value: 1 } },
    vertexShader: `
      attribute vec2 aDato;
      uniform float uEscala;
      varying vec3 vColor;
      void main() {
        float b = 0.22 + 0.78 * aDato.x;
        vColor = mix(vec3(1.0, 0.84, 0.70), vec3(0.74, 0.85, 1.0), aDato.y) * b;
        gl_PointSize = (1.0 + 1.6 * aDato.x) * uEscala;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.1, length(d));
        gl_FragColor = vec4(vColor * a, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, m);
  p.name = 'Estrellas';
  p.frustumCulled = false;
  p.renderOrder = -3;                                // antes que la Tierra, que las tapa
  return p;
}

function crearSol(distancia = 2200) {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float disco = smoothstep(0.075, 0.055, r);
        float halo = pow(max(1.0 - r, 0.0), 5.0) * 0.9 + pow(max(1.0 - r, 0.0), 2.0) * 0.10;
        gl_FragColor = vec4(vec3(1.0, 0.78, 0.52) * (disco * 4.0 + halo), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), m);
  sol.position.copy(SOL).multiplyScalar(distancia);
  sol.lookAt(0, 0, 0);
  sol.name = 'Sol';
  sol.renderOrder = -2;
  return sol;
}

/**
 * Órbita acelerada (Sprint 03, B28), para la Cúpula: una vuelta real de unos 92 minutos pasa en 30 segundos
 * (×184), así se ven el día y la noche sobre Uruguay. En la ISS hay unos 16 amaneceres por día.
 * Simplificación: solo se mueven el sol del cielo y el terminador de la Tierra; la luz de la estación queda en
 * el atardecer de siempre y el terreno no se corre (Uruguay sigue a la vista).
 */
/**
 * Fase de la órbita para las caminatas espaciales. Una EVA se planifica de día orbital: con sol, el astronauta
 * ve dónde agarra y las piezas no se enfrían de más. Entre que se prepara el traje y se despresuriza la esclusa
 * pasa tiempo de órbita, así que al salir el sol ya está alto, del lado este (el de la esclusa), y abajo es de
 * día. Al volver a entrar se vuelve al atardecer de siempre.
 */
export const FASE_EVA = 3.96;
export const PERIODO_ORBITA_MIN = 92;
export const SEGUNDOS_POR_VUELTA = 30;
export const FACTOR_ORBITA = Math.round((PERIODO_ORBITA_MIN * 60) / SEGUNDOS_POR_VUELTA);
/** Eje de la órbita: perpendicular al avance hacia el este, o sea el eje norte-sur (Z). */
const EJE_ORBITA = new THREE.Vector3(0, 0, 1);

/** Dirección del sol después de recorrer `fase` radianes de órbita (0 = el atardecer de siempre). */
export function direccionSol(fase, destino = new THREE.Vector3()) {
  // la estación avanza hacia el este: el sol se ve correr hacia el oeste
  return destino.copy(SOL).applyAxisAngle(EJE_ORBITA, fase);
}

/** Deriva máxima del terreno bajo la estación (grados) y su velocidad (grados por minuto). */
const DERIVA_MAX = 6;
const DERIVA_POR_MINUTO = 0.3;

/**
 * Arma el entorno orbital.
 * @param {{baseDia: THREE.Texture, baseNoche: THREE.Texture, detDia: THREE.Texture, detNoche: THREE.Texture}} texturas
 * @returns {{grupo: THREE.Group, actualizar: (dt: number) => void, estrellas: THREE.Points, tierra: THREE.Mesh, deriva: () => number}}
 */
export function crearEntornoOrbital(texturas) {
  const grupo = new THREE.Group();
  grupo.name = 'Entorno_Orbital';
  const { malla, giro } = crearTierra(texturas);
  const estrellas = crearEstrellas();
  const sol = crearSol();
  grupo.add(estrellas, sol, malla);
  let angulo = 0;
  let fase = 0;
  let acelerada = false;
  let transito = null;
  const aplicarSol = () => {
    direccionSol(fase, malla.material.uniforms.uSol.value);
    sol.position.copy(malla.material.uniforms.uSol.value).multiplyScalar(2200);
    sol.lookAt(0, 0, 0);
  };
  const aplicar = () => {
    // La estación avanza hacia el este: el terreno corre hacia el oeste. Giro alrededor del eje norte-sur.
    const c = Math.cos(angulo);
    const s = Math.sin(angulo);
    giro.set(c, s, 0, -s, c, 0, 0, 0, 1);
  };
  aplicar();
  return {
    grupo,
    estrellas,
    tierra: malla,
    deriva: () => THREE.MathUtils.radToDeg(angulo),
    /** ¿Está acelerada la órbita? (B28) */
    get acelerada() { return acelerada; },
    /** Fracción de la vuelta recorrida (0 a 1). */
    get vuelta() { return (fase / (Math.PI * 2)) % 1; },
    /** Acelera la órbita o vuelve al tiempo real (el sol vuelve al atardecer de siempre). */
    acelerar(si) {
      acelerada = !!si;
      if (!acelerada) { fase = 0; aplicarSol(); }
    },
    /** Fase de la órbita (radianes): 0 es el atardecer de siempre. */
    get fase() { return fase; },
    /**
     * Lleva la órbita a una fase (la misión EVA la usa: las caminatas se planifican de día orbital). Si `segundos`
     * es mayor que 0, el sol se mueve hasta ahí en ese tiempo (se ve pasar el amanecer orbital).
     */
    irAFase(destino, segundos = 0) {
      const TAU = Math.PI * 2;
      destino = ((destino % TAU) + TAU) % TAU;
      if (segundos <= 0) { fase = destino; transito = null; aplicarSol(); return; }
      let d = destino - fase;
      if (d < 0) d += TAU;                                  // siempre hacia adelante, como la órbita
      transito = { desde: fase, delta: d, t: 0, segundos };
    },
    /** true mientras el sol se mueve hacia una fase pedida con irAFase. */
    get enTransito() { return !!transito; },
    /** La deriva es lenta y se detiene a los 6°: Uruguay no se va de la vista durante la sesión. */
    actualizar(dt) {
      if (transito) {
        transito.t = Math.min(transito.segundos, transito.t + dt);
        const k = transito.t / transito.segundos;
        fase = (transito.desde + transito.delta * (k * k * (3 - 2 * k))) % (Math.PI * 2);
        aplicarSol();
        if (k >= 1) transito = null;
      } else if (acelerada) { fase = (fase + (Math.PI * 2 * dt) / SEGUNDOS_POR_VUELTA) % (Math.PI * 2); aplicarSol(); }
      const tope = THREE.MathUtils.degToRad(DERIVA_MAX);
      if (angulo >= tope) return;
      angulo = Math.min(tope, angulo + THREE.MathUtils.degToRad(DERIVA_POR_MINUTO) * dt / 60);
      aplicar();
    },
  };
}
