// Realismo del interior (js/interior.js): paredes, grilla de lo ocupado y armado sin superposiciones.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  CELDA, MODULOS, carasDe, cerrarHuecos, crearAzar, crearRealismoInterior, libre, ocupar, registrarGeometria,
} from '../../public/artigas1/js/interior.js'

const tacuarembo = MODULOS.find((m) => m.nombre === 'tacuarembo')
/** Casco de prueba: siempre hay pared a 1 cm. */
const cascoLleno = { puntoMasCercano: () => 0.01 }

describe('paredes de un módulo', () => {
  const caras = carasDe(tacuarembo)

  it('son 8 a lo largo (4 largas y 4 chaflanes) y 2 tapas', () => {
    expect(caras.filter((c) => c.tipo === 'larga')).toHaveLength(4)
    expect(caras.filter((c) => c.tipo === 'chaflan')).toHaveLength(4)
    expect(caras.filter((c) => c.tipo === 'tapa')).toHaveLength(2)
  })

  it('cada marco es derecho y su normal mira hacia el eje del módulo', () => {
    for (const c of caras) {
      expect(new THREE.Vector3().crossVectors(c.U, c.V).dot(c.N)).toBeCloseTo(1, 6)
      const centro = c.origen.clone().addScaledVector(c.U, c.Lu / 2).addScaledVector(c.V, c.Lv / 2)
      const haciaEje = new THREE.Vector3(0, 0, (tacuarembo.z0 + tacuarembo.z1) / 2).sub(centro)
      expect(haciaEje.dot(c.N)).toBeGreaterThan(0)
    }
  })

  it('las caras largas están a la apotema del eje (1,2 m)', () => {
    for (const c of caras.filter((k) => k.tipo === 'larga')) {
      expect(Math.abs(c.origen.x * c.N.x + c.origen.y * c.N.y)).toBeCloseTo(tacuarembo.A, 6)
    }
  })

  it('en las tapas, el paso de la escotilla nunca está libre', () => {
    const tapa = caras.find((c) => c.tipo === 'tapa')
    const centro = tacuarembo.A
    expect(libre(tapa, centro - 0.1, centro + 0.1, centro - 0.1, centro + 0.1)).toBe(false)
  })

  it('el Nodo marca sus aberturas (puerto de acople y paso a la Cúpula)', () => {
    const nodo = MODULOS.find((m) => m.nombre === 'nodo')
    const piso = carasDe(nodo).find((c) => c.tipo === 'larga' && c.N.y > 0.9)
    const u = 2.11 - nodo.z0
    const v = piso.Lv / 2                                         // el centro de la cara, a lo ancho
    expect(libre(piso, u - 0.05, u + 0.05, v - 0.05, v + 0.05)).toBe(false)
  })
})

