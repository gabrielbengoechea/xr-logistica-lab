// Estación robótica de la Cúpula: desde acá se opera el brazo BR-1, como en la Cupola de la ISS.
//
// El brazo trabaja arriba de la viga y desde la Cúpula (abajo del Nodo) no se ve: se opera mirando dos cámaras,
// la del efector (mira hacia abajo, a lo que va a tomar) y la del mástil (mira todo el sitio de trabajo). Es lo
// que pasa de verdad: la conciencia de la situación se arma juntando varias vistas.
//
// El panel muestra el estado (carga, velocidad, alineación con la unidad o el lugar más cercano, zona de
// exclusión, estado del ala) y tiene los mandos: tomar el control, velocidad fina o gruesa, capturar, soltar,
// bloquear el ala y plegar el brazo. Con el control tomado, los sticks mueven la punta del brazo (y no al
// astronauta):
//   - stick izquierdo: adelante = hacia el mástil (-Z), costados = babor / estribor;
//   - stick derecho: adelante = subir, costados = girar el efector.
// En la compu: W/S, A/D, R/F y Q/E.
//
// Costo: las dos cámaras se dibujan en texturas chicas (384 × 240), una por vez y como mucho 8 veces por segundo
// cada una, solo mientras la estación está cerca de la cabeza. Dibujan solo el exterior y la Tierra (capa propia).
import * as THREE from 'three';
import { COLORES, PanelVR, rectRedondo, renglones } from './paneles.js';
import { SITIO_ALA } from './exterior.js';

/** Capa de three.js de lo que ven las cámaras del brazo: el exterior, el brazo, las unidades y la Tierra. */
export const CAPA_CAMARAS = 7;
/** Dónde está la estación en la Cúpula (contra la pared de babor, debajo de las barandas) y hacia dónde mira. */
export const POSICION_ESTACION = Object.freeze({ centro: new THREE.Vector3(-0.8, -2.18, 2.11), inclinacion: 0.42 });
/** Pose de plegado del brazo (sobre la viga, sin estorbar la caminata). */
export const POSE_PLEGADO = Object.freeze([0, 1.666, -2.442, -0.795, 0]);   // punta en (0; 2,62; -3,9), sobre la viga y fuera del barrido del ala

const W = 1200, H = 720;

export class EstacionRobotica {
  /**
   * @param {object} o
   * @param {THREE.Scene} o.escena @param {THREE.WebGLRenderer} o.renderer
   * @param {import('./brazo.js').ControlBrazo} o.control
   * @param {ReturnType<import('./brazo.js').crearMallaBrazo>} o.malla
   * @param {import('./mision-ala.js').MundoAla} o.mundo
   * @param {{tocar: (n: string) => void}} o.sonido
   * @param {(texto: string, tono?: string) => void} o.avisar
   */
  constructor({ escena, renderer, control, malla, mundo, sonido, avisar }) {
    this.renderer = renderer;
    this.escena = escena;
    this.control = control;
    this.malla = malla;
    this.mundo = mundo;
    this.sonido = sonido;
    this.avisar = avisar;
    this.controlando = false;
    this.camaraGrande = 'efector';                         // 'efector' | 'mastil'
    this.plegando = false;
    this.panel = new PanelVR({ ancho: 0.72, alto: 0.72 * H / W, px: W, nombre: 'Estacion_Robotica', dibujar: (ctx, p) => this._dibujar(ctx, p) });
    const { centro, inclinacion } = POSICION_ESTACION;
    this.panel.malla.position.copy(centro);
    this.panel.malla.rotation.set(0, Math.PI / 2, 0);
    this.panel.malla.rotateX(-inclinacion);
    escena.add(this.panel.malla);
    // monitores: texturas de las cámaras, encima del lienzo del panel (a la izquierda)
    this.objetivos = {
      efector: new THREE.WebGLRenderTarget(384, 240, { samples: 0 }),
      mastil: new THREE.WebGLRenderTarget(384, 240, { samples: 0 }),
    };
    for (const t of Object.values(this.objetivos)) t.texture.colorSpace = THREE.SRGBColorSpace;
    const pxAm = 0.72 / W;
    this.monitorGrande = new THREE.Mesh(new THREE.PlaneGeometry(640 * pxAm, 400 * pxAm), new THREE.MeshBasicMaterial({ map: this.objetivos.efector.texture, toneMapped: false }));
    this.monitorGrande.position.set((-W / 2 + 24 + 320) * pxAm, (H / 2 - 92 - 200) * pxAm, 0.002);
    this.monitorChico = new THREE.Mesh(new THREE.PlaneGeometry(304 * pxAm, 190 * pxAm), new THREE.MeshBasicMaterial({ map: this.objetivos.mastil.texture, toneMapped: false }));
    this.monitorChico.position.set((-W / 2 + 24 + 152) * pxAm, (-H / 2 + 24 + 95) * pxAm, 0.002);
    // retícula sobre la cámara del efector: dónde va a quedar la punta
    this.reticula = this._crearReticula(640 * pxAm, 400 * pxAm);
    this.reticula.position.copy(this.monitorGrande.position).setZ(0.003);
    this.panel.malla.add(this.monitorGrande, this.monitorChico, this.reticula);
    // cámara fija del mástil
    this.camaraMastil = new THREE.PerspectiveCamera(58, 1.6, 0.05, 80);
    this.camaraMastil.position.copy(SITIO_ALA.camaraMastil).add(new THREE.Vector3(0.02, 0, 0.09));
    this.camaraMastil.up.set(0, 1, 0);
    this.camaraMastil.lookAt(-0.35, 2.45, -4.6);
    escena.add(this.camaraMastil);
    this.camaraMastil.layers.set(CAPA_CAMARAS);
    malla.camaraEfector.layers.set(CAPA_CAMARAS);
    this._reloj = 0;
    this._turno = 0;
    this._redibujo = 0;
  }

