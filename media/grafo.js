// @ts-check
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const T = window.TEXTOS;
  const ALTO = 28;
  const CARRIL = 12;
  const NS = 'http://www.w3.org/2000/svg';
  const COLORES = 8;

  const lista = document.getElementById('lista');
  const buscar = /** @type {HTMLInputElement} */ (document.getElementById('buscar'));
  const alcance = /** @type {HTMLSelectElement} */ (document.getElementById('alcance'));
  const cuenta = document.getElementById('cuenta');
  const fin = document.getElementById('fin');
  const refrescar = document.getElementById('refrescar');
  const traer = document.getElementById('fetch');
  const botonResaltar = document.getElementById('resaltar');
  const aqui = document.getElementById('aqui');
  /** @type {{sha: string, nombre: string} | null} */
  let actual = null;
  let resaltar = window.RESALTAR === true;
  let buscandoHead = 0; // páginas que quedan por pedir buscando la fila de HEAD
  let headInalcanzable = false; // se buscó y no está en este alcance: no se ofrece hasta la próxima recarga
  let filas = [];
  const porSha = new Map();
  let hayMas = false;
  let pidiendo = false;
  let anchoMax = 1;
  const tirador = document.getElementById('tirador');
  // ancho del grafo elegido arrastrando el borde (0 = automático); getState sobrevive a ocultar el panel
  let anchoUsuario = (vscode.getState() || {}).anchoGrafo || 0;
  /** @type {HTMLElement | null} */
  let detalle = null;

  // 1px de margen a la izquierda: el nodo del carril 0 crece al pasar el ratón y el grafo recorta lo que sale
  const x = c => 1 + c * CARRIL + CARRIL / 2;
  const anchoGrafo = () => anchoMax * CARRIL + 2;
  const y = v => v * ALTO;
  const esFila = n => n && n.classList.contains('fila') && !n.classList.contains('esqueleto');

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) { e.className = clase; }
    if (texto !== undefined) { e.textContent = texto; }
    return e;
  }

  function svg(clase, alto) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', clase);
    s.setAttribute('width', String(anchoGrafo()));
    if (alto) { s.setAttribute('height', String(alto)); }
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  function trazo(s) {
    const p = document.createElementNS(NS, 'path');
    const [x1, y1, x2, y2] = [x(s.x1), y(s.y1), x(s.x2), y(s.y2)];
    const m = (y1 + y2) / 2;
    p.setAttribute('d', x1 === x2 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`);
    p.setAttribute('class', `c${s.carril % COLORES}`);
    p.setAttribute('pathLength', '1');
    return p;
  }

  function grafico(f) {
    const g = svg('grafo', ALTO);
    f.segmentos.forEach(s => g.appendChild(trazo(s)));
    const nodo = document.createElementNS(NS, 'circle');
    nodo.setAttribute('cx', String(x(f.col)));
    nodo.setAttribute('cy', String(ALTO / 2));
    nodo.setAttribute('r', f.head ? '5' : '4');
    nodo.setAttribute('class', `nodo c${f.col % COLORES}${f.head ? ' head' : ''}${f.pendiente ? ' pendiente' : ''}${f.stash ? ' stash' : ''}`);
    g.appendChild(nodo);
    return g;
  }

  // los carriles que salen por abajo de la fila siguen rectos a lo largo del panel de detalles
  function carrilesDe(f) {
    const g = svg('carriles');
    const vistos = new Set();
    f.segmentos.filter(s => s.y2 === 1 && !vistos.has(s.x2) && vistos.add(s.x2)).forEach(s => {
      const l = document.createElementNS(NS, 'line');
      for (const [k, v] of [['x1', x(s.x2)], ['x2', x(s.x2)], ['y1', '0'], ['y2', '100%']]) { l.setAttribute(k, String(v)); }
      l.setAttribute('class', `c${s.carril % COLORES}`);
      g.appendChild(l);
    });
    return g;
  }

  // el menú contextual nativo lee esto: webviewSection decide qué entradas salen (package.json, webview/context)
  function contexto(e, datos) {
    e.dataset.vscodeContext = JSON.stringify({ ...datos, panel: window.PANEL, preventDefaultContextMenuItems: true });
  }

  const ICONOS = {
    rama: 'M5 3.5v9M5 10.5c0-3 6-2 6-5.5M5 3.5a1.5 1.5 0 1 0 0-.01M11 4.5a1.5 1.5 0 1 0 0-.01M5 13.5a1.5 1.5 0 1 0 0-.01',
    remota: 'M4.5 12.5h7a3 3 0 0 0 .3-6 4 4 0 0 0-7.6 1.2 2.4 2.4 0 0 0 .3 4.8z',
    tag: 'M2.5 2.5h5l6 6-5 5-6-6zM5.5 5.5h.01',
    stash: 'M2.5 5.5h11v7h-11zM4 3h8M5.5 8.5h5',
    worktree: 'M1.5 4.5h4.5l1.5 1.5h7v6.5h-13z',
  };

  function icono(tipo) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONOS[tipo]);
    s.appendChild(p);
    return s;
  }

  function insignia(ref, sha, col) {
    const e = el('span', `ref ${ref.esHead ? 'head' : ref.tipo} l${col % COLORES}`);
    e.append(icono(ref.tipo), el('span', 'txt', ref.nombre));
    // una rama con checkout en otro worktree lleva la carpeta detrás; el title dice dónde
    if (ref.worktree && ref.tipo === 'rama') { e.appendChild(icono('worktree')); }
    // el chip se corta con «…» si el nombre es muy largo
    e.title = ref.worktree ? `${ref.nombre}\n${T.enWorktree.replace('{0}', ref.worktree)}` : ref.nombre;
    contexto(e, { webviewSection: ref.tipo, ref: ref.nombre, tipo: ref.tipo, esHead: ref.esHead, sha, worktree: ref.worktree || '', upstream: !!ref.upstream });
    return e;
  }

  function fila(f, i) {
    const r = el('div', 'fila');
    r.setAttribute('role', 'listitem');
    r.tabIndex = 0;
    r.dataset.sha = f.sha;
    // la persiana cubre justo las filas que caben en pantalla (unos 450 ms en total); con un tope fijo de filas, en
    // una pantalla alta todas las de debajo del tope entraban de golpe a media altura
    const visibles = Math.ceil(innerHeight / ALTO) + 1;
    r.style.setProperty('--retardo', `${Math.round(Math.min(i, visibles) * Math.min(30, 450 / visibles))}ms`);
    if (f.head) { r.classList.add('es-head'); }
    const texto = el('div', 'texto');
    f.refs.forEach(ref => texto.appendChild(insignia(ref, f.sha, f.col)));
    const resumen = el('span', 'resumen', f.resumen);
    // el mensaje se corta con «…»: entero al pasar el ratón, con lo justo para ubicar el commit
    resumen.title = f.pendiente ? f.resumen : `${f.resumen}\n${f.sha.slice(0, 7)} · ${f.autor} · ${f.fechaCompleta}`;
    texto.appendChild(resumen);
    r.dataset.busqueda = `${f.resumen} ${f.autor} ${f.refs.map(ref => ref.nombre).join(' ')} ${f.sha}`.toLowerCase();
    if (f.pendiente) {
      contexto(r, { webviewSection: 'pendiente' });
      r.classList.add('pendiente');
      r.dataset.pendiente = '1';
      r.title = T.verCambios;
      r.append(grafico(f), texto);
      return r;
    }
    const sha = el('button', 'sha', f.sha.slice(0, 7));
    sha.title = T.copiar;
    sha.dataset.accion = 'copiar';
    const fecha = el('span', 'fecha', f.fecha);
    fecha.title = f.fechaCompleta;
    const autor = el('span', 'autor', f.autor);
    autor.title = f.correo ? `${f.autor} <${f.correo}>` : f.autor;
    r.append(grafico(f), texto, autor, fecha, sha);
    if (f.stash) { r.classList.add('stash'); }
    contexto(r, { webviewSection: f.stash ? 'stash' : 'commit', sha: f.sha });
    r.setAttribute('aria-expanded', 'false');
    return r;
  }

  function filtrar() {
    const q = buscar.value.trim().toLowerCase();
    let visibles = 0;
    for (const r of lista.querySelectorAll('.fila')) {
      // la fila de cambios sin commit no es un commit: fuera mientras se filtra y fuera de la cuenta
      if ((/** @type {HTMLElement} */ (r)).dataset.pendiente) { (/** @type {HTMLElement} */ (r)).hidden = !!q; continue; }
      const ok = !q || (/** @type {HTMLElement} */ (r)).dataset.busqueda.includes(q);
      (/** @type {HTMLElement} */ (r)).hidden = !ok;
      if (ok) { visibles++; }
    }
    if (detalle) { detalle.hidden = /** @type {HTMLElement} */ (detalle.previousElementSibling).hidden; }
    cuenta.textContent = q ? `${visibles} / ${filas.length}` : `${filas.length}${hayMas ? '+' : ''}`;
  }

  // Con el filtro los grafos dejarían huecos; se ocultan y queda la lista plana
  buscar.addEventListener('input', () => {
    document.body.classList.toggle('filtrando', !!buscar.value.trim());
    filtrar();
    pedirMas();
    // observe() sobre lo que ya se observa no vuelve a medir: se suelta y se vuelve a coger
    if (observada) { vigia.unobserve(observada); }
    observada = null;
    vigilarHead();
  });

  alcance.addEventListener('change', () => {
    cerrarDetalle();
    esqueleto();
    vscode.postMessage({ tipo: 'alcance', valor: alcance.value });
  });

  // filas falsas con la forma de las de verdad; los anchos varían para que no parezca una rejilla
  function esqueletos(n) {
    return Array.from({ length: n }, (_, i) => {
      const r = el('div', 'fila esqueleto');
      r.setAttribute('aria-hidden', 'true');
      r.style.setProperty('--retardo', `${i * 45}ms`);
      const texto = el('span', 'hueso');
      texto.style.width = `${35 + ((i * 37) % 50)}%`;
      r.append(el('span', 'hueso punto'), texto, el('span', 'hueso autor'), el('span', 'hueso fecha'), el('span', 'hueso corto'));
      return r;
    });
  }

  function cargando(si) {
    refrescar.classList.toggle('girando', si);
    if (!si) { traer.disabled = false; }
    lista.setAttribute('aria-busy', String(si));
  }

  function esqueleto() {
    cargando(true);
    lista.replaceChildren(...esqueletos(12));
  }

  function cerrarDetalle() {
    if (!detalle) { return; }
    const r = /** @type {HTMLElement} */ (detalle.previousElementSibling);
    if (r) { r.setAttribute('aria-expanded', 'false'); }
    detalle.remove();
    detalle = null;
  }

  // un commit no cambia: lo ya cargado se reutiliza mientras viva la vista (con tope, por memoria)
  const detallesVistos = new Map();
  const TOPE_DETALLES = 200;

  function abrirDetalle(r) {
    const abierto = detalle && detalle.dataset.sha === r.dataset.sha;
    cerrarDetalle();
    if (abierto) { return; }
    detalle = el('div', 'detalle');
    detalle.dataset.sha = r.dataset.sha;
    detalle.setAttribute('role', 'region');
    detalle.setAttribute('aria-busy', 'true');
    const espera = el('div', 'cuerpo cargando');
    const huesos = anchos => {
      const c = el('div');
      anchos.forEach(a => { const h = el('span', 'hueso'); h.style.width = a; c.appendChild(h); });
      return c;
    };
    espera.append(huesos(['55%', '90%', '70%', '40%']), huesos(['45%', '60%', '35%']));
    detalle.append(carrilesDe(porSha.get(r.dataset.sha)), espera);
    r.after(detalle);
    r.setAttribute('aria-expanded', 'true');
    const visto = detallesVistos.get(r.dataset.sha);
    if (visto) { return pintarDetalle(visto); }
    vscode.postMessage({ tipo: 'detalle', sha: r.dataset.sha });
  }

  function pintarDetalle(m) {
    if (!detalle || detalle.dataset.sha !== m.sha) { return; } // respuesta de un commit que ya se cerró
    detalle.removeAttribute('aria-busy');
    const cuerpo = el('div', 'cuerpo');
    if (m.error) {
      cuerpo.appendChild(el('p', 'aviso', m.error));
      detalle.lastElementChild.replaceWith(cuerpo);
      return;
    }
    const info = el('div', 'info');
    const mensaje = el('p', 'mensaje', m.cuerpo);
    mensaje.dataset.vscodeContext = JSON.stringify({ preventDefaultContextMenuItems: false }); // copiar el mensaje sí sirve
    info.appendChild(mensaje);
    const meta = el('p', 'meta');
    meta.append(el('span', '', m.autor), el('span', '', m.fecha));
    if (m.padres.length) { meta.appendChild(el('span', 'padres', `${T.padres}: ${m.padres.join(', ')}`)); }
    info.appendChild(meta);
    const acciones = el('div', 'acciones');
    const copiar = el('button', 'enlace', T.copiar);
    copiar.dataset.accion = 'copiar';
    acciones.appendChild(copiar);
    if (m.remoto) {
      const remoto = el('button', 'enlace', m.remoto);
      remoto.dataset.accion = 'remoto';
      acciones.appendChild(remoto);
    }
    info.appendChild(acciones);
    const ficheros = el('ul', 'ficheros');
    ficheros.setAttribute('aria-label', T.ficheros);
    m.ficheros.forEach((f, i) => {
      const b = el('button', `fichero e${f.estado}`);
      b.dataset.indice = String(i);
      contexto(b, { webviewSection: 'fichero', sha: m.sha, indice: i, estadoFichero: f.estado });
      const corte = f.ruta.lastIndexOf('/');
      b.append(el('span', 'estado', f.estado), el('span', 'nombre', f.ruta.slice(corte + 1)),
        el('span', 'ruta', f.rutaAnterior ? `${f.rutaAnterior} →` : f.ruta.slice(0, Math.max(corte, 0))));
      b.title = f.rutaAnterior ? `${f.rutaAnterior} → ${f.ruta}` : f.ruta;
      const li = el('li');
      li.appendChild(b);
      ficheros.appendChild(li);
    });
    cuerpo.append(info, ficheros);
    detalle.lastElementChild.replaceWith(cuerpo);
  }

  // Una recarga deja en su sitio las filas que no cambian: sin parpadeo, sin perder el scroll ni el foco. Mover un
  // nodo reinicia su animación de entrada: .asentada la quita. Devuelve el sha del detalle a reabrir, si su fila cambió
  function recolocar(nuevas) {
    const previas = new Map(porSha);
    const viejas = new Map([...lista.querySelectorAll('.fila:not(.esqueleto)')]
      .map(r => [/** @type {HTMLElement} */ (r).dataset.sha, /** @type {HTMLElement} */ (r)]));
    let creadas = 0;
    const orden = nuevas.map(f => {
      const r = viejas.get(f.sha);
      if (!r || !/** @type {any} */ (window).FILAS.iguales(previas.get(f.sha), f)) { return fila(f, creadas++); }
      viejas.delete(f.sha);
      const fecha = r.querySelector('.fecha');
      if (fecha) { fecha.textContent = f.fecha; }
      if (f.pendiente) { const s = r.querySelector('.resumen'); s.textContent = f.resumen; s.title = f.resumen; }
      r.classList.add('asentada');
      return r;
    });
    const filaDetalle = detalle && detalle.previousElementSibling;
    let reabrir = null;
    if (detalle && !orden.includes(/** @type {HTMLElement} */ (filaDetalle))) {
      reabrir = detalle.dataset.sha;
      detalle.remove();
      detalle = null;
    }
    // el detalle va pegado detrás de su fila: lo buscan con previousElementSibling
    const sitio = orden.flatMap(r => (detalle && r === filaDetalle ? [r, detalle] : [r]));
    const quedan = new Set(sitio);
    [...lista.children].forEach(n => { if (!quedan.has(n)) { n.remove(); } });
    let ref = lista.firstElementChild;
    for (const n of sitio) {
      if (n === ref) { ref = n.nextElementSibling; } else { lista.insertBefore(n, ref); }
    }
    filas = [];
    porSha.clear();
    nuevas.forEach(f => porSha.set(f.sha, f));
    if (creadas === nuevas.length) {
      // todo nuevo (primera carga, otro alcance, refrescar): los trazos se dibujan otra vez
      document.body.classList.remove('dibujado');
      requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('dibujado')));
    }
    return reabrir;
  }

  window.addEventListener('message', ({ data: m }) => {
    if (m.tipo === 'resaltar') {
      resaltar = m.valor === true;
      aplicarResaltado();
      return;
    }
    if (m.tipo === 'error') {
      pidiendo = false;
      cargando(false);
      fin.replaceChildren();
      lista.replaceChildren(el('p', 'aviso', m.mensaje));
      return;
    }
    if (m.tipo === 'detalle') {
      if (!m.error) {
        detallesVistos.delete(m.sha); // reinsertar lo deja el último en salir
        detallesVistos.set(m.sha, m);
        if (detallesVistos.size > TOPE_DETALLES) { detallesVistos.delete(detallesVistos.keys().next().value); }
      }
      return pintarDetalle(m);
    }
    // aparte de cargando(): una acción que acaba no da por terminado un fetch o una recarga que siguen
    if (m.tipo === 'ocupado') {
      document.body.classList.toggle('ocupado', m.valor === true);
      lista.setAttribute('aria-busy', String(m.valor === true || refrescar.classList.contains('girando')));
      return;
    }
    if (m.tipo === 'pendientes') {
      const r = lista.querySelector('.fila.pendiente .resumen');
      if (r) { r.textContent = m.texto; }
      return;
    }
    if (m.tipo !== 'filas') { return; }
    pidiendo = false;
    cargando(false);
    fin.replaceChildren();
    hayMas = m.hayMas;
    const antes = anchoMax;
    // al recargar (otro alcance, tras una acción) el ancho se vuelve a medir: si no, solo crecería
    anchoMax = Math.max(m.reiniciar ? 1 : anchoMax, ...m.filas.map(f => f.ancho));
    let reabrir = null;
    if (m.reiniciar) {
      alcance.value = m.alcance;
      reabrir = recolocar(m.filas);
    } else {
      m.filas.forEach(f => porSha.set(f.sha, f));
      const frag = document.createDocumentFragment();
      m.filas.forEach((f, i) => frag.appendChild(fila(f, i)));
      lista.appendChild(frag);
    }
    if (anchoMax !== antes) {
      // carriles nuevos: todas las filas comparten ancho de grafo para que las columnas cuadren
      lista.querySelectorAll('svg.grafo, svg.carriles').forEach(s => s.setAttribute('width', String(anchoGrafo())));
    }
    ajustarAncho();
    filas = filas.concat(m.filas.filter(f => !f.pendiente && !f.stash)); // la cuenta es de commits
    if (!filas.length) { lista.replaceChildren(el('p', 'aviso', T.sinCommits)); }
    const abierta = reabrir && [...lista.querySelectorAll('.fila')].find(r => (/** @type {HTMLElement} */ (r)).dataset.sha === reabrir);
    if (abierta) {
      abierta.classList.add('seleccionada');
      abrirDetalle(abierta);
    }
    if (m.reiniciar) { actual = m.actual; headInalcanzable = false; }
    marcarAjenas();
    filtrar();
    if (buscandoHead) { seguirBuscandoHead(); }
    vigilarHead();
    requestAnimationFrame(pedirMas); // una página que no llena la pantalla pide la siguiente
  });

  // Con muchas ramas cuesta ver dónde estás: lo que no es historia de HEAD se atenúa (como el «mute» de Git Graph)
  function marcarAjenas() {
    const dentro = new Set();
    const pila = actual ? [actual.sha] : [];
    while (pila.length) {
      const s = pila.pop();
      if (dentro.has(s)) { continue; }
      dentro.add(s);
      const f = porSha.get(s);
      if (f && f.padres) { pila.push(...f.padres); }
    }
    for (const r of lista.querySelectorAll('.fila:not(.esqueleto)')) {
      const e = /** @type {HTMLElement} */ (r);
      e.classList.toggle('ajena', !!actual && !e.dataset.pendiente && !dentro.has(e.dataset.sha));
    }
  }

  function aplicarResaltado() {
    document.body.classList.toggle('resaltar', resaltar);
    botonResaltar.setAttribute('aria-pressed', String(resaltar));
  }
  botonResaltar.addEventListener('click', () => {
    resaltar = !resaltar;
    aplicarResaltado();
    vscode.postMessage({ tipo: 'resaltar', valor: resaltar });
  });
  aplicarResaltado();

  // píldora «estás aquí»: sale cuando la fila de HEAD no se ve, con la flecha hacia donde está
  const filaHead = () => /** @type {HTMLElement | null} */ (lista.querySelector('.fila.es-head'));
  let observada = null;
  const vigia = new IntersectionObserver(([e]) => mostrarAqui(!e.isIntersecting, e.boundingClientRect.top < 0));
  function vigilarHead() {
    const r = filaHead();
    if (r === observada) { return; }
    if (observada) { vigia.unobserve(observada); }
    observada = r;
    if (r) { vigia.observe(r); } else { mostrarAqui(!!actual, false); }
  }
  function mostrarAqui(si, arriba) {
    aqui.hidden = !si || !actual || headInalcanzable || !!buscar.value.trim();
    if (aqui.hidden) { return; }
    aqui.textContent = `${arriba ? '↑' : '↓'} ${actual.nombre}`;
    aqui.title = T.irAqui;
  }
  function irAHead() {
    const r = filaHead();
    if (!r) {
      buscandoHead = 20; // no está cargada: se piden páginas hasta dar con ella
      return seguirBuscandoHead();
    }
    buscandoHead = 0;
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    r.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' });
    r.classList.remove('destello');
    void r.offsetWidth;
    r.classList.add('destello');
    r.focus({ preventScroll: true });
  }
  function seguirBuscandoHead() {
    if (filaHead()) { return irAHead(); }
    if (!hayMas || buscandoHead <= 0) {
      // sin más páginas no va a salir (un HEAD separado con «Ramas locales», por ejemplo)
      if (!hayMas) { headInalcanzable = true; mostrarAqui(false, false); }
      buscandoHead = 0;
      return;
    }
    if (pidiendo) { return; }
    buscandoHead--;
    pidiendo = true;
    fin.replaceChildren(...esqueletos(3));
    vscode.postMessage({ tipo: 'mas' });
  }
  aqui.addEventListener('click', irAHead);

  function avisarCopiado(boton) {
    boton.classList.remove('copiado');
    void boton.offsetWidth;
    boton.classList.add('copiado');
    boton.dataset.texto = T.copiado;
  }

  lista.addEventListener('click', e => {
    const objetivo = /** @type {HTMLElement} */ (e.target);
    const boton = /** @type {HTMLElement | null} */ (objetivo.closest('button'));
    const enDetalle = /** @type {HTMLElement | null} */ (objetivo.closest('.detalle'));
    if (enDetalle) {
      if (!boton) { return; }
      const sha = enDetalle.dataset.sha;
      if (boton.dataset.indice) { return vscode.postMessage({ tipo: 'fichero', sha, indice: Number(boton.dataset.indice) }); }
      if (boton.dataset.accion === 'copiar') { avisarCopiado(boton); }
      return vscode.postMessage({ tipo: boton.dataset.accion, sha });
    }
    const r = /** @type {HTMLElement} */ (objetivo.closest('.fila'));
    if (!esFila(r)) { return; }
    if (r.dataset.pendiente) { return vscode.postMessage({ tipo: 'verCambios' }); }
    if (boton && boton.dataset.accion === 'copiar') {
      vscode.postMessage({ tipo: 'copiar', sha: r.dataset.sha });
      return avisarCopiado(boton);
    }
    lista.querySelectorAll('.seleccionada').forEach(s => s.classList.remove('seleccionada'));
    r.classList.add('seleccionada');
    abrirDetalle(r);
  });

  lista.addEventListener('keydown', e => {
    if (e.key === 'Escape' && detalle) {
      const r = /** @type {HTMLElement} */ (detalle.previousElementSibling);
      cerrarDetalle();
      r.focus();
      return;
    }
    const r = /** @type {HTMLElement} */ (e.target);
    if (!esFila(r)) { return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); r.click(); }
    // el menú contextual nativo solo sale con el ratón: desde el teclado se le manda el evento a la fila
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const caja = r.getBoundingClientRect();
      r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: caja.left + 48, clientY: caja.bottom }));
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const paso = n => (e.key === 'ArrowDown' ? n.nextElementSibling : n.previousElementSibling);
      let s = paso(r);
      while (s && (!esFila(s) || (/** @type {HTMLElement} */ (s)).hidden)) { s = paso(s); }
      if (s) { (/** @type {HTMLElement} */ (s)).focus(); }
    }
  });

  // Con muchas ramas el grafo se comería la fila: se recorta a un tope y el borde se arrastra, como en Git Graph
  function ajustarAncho() {
    const total = anchoGrafo();
    const visible = Math.min(total, anchoUsuario || Math.max(6 * CARRIL + 2, Math.round(innerWidth * 0.15)));
    document.body.style.setProperty('--grafo', `${visible}px`);
    document.body.classList.toggle('recortado', visible < total);
    tirador.setAttribute('aria-valuenow', String(visible));
  }

  function fijarAncho(px) {
    anchoUsuario = px && Math.max(2 * CARRIL, Math.min(anchoGrafo(), Math.round(px)));
    ajustarAncho();
    vscode.setState({ ...(vscode.getState() || {}), anchoGrafo: anchoUsuario });
  }

  tirador.addEventListener('pointerdown', e => {
    e.preventDefault();
    tirador.setPointerCapture(e.pointerId);
    const origen = lista.getBoundingClientRect().left + 8; // el padding izquierdo de .fila
    const mover = ev => fijarAncho(ev.clientX - origen);
    tirador.addEventListener('pointermove', mover);
    tirador.addEventListener('lostpointercapture', () => tirador.removeEventListener('pointermove', mover), { once: true });
  });
  tirador.addEventListener('dblclick', () => fijarAncho(0));
  tirador.addEventListener('keydown', e => {
    const paso = { ArrowLeft: -CARRIL, ArrowRight: CARRIL }[e.key];
    if (paso) { e.preventDefault(); fijarAncho(parseFloat(getComputedStyle(document.body).getPropertyValue('--grafo')) + paso); }
  });
  window.addEventListener('resize', ajustarAncho);

  traer.addEventListener('click', () => {
    traer.disabled = true;
    cargando(true);
    vscode.postMessage({ tipo: 'fetch' });
  });

  refrescar.addEventListener('click', () => {
    cerrarDetalle();
    esqueleto();
    vscode.postMessage({ tipo: 'refrescar' });
  });

  // se comprueba en cada scroll y tras cada carga, no solo cuando el final entra en pantalla: si ya estaba a la vista
  // al acabar una recarga o al quitar el filtro, un IntersectionObserver no volvería a avisar
  function pedirMas() {
    if (!hayMas || pidiendo || buscar.value.trim() || fin.getBoundingClientRect().top > innerHeight + 400) { return; }
    pidiendo = true;
    fin.replaceChildren(...esqueletos(3));
    vscode.postMessage({ tipo: 'mas' });
  }
  window.addEventListener('scroll', pedirMas, { passive: true });
  window.addEventListener('resize', pedirMas);
  document.addEventListener('visibilitychange', pedirMas);

  esqueleto();
  vscode.postMessage({ tipo: 'listo' });
}());
