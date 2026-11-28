// Exterior: piezas que antes se atravesaban (ver docs/EXTERIOR_SIN_INTERSECCIONES.md).
import { describe, expect, it } from 'vitest'
import { ESCLUSA, tramosLibres } from '../../public/artigas1/js/exterior.js'

describe('tramosLibres (conductos de la viga dorsal)', () => {
  it('corta el tendido donde hay un equipo apoyado', () => {
    const tramos = tramosLibres(-7.9, 6.4, [
      { z: -6.8, largo: 0.13 },
      { z: 2.11, largo: 0.18 },
    ])
    expect(tramos).toEqual([
      [-7.9, -6.93],
      [-6.67, 1.93],
      [2.29, 6.4],
    ].map(([a, b]) => [expect.closeTo(a, 6), expect.closeTo(b, 6)]))
  })

  it('une obstáculos que se pisan y descarta los que quedan afuera', () => {
    const tramos = tramosLibres(0, 10, [
      { z: 5.0, largo: 0.5 },
      { z: 5.6, largo: 0.5 },
      { z: 12, largo: 1 },
    ])
    expect(tramos.length).toBe(2)
    expect(tramos[0][1]).toBeCloseTo(4.5)
    expect(tramos[1][0]).toBeCloseTo(6.1)
  })

  it('sin obstáculos devuelve el tendido entero', () => {
    expect(tramosLibres(1, 2, [])).toEqual([[1, 2]])
  })
})

describe('anclaje del cable en la puerta de la esclusa', () => {
  it('queda entre el aro de detalle (0,432 m) y el aro amarillo (0,55 m), sin tocarlos', () => {
    const r = Math.hypot(ESCLUSA.ancla.y, ESCLUSA.ancla.z - ESCLUSA.exterior.z)
    const medio = 0.05                       // media arista de la caja del anclaje
    expect(r - medio).toBeGreaterThan(0.432)
    expect(r + medio).toBeLessThan(0.55)
  })

  it('sigue cerca de la línea de salida: el cable tenso no hace deslizar el cuerpo de costado', () => {
    const desvio = Math.hypot(ESCLUSA.ancla.y - ESCLUSA.salida.y, ESCLUSA.ancla.z - ESCLUSA.salida.z)
    expect(desvio).toBeLessThanOrEqual(0.55)
  })
})
