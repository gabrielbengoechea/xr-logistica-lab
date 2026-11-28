// Misión del ala solar: brazo BR-1 (js/brazo.js), secuencia de bulones (js/mision-ala.js) y estacionamiento del ala.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CinematicaBrazo, ControlBrazo, LIMITES_BRAZO, MEDIDAS_BRAZO } from '../../public/artigas1/js/brazo.js'
import { ORDEN_CRUZ, SecuenciaBulones, TORQUE } from '../../public/artigas1/js/mision-ala.js'
import { ANGULO_ESTACIONADO, SITIO_ALA, SolarPanelController, tocaAla } from '../../public/artigas1/js/exterior.js'
import { POSE_PLEGADO } from '../../public/artigas1/js/estacion-robotica.js'
import { frecuenciaAgarre } from '../../public/artigas1/js/flotantes.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const correr = (control, segundos, entrada = null) => {
  for (let i = 0; i < segundos * 72; i++) control.actualizar(1 / 72, entrada)
}

describe('cinemática del brazo BR-1', () => {
  const cin = new CinematicaBrazo(SITIO_ALA.base)

  it('la inversa y la directa coinciden en los lugares de la misión', () => {
    const alto = 0.17
    for (const lugar of ['repuesto', 'retorno', 'soporte', 'entrega']) {
      const meta = SITIO_ALA[lugar].clone().add(V(0, alto, 0))
      const r = cin.inversa(meta, 0)
      expect(r.ok, lugar).toBe(true)
      const f = cin.directa(r.q)
      expect(f.punta.distanceTo(meta), lugar).toBeLessThan(1e-6)
      expect(Math.abs(f.rumbo)).toBeLessThan(1e-6)
      // el efector apunta hacia abajo: la muñeca queda encima de la punta
      expect(f.muneca.x - f.punta.x).toBeCloseTo(0, 6)
      expect(f.muneca.z - f.punta.z).toBeCloseTo(0, 6)
    }
  })

  it('respeta los límites y avisa fuera de alcance', () => {
    const lejos = SITIO_ALA.base.clone().add(V(0, 0.3, MEDIDAS_BRAZO.L1 + MEDIDAS_BRAZO.L2 + 0.5))
    expect(cin.inversa(lejos, 0)).toMatchObject({ ok: false, motivo: 'fuera de alcance' })
    for (const q of POSE_PLEGADO.map((v, i) => [v, LIMITES_BRAZO[i]])) {
      expect(q[0]).toBeGreaterThanOrEqual(q[1][0])
      expect(q[0]).toBeLessThanOrEqual(q[1][1])
    }
  })

  it('si la vuelta corta pasa el tope de la base, da la vuelta por el otro lado', () => {
    const previo = [Math.PI, 1.6, -2.4, -0.8, Math.PI]
    const r = cin.inversa(SITIO_ALA.retorno.clone().add(V(0, 0.17, 0)), 0, previo)
    expect(r.ok).toBe(true)
    expect(r.q[0]).toBeLessThanOrEqual(LIMITES_BRAZO[0][1])
  })

  it('plegado, el codo queda fuera del barrido del ala (1,9 m del mástil)', () => {
    const f = cin.directa(POSE_PLEGADO)
    expect(Math.hypot(f.codo.x, f.codo.z + 6.8)).toBeGreaterThan(2.0)
  })
})

