// Realismo del exterior: cuerda con física (js/cuerda.js) y sol con eclipse y sombras (js/sombra.js).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CuerdaVerlet, crearMallaCuerda } from '../../public/artigas1/js/cuerda.js'
import { SombraSolar, luzDelSol } from '../../public/artigas1/js/sombra.js'
import { COLOR_SOL, FASE_EVA, SOL, TIERRA, direccionSol } from '../../public/artigas1/js/entorno.js'

const largoDe = (c) => {
  let s = 0
  for (let i = 0; i < c.n - 1; i++) s += Math.hypot(c.p[i * 3 + 3] - c.p[i * 3], c.p[i * 3 + 4] - c.p[i * 3 + 1], c.p[i * 3 + 5] - c.p[i * 3 + 2])
  return s
}

describe('cuerda del cable de seguridad', () => {
  it('queda fija en sus dos extremos y con poca holgura (el carrete recoge lo que sobra)', () => {
    const c = new CuerdaVerlet(30)
    const a = [0, 0, 0], b = [4, 0, 0]
    for (let i = 0; i < 200; i++) c.paso(1 / 72, a, b)
    expect(c.p.slice(0, 3)).toEqual(new Float32Array(a))
    expect(Array.from(c.p.slice(-3))).toEqual(b)
    expect(largoDe(c)).toBeGreaterThan(4 * 0.999)
    expect(largoDe(c)).toBeLessThan(4 * 1.04 + 0.15 + 0.05)
  })

  it('tiene inercia: si la cintura se mueve de golpe, la cuerda tarda en acomodarse y después se calma', () => {
    const c = new CuerdaVerlet(30)
    const a = [0, 0, 0]
    for (let i = 0; i < 100; i++) c.paso(1 / 72, a, [3, 0, 0])
    for (let i = 0; i < 10; i++) c.paso(1 / 72, a, [3, 0.04 * (i + 1), 0])      // 40 cm hacia arriba en 0,14 s
    expect(c.agitacion).toBeGreaterThan(1e-3)
    for (let i = 0; i < 600; i++) c.paso(1 / 72, a, [3, 0.4, 0])
    expect(c.agitacion).toBeLessThan(1e-4)
  })

  it('no atraviesa el casco: rodea un cilindro que queda en el medio', () => {
    const c = new CuerdaVerlet(40)
    c.cilindros = [{ r: 1.0, z0: -1, z1: 1 }]
    // de un lado al otro del cilindro (radio 1, eje Z), pasando por encima
    const a = [-1.5, 0.3, 0], b = [1.5, 0.3, 0]
    c.reiniciar([-1.5, 1.2, 0], [1.5, 1.2, 0])
    for (let i = 0; i < 300; i++) c.paso(1 / 72, a, b)
    for (let i = 1; i < c.n - 1; i++) expect(Math.hypot(c.p[i * 3], c.p[i * 3 + 1])).toBeGreaterThanOrEqual(1.0 - 1e-3)
  })

  it('se rearma recta si la cintura salta lejos (paso por la esclusa)', () => {
    const c = new CuerdaVerlet(20)
    for (let i = 0; i < 50; i++) c.paso(1 / 72, [0, 0, 0], [2, 0, 0])
    c.paso(1 / 72, [0, 0, 0], [0, 6, 0])
    expect(c.p[10 * 3 + 1]).toBeGreaterThan(2.5)          // el medio quedó cerca de la recta nueva
    expect(Math.abs(c.p[10 * 3])).toBeLessThan(0.3)
  })

  it('la malla sigue a la cuerda', () => {
    const c = new CuerdaVerlet(10)
    c.paso(1 / 72, [0, 0, 0], [1, 0, 0])
    const m = crearMallaCuerda(c, 0.01, new THREE.MeshBasicMaterial())
    m.actualizarForma()
    m.geometry.computeBoundingBox()
    expect(m.geometry.boundingBox.max.x).toBeGreaterThan(0.99)
    expect(m.geometry.boundingBox.max.y).toBeGreaterThan(0.008)               // el radio del tubo (anillo de 6 lados)
    expect(m.geometry.boundingBox.max.y).toBeLessThan(0.25)                   // y nunca un bucle grande
  })
})

describe('sol del exterior', () => {
  it('a la estación le llega luz blanca (a 400 km el sol no cruza la atmósfera de canto)', () => {
    expect(COLOR_SOL.b / COLOR_SOL.r).toBeGreaterThan(0.85)
  })

  it('con el atardecer de siempre hay sol; del otro lado de la órbita, la Tierra lo tapa', () => {
    const p = new THREE.Vector3(1.78, 0, 2.11)
    expect(luzDelSol(p, SOL, TIERRA)).toBe(1)
    expect(luzDelSol(p, new THREE.Vector3(0, -1, 0), TIERRA)).toBe(0)        // sol justo detrás de la Tierra
    expect(luzDelSol(p, direccionSol(Math.PI), TIERRA)).toBe(1)               // amanecer orbital: vuelve el sol
  })

  it('la caminata es de día orbital: el sol alto, del lado de la esclusa (+X)', () => {
    const s = direccionSol(FASE_EVA)
    expect(s.x).toBeGreaterThan(0.4)
    expect(s.y).toBeGreaterThan(0.4)
    expect(luzDelSol(new THREE.Vector3(1.78, 0, 2.11), s, TIERRA)).toBe(1)
  })

  it('la firma del mapa de sombra cambia si se mueve algo o el sol, y no si nada cambia', () => {
    const ala = new THREE.Object3D()
    ala.updateMatrixWorld()
    const f0 = SombraSolar.firma(SOL, [ala])
    expect(SombraSolar.firma(SOL, [ala])).toBe(f0)
    // un movimiento que no se vería (1 mm, 0,05°) no obliga a redibujar
    ala.position.x = 0.001
    ala.rotation.y = 0.0009
    ala.updateMatrixWorld()
    expect(SombraSolar.firma(SOL, [ala])).toBe(f0)
    ala.position.x = 0
    ala.rotation.y = 0.01
    ala.updateMatrixWorld()
    expect(SombraSolar.firma(SOL, [ala])).not.toBe(f0)
    expect(SombraSolar.firma(direccionSol(0.01), [ala])).not.toBe(SombraSolar.firma(SOL, [ala]))
  })
})