  /** Retícula: cruz en el centro y un círculo con la tolerancia de captura. */
  _crearReticula(w, h) {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 200;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = 'rgba(80, 255, 140, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(160, 70); ctx.lineTo(160, 130); ctx.moveTo(130, 100); ctx.lineTo(190, 100);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(160, 100, 22, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(80, 255, 140, 0.85)';
    ctx.font = '12px monospace';
    ctx.fillText('EFECTOR', 8, 16);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  }

  /** Marca lo que tienen que ver las cámaras (el exterior, las unidades, el brazo y la Tierra). */
  verEnCamaras(...objetos) {
    for (const o of objetos) o.traverse((x) => x.layers.enable(CAPA_CAMARAS));
  }

  tomarControl(si) {
    this.controlando = si;
    this.plegando = false;
    this.sonido.tocar(si ? 'ok' : 'aviso');
    this.panel.sucio = true;
  }

  /** Entrada de los sticks (o el teclado) mientras se controla el brazo. */
  entrada(e) {
    if (!this.controlando) return null;
    if (e.x || e.y || e.z || e.giro) this.plegando = false;
    return e;
  }

  /** Mandos del panel (también los usan las pruebas). */
  accion(id) {
    const m = this.mundo, c = this.control;
    let motivo = '';
    if (id === 'control') { this.tomarControl(!this.controlando); return ''; }
    if (id === 'fino') { c.fino = !c.fino; this.panel.sucio = true; return ''; }
    if (id === 'camara') { this.camaraGrande = this.camaraGrande === 'efector' ? 'mastil' : 'efector'; this._monitores(); return ''; }
    if (id === 'capturar') motivo = m.capturar();
    if (id === 'soltar') motivo = m.soltar();
    if (id === 'ala') { m.bloquearAla(!(m.alaBloqueada || m.estacionando)); this.sonido.tocar('aviso'); }
    if (id === 'plegar') {
      this.plegando = true;
      // va primero arriba (para no barrer nada) y después a su pose de plegado
      c.qMeta = POSE_PLEGADO.slice();
    }
    if (motivo) { this.avisar(motivo, 'error'); this.sonido.tocar('error'); } else if (id === 'capturar' || id === 'soltar') this.sonido.tocar('ok');
    this.panel.sucio = true;
    return motivo;
  }