describe('grilla de lo ocupado', () => {
  it('ocupar y libre trabajan sobre el mismo rectángulo', () => {
    const c = carasDe(tacuarembo).find((k) => k.tipo === 'larga')
    expect(libre(c, 1, 1.2, 0.5, 0.7)).toBe(true)
    ocupar(c, 1, 1.2, 0.5, 0.7)
    expect(libre(c, 1, 1.2, 0.5, 0.7)).toBe(false)
    expect(libre(c, 2, 2.2, 0.5, 0.7)).toBe(true)
  })

  it('una caja apoyada en la pared ocupa su huella; una lejana, no', () => {
    const modulos = [{ ...tacuarembo, caras: carasDe(tacuarembo) }]
    const techo = modulos[0].caras.find((c) => c.tipo === 'larga' && c.N.y < -0.9)    // y = +1,2
    const cerca = new THREE.BoxGeometry(0.3, 0.1, 0.3).translate(0, 1.15, 5.0)
    const lejos = new THREE.BoxGeometry(0.3, 0.1, 0.3).translate(0, 0, 6.0)
    registrarGeometria(modulos, cerca, new THREE.Matrix4())
    registrarGeometria(modulos, lejos, new THREE.Matrix4())
    const v = (x) => new THREE.Vector3(x, 1.2, 0).sub(techo.origen).dot(techo.V)
    expect(libre(techo, 5.0 - tacuarembo.z0 - 0.05, 5.0 - tacuarembo.z0 + 0.05, v(0) - 0.05, v(0) + 0.05)).toBe(false)
    expect(libre(techo, 6.0 - tacuarembo.z0 - 0.05, 6.0 - tacuarembo.z0 + 0.05, v(0) - 0.05, v(0) + 0.05)).toBe(true)
  })

  it('cerrarHuecos llena los huecos chicos (entre barrotes) y deja los grandes', () => {
    const c = carasDe(tacuarembo).find((k) => k.tipo === 'larga')
    // una reja: barrotes cada 10 cm en u, en una franja de 50 cm
    for (let u = 0.5; u <= 1.0; u += 0.1) ocupar(c, u, u + CELDA, 0.5, 1.0)
    cerrarHuecos(c, 4)
    expect(libre(c, 0.62, 0.68, 0.7, 0.8)).toBe(false)           // entre barrotes
    expect(libre(c, 1.8, 2.2, 0.4, 0.8)).toBe(true)              // pared libre lejos de la reja
  })
})

describe('armado', () => {
  it('el azar es determinista', () => {
    const a = crearAzar(7), b = crearAzar(7)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('arma una malla y un polvo por letra de módulo, igual en cada visita', () => {
    const uno = crearRealismoInterior({ ocupantes: [], escotillas: [], casco: cascoLleno, material: new THREE.MeshStandardMaterial() })
    const dos = crearRealismoInterior({ ocupantes: [], escotillas: [], casco: cascoLleno, material: new THREE.MeshStandardMaterial() })
    const nombres = uno.mallas.map((m) => m.name).sort()
    expect(nombres).toEqual(['Lote_C_Polvo', 'Lote_C_Realismo', 'Lote_N_Polvo', 'Lote_N_Realismo', 'Lote_R_Polvo', 'Lote_R_Realismo', 'Lote_T_Polvo', 'Lote_T_Realismo'])
    const sinLugares = (r) => JSON.stringify(Object.fromEntries(Object.entries(r.contador).map(([k, v]) => [k, { ...v, lugares: v.lugares.length }])))
    expect(sinLugares(uno)).toBe(sinLugares(dos))
    for (const m of uno.mallas.filter((k) => k.isMesh)) {
      for (const atributo of ['position', 'normal', 'color', 'aMov', 'aFase', 'aBrillo', 'aPivote']) expect(m.geometry.getAttribute(atributo)).toBeTruthy()
    }
  })

  it('no pone nada donde ya hay un equipo', () => {
    // un equipo que tapa casi todo el piso de Tacuarembó: ahí no tiene que ir ninguna bolsa ni laptop
    const equipo = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 2.9).translate(0, -1.05, 5.27), new THREE.MeshBasicMaterial())
    const r = crearRealismoInterior({ ocupantes: [equipo], escotillas: [], casco: cascoLleno, material: new THREE.MeshStandardMaterial() })
    const caja = new THREE.Box3().setFromObject(equipo).expandByScalar(0.02)
    for (const l of r.contador.tacuarembo.lugares) {
      const p = new THREE.Vector3(l.posicion.x, l.posicion.y, l.posicion.z)
      expect(caja.containsPoint(p)).toBe(false)
    }
  })

  it('las bolsas, las redes y la laptop tienen colisión; actualizar avanza el tiempo del shader', () => {
    const r = crearRealismoInterior({ ocupantes: [], escotillas: [], casco: cascoLleno, material: new THREE.MeshStandardMaterial() })
    expect(r.colisiones.cantidad).toBeGreaterThan(0)
    r.actualizar(0.5)
    r.actualizar(0.5)
    const puntos = r.mallas.find((m) => m.isPoints)
    expect(puntos.material.uniforms.uTiempo.value).toBeCloseTo(1, 6)
  })
})
