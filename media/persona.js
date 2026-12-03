// @ts-check
// Detalle de una persona en el gráfico de colaboradores: cifras, commits por mes, ficheros y últimos commits.
(function () {
  'use strict';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) { e.className = clase; }
    if (texto !== undefined) { e.textContent = texto; }
    return e;
  }

  const fmt = (s, ...v) => v.reduce((r, x, i) => r.replace(`{${i}}`, String(x)), s);

  // de 0 a su valor en 600 ms, frenando al final
  function contar(e, valor, numero) {
    if (quieto.matches || valor < 10) { e.textContent = numero.format(valor); return; }
    const inicio = performance.now();
    const paso = ahora => {
      if (!e.isConnected) { return; }
      const x = Math.min(1, (ahora - inicio) / 600);
      e.textContent = numero.format(Math.round(valor * (1 - (1 - x) ** 3)));
      if (x < 1) { requestAnimationFrame(paso); }
    };
    requestAnimationFrame(paso);
  }

  function cifra(etiqueta, valor, extra) {
    const d = el('div', 'cifra');
    const dd = el('dd');
    if (valor instanceof Node) { dd.appendChild(valor); } else { dd.textContent = valor; }
    if (extra) { dd.appendChild(el('small', '', extra)); }
    d.append(el('dt', '', etiqueta), dd);
    return d;
  }

  function lineas(mas, menos, numero) {
    const s = el('span', 'lineas');
    s.append(el('span', 'mas', `+${numero.format(mas)}`), el('span', 'menos', ` −${numero.format(menos)}`));
    return s;
  }

  function meses(datos, T, lengua, numero) {
    const nombreMes = new Intl.DateTimeFormat(lengua, { month: 'short' });
    const nombreLargo = new Intl.DateTimeFormat(lengua, { month: 'long', year: 'numeric' });
    const max = Math.max(1, ...datos.meses.map(m => m.commits));
    const corto = datos.meses.length <= 12;
    const barras = el('div', 'barras');
    barras.style.setProperty('--n', String(datos.meses.length));
    const ejes = el('div', 'ejes');
    ejes.style.setProperty('--n', String(datos.meses.length));
    ejes.setAttribute('aria-hidden', 'true');
    datos.meses.forEach((m, i) => {
      const fecha = new Date(m.anio, m.mes, 1);
      const b = el('div', 'mes');
      b.title = `${nombreLargo.format(fecha)}: ${m.commits === 1 ? T.unCommit : fmt(T.commits, numero.format(m.commits))}`;
      const i2 = b.appendChild(el('i'));
      i2.style.setProperty('--parte', String(m.commits / max));
      i2.style.setProperty('--retardo', `${Math.min(i, 36) * 15}ms`);
      if (!m.commits) { b.classList.add('vacio'); }
      barras.appendChild(b);
      // con pocos meses, todos; con muchos, enero con el año y el primero de la serie
      const texto = corto ? nombreMes.format(fecha)
        : m.mes === 0 ? String(m.anio) : i === 0 ? `${nombreMes.format(fecha)} ${m.anio}` : '';
      ejes.appendChild(el('span', '', texto));
    });
    const lista = el('figure', 'meses');
    const desde = new Date(datos.meses[0].anio, datos.meses[0].mes, 1);
    const titulo = el('figcaption');
    titulo.append(el('h3', '', T.porMes), el('small', '', fmt(T.desde, nombreLargo.format(desde))));
    barras.setAttribute('role', 'img');
    barras.setAttribute('aria-label', `${T.porMes}, ${fmt(T.desde, nombreLargo.format(desde))}`);
    lista.append(titulo, barras, ejes);
    return lista;
  }

  function ficheros(datos, T, numero) {
    const s = el('section', 'bloque');
    s.appendChild(el('h3', '', T.ficheros));
    const ol = s.appendChild(el('ol', 'ficheros'));
    const max = Math.max(1, ...datos.ficheros.map(f => f.commits));
    datos.ficheros.forEach((f, i) => {
      const li = el('li');
      li.style.setProperty('--retardo', `${i * 40}ms`);
      const barra = el('span', 'barra');
      barra.appendChild(el('i')).style.setProperty('--parte', String(f.commits / max));
      const corte = f.ruta.lastIndexOf('/');
      const ruta = el('span', 'ruta');
      ruta.title = f.ruta;
      if (corte >= 0) { ruta.appendChild(el('span', 'dir', f.ruta.slice(0, corte + 1))); }
      ruta.appendChild(el('b', '', f.ruta.slice(corte + 1)));
      const cuenta = el('span', 'num', f.commits === 1 ? T.unCommit : fmt(T.commits, numero.format(f.commits)));
      li.append(ruta, cuenta, lineas(f.mas, f.menos, numero), barra);
      ol.appendChild(li);
    });
    return s;
  }

  function recientes(datos, T, numero, abrirCommit) {
    const s = el('section', 'bloque');
    s.appendChild(el('h3', '', T.recientes));
    const ol = s.appendChild(el('ol', 'commits'));
    datos.recientes.forEach((c, i) => {
      const li = el('li');
      li.style.setProperty('--retardo', `${Math.min(i, 12) * 40}ms`);
      const b = el('button', 'commit');
      b.type = 'button';
      b.title = fmt(T.abrir, c.sha.slice(0, 7));
      b.append(el('span', 'resumen', c.resumen || c.sha.slice(0, 7)), el('span', 'cuando', c.cuando));
      if (c.mas || c.menos) { b.appendChild(lineas(c.mas, c.menos, numero)); }
      b.addEventListener('click', () => abrirCommit(c.sha));
      li.appendChild(b);
      ol.appendChild(li);
    });
    return s;
  }

  // cabecera al entrar (sin datos aún) y, cuando llegan, el resto
  function pintar(contenedor, persona, datos, ctx) {
    const { T, lengua, numero, volver, abrirCommit, tono } = ctx;
    const atras = el('button', 'volver');
    atras.type = 'button';
    atras.append(el('span', 'flecha', '←'), el('span', '', T.volver));
    atras.addEventListener('click', volver);
    contenedor.className = `detalle ${tono}`;
    const cab = el('header', 'quien');
    const h2 = el('h2');
    h2.append(el('span', 'muestra'), el('span', 'texto', persona.nombre));
    cab.appendChild(h2);
    if (persona.correo) { cab.appendChild(el('span', 'correo', persona.correo)); }
    contenedor.replaceChildren(atras, cab);
    if (!datos) {
      contenedor.setAttribute('aria-busy', 'true');
      contenedor.appendChild(el('div', 'cargando'));
      return atras;
    }
    contenedor.removeAttribute('aria-busy');
    if (datos.error) { contenedor.appendChild(el('p', 'aviso', datos.error)); return atras; }
    if (!datos.commits) { contenedor.appendChild(el('p', 'aviso', fmt(T.sinActividad, ctx.rama || 'HEAD'))); return atras; }

    const total = el('span');
    contar(total, datos.commits, numero);
    const cifras = el('dl', 'cifras');
    cifras.append(
      cifra(T.columnaCommits, total),
      cifra(T.lineas, lineas(datos.mas, datos.menos, numero)),
      cifra(T.primero, datos.primero.corta, datos.primero.relativa),
      cifra(T.ultimo, datos.ultimo.corta, datos.ultimo.relativa),
    );
    const columnas = el('div', 'columnas');
    columnas.append(ficheros(datos, T, numero), recientes(datos, T, numero, abrirCommit));
    contenedor.append(cifras, meses(datos, T, lengua, numero), columnas);
    return atras;
  }

  /** @type {any} */ (window).PERSONA = { pintar };
}());