  _monitores() {
    const grande = this.camaraGrande === 'efector' ? this.objetivos.efector : this.objetivos.mastil;
    const chico = this.camaraGrande === 'efector' ? this.objetivos.mastil : this.objetivos.efector;
    this.monitorGrande.material.map = grande.texture;
    this.monitorChico.material.map = chico.texture;
    this.monitorGrande.material.needsUpdate = true;
    this.monitorChico.material.needsUpdate = true;
    this.reticula.visible = this.camaraGrande === 'efector';
  }

  /**
   * Un cuadro: dibuja las cámaras (si la estación está cerca) y el panel.
   * @param {number} dt @param {THREE.Vector3} cabeza
   */
  actualizar(dt, cabeza) {
    const cerca = cabeza.distanceToSquared(this.panel.malla.position) < 9;
    this._redibujo += dt;
    if (this._redibujo > 0.25 && cerca) { this._redibujo = 0; this.panel.sucio = true; }
    if (!cerca) return;
    // las cámaras cuestan un dibujo más de la escena: solo con el control tomado o mirando la consola de cerca
    if (!this.controlando && cabeza.distanceToSquared(this.panel.malla.position) > 1.6 * 1.6) return;
    this._reloj += dt;
    if (this._reloj < 1 / 12) return;                      // 12 dibujos por segundo, alternando: 6 cada cámara
    this._reloj = 0;
    this._turno ^= 1;
    const cual = this._turno ? 'efector' : 'mastil';
    const cam = cual === 'efector' ? this.malla.camaraEfector : this.camaraMastil;
    cam.updateMatrixWorld();
    const r = this.renderer;
    const antes = { objetivo: r.getRenderTarget(), xr: r.xr.enabled };
    r.xr.enabled = false;                                   // en el visor three cambiaría la cámara por la del casco
    r.setRenderTarget(this.objetivos[cual]);
    r.clear();
    r.render(this.escena, cam);
    r.setRenderTarget(antes.objetivo);
    r.xr.enabled = antes.xr;
  }

