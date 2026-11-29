// Historial de resultados en el navegador (localStorage). Cada resultado es el objeto que devuelve evaluacion.cerrar().
const CLAVE = 'aea-historial-v1';
const MAX = 300;

function leer() {
  try { const a = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function escribir(a) { try { localStorage.setItem(CLAVE, JSON.stringify(a.slice(-MAX))); } catch { /* almacenamiento lleno o bloqueado */ } }

export const historial = {
  todos: leer,
  agregar(r) { const a = leer(); a.push(r); escribir(a); },
  borrar() { try { localStorage.removeItem(CLAVE); } catch { /* nada */ } },
  mejor(id) {
    let m = null;
    for (const r of leer()) if (r.escenario === id && (!m || r.total > m.total || (r.aprobado && !m.aprobado))) m = r;
    return m;
  },
  /** Promedio de competencias de los últimos N escenarios de conducción. */
  competencias(n = 10) {
    const xs = leer().filter((r) => r.competencias).slice(-n);
    if (!xs.length) return null;
    const out = {};
    for (const r of xs) for (const [k, v] of Object.entries(r.competencias)) out[k] = (out[k] || 0) + v / xs.length;
    for (const k in out) out[k] = Math.round(out[k]);
    return out;
  },
};
