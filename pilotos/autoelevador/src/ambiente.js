// Ambiente visual de Autoelevador Academy: iluminación, sombras, entorno reflejado, materiales y equipamiento del depósito.
// Todo lo que se agrega es geometría liviana con instancias; las cargas reutilizan la geometría y los materiales PBR del modelo
// (pallets y cargas de Deposito_web.glb), así el estilo es el mismo. Los objetos con los que se puede chocar suman su caja de choque.
//
// Calidad: «alta» (computadora: sombras de 2048 y focos de techo), «media» (celular: sombras de 1024, sin focos),
// «baja» (sin sombras) y, dentro de la VR, la calidad media con la sombra actualizada un cuadro sí y uno no.

const DPR = Math.min(globalThis.devicePixelRatio || 1, 2);
export const NIVELES = {
  alta: { sombra: 2048, focos: true, pr: DPR },
  media: { sombra: 1024, focos: false, pr: Math.min(DPR, 1.5) },
  baja: { sombra: 0, focos: false, pr: 1 },
};
export function calidadAutomatica() {
  const tactil = matchMedia('(hover: none) and (pointer: coarse)').matches;
  return tactil || innerWidth < 760 ? 'media' : 'alta';
}

// Luminarias del modelo (warehouse.py): x en ±3,5 y ±10,5; z en 5, -1 y -6,5; caja de 1,2 × 0,30 a 7,5 m
const LUMINARIAS = [];
for (const x of [-10.5, -3.5, 3.5, 10.5]) for (const z of [5, -1, -6.5]) LUMINARIAS.push([x, z]);