describe('control del brazo', () => {
  const nuevo = (choque = null) => {
    const c = new ControlBrazo(new CinematicaBrazo(SITIO_ALA.base), { choque })
    c.fijar(POSE_PLEGADO)
    return c
  }

  it('llega a la meta y se queda quieto', () => {
    const c = nuevo()
    const meta = SITIO_ALA.repuesto.clone().add(V(0, 0.42, 0))
    expect(c.irA(meta, 0)).toBe('')
    correr(c, 30)
    expect(c.quieto).toBe(true)
    expect(c.pose.punta.distanceTo(meta)).toBeLessThan(0.01)
  })

  it('con carga acelera más despacio (la inercia de 46 kg se nota)', () => {
    const recorrido = (carga) => {
      const c = nuevo()
      c.carga = carga
      const ini = c.pose.punta.clone()
      c.irA(SITIO_ALA.repuesto.clone().add(V(0, 0.42, 0)), 0)
      correr(c, 1)
      return c.pose.punta.distanceTo(ini)
    }
    expect(recorrido(46)).toBeLessThan(recorrido(0) * 0.8)
  })

  it('la zona de exclusión lo frena antes de tocar y cuenta el choque', () => {
    const c = nuevo((puntos) => (puntos.some((p) => p.x < -0.4) ? 'plataforma' : ''))
    c.irA(SITIO_ALA.repuesto.clone().add(V(0, 0.42, 0)), 0)
    correr(c, 20)
    expect(c.bloqueo).toBe('zona de exclusión: plataforma')
    expect(c.choques).toBe(1)
    expect(c.v.every((v) => v === 0)).toBe(true)
  })

  it('la mano del astronauta sigue más blando a un objeto pesado', () => {
    expect(frecuenciaAgarre(46)).toBeLessThan(frecuenciaAgarre(1))
    expect(frecuenciaAgarre(0.5)).toBeLessThanOrEqual(14)
  })
})

describe('bulones de la UCP', () => {
  it('aflojar lleva cada bulón a cero en el tiempo previsto', () => {
    const s = new SecuenciaBulones(true)
    for (let i = 0; i < 4; i++) {
      let t = 0
      do t += 1 / 64; while (s.aflojar(i, 1 / 64) !== 'flojo')
      expect(Math.abs(t - TORQUE.segundosAflojar)).toBeLessThanOrEqual(1 / 64)
    }
    expect(s.todosFlojos).toBe(true)
  })

  it('exige el patrón en cruz y marca el torque fuera de rango', () => {
    const s = new SecuenciaBulones(false)
    expect(ORDEN_CRUZ).toEqual([0, 2, 1, 3])
    expect(s.ajustar(1, 0.1, true)).toBe('orden')
    // el primero, bien: hasta 25 N·m y se suelta
    while (s.torque[0] < 25) s.ajustar(0, 0.1, true)
    expect(s.ajustar(0, 0.1, false)).toBe('ajustado')
    expect(s.siguiente).toBe(2)
    // el segundo, soltado antes del mínimo
    while (s.torque[2] < 15) s.ajustar(2, 0.1, true)
    expect(s.ajustar(2, 0.1, false)).toBe('corto')
    // y después, de más
    let ev = ''
    while (ev !== 'sobretorque') ev = s.ajustar(2, 0.1, true)
    expect(s.torque[2]).toBeGreaterThan(TORQUE.maximo)
    expect(s.errores).toEqual(['orden', 'sobretorque'])
  })
})

describe('ala solar: estacionar y trabar', () => {
  it('va despacio a la posición de estacionamiento y recién ahí se traba', () => {
    const p = new SolarPanelController([new THREE.Object3D()], V(1, 0, 0.4))
    p.angulo = 1.2
    let llego = false
    p.estacionar(() => { llego = true })
    p.actualizar(1)
    expect(p.bloqueada).toBe(false)
    for (let i = 0; i < 40 * 10 && !llego; i++) p.actualizar(0.1)
    expect(llego).toBe(true)
    expect(p.bloqueada).toBe(true)
    // el plano del ala es el mismo girado 180°: cualquiera de los dos sirve
    expect(Math.abs(Math.sin(p.angulo - ANGULO_ESTACIONADO))).toBeLessThan(1e-9)
    p.liberar()
    expect(p.bloqueada).toBe(false)
  })

  it('girando, todo lo que barre es peligro; trabada, solo su plano', () => {
    const p = new SolarPanelController([new THREE.Object3D()], V(1, 0, 0.4))
    const sobreViga = V(0, 3.7, -5.6)        // 1,2 m del mástil, a la altura del ala
    expect(tocaAla(sobreViga, p)).toMatch(/barrido/)
    p.angulo = ANGULO_ESTACIONADO
    p.bloqueada = true
    expect(tocaAla(sobreViga, p)).toBe('')
    expect(tocaAla(V(1.0, 4.5, -6.8), p)).toBe('ala solar')
    expect(tocaAla(V(0, 2.9, -5.6), p)).toBe('')   // por debajo del ala, siempre libre
  })
})
