/* Panel del administrador: lo pendiente primero y después cómo va el negocio */
(function(){
  const bar = document.getElementById('adminBar');
  if(!bar) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-outline-dark btn-sm';
  button.style.margin = '8px';
  button.textContent = '📊 Panel';
  button.id = 'panelBtn';
  bar.append(button);

  const view = document.createElement('div');
  view.className = 'panel-admin';
  view.hidden = true;
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-label', 'Panel del administrador');
  document.body.append(view);

  const api = async (query, options = {}, path = '/chat') => {
    const r = await fetch(API_BASE + path + query, { ...options, cache:'no-store',
      headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    const data = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(data.error || 'Error de conexión');
    return data;
  };
  const day = d => d.toLocaleDateString('en-CA', { timeZone:'America/Tegucigalpa' });
  const short = date => date.split('-').reverse().slice(0, 2).join('/');
  const whatsapp = c => {
    let n = String(c.phone || '').replace(/\D/g, '');
    if(n.length === 8) n = '504' + n;
    return n.length < 8 ? '' : `<a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(`Hola ${c.name}, le saluda Inmobiliaria Las Guaras. `)}">WhatsApp</a>`;
  };
  const tile = (n, label, alert) => `<div class="pa-tile${alert && n ? ' alert' : ''}"><b>${n}</b><span>${label}</span></div>`;
  const bars = rows => {
    const max = Math.max(1, ...rows.map(r => r[1]));
    return rows.map(([label, n]) => `<div class="pa-bar"><span>${esc(label)}</span><i><u style="width:${n / max * 100}%"></u></i><b>${n}</b></div>`).join('');
  };
  const empty = text => `<p class="pa-empty">${text}</p>`;

  function draw(chats, views){
    const now = new Date(), today = day(now), inWeek = day(new Date(+now + 7 * 864e5));
    const open = chats.filter(c => c.estado !== 'cerrado');
    const waiting = open.filter(c => c.needsHuman).sort((a, b) => a.lastClientAt - b.lastClientAt);
    const pending = open.filter(c => c.visit && !c.visit.confirmada && c.visit.date >= today);
    const next = open.filter(c => c.visit?.confirmada && c.visit.date >= today)
      .sort((a, b) => (a.visit.date + a.visit.time).localeCompare(b.visit.date + b.visit.time));
    const days = Array.from({ length:14 }, (_, i) => day(new Date(+now - (13 - i) * 864e5)));
    const perDay = days.map(d => chats.filter(c => day(new Date(c.createdAt)) === d).length);
    const max = Math.max(1, ...perDay);
    const week = perDay.slice(7).reduce((a, b) => a + b, 0);
    const visits = [...pending, ...next];
    // contactados sin movimiento hace 3 días o más, el más olvidado primero
    const lastMove = c => Math.max(c.lastAt || 0, c.estadoAt || 0, c.seguimientoAt || 0, c.visitaAt || 0);
    const cold = open.filter(c => c.estado === 'contactado' && !c.needsHuman && +now - lastMove(c) >= 3 * 864e5)
      .sort((a, b) => lastMove(a) - lastMove(b));
    const status = s => PROPERTIES.filter(p => (['reservada','vendida'].includes(p.status) ? p.status : 'disponible') === s).length;
    const top = PROPERTIES.map(p => [p.title, Number(views[p.id]) || 0]).sort((a, b) => b[1] - a[1]).slice(0, 5);

    view.querySelector('.pa-body').innerHTML = `
      <div class="pa-tiles">
        ${tile(waiting.length, 'Sin responder', true)}
        ${tile(pending.length, 'Visitas por confirmar', true)}
        ${tile(next.filter(c => c.visit.date <= inWeek).length, 'Visitas en 7 días')}
        ${tile(week, 'Contactos nuevos en 7 días')}
        ${tile(cold.length, 'Por dar seguimiento', true)}
      </div>
      <section><h4>Esperan tu respuesta</h4>${waiting.length ? waiting.map(c => `<div class="pa-row"><span><b>${esc(c.name)}</b><small>${esc(c.lastText)}</small></span>${whatsapp(c)}</div>`).join('') : empty('Estás al día.')}</section>
      <section class="pa-llamar"></section>
      <section><h4>Dar seguimiento</h4>${cold.length ? cold.map((c, i) => `<div class="pa-row"><span><b>${esc(c.name)}</b><small>${Math.floor((+now - lastMove(c)) / 864e5)} días sin seguimiento · ${esc(c.lastText)}</small></span>${whatsapp(c)}<button type="button" class="btn btn-outline-dark btn-sm" data-seguido="${i}">Ya le escribí</button><button type="button" class="btn btn-outline-dark btn-sm" data-cerrar="${i}">Cerrar</button></div>`).join('') : empty('Nadie se está quedando atrás.')}</section>
      <section><h4>Visitas</h4>${visits.length ? visits.map((c, i) => `<div class="pa-row"><span><b>${short(c.visit.date)} ${esc(c.visit.time)} · ${esc(c.name)}</b><small>${c.visit.confirmada ? '✅ Confirmada' : '⏳ Sin confirmar'}</small></span><button type="button" class="btn btn-outline-dark btn-sm" data-visit="${i}">Responder</button><button type="button" class="btn btn-outline-dark btn-sm" data-borrar="${i}">Borrar</button>${whatsapp(c)}</div>`).join('') : empty('No hay visitas próximas.')}</section>
      <section><h4>Contactos nuevos por día</h4>
        <div class="pa-chart">${perDay.map((n, i) => `<button type="button" title="${short(days[i])}: ${n}" aria-label="${short(days[i])}: ${n}" data-day="${short(days[i])}: ${n} ${n === 1 ? 'contacto' : 'contactos'}"><em>${n || ''}</em><i style="height:${n / max * 100}px"></i></button>`).join('')}</div>
        <div class="pa-axis"><span>${short(days[0])}</span><span>Hoy</span></div>
        <p class="pa-empty pa-picked">Tocá una barra para ver el día.</p></section>
      <section><h4>Seguimiento de clientes</h4>${bars([['Nuevo','nuevo'],['Contactado','contactado'],['En visita','visita'],['Cerrado','cerrado']].map(([label, key]) => [label, chats.filter(c => (c.estado || 'nuevo') === key).length]))}</section>
      <section><h4>Propiedades</h4>
        <div class="pa-tiles">${tile(status('disponible'), 'Disponibles')}${tile(status('reservada'), 'Reservadas')}${tile(status('vendida'), 'Vendidas o rentadas')}</div>
        <h5>Las más vistas</h5>${top.length ? bars(top) : empty('Todavía no hay propiedades.')}</section>
      <section class="pa-toques"></section>
      <section class="pa-origen"></section>
      <section class="pa-testi"></section>
      <section class="pa-papelera"></section>
      <section class="pa-backups"></section>`;
    testimonios();
    llamadas();
    toques();
    origenes();
    backups();
    papelera();

    const follow = async (b, body) => {
      b.disabled = true;
      try{ await api('', { method:'PATCH', body: JSON.stringify(body) }); await load(); }
      catch(e){ b.disabled = false; showToast('No se pudo completar. Intentá de nuevo.'); }
    };
    view.querySelectorAll('[data-seguido]').forEach(b => b.onclick = () => follow(b, { conv: cold[b.dataset.seguido].id, seguimiento:true }));
    view.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => {
      const c = cold[b.dataset.cerrar];
      if(confirm(`¿Cerrar el seguimiento de ${c.name}?`)) follow(b, { conv: c.id, estado:'cerrado' });
    });
    view.querySelectorAll('[data-visit]').forEach(b => b.onclick = () =>
      document.dispatchEvent(new CustomEvent('visita-admin', { detail:{ c: visits[b.dataset.visit], api } })));
    view.querySelectorAll('[data-borrar]').forEach(b => b.onclick = () =>
      document.dispatchEvent(new CustomEvent('borrar-visita', { detail:{ c: visits[b.dataset.borrar], api, done: load } })));
    view.querySelectorAll('[data-day]').forEach(b => b.onclick = () => view.querySelector('.pa-picked').textContent = b.dataset.day);
  }

  async function llamadas(){
    const box = view.querySelector('.pa-llamar');
    let list;
    try{ list = await api('', {}, '/clientes'); }
    catch(e){ box.innerHTML = '<h4>Llamar hoy</h4>' + empty('No se pudo cargar.'); return; }
    const due = list.filter(c => c.nextCall && c.nextCall <= day(new Date()));
    box.innerHTML = '<h4>Llamar hoy</h4>' + (due.map(c => `<div class="pa-row"><span><b>${esc(c.name)}</b><small>${esc(c.phone)} · ${esc(c.notes)}</small></span>${whatsapp(c)}</div>`).join('') || empty('No tenés llamadas pendientes.'));
  }

  async function testimonios(){
    const box = view.querySelector('.pa-testi');
    let list;
    try{ list = await api('?todos=1', {}, '/testimonios'); }
    catch(e){ box.innerHTML = '<h4>Testimonios</h4>' + empty('No se pudieron cargar.'); return; }
    list.sort((a, b) => Number(a.aprobado) - Number(b.aprobado));
    box.innerHTML = '<h4>Testimonios</h4>' + (list.map(t => `<div class="pa-row"><span><b style="white-space:normal">${'★'.repeat(t.stars)} ${esc(t.name)}${t.aprobado ? ' · publicado' : ' · por revisar'}</b><small style="white-space:normal">${esc(t.role)}: ${esc(t.text)}</small></span>
      ${t.aprobado ? '' : `<button type="button" class="btn btn-primary btn-sm" data-aprobar="${esc(t.id)}">Publicar</button>`}<button type="button" class="btn btn-outline-dark btn-sm" data-quitar="${esc(t.id)}">Borrar</button></div>`).join('') || empty('No hay testimonios nuevos.'));
    const run = async (id, method) => {
      try{ await api('?id=' + encodeURIComponent(id), { method }, '/testimonios'); await testimonios(); }
      catch(e){ showToast('No se pudo completar. Intentá de nuevo.'); }
    };
    box.querySelectorAll('[data-aprobar]').forEach(b => b.onclick = () => run(b.dataset.aprobar, 'PATCH'));
    box.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { if(confirm('¿Borrar este testimonio?')) run(b.dataset.quitar, 'DELETE'); });
  }

  async function toques(){
    const box = view.querySelector('.pa-toques');
    let data;
    try{ data = await api('?toques=1', {}, '/views'); }
    catch(e){ box.innerHTML = '<h4>WhatsApp y visitas</h4>' + empty('No se pudieron cargar.'); return; }
    const all = Object.values(data);
    const total = k => all.reduce((n, x) => n + (x[k] || 0), 0);
    const title = id => PROPERTIES.find(p => String(p.id) === id)?.title;
    const rows = k => Object.entries(data).map(([id, x]) => [title(id), x[k] || 0]).filter(r => r[0] && r[1]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    box.innerHTML = `<h4>WhatsApp y visitas</h4>
      <div class="pa-tiles">${tile(total('whatsapp'), 'Toques a WhatsApp')}${tile(total('visita'), 'Visitas pedidas')}</div>
      <h5>Propiedades con más toques a WhatsApp</h5>${rows('whatsapp').length ? bars(rows('whatsapp')) : empty('Todavía no hay datos.')}
      <h5>Propiedades con más visitas pedidas</h5>${rows('visita').length ? bars(rows('visita')) : empty('Todavía no hay datos.')}`;
  }

  async function origenes(){
    const box = view.querySelector('.pa-origen');
    let data;
    try{ data = await api('?origenes=1', {}, '/views'); }
    catch(e){ box.innerHTML = '<h4>De dónde llegan</h4>' + empty('No se pudieron cargar.'); return; }
    const redes = [['Facebook','facebook'],['Instagram','instagram'],['TikTok','tiktok'], ['WhatsApp','whatsapp']];
    const filas = (campo, lista) => bars(lista.map(([nombre, k]) => [nombre, data[k]?.[campo] || 0]));
    box.innerHTML = `<h4>De dónde llegan</h4>
      <h5>Toques a WhatsApp</h5>${filas('whatsapp', [...redes, ['Otros o directo','otros']])}
      <h5>Personas que entraron</h5>${filas('llegada', redes)}
      <h5>Enlaces para tus perfiles</h5>
      ${redes.map(([nombre, k]) => `<div class="pa-row"><span><b>${nombre}</b><small>${location.origin}/?de=${k}</small></span><button type="button" class="btn btn-outline-dark btn-sm" data-enlace="${k}">Copiar</button></div>`).join('')}`;
    box.querySelectorAll('[data-enlace]').forEach(b => b.onclick = async () => {
      try{ await navigator.clipboard.writeText(`${location.origin}/?de=${b.dataset.enlace}`); showToast('Enlace copiado ✅'); }
      catch(e){ showToast('Mantené presionado el enlace para copiarlo'); }
    });
  }

  async function papelera(){
    const box = view.querySelector('.pa-papelera');
    let list;
    try{ list = await api('', {}, '/papelera'); }
    catch(e){ box.innerHTML = '<h4>🗑️ Papelera</h4>' + empty('No se pudo cargar.'); return; }
    box.innerHTML = `<h4>🗑️ Papelera</h4>
      <p class="pa-empty">Las propiedades borradas se guardan 60 días.</p>
      ${list.map((p, i) => `<div class="pa-row"><span><b>${esc(p.title || 'Sin título')}</b><small style="white-space:normal">${fmtL(p.price)} · ${esc(p.location)} · quedan ${p.dias} ${p.dias === 1 ? 'día' : 'días'}</small></span><button type="button" class="btn btn-primary btn-sm" data-volver="${i}">Restaurar</button></div>`).join('') || empty('La papelera está vacía.')}`;
    box.querySelectorAll('[data-volver]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try{
        await api('', { method:'POST', body: JSON.stringify({ restaurar: list[b.dataset.volver].id }) }, '/papelera');
        showToast('Propiedad restaurada ✅');
        setTimeout(() => location.reload(), 1500);
      }catch(e){ b.disabled = false; showToast('No se pudo restaurar. Intentá de nuevo.'); }
    });
  }

  // la app de Android (WebView) no permite descargar archivos
  const canDownload = !/; wv\)/.test(navigator.userAgent);

  async function backups(){
    const box = view.querySelector('.pa-backups');
    let list;
    try{ list = await api('', {}, '/respaldo'); }
    catch(e){ box.innerHTML = '<h4>Copias de seguridad</h4>' + empty('No se pudieron cargar.'); return; }
    const when = at => new Date(at).toLocaleString('es-HN', { day:'numeric', month:'short', hour:'numeric', minute:'2-digit', timeZone:'America/Tegucigalpa' });
    box.innerHTML = `<h4>Copias de seguridad</h4>
      <p class="pa-empty">Cada semana se guarda una automáticamente.</p>
      <button type="button" class="btn btn-primary btn-sm" data-save>Guardar una copia ahora</button>
      ${list.map((r, i) => `<div class="pa-row"><span><b>${when(r.at)}${r.id.startsWith('manual') ? ' (manual)' : ''}</b><small>${r.propiedades} propiedades · ${r.conversaciones} conversaciones</small></span>
        <button type="button" class="btn btn-outline-dark btn-sm" data-restore="${i}">Recuperar lo borrado</button>${canDownload ? `<button type="button" class="btn btn-outline-dark btn-sm" data-download="${i}">Descargar</button>` : ''}</div>`).join('') || empty('Todavía no hay ninguna copia.')}`;
    const busy = async (b, work) => {
      b.disabled = true;
      try{ await work(); }
      catch(e){ showToast('No se pudo completar. Intentá de nuevo.'); }
      finally{ b.disabled = false; }
    };
    box.querySelector('[data-save]').onclick = e => busy(e.currentTarget, async () => {
      await api('', { method:'POST', body:'{}' }, '/respaldo');
      showToast('Copia guardada');
      await backups();
    });
    box.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => {
      const r = list[b.dataset.restore];
      if(!confirm(`Se va a traer de vuelta todo lo que estaba el ${when(r.at)} y ya no está, incluso lo que borraste a propósito. Lo que existe hoy no cambia. ¿Seguir?`)) return;
      busy(b, async () => {
        const n = await api('', { method:'POST', body: JSON.stringify({ recuperar: r.id }) }, '/respaldo');
        showToast(`Recuperadas: ${n.propiedades} propiedades y ${n.conversaciones} conversaciones`);
        if(n.propiedades) setTimeout(() => location.reload(), 2500); else await load();
      });
    });
    box.querySelectorAll('[data-download]').forEach(b => b.onclick = () => busy(b, async () => {
      const r = list[b.dataset.download];
      const data = await api('?id=' + encodeURIComponent(r.id), {}, '/respaldo');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type:'application/json' }));
      a.download = `respaldo-las-guaras-${new Date(r.at).toLocaleDateString('en-CA')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }));
  }

  async function load(){
    try{
      const [chats, views] = await Promise.all([api('?list=1'), api('', {}, '/views')]);
      draw(chats, views);
    }catch(e){
      view.querySelector('.pa-body').innerHTML = empty('No se pudo cargar. Tocá "Actualizar".');
    }
  }
  // "Mis dispositivos" se muestra dentro del panel: la lista se presta y se devuelve antes de redibujar
  const devices = document.getElementById('devicesList');
  const giveBack = () => { devices.hidden = true; bar.append(devices); };
  // orden de las herramientas: primero lo del día a día, al final lo técnico
  const order = ['Agenda', 'Clientes', 'Interesados', 'Expedientes', 'Comisiones', 'Ventas', 'Propietarios', 'dispositivos', 'respaldo'];
  const rank = b => { const i = order.findIndex(word => b.textContent.includes(word)); return i < 0 ? order.length : i; };

  button.onclick = () => {
    giveBack();
    view.innerHTML = `<header><h3>Panel</h3><button type="button" data-reload>Actualizar</button><button type="button" data-close aria-label="Cerrar">✕</button></header><nav class="pa-tools"></nav><div class="pa-devices"></div><div class="pa-body">${empty('Cargando...')}</div>`;
    // las herramientas viven aquí: cada una usa su botón original, que en la barra queda oculto
    const originals = [...bar.querySelectorAll(':scope > button:not(#addPropertyBtn):not(#panelBtn)')].sort((a, b) => rank(a) - rank(b));
    view.querySelector('.pa-tools').append(...originals.map(original => {
      const tool = document.createElement('button');
      tool.type = 'button';
      tool.className = 'btn btn-outline-dark btn-sm';
      const [icon, ...words] = original.textContent.split(' ');
      tool.append(Object.assign(document.createElement('span'), { textContent:icon, ariaHidden:'true' }),
        Object.assign(document.createElement('span'), { textContent:words.join(' ') }));
      // el panel se queda abierto: cada opción se abre encima
      tool.onclick = () => {
        if(original.id !== 'devicesBtn') return original.click();
        const host = view.querySelector('.pa-devices');
        if(host.contains(devices) && !devices.hidden){ devices.hidden = true; return; }
        devices.hidden = true;
        host.append(devices);
        original.click();
      };
      return tool;
    }));
    view.querySelector('[data-reload]').onclick = load;
    view.querySelector('[data-close]').onclick = () => view.hidden = true;
    view.hidden = false;
    load();
  };
  // si se borra una visita desde la agenda, el panel se actualiza
  document.addEventListener('visitas-cambiaron', () => { if(!view.hidden) load(); });
  // si se cierra la sesión, el panel se cierra
  document.addEventListener('admin-mode', e => { if(!e.detail){ view.hidden = true; giveBack(); view.innerHTML = ''; } });
})();