export function crearAmbiente(m) {
  const { THREE, scene, renderer, fk } = m;
  const { hemi, sol } = m.luces;
  const V = THREE.Vector3;
  const grupo = new THREE.Group(); grupo.name = 'Academia_Ambiente'; scene.add(grupo);
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V(1, 1, 1);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /* ------------------------------------------------------------------ texturas de lienzo */
  function lienzo(w, h, dibujar, repetir = false) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    dibujar(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  const rayas = (g, w, h, a = '#f2c200', b = '#1b1c1e', paso = 32) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b;
    for (let x = -h; x < w + h; x += paso * 2) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + paso, 0); g.lineTo(x + paso - h, h); g.lineTo(x - h, h); g.fill(); }
  };
  const texRayas = lienzo(256, 64, (g, w, h) => rayas(g, w, h), true);

  /* ------------------------------------------------------------------ iluminación */
  // luz cenital fría (lucernarios) con sombras suaves; la hemisférica baja para que la sombra se lea
  hemi.color.setHex(0xe9f0ff); hemi.groundColor.setHex(0x6d6558); hemi.intensity = 0.55;
  sol.color.setHex(0xfff4e6); sol.intensity = 2.1;
  sol.position.set(-4.5, 15, 3.5); sol.target.position.set(0, 0, 0); scene.add(sol.target);
  sol.castShadow = true;
  Object.assign(sol.shadow.camera, { left: -15, right: 15, top: 11, bottom: -11, near: 2, far: 32 });
  sol.shadow.camera.updateProjectionMatrix();
  sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.025; sol.shadow.radius = 3;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // ACES: el que mejor contraste y color da en esta escena (comparado con Neutral y AgX)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene.background = new THREE.Color(0xd5dbe2);
  scene.fog = new THREE.Fog(0xd5dbe2, 24, 75);

  // focos bajo seis luminarias: zonas más iluminadas (estanterías, retiro, despacho, inicio); sin sombra
  const focos = [[-3.5, -6.5], [3.5, -6.5], [-3.5, -1], [3.5, -1], [10.5, 5], [-10.5, 5]].map(([x, z]) => {
    const s = new THREE.SpotLight(0xfff1dc, 38, 0, 0.95, 0.65, 2);
    s.position.set(x, 7.4, z); s.target.position.set(x, 0, z);
    grupo.add(s, s.target);
    return s;
  });

  /* ------------------------------------------------------------------ luminarias y lucernarios */
  const lum = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.25) }), LUMINARIAS.length);
  LUMINARIAS.forEach(([x, z], i) => { lum.setMatrixAt(i, _m4.compose(new V(x, 7.462, z), _q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), _s)); });
  lum.name = 'Academia_Luminarias';
  grupo.add(lum);
  const luc = new THREE.InstancedMesh(new THREE.PlaneGeometry(24, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.65, 1.8) }), 3);
  [-4, 2, 7.5].forEach((z, i) => luc.setMatrixAt(i, _m4.compose(new V(0, 7.975, z), _q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), _s)));
  luc.name = 'Academia_Lucernarios';
  grupo.add(luc);

  /* ------------------------------------------------------------------ materiales del modelo */
  const deposito = scene.getObjectByName('Warehouse_Root') || scene;
  function ajustarMateriales(raiz, fn) {
    raiz.traverse((o) => { if (!o.isMesh) return; for (const mt of [].concat(o.material)) { for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (mt[k]) mt[k].anisotropy = maxAniso; fn?.(mt, o); } });
  }
  ajustarMateriales(deposito, (mt) => { mt.envMapIntensity = 0.9; });
  ajustarMateriales(fk, (mt) => { if (mt.isMeshStandardMaterial) mt.envMapIntensity = 1.15; });

  // sombras: el equipo, las cargas, las estanterías y los conos proyectan; el edificio solo recibe (el techo taparía el sol)
  fk.traverse((o) => { if (o.isMesh && o.material?.isMeshStandardMaterial) { o.castShadow = true; o.receiveShadow = true; } });
  // solo proyectan los volúmenes (estanterías, pallets, cargas y conos); los calcos del piso y el edificio solo reciben
  const proyecta = (o) => { for (let x = o; x && x !== deposito; x = x.parent) if (/^(Racks|Pallet_|Carga_|Cone_)/.test(x.name)) return true; return false; };
  deposito.traverse((o) => { if (!o.isMesh) return; o.receiveShadow = true; o.castShadow = proyecta(o); });

  /* ------------------------------------------------------------------ geometrías del modelo para instanciar */
  function mallaDe(nombre) { let r = null; scene.getObjectByName(nombre)?.traverse((o) => { if (!r && o.isMesh) r = o; }); return r; }
  function relativa(hija, padre) { padre.updateMatrixWorld(true); hija.updateMatrixWorld(true); return padre.matrixWorld.clone().invert().multiply(hija.matrixWorld); }
  const palletN = scene.getObjectByName('Pallet_10');
  const palletMalla = mallaDe('Pallet_10');
  const offPallet = relativa(palletMalla, palletN);
  const cargas = ['Carga_01', 'Carga_04', 'Carga_02'].map((n, i) => {
    const malla = mallaDe(n); const pn = scene.getObjectByName(['Pallet_01', 'Pallet_04', 'Pallet_02'][i]);
    const b = new THREE.Box3().setFromObject(pn);
    return { malla, off: relativa(malla, pn), alto: b.max.y - b.min.y };
  });
  // film stretch: caja apenas más grande que la carga, transparente y brillante
  const film = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.1 });
  const filmGeo = new THREE.BoxGeometry(0.84, 1, 1.24); filmGeo.translate(0, 0.5, 0);

  /** Unidades de carga (pallet + carga + film) con instancias. pos: [x, y, z, yaw, tipo, conFilm] */
  function unidades(lista, nombre) {
    const g = new THREE.Group(); g.name = nombre;
    const ip = new THREE.InstancedMesh(palletMalla.geometry, palletMalla.material, lista.length);
    const porTipo = cargas.map(() => []);
    const filmes = [];
    lista.forEach(([x, y, z, yaw, tipo, conFilm], i) => {
      const base = _m4.clone().compose(new V(x, y, z), _q.setFromEuler(new THREE.Euler(0, yaw, 0)), _s);
      ip.setMatrixAt(i, base.clone().multiply(offPallet));
      if (tipo >= 0) {
        porTipo[tipo].push(base.clone().multiply(cargas[tipo].off));
        if (conFilm) filmes.push(base.clone().multiply(new THREE.Matrix4().compose(new V(0, 0.14, 0), new THREE.Quaternion(), new V(1, cargas[tipo].alto - 0.12, 1))));
      }
    });
    ip.castShadow = ip.receiveShadow = true; g.add(ip);
    porTipo.forEach((ms, t) => {
      if (!ms.length) return;
      const im = new THREE.InstancedMesh(cargas[t].malla.geometry, cargas[t].malla.material, ms.length);
      ms.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = im.receiveShadow = true; g.add(im);
    });
    if (filmes.length) { const f = new THREE.InstancedMesh(filmGeo, film, filmes.length); filmes.forEach((mm, i) => f.setMatrixAt(i, mm)); f.renderOrder = 2; g.add(f); }
    grupo.add(g);
    return g;
  }

  /* ------------------------------------------------------------------ almacenaje en bloque (esquina noroeste) */
  const bloque = [];
  [-10.6, -9.6, -8.6, -7.6].forEach((x, i) => {
    for (const [z, fila] of [[-8.95, 0], [-7.65, 1]]) {
      const tipo = (i + fila) % 2;
      bloque.push([x, 0, z, 0, tipo, true]);
      if ((i + fila) % 3 !== 2) bloque.push([x, cargas[tipo].alto + 0.002, z, 0, (tipo + 1) % 2, true]);
    }
  });
  unidades(bloque, 'Academia_AlmacenajeBloque');
  m.agregarFijo(m.obb(-9.1, -8.3, 2.0, 1.3, 0, 0, 2.6, 'estructura'));

  /* ------------------------------------------------------------------ rack selectivo lateral (pared este, 2 módulos) */
  const RX = 13.0, RZ = [-9.0, -6.5, -4.0], NIV = [1.5, 3.0];
  const azul = new THREE.MeshStandardMaterial({ color: 0x1f4f9c, roughness: 0.45, metalness: 0.55 });
  const naranja = new THREE.MeshStandardMaterial({ color: 0xe0661f, roughness: 0.5, metalness: 0.4 });
  const puntal = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 4.0, 0.08), azul, RZ.length * 2);
  let k = 0;
  for (const z of RZ) for (const x of [RX - 0.55, RX + 0.55]) puntal.setMatrixAt(k++, _m4.makeTranslation(x, 2.0, z));
  const largueros = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.12, 2.42), naranja, 2 * NIV.length * 2);
  k = 0;
  for (let b = 0; b < 2; b++) for (const y of NIV) for (const x of [RX - 0.55, RX + 0.55]) largueros.setMatrixAt(k++, _m4.makeTranslation(x, y - 0.06, (RZ[b] + RZ[b + 1]) / 2));
  const diag = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1.2), azul, RZ.length * 3);
  k = 0;
  for (const z of RZ) for (const y of [0.7, 1.9, 3.1]) diag.setMatrixAt(k++, _m4.compose(new V(RX, y, z), _q.setFromEuler(new THREE.Euler(0.75, Math.PI / 2, 0)), _s));
  for (const im of [puntal, largueros, diag]) { im.castShadow = im.receiveShadow = true; grupo.add(im); }
  const lateral = [];
  for (let b = 0; b < 2; b++) {
    const zc = (RZ[b] + RZ[b + 1]) / 2;
    for (const [y, nivel] of [[0, 0], [NIV[0], 1], [NIV[1], 2]]) for (const dz of [-0.62, 0.62]) {
      if ((b * 3 + nivel + (dz > 0 ? 1 : 0)) % 5 === 4) continue;   // algunas posiciones libres
      lateral.push([RX, y, zc + dz, Math.PI / 2, (b + nivel + (dz > 0)) % 3, nivel === 0]);
    }
  }
  unidades(lateral, 'Academia_RackLateral');
  m.agregarFijo(m.obb(RX, -6.5, 0.62, 2.56, 0, 0, 4.0, 'estanteria'));

  /* ------------------------------------------------------------------ protectores de puntales (amarillo y negro) */
  const protMat = new THREE.MeshStandardMaterial({ map: texRayas, roughness: 0.6, metalness: 0.1 });
  const protGeo = new THREE.BoxGeometry(0.17, 0.42, 0.13);
  const posProt = [...[-5.58, -2.79, 0, 2.79, 5.58].map((x) => [x, -7.83]), ...RZ.map((z) => [RX - 0.62, z])];
  const prot = new THREE.InstancedMesh(protGeo, protMat, posProt.length);
  posProt.forEach(([x, z], i) => prot.setMatrixAt(i, _m4.makeTranslation(x, 0.21, z)));
  prot.castShadow = true; grupo.add(prot);

  /* ------------------------------------------------------------------ extintores con cartel */
  const rojo = new THREE.MeshStandardMaterial({ color: 0xc8161d, roughness: 0.35, metalness: 0.2 });
  const negro = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 });
  const ext = [[-13.86, -1.2, Math.PI / 2], [8.2, -9.86, 0], [13.86, 1.6, -Math.PI / 2], [-4.2, 9.86, Math.PI]];
  const cuerpo = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 16), rojo, ext.length);
  const valv = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.04, 0.09, 10), negro, ext.length);
  const texExt = lienzo(256, 320, (g, w, h) => {
    g.fillStyle = '#c8161d'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff';
    g.fillRect(96, 40, 64, 150); g.fillRect(84, 22, 88, 30); g.fillRect(150, 52, 50, 16);
    g.font = '700 46px system-ui'; g.textAlign = 'center'; g.fillText('EXTINTOR', w / 2, 270);
  });
  const cartel = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.32, 0.4), new THREE.MeshStandardMaterial({ map: texExt, roughness: 0.6 }), ext.length);
  ext.forEach(([x, z, yaw], i) => {
    const n = new V(Math.sin(yaw), 0, Math.cos(yaw));
    const p = new V(x, 0, z).addScaledVector(n, 0.11);
    cuerpo.setMatrixAt(i, _m4.makeTranslation(p.x, 0.95, p.z));
    valv.setMatrixAt(i, _m4.makeTranslation(p.x, 1.23, p.z));
    const pc = new V(x, 1.75, z).addScaledVector(n, 0.02);
    cartel.setMatrixAt(i, _m4.compose(pc, _q.setFromEuler(new THREE.Euler(0, yaw, 0)), _s));
  });
  for (const im of [cuerpo, valv]) { im.castShadow = true; grupo.add(im); }
  grupo.add(cartel);

  /* ------------------------------------------------------------------ portón: bolardos y semáforo de muelle */
  const amarillo = new THREE.MeshStandardMaterial({ map: texRayas, roughness: 0.5, metalness: 0.2 });
  const bol = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 16), amarillo, 2);
  [[6.45, 9.5], [12.05, 9.5]].forEach(([x, z], i) => { bol.setMatrixAt(i, _m4.makeTranslation(x, 0.55, z)); m.agregarFijo(m.obb(x, z, 0.11, 0.11, 0, 0, 1.1, 'estructura')); });
  bol.castShadow = true; grupo.add(bol);
  const semaforo = new THREE.Group();
  const caja = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.12), negro);
  const luzR = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: 0x3a0b0b }));
  const luzV = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 0.5) }));
  luzR.position.set(0, 0.1, -0.061); luzV.position.set(0, -0.1, -0.061); luzR.rotation.y = luzV.rotation.y = Math.PI;
  semaforo.add(caja, luzR, luzV); semaforo.position.set(12.45, 2.6, 9.92); grupo.add(semaforo);

  /* ------------------------------------------------------------------ calcos de piso */
  function calco(tex, w, d, x, z, rot = 0, opacidad = 1) {
    const mt = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: opacidad, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false });
    const me = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mt);
    me.rotation.set(-Math.PI / 2, 0, rot); me.position.set(x, 0.006, z); me.receiveShadow = true; me.renderOrder = 1;
    grupo.add(me); return me;
  }
  // zona de carga frente al portón
  const texMuelle = lienzo(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.save(); g.globalAlpha = 0.9; rayas(g, w, h, '#f2c200', 'rgba(0,0,0,0)', 26); g.restore();
    g.fillStyle = 'rgba(30,30,30,.85)'; g.fillRect(150, 50, 212, 60); g.fillStyle = '#f2c200'; g.font = '800 34px system-ui'; g.textAlign = 'center'; g.fillText('ZONA DE CARGA', w / 2, 92);
  });
  calco(texMuelle, 4.4, 1.4, 9.25, 9.2, 0, 0.9);
  // flechas de circulación
  const texFlecha = lienzo(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(245,245,240,.92)';
    g.beginPath(); g.moveTo(10, 44); g.lineTo(150, 44); g.lineTo(150, 14); g.lineTo(246, 64); g.lineTo(150, 114); g.lineTo(150, 84); g.lineTo(10, 84); g.closePath(); g.fill();
  });
  for (const [x, z, r] of [[-6.0, 4.6, 0], [1.6, 4.6, 0], [-3.4, -5.4, Math.PI], [3.6, -5.4, 0]]) calco(texFlecha, 1.5, 0.75, x, z, r, 0.75);
  // huellas de rodado en los carriles más usados (muy sutiles)
  const texHuellas = lienzo(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // pares de huellas (trocha del equipo) con muy poca opacidad
    for (let i = 0; i < 7; i++) {
      const y0 = h * (0.3 + 0.4 * Math.random()), dy = (Math.random() - 0.5) * 40, a = 0.035 + Math.random() * 0.035;
      for (const sep of [-11, 11]) {
        g.strokeStyle = `rgba(25,25,28,${a})`; g.lineWidth = 4;
        g.beginPath(); g.moveTo(0, y0 + sep); g.bezierCurveTo(w * 0.35, y0 + sep + dy, w * 0.65, y0 + sep - dy, w, y0 + sep + dy * 0.5); g.stroke();
      }
    }
  });
  calco(texHuellas, 22, 3.2, -1, 4.2, 0, 1);
  calco(texHuellas, 12, 2.6, 0, -5.6, Math.PI, 1);

  /* ------------------------------------------------------------------ cartel colgante del pasillo */
  const texPasillo = lienzo(1024, 192, (g, w, h) => {
    g.fillStyle = '#123a6b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f2c200'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#fff'; g.font = '800 70px system-ui'; g.textAlign = 'left'; g.fillText('PASILLO 1 · RACKS A–D', 40, 118);
    g.fillStyle = '#f2c200'; g.beginPath(); g.arc(w - 100, h / 2, 64, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#123a6b'; g.font = '900 54px system-ui'; g.textAlign = 'center'; g.fillText('5', w - 100, h / 2 + 4); g.font = '700 20px system-ui'; g.fillText('km/h', w - 100, h / 2 + 34);
  });
  const cartelP = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshStandardMaterial({ map: texPasillo, roughness: 0.6, side: THREE.DoubleSide }));
  cartelP.position.set(0, 5.2, -5.2); grupo.add(cartelP);
  const cables = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 2.5, 4), negro, 2);
  cables.setMatrixAt(0, _m4.makeTranslation(-1.4, 6.75, -5.2)); cables.setMatrixAt(1, _m4.makeTranslation(1.4, 6.75, -5.2)); grupo.add(cables);

  /* ------------------------------------------------------------------ entorno reflejado: el propio depósito */
  const pmrem = new THREE.PMREMGenerator(renderer);
  function capturarEntorno() {
    const env0 = scene.environment; scene.environment = null;
    const rt = pmrem.fromScene(scene, 0.03, 0.1, 60, { size: 256, position: new V(0, 3.2, 1.5) });
    env0?.dispose?.();
    scene.environment = rt.texture; scene.environmentIntensity = 1.0;
  }

  /* ------------------------------------------------------------------ calidad */
  let nivel = 'alta', enXR = false, cuadroSombra = 0;
  function aplicarCalidad(n) {
    nivel = n in NIVELES ? n : 'alta';
    const c = NIVELES[enXR ? 'media' : nivel];
    const conSombra = c.sombra > 0;
    if (renderer.shadowMap.enabled !== conSombra) { renderer.shadowMap.enabled = conSombra; scene.traverse((o) => { if (o.material) for (const mt of [].concat(o.material)) mt.needsUpdate = true; }); }
    if (conSombra && sol.shadow.mapSize.x !== c.sombra) { sol.shadow.mapSize.set(c.sombra, c.sombra); sol.shadow.map?.dispose(); sol.shadow.map = null; }
    for (const f of focos) f.visible = c.focos;
    if (!enXR) renderer.setPixelRatio(c.pr);
    renderer.shadowMap.autoUpdate = !enXR;
    renderer.shadowMap.needsUpdate = true;
  }
  aplicarCalidad(nivel);
  capturarEntorno();

  return {
    grupo, focos,
    get nivel() { return nivel; },
    aplicarCalidad,
    xr(on) { enXR = on; aplicarCalidad(nivel); },
    /** En la VR la sombra se recalcula un cuadro sí y uno no. */
    cuadro() { if (enXR && renderer.shadowMap.enabled && (++cuadroSombra % 2 === 0)) renderer.shadowMap.needsUpdate = true; },
  };
}
