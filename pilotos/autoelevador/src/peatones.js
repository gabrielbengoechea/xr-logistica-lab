// Peatones del depósito y paso peatonal pintado. Figuras simples (chaleco de alta visibilidad y casco), sin modelos externos.
// Cada peatón recorre su ruta de ida y vuelta con pausas; se detiene si el autoelevador le bloquea el paso.

export function crearPeatones(THREE, scene) {
  const grupo = new THREE.Group();
  grupo.name = 'Academia_Peatones';
  scene.add(grupo);
  const mats = {
    piel: new THREE.MeshStandardMaterial({ color: 0xc8956b, roughness: 0.8 }),
    chaleco: new THREE.MeshStandardMaterial({ color: 0xd8f000, roughness: 0.6, emissive: 0x2a3000 }),
    banda: new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.3, metalness: 0.4 }),
    pantalon: new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.9 }),
    casco: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
    calzado: new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 }),
  };
  const lista = [];
  let cruceMesh = null;

  function figura() {
    const f = new THREE.Group();
    const piernaGeo = new THREE.BoxGeometry(0.13, 0.82, 0.15);
    const piernas = [-0.09, 0.09].map((x) => {
      const pivote = new THREE.Group(); pivote.position.set(x, 0.86, 0);
      const m = new THREE.Mesh(piernaGeo, mats.pantalon); m.position.y = -0.41; pivote.add(m);
      const pie = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.26), mats.calzado); pie.position.set(0, -0.82, 0.05); pivote.add(pie);
      f.add(pivote); return pivote;
    });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.24), mats.chaleco); torso.position.y = 1.18; f.add(torso);
    for (const y of [1.02, 1.16]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.035, 0.245), mats.banda); b.position.y = y; f.add(b); }
    const brazos = [-0.27, 0.27].map((x) => {
      const pivote = new THREE.Group(); pivote.position.set(x, 1.45, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.12), mats.chaleco); m.position.y = -0.3; pivote.add(m);
      f.add(pivote); return pivote;
    });
    const cabeza = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), mats.piel); cabeza.position.y = 1.64; f.add(cabeza);
    const casco = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.casco); casco.position.y = 1.67; f.add(casco);
    return { f, piernas, brazos };
  }

  function crearCruce(c) {
    const g = new THREE.Group();
    const largo = c.z1 - c.z0, ancho = c.x1 - c.x0;
    const blanco = new THREE.MeshBasicMaterial({ color: 0xf4f4f0, polygonOffset: true, polygonOffsetFactor: -2 });
    const n = Math.floor(largo / 0.9);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ancho, 0.45), blanco);
      m.rotation.x = -Math.PI / 2; m.position.set((c.x0 + c.x1) / 2, 0.008, c.z0 + 0.45 + i * 0.9);
      g.add(m);
    }
    // líneas de detención a cada lado, a 1 m del cruce
    const linea = new THREE.MeshBasicMaterial({ color: 0xf2c200, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const x of [c.x0 - 1.0, c.x1 + 1.0]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, largo), linea);
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.008, (c.z0 + c.z1) / 2); g.add(m);
    }
    g.name = 'Academia_PasoPeatonal';
    return g;
  }

  return {
    grupo, lista,
    configurar(peatones = [], cruce = null) {
      for (const p of lista) grupo.remove(p.fig.f);
      lista.length = 0;
      if (cruceMesh) { scene.remove(cruceMesh); cruceMesh = null; }
      if (cruce) { cruceMesh = crearCruce(cruce); scene.add(cruceMesh); }
      for (const cfg of peatones) {
        const fig = figura();
        grupo.add(fig.f);
        const ruta = cfg.ruta.map(([x, z]) => new THREE.Vector3(x, 0, z));
        const largo = ruta.reduce((a, p, i) => (i ? a + p.distanceTo(ruta[i - 1]) : 0), 0);
        lista.push({ fig, ruta, largo, v: cfg.velocidad || 1.1, pausa: cfg.pausa ?? 3, s: (cfg.fase || 0) * largo, sentido: 1, espera: 0, t: 0, pos: ruta[0].clone(), vel: new THREE.Vector3(), moviendo: false });
      }
      this.actualizar(0);
    },
    /** bloqueado(pos, dir) → true si el autoelevador ocupa el camino inmediato del peatón. */
    actualizar(dt, bloqueado = () => false) {
      for (const p of lista) {
        p.moviendo = false;
        if (p.espera > 0) p.espera -= dt;
        else {
          const dirPaso = p.sentido;
          const sig = Math.max(0, Math.min(p.largo, p.s + dirPaso * p.v * dt));
          const posSig = puntoEn(p.ruta, sig);
          const dir = posSig.clone().sub(p.pos);
          if (!bloqueado(posSig, dir)) {
            p.s = sig; p.moviendo = dt > 0;
            if (p.s <= 0 || p.s >= p.largo) { p.sentido *= -1; p.espera = p.pausa; }
          }
        }
        const pos = puntoEn(p.ruta, p.s);
        if (dt > 0) p.vel.copy(pos).sub(p.pos).divideScalar(dt);
        const adelante = puntoEn(p.ruta, Math.max(0, Math.min(p.largo, p.s + p.sentido * 0.2)));
        p.pos.copy(pos);
        p.fig.f.position.copy(pos);
        if (adelante.distanceToSquared(pos) > 1e-6) p.fig.f.rotation.y = Math.atan2(adelante.x - pos.x, adelante.z - pos.z);
        p.t += p.moviendo ? dt * p.v * 5.2 : 0;
        const a = p.moviendo ? Math.sin(p.t) * 0.5 : 0;
        p.fig.piernas[0].rotation.x = a; p.fig.piernas[1].rotation.x = -a;
        p.fig.brazos[0].rotation.x = -a * 0.7; p.fig.brazos[1].rotation.x = a * 0.7;
      }
    },
    /** ¿hay alguien caminando dentro de la franja del cruce? */
    cruzando(c) {
      return lista.some((p) => p.pos.x > c.x0 - 0.3 && p.pos.x < c.x1 + 0.3 && p.pos.z > c.z0 && p.pos.z < c.z1 && p.espera <= 0);
    },
  };
}

function puntoEn(ruta, s) {
  let acc = 0;
  for (let i = 1; i < ruta.length; i++) {
    const d = ruta[i].distanceTo(ruta[i - 1]);
    if (acc + d >= s) return ruta[i - 1].clone().lerp(ruta[i], d ? (s - acc) / d : 0);
    acc += d;
  }
  return ruta[ruta.length - 1].clone();
}