  _dibujar(ctx, p) {
    const m = this.mundo, c = this.control;
    ctx.fillStyle = '#0b1018';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = COLORES.azul;
    ctx.fillRect(0, 0, W, 72);
    ctx.fillStyle = COLORES.blanco;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('Estación robótica · brazo BR-1', 24, 48);
    ctx.font = '22px sans-serif';
    const mision = this.mision;
    if (mision && !mision.activa()) {
      p.boton('br-mision', W - 360, 10, 340, 52, 'INICIAR MISIÓN DEL ALA', () => mision.iniciar(), { estilo: 'aviso' });
    } else {
      ctx.fillStyle = this.controlando ? COLORES.verde : COLORES.gris;
      ctx.fillText(this.controlando ? '● CONTROL TOMADO' : '○ sin control', W - 250, 46);
    }
    // marco de los monitores (las texturas van encima)
    ctx.strokeStyle = '#2a3446';
    ctx.lineWidth = 4;
    rectRedondo(ctx, 22, 90, 644, 404, 8); ctx.stroke();
    rectRedondo(ctx, 22, H - 216, 308, 194, 8); ctx.stroke();
    ctx.fillStyle = COLORES.gris;
    ctx.font = '18px sans-serif';
    ctx.fillText(this.camaraGrande === 'efector' ? 'Cámara del efector · mira hacia abajo' : 'Cámara del mástil · sitio de trabajo', 30, 516);
    // estado
    const x0 = 690;
    let y = 112;
    const linea = (txt, color = COLORES.blanco, tam = 24) => { ctx.fillStyle = color; ctx.font = `${tam}px sans-serif`; ctx.fillText(txt, x0, y); y += tam + 12; };
    const paso = mision && mision.activa() ? mision.paso() : '';
    if (paso) {
      ctx.fillStyle = COLORES.celeste;
      ctx.font = 'bold 21px sans-serif';
      for (const r of renglones(ctx, `▶ ${paso}`, W - x0 - 20).slice(0, 2)) { ctx.fillText(r, x0, y); y += 28; }
      y += 6;
    }
    linea(`Velocidad: ${c.fino ? 'FINA' : 'gruesa'}`, c.fino ? COLORES.amarillo : COLORES.blanco);
    linea(`Carga: ${c.carga ? `${m.enBrazo ? m.enBrazo.serie : ''} · ${c.carga} kg` : 'ninguna'}`);
    const a = m.enBrazo ? null : m.alineacion();
    if (a && a.distancia < 0.6) {
      const ok = a.distancia <= 0.045 && a.giro <= THREE.MathUtils.degToRad(9);
      linea(`Agarre de ${a.u.serie}: ${(a.distancia * 100).toFixed(1)} cm · ${THREE.MathUtils.radToDeg(a.giro).toFixed(0)}°`, ok ? COLORES.verde : COLORES.amarillo);
      linea(`  ΔX ${(a.delta.x * 100).toFixed(0)}  ΔY ${(a.delta.y * 100).toFixed(0)}  ΔZ ${(a.delta.z * 100).toFixed(0)} cm`, COLORES.gris, 20);
    } else if (m.enBrazo) {
      const centro = m.enBrazo.flotante.posicion;
      const libres = Object.entries({ puesto: SITIO_ALA.puesto, soporte: SITIO_ALA.soporte, repuesto: SITIO_ALA.repuesto, retorno: SITIO_ALA.retorno }).filter(([k]) => !m.ocupado[k]);
      const [k, pos] = libres.sort((u, v) => centro.distanceTo(u[1]) - centro.distanceTo(v[1]))[0] || [];
      if (k) {
        const d = centro.distanceTo(pos);
        linea(`Hasta ${k}: ${(d * 100).toFixed(1)} cm`, d <= 0.04 ? COLORES.verde : COLORES.amarillo);
        linea(`  ΔX ${((pos.x - centro.x) * 100).toFixed(0)}  ΔY ${((pos.y - centro.y) * 100).toFixed(0)}  ΔZ ${((pos.z - centro.z) * 100).toFixed(0)} cm`, COLORES.gris, 20);
      }
    } else {
      linea('Sin unidades cerca del efector', COLORES.gris);
    }
    if (c.bloqueo) linea(`⚠ ${c.bloqueo}`, COLORES.rojo, 22);
    y = Math.max(y, 340);
    linea(`Ala cenit: ${m.alaBloqueada ? 'TRABADA y estacionada' : m.estacionando ? 'yendo a estacionar…' : 'siguiendo al sol (barre 1,9 m)'} · ${m.potencia.toFixed(1)} kW`, m.alaBloqueada ? COLORES.rojo : m.estacionando ? COLORES.ambar || '#ffb020' : COLORES.verde, 22);
    ctx.fillStyle = COLORES.gris;
    ctx.font = '17px sans-serif';
    ctx.fillText('Stick izq.: adelante = hacia el mástil · costados = babor/estribor', x0, 432);
    ctx.fillText('Stick der.: adelante = subir · costados = girar el efector', x0, 456);
    // mandos
    const bw = 238, bh = 66, bx = 690, by = 486;
    p.boton('br-control', bx, by, bw, bh, this.controlando ? 'DEJAR CONTROL' : 'TOMAR CONTROL', () => this.accion('control'), { estilo: this.controlando ? 'normal' : 'aviso' });
    p.boton('br-fino', bx + bw + 12, by, bw, bh, c.fino ? 'VELOC. GRUESA' : 'VELOC. FINA', () => this.accion('fino'));
    p.boton('br-capturar', bx, by + bh + 10, bw, bh, 'CAPTURAR', () => this.accion('capturar'), { activo: !m.enBrazo });
    p.boton('br-soltar', bx + bw + 12, by + bh + 10, bw, bh, 'SOLTAR', () => this.accion('soltar'), { activo: !!m.enBrazo });
    p.boton('br-ala', bx, by + 2 * (bh + 10), bw, bh, m.alaBloqueada ? 'DESBLOQUEAR ALA' : m.estacionando ? 'ESTACIONANDO…' : 'BLOQUEAR ALA', () => this.accion('ala'), { estilo: 'aviso' });
    p.boton('br-camara', bx + bw + 12, by + 2 * (bh + 10), (bw - 6) / 2, bh, 'CÁMARA', () => this.accion('camara'));
    p.boton('br-plegar', bx + bw + 12 + (bw + 6) / 2, by + 2 * (bh + 10), (bw - 6) / 2, bh, 'PLEGAR', () => this.accion('plegar'));
  }
}
