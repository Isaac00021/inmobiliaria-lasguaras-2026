/* Publicar en redes y agendar visitas */
(function(){
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = 1000;
  overlay.innerHTML = '<div class="modal-box" style="max-width:520px"></div>';
  document.body.append(overlay);
  const box = overlay.firstChild;
  const close = () => overlay.classList.remove('open');
  overlay.addEventListener('click', e => { if(e.target === overlay || e.target.closest('.modal-close')) close(); });
  const show = html => { box.innerHTML = '<button type="button" class="modal-close" aria-label="Cerrar">✕</button>' + html; overlay.classList.add('open'); };
  const ampm = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2,'0')} ${h < 12 ? 'am' : 'pm'}`; };
  const waLink = (phone, text) => { let n = String(phone || '').replace(/\D/g, ''); if(n.length === 8) n = '504' + n; return `https://wa.me/${n}?text=${encodeURIComponent(text)}`; };
  const find = id => PROPERTIES.find(x => String(x.id) === String(id));
  const price = p => fmtL(p.price) + (p.operation === 'renta' ? ' al mes' : '');

  function textFor(p, red){
    const link = `${location.origin}/p/${encodeURIComponent(p.id)}?de=${red}`;
    const what = `${p.type[0].toUpperCase() + p.type.slice(1)} en ${p.operation === 'renta' ? 'renta' : 'venta'}`;
    const specs = [p.location && '📍 ' + p.location, p.beds && `🛏️ ${p.beds} habitaciones`, p.baths && `🛁 ${p.baths} baños`, p.area && '📐 ' + p.area].filter(Boolean).join('\n');
    const head = `🏡 ${what}: ${p.title}\n💰 ${price(p)}${p.status === 'reservada' ? ' (reservada)' : ''}\n${specs}`;
    const tags = `#InmobiliariaLasGuaras #${p.type} #Honduras #BienesRaices`;
    if(red === 'tiktok') return `${head}\n\nEscribinos por WhatsApp: +504 9430-8708\n${tags}`;
    if(red === 'instagram') return `${head}\n\n${p.description || ''}\n\nWhatsApp: +504 9430-8708\nMás fotos: ${link}\n\n${tags}`;
    return `${head}\n\n${p.description || ''}\n\nVer fotos y detalles: ${link}\n${tags}`;
  }

  async function copy(area){
    try{ await navigator.clipboard.writeText(area.value); }
    catch(e){ area.select(); if(!document.execCommand('copy')) return showToast('Mantené presionado el texto para copiarlo'); }
    showToast('Texto copiado ✅');
  }

  function publish(p){
    show(`<h3>Publicar en redes</h3>
      <div class="redes">${['facebook','instagram','tiktok'].map(r => `<button type="button" class="btn btn-outline-dark btn-sm" data-red="${r}">${r === 'tiktok' ? 'TikTok' : r[0].toUpperCase() + r.slice(1)}</button>`).join('')}</div>
      <div class="form-group"><textarea id="redTexto" rows="11" aria-label="Texto de la publicación"></textarea></div>
      <div class="redes"><button type="button" class="btn btn-primary btn-sm" id="redShare">Compartir foto y texto</button>
      <button type="button" class="btn btn-gold btn-sm" id="redCopy">Copiar texto</button></div>
      <p class="redes-nota">Facebook no deja rellenar el texto: queda copiado para que solo lo pegués. En Instagram y TikTok los enlaces no se pueden tocar, por eso va el WhatsApp.</p>`);
    const area = box.querySelector('#redTexto');
    const choose = red => {
      area.value = textFor(p, red);
      box.querySelectorAll('[data-red]').forEach(b => b.classList.toggle('elegida', b.dataset.red === red));
    };
    box.querySelectorAll('[data-red]').forEach(b => b.onclick = () => choose(b.dataset.red));
    choose('facebook');
    box.querySelector('#redCopy').onclick = () => copy(area);
    // la foto se descarga al abrir, porque el teléfono solo deja compartir justo al tocar el botón
    let file = null;
    if(p.photos?.[0]) fetch(p.photos[0]).then(r => r.blob()).then(b => { file = new File([b], 'propiedad.jpg', { type:'image/jpeg' }); }).catch(()=>{});
    box.querySelector('#redShare').onclick = async () => {
      if(window.LasGuarasApp?.archivoListo){
        if(!file) return showToast(p.photos?.[0] ? 'La foto todavía está cargando' : 'Esta propiedad no tiene foto');
        return appArchivo(file, 'propiedad.jpg', 'compartir', area.value);
      }
      copy(area);
      const data = { text: area.value };
      if(file && navigator.canShare?.({ files:[file] })) data.files = [file];
      if(!navigator.share) return showToast('Texto copiado. Abrí la red y pegalo.');
      try{ await navigator.share(data); }catch(e){}
    };
  }

  function visit(p){
    const d = new Date(); d.setDate(d.getDate() + 1);
    const min = d.toLocaleDateString('en-CA');
    const hours = [];
    for(let m = 8 * 60; m <= 17 * 60; m += 30) if(m < 12 * 60 || m >= 13 * 60) hours.push(`${String(Math.floor(m / 60)).padStart(2,'0')}:${m % 60 ? '30' : '00'}`);
    show(`<h3>Agendar visita</h3><p style="margin-bottom:14px">${esc(p.title)}</p>
      <form id="visitForm">
        <div class="form-group"><label for="vName">Tu nombre</label><input id="vName" required minlength="2" maxlength="60" autocomplete="name"></div>
        <div class="form-group"><label for="vPhone" class="con-wa">Teléfono o WhatsApp</label><input id="vPhone" type="tel" required minlength="7" maxlength="30" autocomplete="tel"></div>
        <div class="form-row"><div class="form-group"><label for="vDate">Día</label><input id="vDate" type="date" min="${min}" required></div>
        <div class="form-group"><label for="vTime">Hora</label><select id="vTime" required>${hours.map(h => `<option value="${h}">${ampm(h)}</option>`).join('')}</select></div></div>
        <button class="btn btn-primary btn-block">Pedir visita</button>
      </form>`);
    const form = box.querySelector('form');
    // las horas ya confirmadas para ese día no se pueden elegir
    const day = form.querySelector('#vDate'), hour = form.querySelector('#vTime');
    const refresh = async () => {
      const date = day.value;
      if(!date) return;
      const taken = await fetch(`${API_BASE}/horarios?fecha=${date}`).then(r => r.ok ? r.json() : []).catch(() => []);
      if(date !== day.value) return;
      [...hour.options].forEach(o => { o.disabled = taken.includes(o.value); o.textContent = ampm(o.value) + (o.disabled ? ' (ocupada)' : ''); });
      if(hour.selectedOptions[0]?.disabled || !hour.value) hour.value = [...hour.options].find(o => !o.disabled)?.value || '';
    };
    day.onchange = refresh;
    form.onsubmit = async e => {
      e.preventDefault();
      const val = id => form.querySelector(id).value.trim();
      const date = val('#vDate'), time = val('#vTime');
      const button = form.querySelector('button'); button.disabled = true;
      const res = await fetch(`${API_BASE}/contacto`, { method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ name: val('#vName'), phone: val('#vPhone'), interest: 'Visita', visit: { date, time }, app: Boolean(window.LasGuarasApp?.seguirConversacion),
          msg: `Quiero visitar: ${p.title}\n${location.origin}/p/${p.id}` }) }).catch(() => null);
      button.disabled = false;
      if(res?.status === 409){ refresh(); return showToast('Esa hora se acaba de ocupar. Elegí otra.'); }
      if(!res?.ok) return showToast('No se pudo enviar. Intentá de nuevo en un minuto.');
      const sent = await res.json().catch(() => ({}));
      if(sent.conv) window.LasGuarasApp?.seguirConversacion?.(String(sent.conv), String(sent.at));
      close();
      contarToque('visita', p.id);
      showToast('Solicitud enviada. Un asesor te confirma la visita.');
    };
  }

  document.addEventListener('click', e => {
    const pub = e.target.closest('[data-publicar]'), vis = e.target.closest('[data-visita]');
    const p = find((pub || vis)?.dataset[pub ? 'publicar' : 'visita']);
    if(p) (pub ? publish : visit)(p);
  });

  // enlace "Agendar visita" desde la página /p/<id>
  const wanted = new URLSearchParams(location.search);
  if(wanted.has('visita')){
    let tries = 0;
    const wait = setInterval(() => {
      const p = find(wanted.get('p'));
      if(p || ++tries > 40){ clearInterval(wait); if(p) visit(p); }
    }, 250);
  }

  // respaldo de propiedades con sus fotos, en un solo archivo (la app de Android no permite descargar)
  const bar = document.getElementById('adminBar');
  if(bar && (!/; wv\)/.test(navigator.userAgent) || window.LasGuarasApp?.archivoListo)){
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline-dark btn-sm';
    button.style.margin = '8px';
    button.textContent = '⬇️ Descargar respaldo de propiedades';
    bar.append(button);
    const asData = blob => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
    const get = async url => { const r = await fetch(url, { cache:'no-store' }); if(!r.ok) throw new Error(url); return r; };
    button.onclick = async () => {
      button.disabled = true;
      try{
        const list = await (await get(`${API_BASE}/properties`)).json();
        let done = 0;
        for(const p of list){
          showToast(`Respaldando ${++done} de ${list.length}...`);
          const photos = [];
          for(const url of p.photos || []) photos.push(await asData(await (await get(url)).blob()));
          p.photos = photos;
          delete p.thumbs;
        }
        const blob = new Blob([JSON.stringify(list)], { type:'application/json' });
        const name = `respaldo-propiedades-${new Date().toLocaleDateString('en-CA')}.json`;
        if(window.LasGuarasApp?.archivoListo){ await appArchivo(blob, name, 'guardar'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        showToast(`Respaldo listo: ${list.length} propiedades`);
      }catch(e){
        showToast('No se pudo completar el respaldo. Intentá de nuevo.');
      }finally{
        button.disabled = false;
      }
    };
  }

  // responder una visita: confirmar o proponer otra hora, con el WhatsApp ya escrito
  document.addEventListener('visita-admin', e => {
    const { c, api } = e.detail;
    overlay.style.zIndex = 100000;
    show(`<h3>Visita de ${esc(c.name)}</h3><p style="margin-bottom:12px">${esc(c.lastText)}</p>
      <div class="form-row"><div class="form-group"><label for="aDate">Día</label><input id="aDate" type="date" value="${esc(c.visit.date)}"></div>
      <div class="form-group"><label for="aTime">Hora</label><input id="aTime" type="time" step="1800" value="${esc(c.visit.time)}"></div></div>
      <div class="redes"><button type="button" class="btn btn-primary btn-sm" data-ok="1">Confirmar</button>
      <button type="button" class="btn btn-outline-dark btn-sm" data-ok="">Proponer esta hora</button>
      <button type="button" class="btn btn-outline-dark btn-sm" id="aBorrar">🗑️ Borrar visita</button></div><div id="aWa"></div>`);
    box.querySelector('#aBorrar').onclick = () => document.dispatchEvent(new CustomEvent('borrar-visita', { detail:{ c, api, done: () => {
      delete c.visit;
      close();
      // si la agenda o el panel están abiertos, se vuelven a cargar
      document.dispatchEvent(new Event('visitas-cambiaron'));
    } } }));
    box.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => {
      const date = box.querySelector('#aDate').value, time = box.querySelector('#aTime').value, confirmada = Boolean(b.dataset.ok);
      if(!date || !time) return showToast('Elegí día y hora');
      try{ await api('', { method:'PATCH', body: JSON.stringify({ conv: c.id, visit: { date, time, confirmada } }) }); }
      catch(err){ return showToast(err.message); }
      window.LasGuarasApp?.actualizarAgenda?.();
      c.visit = { date, time, confirmada }; c.estado = confirmada ? 'visita' : 'contactado';
      const when = `${date.split('-').reverse().join('/')} a las ${ampm(time)}`;
      const text = confirmada
        ? `Hola ${c.name}, le saluda Inmobiliaria Las Guaras. Su visita quedó confirmada para el ${when}. ¡Le esperamos!`
        : `Hola ${c.name}, le saluda Inmobiliaria Las Guaras. ¿Le queda bien hacer la visita el ${when}?`;
      let phone = String(c.phone || '').replace(/\D/g, '');
      if(phone.length === 8) phone = '504' + phone;
      box.querySelector('#aWa').innerHTML = `<p style="margin:10px 0">${esc(text)}</p><a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="https://wa.me/${phone}?text=${encodeURIComponent(text)}">Enviar por WhatsApp</a>`;
    });
  });

  // borrar una visita, desde la agenda o desde el panel
  document.addEventListener('borrar-visita', async e => {
    const { c, api, done } = e.detail;
    if(!confirm(`¿Borrar la visita de ${c.name}? El cliente y sus mensajes se conservan.`)) return;
    try{ await api('', { method:'PATCH', body: JSON.stringify({ conv: c.id, borrarVisita: true }) }); }
    catch(err){ return showToast(err.message); }
    window.LasGuarasApp?.actualizarAgenda?.();
    showToast('Visita borrada');
    done();
  });

  const adminBar = document.getElementById('adminBar');

  // agenda de visitas del administrador
  const agenda = document.createElement('button');
  agenda.type = 'button';
  agenda.className = 'btn btn-outline-dark btn-sm';
  agenda.style.margin = '8px';
  agenda.textContent = '🗓️ Agenda';
  adminBar.append(agenda);
  const api = async (query, options = {}) => {
    const r = await fetch(`${API_BASE}/chat${query}`, { ...options, cache:'no-store',
      headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    const data = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(data.error || 'Error de conexión');
    return data;
  };
  function calendar(c){
    const day = c.visit.date.replace(/-/g, '');
    const [h, m] = c.visit.time.split(':').map(Number);
    const hm = t => String(Math.floor(t / 60) % 24).padStart(2,'0') + String(t % 60).padStart(2,'0') + '00';
    return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action:'TEMPLATE', text:`Visita: ${c.name}`,
      dates:`${day}T${hm(h * 60 + m)}/${day}T${hm(h * 60 + m + 30)}`, ctz:'America/Tegucigalpa', details:`Teléfono: ${c.phone || ''}\n${c.lastText || ''}` });
  }
  const iso = d => d.toLocaleDateString('en-CA');
  const longDay = d => new Date(d + 'T12:00').toLocaleDateString('es-HN', { weekday:'long', day:'numeric', month:'long' });

  agenda.onclick = async () => {
    let chats;
    try{ chats = await api('?list'); }catch(e){ return showToast('No se pudo cargar la agenda'); }
    window.LasGuarasApp?.actualizarAgenda?.();
    const now = new Date(), today = iso(now), tomorrow = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    let all = chats.filter(c => c.visit && c.estado !== 'cerrado').sort((a, b) => (a.visit.date + a.visit.time).localeCompare(b.visit.date + b.visit.time));
    let month = new Date(now.getFullYear(), now.getMonth(), 1), selected = today;
    const card = c => {
      const d = c.visit.date;
      const when = d === today ? 'hoy' : d === tomorrow ? 'mañana' : `el ${longDay(d)}`;
      const text = `Hola ${c.name}, le saluda Inmobiliaria Las Guaras. Le recordamos su visita ${when} a las ${ampm(c.visit.time)}. ¿Nos confirma su asistencia?`;
      return `<div class="cal-cita"><p><b>${ampm(c.visit.time)}</b> ${esc(c.name)} ${esc(c.phone || '')} ${c.visit.confirmada ? '✅' : '⏳ sin confirmar'}</p>
        <div class="redes"><button type="button" class="btn btn-outline-dark btn-sm" data-resp="${esc(c.id)}">Responder</button>
        <button type="button" class="btn btn-outline-dark btn-sm" data-borrar="${esc(c.id)}">Borrar visita</button>
        ${c.visit.confirmada && d >= today ? `<a class="btn btn-primary btn-sm" target="_blank" rel="noopener" href="${esc(waLink(c.phone, text))}">Recordar por WhatsApp</a>` : ''}
        <a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="${esc(calendar(c))}">Agregar a calendario</a></div></div>`;
    };
    const paint = () => {
      const blanks = (month.getDay() + 6) % 7;
      const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      let cells = ['L','M','M','J','V','S','D'].map(d => `<b>${d}</b>`).join('') + '<span></span>'.repeat(blanks);
      for(let n = 1; n <= days; n++){
        const d = iso(new Date(month.getFullYear(), month.getMonth(), n));
        const count = all.filter(c => c.visit.date === d).length;
        cells += `<button type="button" data-day="${d}" class="${d === selected ? 'sel' : ''} ${d === today ? 'hoy' : ''} ${count ? 'con' : ''}">${n}${count ? `<small>${count}</small>` : ''}</button>`;
      }
      const soon = all.filter(c => c.visit.date === tomorrow && c.visit.confirmada);
      const list = all.filter(c => c.visit.date === selected);
      show(`<h3>Agenda de visitas</h3>
        <div class="cal-mes"><button type="button" class="btn btn-outline-dark btn-sm" data-move="-1" aria-label="Mes anterior">‹</button>
        <strong>${month.toLocaleDateString('es-HN', { month:'long', year:'numeric' })}</strong>
        <button type="button" class="btn btn-outline-dark btn-sm" data-move="1" aria-label="Mes siguiente">›</button></div>
        <div class="cal">${cells}</div>
        <h4 class="cal-titulo">${longDay(selected)}</h4>${list.map(card).join('') || '<p>Sin visitas este día.</p>'}
        ${soon.length && selected !== tomorrow ? `<h4 class="cal-titulo">Para recordar: visitas de mañana</h4>${soon.map(card).join('')}` : ''}`);
      box.querySelectorAll('[data-move]').forEach(b => b.onclick = () => { month = new Date(month.getFullYear(), month.getMonth() + Number(b.dataset.move), 1); selected = iso(month); paint(); });
      box.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { selected = b.dataset.day; paint(); });
      box.querySelectorAll('[data-borrar]').forEach(b => b.onclick = () => {
        const c = all.find(x => x.id === b.dataset.borrar);
        document.dispatchEvent(new CustomEvent('borrar-visita', { detail:{ c, api, done: () => {
          all = all.filter(x => x !== c);
          paint();
          document.dispatchEvent(new Event('visitas-cambiaron'));
        } } }));
      });
      box.querySelectorAll('[data-resp]').forEach(b => b.onclick = () =>
        document.dispatchEvent(new CustomEvent('visita-admin', { detail:{ c: all.find(c => c.id === b.dataset.resp), api } })));
    };
    paint();
  };

  // al tocar un aviso de visita se abre la agenda (cuando la sesión ya está lista)
  const enlace = new URLSearchParams(location.search);
  let pedirAgenda = enlace.get('abrir') === 'agenda' || enlace.get('atajo') === 'agenda';
  const abrirAgenda = () => {
    if(!pedirAgenda) return;
    pedirAgenda = false;
    history.replaceState(null, '', location.pathname);
    agenda.onclick();
  };
  document.addEventListener('admin-mode', e => { if(e.detail) abrirAgenda(); });
  if(typeof adminMode !== 'undefined' && adminMode) abrirAgenda();

  if(window.LasGuarasApp?.probarAviso){
    const test = document.createElement('button');
    test.type = 'button';
    test.className = 'btn btn-outline-dark btn-sm';
    test.style.margin = '8px';
    test.textContent = '🔔 Probar notificación';
    test.onclick = () => window.LasGuarasApp.probarAviso();
    adminBar.append(test);
  }

  // ---- "Avisame": el cliente deja lo que busca ----
  const TYPES = () => [...document.getElementById('pType').options].map(o => `<option value="${o.value}">${esc(o.textContent)}</option>`).join('');
  const adminHeaders = () => ({ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() });
  const tell = document.createElement('div');
  tell.style.cssText = 'text-align:center;margin-top:24px';
  tell.innerHTML = '<p style="margin-bottom:10px">¿No encontrás lo que buscás?</p><button type="button" class="btn btn-primary">🔔 Avisame cuando aparezca</button>';
  document.getElementById('propGrid').after(tell);
  tell.querySelector('button').onclick = () => {
    show(`<h3>Avisame</h3><form id="tellForm">
      <div class="form-group"><label for="nName">Tu nombre</label><input id="nName" required minlength="2" maxlength="60" autocomplete="name"></div>
      <div class="form-group"><label for="nPhone">WhatsApp</label><input id="nPhone" type="tel" required minlength="8" maxlength="30" autocomplete="tel"></div>
      <div class="form-row"><div class="form-group"><label for="nType">Qué buscás</label><select id="nType"><option value="">Cualquiera</option>${TYPES()}</select></div>
      <div class="form-group"><label for="nOp">Para</label><select id="nOp"><option value="">Comprar o rentar</option><option value="venta">Comprar</option><option value="renta">Rentar</option></select></div></div>
      <div class="form-group"><label for="nMax">Precio máximo en lempiras (opcional)</label><input id="nMax" type="number" min="0"></div>
      <div class="form-group"><label for="nZone">Zona o colonia (opcional)</label><input id="nZone" maxlength="60"></div>
      <p class="redes-nota">Al enviar aceptás que te escribamos por WhatsApp cuando haya algo parecido.</p>
      <button class="btn btn-primary btn-block">Guardar mi búsqueda</button></form>`);
    const form = box.querySelector('form');
    form.onsubmit = async e => {
      e.preventDefault();
      const v = id => form.querySelector(id).value.trim();
      const res = await fetch(`${API_BASE}/avisame`, { method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ name:v('#nName'), phone:v('#nPhone'), type:v('#nType'), operation:v('#nOp'), max:v('#nMax'), zone:v('#nZone') }) }).catch(() => null);
      if(!res?.ok) return showToast('No se pudo guardar. Intentá de nuevo.');
      close();
      showToast('Listo. Te escribiremos cuando haya algo para vos.');
    };
  };

  const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fits = (w, p) => p.status !== 'vendida' && (!w.type || w.type === p.type) && (!w.operation || w.operation === p.operation)
    && (!w.max || Number(p.price) <= w.max) && (!w.zone || plain(`${p.location} ${p.title}`).includes(plain(w.zone)));

  // only: propiedad recién publicada, para mostrar solo a quienes les sirve
  async function interested(only){
    const res = await fetch(`${API_BASE}/avisame`, { headers: adminHeaders(), cache:'no-store' }).catch(() => null);
    if(!res?.ok) return only || showToast('No se pudo cargar la lista');
    let people = await res.json();
    if(only) people = people.filter(w => fits(w, only));
    if(only && !people.length) return;
    const rows = people.map(w => {
      const found = only ? [only] : PROPERTIES.filter(p => fits(w, p));
      const links = found.slice(0, 3).map(p => {
        const text = `Hola ${w.name}, le saluda Inmobiliaria Las Guaras. Tenemos algo que puede interesarle: ${p.title}, ${price(p)}.${p.id ? ` ${location.origin}/p/${p.id}` : ''}`;
        return `<a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="${esc(waLink(w.phone, text))}">${esc(p.title)}</a>`;
      }).join('');
      const wants = [w.type || 'cualquier tipo', w.operation, w.max && 'hasta ' + fmtL(w.max), w.zone].filter(Boolean).join(', ');
      return `<div class="cal-cita"><p><b>${esc(w.name)}</b> ${esc(w.phone)}</p><p>Busca: ${esc(wants)}</p>
        <div class="redes">${links || '<span>Sin coincidencias todavía.</span>'}<button type="button" class="btn btn-outline-dark btn-sm" data-del="${esc(w.id)}">Quitar</button></div></div>`;
    });
    show(`<h3>${only ? 'A estas personas les puede interesar' : 'Interesados'}</h3>${rows.join('') || '<p>Todavía nadie dejó su búsqueda.</p>'}`);
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if(!confirm('¿Quitar a esta persona de la lista?')) return;
      const r = await fetch(`${API_BASE}/avisame?id=${encodeURIComponent(b.dataset.del)}`, { method:'DELETE', headers: adminHeaders() }).catch(() => null);
      if(r?.ok) b.closest('.cal-cita').remove();
    });
  }
  const people = document.createElement('button');
  people.type = 'button';
  people.className = 'btn btn-outline-dark btn-sm';
  people.style.margin = '8px';
  people.textContent = '💌 Interesados';
  people.onclick = () => interested();
  adminBar.append(people);
  document.addEventListener('propiedad-publicada', e => interested(e.detail));

  // ---- descripción con IA ----
  const desc = document.getElementById('pDesc');
  const ai = document.createElement('button');
  ai.type = 'button';
  ai.className = 'btn btn-outline-dark btn-sm';
  ai.style.marginTop = '8px';
  ai.textContent = '✨ Redactar con IA';
  desc.after(ai);
  ai.onclick = async () => {
    const val = id => document.getElementById(id).value.trim();
    const data = { title:val('pTitle'), type:val('pType'), operation:val('pOperation'), price:val('pPrice'), location:val('pLocation'), beds:val('pBeds'), baths:val('pBaths'), area:val('pArea'), description:val('pDesc') };
    if(!data.title) return showToast('Primero escribí el título y los datos');
    if(data.description && !confirm('¿Reemplazar la descripción actual por un borrador?')) return;
    ai.disabled = true; ai.textContent = 'Redactando...';
    const res = await fetch(`${API_BASE}/describir`, { method:'POST', headers: adminHeaders(), body: JSON.stringify(data) }).catch(() => null);
    const out = await res?.json().catch(() => null);
    ai.disabled = false; ai.textContent = '✨ Redactar con IA';
    if(!res?.ok || !out?.text) return showToast(out?.error || 'No se pudo redactar');
    desc.value = out.text;
    showToast('Revisá el borrador antes de publicar');
  };
})();
