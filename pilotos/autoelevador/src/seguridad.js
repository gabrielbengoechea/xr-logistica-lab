// Monitor de seguridad operacional: recibe en cada cuadro una «foto» del estado y devuelve eventos.
// Lógica pura (sin three.js ni DOM). Los umbrales son parámetros del simulador, documentados en MANUAL.md.
import { EQUIPO, indiceLateral } from './contenido.js';

export const UMBRALES = {
  velMaxKmh: 10,           // cartel de la nave
  velPasilloKmh: 5,        // pasillo de estanterías
  velCruceKmh: 5,          // al llegar a un cruce peatonal
  distAvisoCruceM: 3,      // a esta distancia del cruce ya se exige velocidad reducida
  bocinaVigenteS: 5,       // la bocina vale si sonó en los últimos segundos antes de entrar al cruce
  alturaTrasladoM: 0.50,   // carga por encima de esto en movimiento: infracción
  alturaMuyAltaM: 1.20,
  alturaVacioM: 0.50,      // horquillas vacías altas
  velMovKmh: 2,            // por encima de esto se considera «en movimiento» para la carga
  velVacioKmh: 4,
  tiltAdelanteRad: 0.017,  // ~1° hacia adelante
  lateralAviso: 0.60, lateralGrave: 0.85, lateralCritico: 1.0,
  frenadaGrave: 3.0,       // m/s² de desaceleración con carga elevada (> 1 m)
  frenadaCaida: 3.3, alturaCaidaM: 1.5,
  proxPeatonM: 2.0, contactoPeatonM: 0.45,
  sostenidoS: 0.8,         // las condiciones de velocidad y altura tienen que durar esto
  enfriamientoS: 6,        // no se repite la misma infracción antes de esto
};

