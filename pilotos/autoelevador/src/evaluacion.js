// Motor de evaluación de Autoelevador Academy, sobre 100 puntos. Lógica pura: no usa three.js ni el DOM.
//
//   Seguridad operacional       40  (se descuenta por infracción según la gravedad; una crítica invalida)
//   Precisión de maniobras      25  (exactitud de cada ubicación, menos golpes a pallets y conos)
//   Cumplimiento de procedimientos 20 (procedimientos del escenario cumplidos, menos omisiones)
//   Tiempo de ejecución         15  (completo si se termina dentro del tiempo objetivo; 0 a 2,5 veces ese tiempo)
//
// Aprobación: escenario completo, sin infracciones críticas, total >= umbral (70 por defecto) y seguridad >= 20 de 40.
import { REGLAS, PUNTOS_GRAVEDAD, COMPETENCIAS } from './contenido.js';

export const PESOS = { seguridad: 40, precision: 25, procedimiento: 20, tiempo: 15 };
export const SEGURIDAD_MINIMA = 20;
const DESCUENTO_COMPETENCIA = { leve: 10, moderada: 20, grave: 35, critica: 100 };

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const redondear = (x) => Math.round(x * 10) / 10;

/** Puntaje de tiempo entre 0 y 1: 1 hasta el objetivo, baja lineal hasta 0 en 2,5 veces el objetivo. */
export function factorTiempo(t, objetivo) {
  if (!objetivo || t <= objetivo) return 1;
  return clamp01(1 - (t - objetivo) / (1.5 * objetivo));
}

/** Exactitud de una ubicación (0 a 1) a partir del corrimiento del centro y el error de ángulo. */
export function exactitud(corrimientoM, errorGrados, tolM = 0.30, tolGrados = 12) {
  return clamp01(1 - corrimientoM / tolM) * 0.7 + clamp01(1 - Math.abs(errorGrados) / tolGrados) * 0.3;
}

export function crearEvaluacion(escenario = {}, reglas = REGLAS) {
  const procs = new Map((escenario.procedimientos || []).map((id) => [id, null]));   // null = sin evaluar
  const infracciones = [];
  const precisiones = [];
  const objetivos = { total: (escenario.pasos || []).length || 1, hechos: 0 };
  let critica = null;

  return {
    get infracciones() { return infracciones; },
    get invalidada() { return !!critica; },
    get critica() { return critica; },
    /** Registra una infracción de REGLAS. Devuelve el registro o null si la regla no existe. */
    infraccion(id, datos = {}, t = 0) {
      const r = reglas[id];
      if (!r) return null;
      const reg = { id, titulo: r.titulo, gravedad: r.gravedad, categoria: r.categoria, competencia: r.competencia,
        puntos: PUNTOS_GRAVEDAD[r.gravedad] ?? 0, t, datos };
      infracciones.push(reg);
      if (r.gravedad === 'critica' && !critica) critica = reg;
      return reg;
    },
    precision(nombre, valor) { precisiones.push({ nombre, valor: clamp01(valor) }); },
    /** Marca un procedimiento. Una vez incumplido queda incumplido (false gana sobre true). */
    procedimiento(id, cumplido) {
      if (!procs.has(id)) procs.set(id, null);
      const v = procs.get(id);
      procs.set(id, v === false ? false : !!cumplido);
    },
    objetivo() { objetivos.hechos = Math.min(objetivos.total, objetivos.hechos + 1); },
    get avance() { return objetivos.hechos / objetivos.total; },
    /** Calcula el resultado final. */
    cerrar({ tiempoS = 0, completo = false } = {}) {
      const suma = (cat) => infracciones.filter((i) => i.categoria === cat && i.gravedad !== 'critica').reduce((a, i) => a + i.puntos, 0);
      const avance = completo ? 1 : objetivos.hechos / objetivos.total;

      const seguridad = critica ? 0 : Math.max(0, PESOS.seguridad - suma('seguridad'));
      const media = precisiones.length ? precisiones.reduce((a, p) => a + p.valor, 0) / precisiones.length : 1;
      const precision = Math.max(0, PESOS.precision * media * avance - suma('precision'));
      // solo cuentan los procedimientos que se pudieron evaluar (si no hubo cruce, la bocina en el cruce no suma ni resta)
      const evaluados = [...procs.values()].filter((v) => v !== null);
      const fracProc = (evaluados.length ? evaluados.filter(Boolean).length / evaluados.length : 1) * avance;
      const procedimiento = Math.max(0, PESOS.procedimiento * fracProc - suma('procedimiento'));
      const tiempo = completo ? PESOS.tiempo * factorTiempo(tiempoS, escenario.tObjetivo) : 0;
      const total = Math.round(seguridad + precision + procedimiento + tiempo);
      const umbral = escenario.aprobacion ?? 70;
      const aprobado = completo && !critica && total >= umbral && seguridad >= SEGURIDAD_MINIMA;

      // competencias (0 a 100)
      const comp = Object.fromEntries(Object.keys(COMPETENCIAS).map((k) => [k, 100]));
      for (const i of infracciones) if (comp[i.competencia] !== undefined) comp[i.competencia] -= DESCUENTO_COMPETENCIA[i.gravedad] ?? 0;
      comp.procedimientos = Math.min(comp.procedimientos, Math.round((procedimiento / PESOS.procedimiento) * 100));
      comp.eficiencia = Math.round((tiempo / PESOS.tiempo) * 100);
      if (precisiones.length) comp.control = Math.min(comp.control, Math.round(media * 100));
      for (const k in comp) comp[k] = Math.max(0, Math.min(100, Math.round(comp[k])));

      const fortalezas = completo ? Object.entries(comp).filter(([, v]) => v >= 80).map(([k]) => COMPETENCIAS[k]) : [];
      const aPracticar = Object.entries(comp).filter(([, v]) => v < 60).map(([k]) => COMPETENCIAS[k]);
      const procedimientos = [...procs.entries()].map(([id, v]) => ({ id, cumplido: v }));

      return {
        escenario: escenario.id, titulo: escenario.titulo, modulo: escenario.modulo,
        total, aprobado, umbral, completo, invalidada: !!critica, motivoInvalidacion: critica?.titulo || null,
        categorias: {
          seguridad: { puntos: redondear(seguridad), max: PESOS.seguridad },
          precision: { puntos: redondear(precision), max: PESOS.precision },
          procedimiento: { puntos: redondear(procedimiento), max: PESOS.procedimiento },
          tiempo: { puntos: redondear(tiempo), max: PESOS.tiempo },
        },
        tiempoS: Math.round(tiempoS), tObjetivo: escenario.tObjetivo || null,
        infracciones: infracciones.map(({ id, titulo, gravedad, categoria, puntos, t }) => ({ id, titulo, gravedad, categoria, puntos, t })),
        precisiones: precisiones.map((p) => ({ ...p, valor: redondear(p.valor) })),
        procedimientos, competencias: comp, fortalezas, aPracticar,
        fecha: new Date().toISOString(),
      };
    },
  };
}

/** Resultado de una actividad de la Escuela (cuestionarios e inspección): solo aciertos. */
export function resultadoConocimiento(actividad, aciertos, total, extra = {}) {
  const pct = total ? Math.round((aciertos / total) * 100) : 0;
  return { escenario: actividad.id, titulo: actividad.titulo, modulo: 1, tipo: 'conocimiento', total: pct, aprobado: pct >= (actividad.aprobacion ?? 70),
    umbral: actividad.aprobacion ?? 70, completo: true, invalidada: false, aciertos, preguntas: total, fecha: new Date().toISOString(), ...extra };
}
