'use strict';
// Actividad de una persona a partir de su «git log --numstat»: totales, commits por mes, ficheros y últimos commits.
const { desentrecomillar } = require('./parseo');

const SEP_REG = '\x1e';
const SEP_CAMPO = '\x1f';
const FORMATO_ACTIVIDAD = `${SEP_REG}%H${SEP_CAMPO}%at${SEP_CAMPO}%s`;
const NUMSTAT = /^(\d+|-)\t(\d+|-)\t(.+)$/;
const MAX_MESES = 36;
const MAX_FICHEROS = 8;
const MAX_RECIENTES = 30;

// numstat escribe un renombrado como «a => b» o «dir/{a => b}/f»: cuenta para la ruta nueva
function rutaFinal(ruta) {
  const r = desentrecomillar(ruta);
  if (!r.includes(' => ')) { return r; }
  if (/\{[^{}]* => [^{}]*\}/.test(r)) { return r.replace(/\{[^{}]* => ([^{}]*)\}/, '$1').replace(/\/{2,}/g, '/').replace(/^\//, ''); }
  return r.slice(r.indexOf(' => ') + 4);
}

function parsearActividad(texto) {
  return texto.split(SEP_REG).filter(b => b.trim()).map(b => {
    const [cab, ...resto] = b.split('\n');
    const [sha, fecha, ...titulo] = cab.split(SEP_CAMPO);
    const ficheros = [];
    for (const l of resto) {
      const m = NUMSTAT.exec(l);
      if (m) { ficheros.push({ ruta: rutaFinal(m[3]), mas: m[1] === '-' ? 0 : Number(m[1]), menos: m[2] === '-' ? 0 : Number(m[2]) }); }
    }
    return { sha, fecha: Number(fecha) * 1000, resumen: titulo.join(SEP_CAMPO), ficheros };
  });
}

const claveMes = d => d.getFullYear() * 12 + d.getMonth();

// commits llega del más nuevo al más viejo, como lo da git log. Meses en hora local: desde el primero hasta el de hoy,
// como mucho los MAX_MESES últimos (los totales sí cuentan todo)
function resumirActividad(commits, ahora) {
  const suma = (lista, k) => lista.reduce((n, x) => n + x[k], 0);
  const lineas = c => ({ mas: suma(c.ficheros, 'mas'), menos: suma(c.ficheros, 'menos') });
  const total = commits.map(lineas);
  if (!commits.length) { return { commits: 0, mas: 0, menos: 0, primero: null, ultimo: null, meses: [], ficheros: [], recientes: [] }; }

  const fin = claveMes(new Date(ahora));
  const fechas = commits.map(c => c.fecha);
  // reduce y no Math.min(...): un bot con 100k commits desbordaría la pila
  const primero = fechas.reduce((a, b) => Math.min(a, b));
  const ultimo = fechas.reduce((a, b) => Math.max(a, b));
  const inicio = Math.max(claveMes(new Date(primero)), fin - MAX_MESES + 1);
  const meses = Array.from({ length: Math.max(1, fin - inicio + 1) }, (_, i) => ({
    anio: Math.floor((inicio + i) / 12), mes: (inicio + i) % 12, commits: 0,
  }));
  for (const f of fechas) {
    const i = claveMes(new Date(f)) - inicio;
    if (i >= 0 && i < meses.length) { meses[i].commits++; }
  }

  const porRuta = new Map();
  for (const c of commits) {
    for (const f of c.ficheros) {
      const r = porRuta.get(f.ruta) || { ruta: f.ruta, commits: 0, mas: 0, menos: 0 };
      r.commits++; r.mas += f.mas; r.menos += f.menos;
      porRuta.set(f.ruta, r);
    }
  }
  const ficheros = [...porRuta.values()]
    .sort((a, b) => b.commits - a.commits || (b.mas + b.menos) - (a.mas + a.menos) || a.ruta.localeCompare(b.ruta))
    .slice(0, MAX_FICHEROS);

  return {
    commits: commits.length,
    mas: suma(total, 'mas'),
    menos: suma(total, 'menos'),
    primero,
    ultimo,
    meses,
    ficheros,
    recientes: commits.slice(0, MAX_RECIENTES).map((c, i) => ({ sha: c.sha, fecha: c.fecha, resumen: c.resumen, ...total[i] })),
  };
}

module.exports = { FORMATO_ACTIVIDAD, parsearActividad, resumirActividad, rutaFinal };
