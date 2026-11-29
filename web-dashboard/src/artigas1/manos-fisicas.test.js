// Mano física (js/manos.js), colisiones de lo que se mueve (js/colisiones.js) y empuje del cuerpo con la mano.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ColisionesDinamicas, SistemaColisiones } from '../../public/artigas1/js/colisiones.js'
import { MANO_FISICA, Manos } from '../../public/artigas1/js/manos.js'
import { Locomocion0G } from '../../public/artigas1/js/locomocion.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)

/** Una pared plana en x = 0, de 4 × 4 m. */
function pared() {
  const s = new SistemaColisiones(0.5)
  s.agregarCaja(new THREE.Box3(V(-0.05, -2, -2), V(0, 2, 2)), new THREE.Matrix4())
  s.construir()
  return s
}

/** Lo mínimo de una mano para probar el limitador sin WebXR. */
const mano = (p) => ({
  posicion: p.clone(), punta: new THREE.Vector3(), agarre: null, virtual: false,
  posicionReal: new THREE.Vector3(), visual: new THREE.Vector3(), correccion: new THREE.Vector3(),
  presion: new THREE.Vector3(), contacto: false, _visualListo: false,
})

const limitador = (sistemas) => ({
  colisionar: (c, r) => { let t = false; for (const s of sistemas) if (s.resolverEsfera(c, r)) t = true; return t },
})

describe('mano física', () => {
  it('la mano dibujada se frena en la pared aunque la real la atraviese', () => {
    const ctx = limitador([pared()])
    const m = mano(V(0.3, 0, 0))
    const limitar = Manos.prototype._limitar
    limitar.call(ctx, m, m.posicion.clone())
    expect(m.contacto).toBe(false)
    // la real avanza 50 cm hacia la pared (y la cruza): la dibujada queda apoyada del lado de afuera
    for (let x = 0.3; x >= -0.2; x -= 0.02) { const obj = V(x, 0, 0); limitar.call(ctx, m, obj) }
    expect(m.contacto).toBe(true)
    expect(m.visual.x).toBeGreaterThanOrEqual(MANO_FISICA.radioPalma - 1e-3)
    expect(m.visual.x).toBeLessThan(MANO_FISICA.radioPalma + 0.01)
    // la presión es lo que la real se metió (hacia adentro de la pared)
    expect(m.presion.x).toBeLessThan(-0.2)
  })

  it('se desliza por la pared: lo paralelo a la superficie no se frena', () => {
    const ctx = limitador([pared()])
    const m = mano(V(0.03, 0, 0))
    const limitar = Manos.prototype._limitar
    limitar.call(ctx, m, V(0.03, 0, 0))
    limitar.call(ctx, m, V(-0.05, 0.3, 0))
    expect(m.visual.y).toBeCloseTo(0.3, 2)
    expect(m.visual.x).toBeGreaterThan(0.03)
  })

  it('agarrada de una baranda no se limita (ahí se mueve el cuerpo)', () => {
    const ctx = limitador([pared()])
    const m = mano(V(-0.1, 0, 0))
    m.agarre = { tipo: 'baranda', ancla: V(-0.1, 0, 0) }
    Manos.prototype._limitar.call(ctx, m, V(-0.1, 0, 0))
    expect(m.correccion.length()).toBe(0)
  })
})

describe('colisiones dinámicas (brazo y alas)', () => {
  it('una esfera sale de una cápsula y de una caja orientada', () => {
    const d = new ColisionesDinamicas()
    const c = d.capsula(0.07)
    c.a.set(0, 0, 0); c.b.set(0, 1, 0)
    const centro = V(0.05, 0.5, 0)
    expect(d.resolverEsfera(centro, 0.04)).toBe(true)
    expect(centro.x).toBeCloseTo(0.11, 3)
    const caja = d.caja(V(1, 0.5, 0.05))
    d.fijarCaja(caja, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(3, 0, 0))
    const p = V(3.01, 0, 0.2)                   // adentro de la caja girada (su espesor quedó en X)
    expect(d.resolverEsfera(p, 0.05)).toBe(true)
    expect(Math.abs(p.x - 3)).toBeGreaterThanOrEqual(0.1 - 1e-6)
    expect(d.puntoMasCercano(V(0.5, 0.5, 0), 1, new THREE.Vector3())).toBeCloseTo(0.43, 5)
  })

  it('apagadas no chocan', () => {
    const d = new ColisionesDinamicas()
    const c = d.capsula(0.1)
    c.b.set(0, 1, 0)
    d.activo = false
    expect(d.resolverEsfera(V(0, 0.5, 0), 0.05)).toBe(false)
  })
})

describe('empujarse con la mano', () => {
  it('apoyar la mano y seguir empujando aleja el cuerpo; un roce chico no', () => {
    const rig = new THREE.Object3D()
    const cabeza = new THREE.Object3D()
    rig.add(cabeza)
    const loco = new Locomocion0G({ rig, cabeza, colisionadores: () => [], estructura: new SistemaColisiones(), barandas: { masCercana: () => Infinity } })
    const m = { posicion: V(0.3, 0, 0), cerrada: false, presion: V(-0.005, 0, 0) }
    loco.actualizar(1 / 72, [m], V(0, 0, 0), false)
    expect(loco.velocidad.length()).toBe(0)
    m.presion.set(-0.08, 0, 0)                 // la mano real 8 cm adentro de la pared, hacia -X
    for (let i = 0; i < 10; i++) loco.actualizar(1 / 72, [m], V(0, 0, 0), false)
    expect(loco.velocidad.x).toBeGreaterThan(0.1)  // el cuerpo sale hacia +X
  })
})
