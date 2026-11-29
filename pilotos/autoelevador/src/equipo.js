// Luces y señales del autoelevador, siempre ligadas al estado real del equipo:
// faros de trabajo (con la llave), baliza ámbar intermitente (equipo encendido), luces traseras que se encienden más al frenar,
// luces de reversa y el punto azul de advertencia proyectado detrás (marcha atrás), más la luz de trabajo trasera.
// Posiciones tomadas de forklift.py (Blender: x, y, z) → marco de la raíz (x, z, −y).

export function crearLucesEquipo(m) {
  const { THREE, fk, S } = m;
  const V = THREE.Vector3;
  const g = new THREE.Group(); g.name = 'Academia_LucesEquipo'; fk.add(g);
  const brillo = (r, gg, b) => new THREE.Color(r, gg, b);
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: true });

  function halo(color, tam) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.scale.setScalar(tam);
    return sp;
  }

  // faros de trabajo delanteros: lente emisiva + foco hacia adelante
  const farosOn = brillo(2.6, 2.5, 2.2), farosOff = brillo(0.25, 0.25, 0.24);
  const faros = [0.5, -0.5].map((x) => {
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.052, 20), mat(farosOff));
    l.position.set(x, 2.02, 0.172); g.add(l);
    const h = halo(0xfff3dd, 0.42); h.position.set(x, 2.02, 0.19); h.visible = false; g.add(h);
    return { l, h };
  });
  const foco = new THREE.SpotLight(0xfff0d8, 0, 20, 0.55, 0.55, 1.6);
  foco.position.set(0, 2.0, 0.3); foco.target.position.set(0, 0, 7); g.add(foco, foco.target);

  // baliza ámbar giratoria sobre el techo
  const balizaMat = mat(brillo(0.5, 0.25, 0.02));
  const baliza = new THREE.Mesh(new THREE.SphereGeometry(0.064, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), balizaMat);
  baliza.scale.set(1, 1.7, 1); baliza.position.set(0.40, 2.205, -1.40); g.add(baliza);
  const balizaHalo = halo(0xffa31a, 0.9); balizaHalo.position.set(0.40, 2.26, -1.40); g.add(balizaHalo);

  // traseras: posición/freno (rojo) y reversa (blanco), sobre las ópticas del contrapeso
  const traseras = [0.30, -0.30].map((x) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.07), mat(brillo(0.25, 0.02, 0.02))); p.position.set(x, 0.98, -2.048); p.rotation.y = Math.PI; g.add(p); return p; });
  const reversas = [0.19, -0.19].map((x) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.07), mat(brillo(0.3, 0.3, 0.3))); p.position.set(x, 0.98, -2.048); p.rotation.y = Math.PI; g.add(p); return p; });
  const traseraHalos = [0.30, -0.30].map((x) => { const h = halo(0xff2a1a, 0.35); h.position.set(x, 0.98, -2.08); h.visible = false; g.add(h); return h; });

  // luz de trabajo trasera
  const trabajoT = new THREE.Mesh(new THREE.CircleGeometry(0.042, 18), mat(farosOff)); trabajoT.position.set(-0.40, 2.10, -1.665); trabajoT.rotation.y = Math.PI; g.add(trabajoT);

  // luz azul de advertencia: lente y punto azul en el piso, detrás del equipo (eje de la óptica: hacia atrás y abajo)
  const azulLente = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), mat(brillo(0.05, 0.12, 0.3)));
  azulLente.position.set(0, 1.02, -2.07); azulLente.rotation.y = Math.PI; g.add(azulLente);
  const tex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(120,190,255,1)'); gr.addColorStop(0.35, 'rgba(40,120,255,.9)'); gr.addColorStop(0.7, 'rgba(20,80,255,.35)'); gr.addColorStop(1, 'rgba(20,80,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const puntoAzul = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  puntoAzul.rotation.x = -Math.PI / 2; puntoAzul.position.set(0, 0.015, -3.7); puntoAzul.visible = false; puntoAzul.renderOrder = 3; g.add(puntoAzul);

  const poner = (mesh, c) => mesh.material.color.copy(c);
  let t = 0, fococonCalidad = true;
  return {
    grupo: g, foco, puntoAzul, baliza,
    /** El foco de los faros solo en calidad alta (cuesta una luz dinámica más). */
    calidad(nivel) { fococonCalidad = nivel === 'alta'; },
    cuadro(dt) {
      t += dt;
      const on = S.key && !S.estop;
      for (const f of faros) { poner(f.l, on ? farosOn : farosOff); f.h.visible = on; }
      foco.intensity = on && fococonCalidad && !m.xrPresenting ? 28 : 0;
      // baliza: destello giratorio (1,5 vueltas por segundo)
      const fase = on ? Math.max(0, Math.cos(t * Math.PI * 3)) ** 3 : 0;
      balizaMat.color.setRGB(0.5 + 2.6 * fase, 0.25 + 1.3 * fase, 0.02 + 0.08 * fase);
      balizaHalo.visible = on && fase > 0.05; balizaHalo.material.opacity = fase;
      // traseras: posición con la llave, freno al frenar o al desacelerar fuerte
      const frena = on && (S.brake > 0.2 || S.aLong * Math.sign(S.v || 1) < -1.2);
      for (const p of traseras) p.material.color.setRGB(on ? (frena ? 3.0 : 0.9) : 0.25, on ? (frena ? 0.15 : 0.05) : 0.02, on ? (frena ? 0.1 : 0.04) : 0.02);
      for (const h of traseraHalos) h.visible = frena;
      const atras = on && (S.shuttle === 'R' || S.v < -0.05);
      for (const p of reversas) poner(p, atras ? brillo(2.6, 2.6, 2.5) : brillo(0.3, 0.3, 0.3));
      poner(trabajoT, atras ? farosOn : farosOff);
      poner(azulLente, atras ? brillo(0.6, 1.4, 3.0) : brillo(0.05, 0.12, 0.3));
      puntoAzul.visible = atras;
      if (atras) puntoAzul.material.opacity = 0.75 + 0.25 * Math.sin(t * 8);
    },
  };
}