export function crearMonitor(opciones = {}) {
  const U = { ...UMBRALES, ...(opciones.umbrales || {}) };
  const restr = opciones.restricciones || {};
  const ultimo = new Map();      // id → t de la última infracción
  const sostenido = new Map();   // id → segundos que lleva la condición
  let t = 0, enCruce = false, critico = null;
  const estado = { nivel: 'ok', motivo: '', indice: 0 };

  const puede = (id) => !ultimo.has(id) || t - ultimo.get(id) >= U.enfriamientoS;
  function cond(id, activa, dt, eventos, datos, umbralS = U.sostenidoS) {
    const s = activa ? (sostenido.get(id) || 0) + dt : 0;
    sostenido.set(id, s);
    if (activa && s >= umbralS && puede(id)) { ultimo.set(id, t); eventos.push({ tipo: 'infraccion', id, datos }); return true; }
    return false;
  }

  return {
    estado, U,
    get critico() { return critico; },
    reiniciar() { ultimo.clear(); sostenido.clear(); t = 0; enCruce = false; critico = null; Object.assign(estado, { nivel: 'ok', motivo: '', indice: 0 }); },
    /** Eventos que no vienen de la foto (choques, cambios de sentido): respeta el enfriamiento. */
    externo(id, datos = {}) {
      if (critico) return [];
      if (!puede(id)) return [];
      ultimo.set(id, t);
      return [{ tipo: 'infraccion', id, datos }];
    },
    /**
     * snap: { v (m/s, con signo), aLong (m/s², + acelera), aLat (m/s²), carga: {kg, alto} | null,
     *         alturaHorquilla (m), tilt (rad, + adelante), elevando (bool), enPasillo, enSenda,
     *         cruce: { distancia (m al borde, 0 adentro), dentro, peatonCruzando } | null,
     *         peatonDist (m entre el cuerpo del equipo y el peatón más cercano, o Infinity), bocinaHaceS }
     */
    actualizar(dt, s) {
      t += dt;
      const eventos = [];
      if (critico) return eventos;
      const kmh = Math.abs(s.v) * 3.6;
      const mov = kmh > U.velMovKmh;
      const carga = s.carga;
      const h = s.alturaHorquilla;

      // estabilidad lateral (modelo simplificado del Apéndice A)
      const cgAlto = carga
        ? (EQUIPO.masaEquipoKg * EQUIPO.cgEquipoAltoM + carga.kg * (h + carga.alto / 2)) / (EQUIPO.masaEquipoKg + carga.kg)
        : EQUIPO.cgEquipoAltoM + Math.max(0, h) * 0.05;
      const idx = indiceLateral(s.aLat, cgAlto);
      estado.indice = idx;

      if (idx >= U.lateralCritico) { critico = 'vuelco'; eventos.push({ tipo: 'infraccion', id: 'vuelco', datos: { indice: idx } }); return eventos; }
      cond('giroBrusco', idx >= U.lateralGrave, dt, eventos, { indice: idx }, 0.25);

      // caída de carga por frenada brusca con la carga alta y el mástil sin inclinar hacia atrás
      const decel = -s.aLong * Math.sign(s.v || 1);
      if (carga && h > U.alturaCaidaM && decel > U.frenadaCaida && s.tilt >= -0.005) {
        critico = 'caidaCarga'; eventos.push({ tipo: 'infraccion', id: 'caidaCarga', datos: { decel, h } }); return eventos;
      }
      const frenadaMax = restr.frenadaMax ?? U.frenadaGrave;
      const hFrenada = restr.frenadaMax ? 0 : 1.0;
      if (carga && h > hFrenada && decel > frenadaMax && puede('frenadaCarga')) { ultimo.set('frenadaCarga', t); eventos.push({ tipo: 'infraccion', id: 'frenadaCarga', datos: { decel } }); }

      // velocidad
      const vMax = carga && restr.velMaxCargaKmh ? restr.velMaxCargaKmh : U.velMaxKmh;
      cond('velocidad', kmh > vMax + 0.3, dt, eventos, { kmh, max: vMax });
      cond('velocidadPasillo', s.enPasillo && kmh > U.velPasilloKmh + 0.3, dt, eventos, { kmh });

      // carga y horquillas
      if (carga) {
        cond('cargaMuyAlta', mov && h > U.alturaMuyAltaM, dt, eventos, { h });
        if (!(mov && h > U.alturaMuyAltaM)) cond('cargaAlta', mov && h > U.alturaTrasladoM, dt, eventos, { h });
        cond('mastilAdelante', mov && s.tilt > U.tiltAdelanteRad, dt, eventos, { tilt: s.tilt }, 1.2);
        cond('elevarEnMovimiento', mov && s.elevando, dt, eventos, {}, 0.4);
      } else {
        cond('horquillasAltasVacio', kmh > U.velVacioKmh && h > U.alturaVacioM, dt, eventos, { h }, 1.2);
      }

      // senda peatonal
      cond('sendaPeatonal', s.enSenda && Math.abs(s.v) > 0.05, dt, eventos, {}, 0.3);

      // cruce peatonal: velocidad al acercarse, bocina al entrar y prioridad del peatón
      const c = s.cruce;
      if (c) {
        if (c.distancia < U.distAvisoCruceM && c.distancia > 0 && kmh > U.velCruceKmh + 0.3 && puede('velocidadCruce')) {
          ultimo.set('velocidadCruce', t); eventos.push({ tipo: 'infraccion', id: 'velocidadCruce', datos: { kmh } });
        }
        if (c.dentro && !enCruce && Math.abs(s.v) > 0.05) {
          const ok = s.bocinaHaceS <= U.bocinaVigenteS;
          eventos.push({ tipo: 'procedimiento', id: 'bocinaCruce', ok });
          if (!ok && puede('bocinaCruce')) { ultimo.set('bocinaCruce', t); eventos.push({ tipo: 'infraccion', id: 'bocinaCruce', datos: {} }); }
        }
        if ((c.dentro || c.distancia < 1.0) && c.peatonCruzando && Math.abs(s.v) > 0.3 && puede('cederPaso')) {
          ultimo.set('cederPaso', t); eventos.push({ tipo: 'infraccion', id: 'cederPaso', datos: {} });
        }
        enCruce = c.dentro;
      }

      // peatones
      if (s.peatonDist <= U.contactoPeatonM) { critico = 'atropello'; eventos.push({ tipo: 'infraccion', id: 'atropello', datos: {} }); return eventos; }
      if (s.peatonDist < U.proxPeatonM && Math.abs(s.v) > 0.4 && puede('proximidadPeaton')) {
        ultimo.set('proximidadPeaton', t); eventos.push({ tipo: 'infraccion', id: 'proximidadPeaton', datos: { d: s.peatonDist } });
      }

      // semáforo del HUD
      let nivel = 'ok', motivo = '';
      const avisos = [
        [idx >= U.lateralAviso, 'peligro', 'Cerca del límite de vuelco: bajá la velocidad'],
        [s.peatonDist < 3.5, 'peligro', 'Peatón cerca'],
        [c && c.peatonCruzando && c.distancia < 4, 'peligro', 'Peatón cruzando: detenete'],
        [carga && mov && h > U.alturaTrasladoM, 'precaucion', 'Bajá la carga para circular'],
        [kmh > vMax, 'precaucion', `Más de ${vMax} km/h`],
        [s.enPasillo && kmh > U.velPasilloKmh, 'precaucion', 'Pasillo de estanterías: 5 km/h'],
        [c && c.distancia < U.distAvisoCruceM && !c.dentro, 'precaucion', 'Cruce peatonal: reducí y tocá bocina'],
        [carga && mov && s.tilt > U.tiltAdelanteRad, 'precaucion', 'Incliná el mástil hacia atrás'],
        [s.enSenda, 'precaucion', 'Estás sobre la senda peatonal'],
      ];
      for (const [act, n, m] of avisos) if (act) { if (n === 'peligro' || nivel === 'ok') { nivel = n; motivo = m; } if (n === 'peligro') break; }
      estado.nivel = nivel; estado.motivo = motivo;
      return eventos;
    },
  };
}
