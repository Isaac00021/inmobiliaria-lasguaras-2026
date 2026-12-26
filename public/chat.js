/* ==================================================================
   CHAT EN VIVO
   Visitante: abre el chat, deja su nombre y escribe.
   Administrador (con sesión iniciada): ve todas las conversaciones y responde.
   Los mensajes nuevos se consultan cada pocos segundos (/api/chat).
   Todo el texto se inserta con textContent: nunca se interpreta como HTML.
================================================================== */
(() => {
  const STORE_KEY = 'guaras_chat';
  const pageTitle = document.title;

  let isAdmin = false;
  let open = false;
  let convId = null;          // conversación que se está mostrando
  let convName = '';
  let shown = new Set();      // ids de mensajes ya pintados
  let lastAt = 0;
  let unread = 0;
  let ticks = 0;              // para revisar las otras conversaciones mientras el admin responde una
  let timer = null;
  let convPhone = '';
  let convEmail = '';
  let convForm = false;       // llegó por el formulario: esa persona no ve el chat
  let view = 0;               // cambia al cambiar de vista
  let version = 0;            // descarta consultas que quedaron viejas
  let lastActivity = Date.now();
  let mode = 'human';         // 'ai': contesta el asistente; 'human': contesta un asesor
  let loaded = false;         // para no sonar al cargar el historial
  let newestClient = 0;       // último mensaje de cliente que el admin ya escuchó
  let greeted = false;        // la nube de saludo se oculta después de abrir el chat

  /* ---------- utilidades ---------- */
  function el(tag, props = {}, ...children){
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  function load(){
    try{ return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }catch(e){ return {}; }
  }
  let saved = load();         // { conv, name, seen }
  function save(data){
    saved = data;
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(data)); }catch(e){ /* sin almacenamiento: dura hasta recargar */ }
  }
  function when(ms){
    return new Date(ms).toLocaleString('es-HN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
  }
  /* en la app de Android: avisar al cliente cuando le respondan */
  const inApp = () => Boolean(window.LasGuarasApp?.seguirConversacion);
  const follow = (id, at) => { if(!isAdmin) window.LasGuarasApp?.seguirConversacion?.(String(id), String(at)); };

  function waLink(label){
    let digits = String(convPhone || '').replace(/\D/g, '');
    if(digits.length === 8) digits = '504' + digits;   // número de Honduras sin código
    const hello = encodeURIComponent(`Hola ${convName}, le saluda Inmobiliaria Las Guaras. `);
    return el('a', { className:'chat-backup chat-wa', textContent:label, href:`https://wa.me/${digits}?text=${hello}`, target:'_blank', rel:'noopener' });
  }

  async function api(query, options = {}){
    const headers = { 'Content-Type':'application/json' };
    if(isAdmin) Object.assign(headers, { 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() });
    const res = await fetch('/api/chat' + query, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw Object.assign(new Error(data.error || 'Error de conexión'), { status: res.status });
    return data;
  }

  /* ---------- estructura ---------- */
  const badge = el('span', { className:'chat-badge', hidden:true });
  const toggleText = el('span', { className:'chat-tag', textContent:'Chats' });
  const toggle = el('button', { type:'button', className:'chat-toggle' },
    el('img', { src:'mascota.png', alt:'' }), toggleText, badge);
  const cloud = el('button', { type:'button', className:'chat-cloud' }, el('span', { textContent:'¿En qué te puedo ayudar?' }));
  const title = el('b');
  const subtitle = el('span');
  const backBtn = el('button', { type:'button', textContent:'‹', ariaLabel:'Volver a la lista' });
  const delBtn = el('button', { type:'button', textContent:'🗑️', ariaLabel:'Borrar conversación' });
  const closeBtn = el('button', { type:'button', textContent:'✕', ariaLabel:'Cerrar chat' });
  const head = el('div', { className:'chat-head' }, backBtn, el('div', { className:'chat-title' }, title, subtitle), delBtn, closeBtn);
  const humanBtn = el('button', { type:'button', className:'chat-human', textContent:'👤 Hablar con un asesor', hidden:true });
  /* preguntas rápidas para el asistente con IA */
  const QUICK = [
    ['🧮 Calcular cuota', 'Quiero calcular la cuota mensual de una propiedad de L. '],
    ['📄 Gastos de escritura', '¿Cuánto son los gastos de escritura de una propiedad de L. '],
    ['💰 ¿Cuánto puedo comprar?', 'Gano al mes L. '],
    ['🏦 Comparar bancos', 'Compará los planes de préstamo para una propiedad de L. '],
    ['🐷 Juntar la prima', 'Quiero juntar la prima de una casa de L. '],
  ];
  const quick = el('div', { className:'chat-quick', hidden:true }, ...QUICK.map(([label, start]) => {
    const chip = el('button', { type:'button', textContent:label });
    chip.addEventListener('click', () => {
      const text = foot.querySelector('textarea');
      if(!text) return;
      text.value = start;
      text.focus();
      text.setSelectionRange(start.length, start.length);
    });
    return chip;
  }));
  /* respuestas rápidas del administrador: quedan escritas para revisarlas antes de enviar */
  const REPLIES = [
    ['✅ Disponible', '¡Hola! Sí, la propiedad sigue disponible. ¿Te gustaría visitarla?'],
    ['📅 ¿Qué día?', '¿Qué día y a qué hora querés visitarla? Atendemos de lunes a sábado, de 8:00 am a 6:00 pm.'],
    ['🏦 Requisitos', 'Los requisitos usuales de un préstamo son: identidad, constancia de trabajo o de ingresos, recibos de servicios, historial de crédito y documentos de la propiedad. Cada banco puede pedir algo distinto.'],
    ['📞 Teléfono', '¿Me compartís tu número de teléfono o WhatsApp para darte más detalles?'],
    ['🙏 Gracias', '¡Gracias por escribirnos! Cualquier otra consulta, acá estamos.'],
  ];
  const replies = el('div', { className:'chat-quick', hidden:true }, ...REPLIES.map(([label, answer]) => {
    const chip = el('button', { type:'button', textContent:label });
    chip.addEventListener('click', () => {
      const text = foot.querySelector('textarea');
      if(!text) return;
      text.value = text.value.trim() ? text.value.trim() + ' ' + answer : answer;
      text.focus();
    });
    return chip;
  }));
  const body = el('div', { className:'chat-body' });
  body.setAttribute('aria-live', 'polite');
  const foot = el('div');
  const panel = el('div', { className:'chat-panel', hidden:true }, head, body, quick, replies, humanBtn, foot);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Chat en vivo');
  document.body.append(panel, cloud, toggle);

  function setMode_(value){
    mode = value;
    humanBtn.hidden = isAdmin || !convId || mode !== 'ai';
    quick.hidden = isAdmin || (Boolean(convId) && mode !== 'ai');
    if(!isAdmin) subtitle.textContent = mode === 'ai' ? 'Asistente con IA · no compartás datos sensibles' : 'Lunes a sábado, 8:00 am – 6:00 pm';
  }
  function launcher(){
    toggle.hidden = open;
    cloud.hidden = open || isAdmin || greeted;
    toggleText.hidden = !isAdmin;
    toggle.setAttribute('aria-label', isAdmin ? 'Abrir conversaciones' : 'Abrir chat en vivo');
  }

  function setUnread(n){
    unread = n;
    badge.textContent = n;
    badge.hidden = n === 0;
    document.title = n ? `(${n}) Mensaje nuevo · ${pageTitle}` : pageTitle;
  }

  /* Sonido "din-don". Los navegadores solo lo permiten después de que la persona toca la página */
  let audio = null;
  function unlockAudio(){
    try{
      if(!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if(audio.state === 'suspended') audio.resume();
    }catch(e){ /* sin sonido */ }
  }
  ['pointerdown','keydown'].forEach(type => document.addEventListener(type, unlockAudio, true));
  function beep(){
    if(!audio || audio.state !== 'running') return;
    [[880, 0], [1320, 0.14]].forEach(([freq, delayS]) => {
      const start = audio.currentTime + delayS;
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain).connect(audio.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
    navigator.vibrate?.(120);
  }

  /* ---------- vistas ---------- */
  function render(){
    view++;
    shown = new Set();
    lastAt = 0;
    body.replaceChildren();
    foot.replaceChildren();
    loaded = false;
    launcher();
    replies.hidden = !(isAdmin && convId && !convForm);
    backBtn.hidden = !(isAdmin && convId);
    delBtn.hidden = !(isAdmin && convId);

    if(isAdmin){
      title.textContent = convId ? convName : 'Conversaciones';
      subtitle.textContent = convId ? (convPhone || 'Sin teléfono') : 'Mensajes de tus clientes';
      if(convId){
        if(!convForm && String(convPhone || '').replace(/\D/g, '').length >= 8) foot.append(waLink('Escribirle por WhatsApp'));
        foot.append(convForm ? formActions() : composer());
      }
      else body.append(el('p', { className:'chat-note', textContent:'Cargando...' }));
    } else {
      convId = saved.conv || null;
      title.textContent = 'Inmobiliaria Las Guaras';
      subtitle.textContent = 'Lunes a sábado, 8:00 am – 6:00 pm';
      body.append(el('p', { className:'chat-note', textContent: convId
        ? 'Si tardamos en responder, tu conversación queda guardada en este navegador.'
        : '¡Hola! 👋 Dejanos tu nombre y tu consulta.' }));
      foot.append(convId ? composer() : startForm());
    }
    setMode_(mode);
  }

  function paint(messages, sound = loaded){
    const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
    let added = false, incoming = false;
    messages.forEach(m => {
      if(shown.has(m.id)) return;
      shown.add(m.id);
      lastAt = Math.max(lastAt, m.at);
      const fromClient = m.from === 'client';
      const mine = isAdmin ? !fromClient : fromClient;
      if(isAdmin ? fromClient : !fromClient) incoming = true;
      if(isAdmin && fromClient) newestClient = Math.max(newestClient, m.at);
      const who = isAdmin && m.from === 'ai' ? 'IA · ' : '';   // solo el admin ve cuáles escribió la IA
      body.append(el('div', { className:'chat-msg ' + (mine ? 'mine' : 'theirs') }, m.text, el('time', { textContent: who + when(m.at) })));
      added = true;
    });
    if(added && atBottom) body.scrollTop = body.scrollHeight;
    if(added) lastActivity = Date.now();
    if(incoming && sound) beep();
  }

  function startForm(){
    const name = el('input', { placeholder:'Tu nombre', maxLength:60, required:true, ariaLabel:'Tu nombre' });
    const phone = el('input', { placeholder:'Teléfono (opcional)', maxLength:30, type:'tel', ariaLabel:'Teléfono' });
    const text = el('textarea', { placeholder:'¿En qué te ayudamos?', maxLength:1000, rows:2, required:true, ariaLabel:'Mensaje' });
    const button = el('button', { type:'submit', textContent:'Iniciar chat' });
    const note = el('p', { className:'chat-note' }, 'Guardamos esta conversación y puede responderte una IA. ',
      el('a', { href:'/privacidad.html', target:'_blank', textContent:'Privacidad' }));
    const form = el('form', { className:'chat-form start' }, name, phone, text, button, note);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if(name.value.trim().length < 2 || !text.value.trim()) return showToast('Escribí tu nombre y tu consulta');
      button.disabled = true;
      button.textContent = 'Enviando...';
      try{
        const data = await api('', { method:'POST', body: JSON.stringify({ name:name.value, phone:phone.value, text:text.value, app:inApp() }) });
        follow(data.conv, data.message.at);
        save({ conv:data.conv, name:name.value.trim(), seen:data.message.at });
        mode = data.mode;
        render();
        paint([data.message, data.reply].filter(Boolean), Boolean(data.reply));
        schedule(3000);
      }catch(err){
        showToast('No se pudo enviar. Intentá de nuevo.');
        button.disabled = false;
        button.textContent = 'Iniciar chat';
      }
    });
    return form;
  }

  function formActions(){
    const box = el('div', { className:'chat-form start' },
      el('p', { className:'chat-note', textContent:'Llegó por el formulario: esta persona no ve el chat. Contestale así:' }),
      waLink('WhatsApp'));
    if(convEmail) box.append(el('a', { className:'chat-backup', textContent:'✉️ Correo', target:'_blank', rel:'noopener',
      href:'mailto:' + encodeURIComponent(convEmail).replace('%40', '@') }));
    return box;
  }

  function composer(){
    const text = el('textarea', { placeholder:'Escribí un mensaje...', maxLength:1000, rows:2, ariaLabel:'Mensaje' });
    const button = el('button', { type:'submit', textContent:'Enviar' });
    const form = el('form', { className:'chat-form' }, text, button);
    text.addEventListener('keydown', e => {
      if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); form.requestSubmit(); }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const value = text.value.trim();
      if(!value || button.disabled) return;
      const current = view;
      button.disabled = true;
      const typing = el('p', { className:'chat-note', textContent:'El asistente está escribiendo...' });
      if(!isAdmin && mode === 'ai'){ body.append(typing); body.scrollTop = body.scrollHeight; }
      try{
        const data = await api('', { method:'POST', body: JSON.stringify({ conv:convId, text:value, app:inApp() }) });
        follow(data.conv, data.message.at);
        typing.remove();
        if(current !== view) return;
        text.value = '';
        paint([data.message, data.reply].filter(Boolean), Boolean(data.reply) && !isAdmin);
        setMode_(data.mode);
        body.scrollTop = body.scrollHeight;
        schedule(3000);
      }catch(err){
        if(current !== view) return;
        if(err.status === 404) return forget();
        showToast('No se pudo enviar. Intentá de nuevo.');
      }finally{
        typing.remove();
        button.disabled = false;
      }
    });
    return form;
  }

  function openConv(c){
    convId = c.id;
    convName = c.name;
    convPhone = c.phone;
    convEmail = c.email || '';
    convForm = Boolean(c.form);
    if(c.unread) setUnread(Math.max(0, unread - 1));
    render();
    schedule(0);
  }

  /* al tocar un aviso de chat: la conversación sin leer más reciente */
  let askedChat = new URLSearchParams(location.search).get('abrir') === 'chat';
  async function openLatest(){
    if(!askedChat || !isAdmin) return;
    askedChat = false;
    history.replaceState(null, '', location.pathname);
    setOpen(true);
    try{
      const latest = (await api('?list=1')).filter(c => c.unread).sort((a, b) => b.lastClientAt - a.lastClientAt)[0];
      if(latest && isAdmin && open && !convId) openConv(latest);
    }catch(e){ /* queda la lista */ }
  }

  function paintInbox(list){
    const items = list.map(c => {
      const item = el('button', { type:'button', className:'chat-item' + (c.unread ? ' unread' : '') },
        el('b', {}, c.name, el('small', { textContent: when(c.lastAt) })),
        el('span', { textContent: (c.lastFrom === 'admin' ? 'Vos: ' : c.lastFrom === 'ai' ? 'IA: ' : '') + c.lastText }));
      if(c.needsHuman) item.append(el('em', { textContent: c.visit ? '📅 Pide una visita' : c.form ? '📋 Formulario de contacto' : '🙋 Pide un asesor' }));
      item.addEventListener('click', () => openConv(c));
      const pick = el('select', { className:'chat-estado' },
        ...[['nuevo','🔵 Nuevo'],['contactado','🟡 Contactado'],['visita','🟣 En visita'],['cerrado','✅ Cerrado']]
          .map(([value, textContent]) => el('option', { value, textContent })));
      pick.value = c.estado || 'nuevo';
      pick.setAttribute('aria-label', 'Estado de ' + c.name);
      pick.addEventListener('change', () => {
        api('', { method:'PATCH', body: JSON.stringify({ conv: c.id, estado: pick.value }) })
          .then(() => { c.estado = pick.value; })
          .catch(() => { pick.value = c.estado || 'nuevo'; showToast('No se pudo cambiar el estado'); });
      });
      const row = el('div', { className:'chat-row' }, item, pick);
      if(c.visit && c.estado !== 'cerrado'){
        const [y, m, d] = c.visit.date.split('-');
        const visit = el('button', { type:'button', className:'chat-visita', textContent:`${c.visit.confirmada ? '✅ Confirmada' : '📅 Responder visita'}: ${d}/${m} ${c.visit.time}` });
        visit.addEventListener('click', () => document.dispatchEvent(new CustomEvent('visita-admin', { detail:{ c, api } })));
        row.append(visit);
      }
      return row;
    });
    // no repintar mientras se está eligiendo un estado
    if(document.activeElement?.classList.contains('chat-estado')) return;
    // la app de Android (WebView) no permite descargar archivos, así que ahí no se muestra
    if(items.length && !/; wv\)/.test(navigator.userAgent)){
      const backup = el('button', { type:'button', className:'chat-backup', textContent:'⬇️ Descargar respaldo' });
      backup.addEventListener('click', downloadBackup);
      items.push(backup);
    }
    body.replaceChildren(...(items.length ? items : [el('p', { className:'chat-note', textContent:'Todavía no hay mensajes.' })]));
  }

  /* guarda todas las conversaciones en un archivo que abre Excel */
  async function downloadBackup(){
    try{
      const convs = await api('?export=1');
      // el apóstrofo evita que Excel ejecute como fórmula lo que escribió un cliente
      const cell = v => { const t = String(v || ''); return '"' + (/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"'; };
      const names = { client:'Cliente', admin:'Admin', ai:'IA' };
      const rows = [['Cliente','Teléfono','Fecha','Quién','Mensaje']];
      convs.forEach(c => c.messages.forEach(m =>
        rows.push([c.name, c.phone, new Date(m.at).toLocaleString('es-HN'), names[m.from], m.text])));
      const csv = '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n');
      const link = el('a', { href: URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' })),
        download: `chats-las-guaras-${new Date().toISOString().slice(0, 10)}.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }catch(err){ showToast('No se pudo descargar el respaldo'); }
  }

  /* la conversación fue borrada por el administrador */
  function forget(){
    convId = null;
    if(!isAdmin) save({});
    setUnread(0);
    render();
    schedule(0);
  }

  /* ---------- consulta periódica ---------- */
  async function poll(){
    const current = version;
    try{
      if(isAdmin && !(open && convId && !document.hidden)){
        const list = await api('?list=1');
        if(current !== version) return;
        hear(list);
        setUnread(list.filter(c => c.unread).length);
        if(open && !convId) paintInbox(list);
      } else if(convId){
        if(isAdmin && ++ticks % 4 === 0){
          const others = (await api('?list=1')).filter(c => c.id !== convId);
          if(current !== version) return;
          hear(others);
          setUnread(others.filter(c => c.unread).length);
        }
        const reading = open && !document.hidden;
        const from = reading ? lastAt : (saved.seen || 0);
        // se piden 10 s hacia atrás por si dos mensajes llegaron casi a la vez
        const data = await api(`?conv=${convId}&since=${Math.max(0, from - 10000)}`);
        if(current !== version) return;
        if(reading){
          paint(data.messages);
          loaded = true;
          setMode_(data.mode);
          if(!isAdmin){ save({ ...saved, seen: Math.max(saved.seen || 0, lastAt) }); setUnread(0); }
        } else if(!isAdmin){
          const n = data.messages.filter(m => m.from !== 'client' && m.at > (saved.seen || 0)).length;
          if(n > unread) beep();
          setUnread(n);
        }
      }
    }catch(err){
      if(current !== version) return;
      if(err.status === 404) return forget();
    }
    schedule();
  }

  /* suena si algún cliente escribió algo nuevo */
  function hear(list){
    const newest = Math.max(0, ...list.filter(c => c.unread).map(c => c.lastClientAt));
    if(newest > newestClient){ newestClient = newest; beep(); }
  }

  /* Cada cuánto consultar: más seguido mientras se conversa, para no gastar de más en Netlify */
  function delay(){
    if(isAdmin){
      if(document.hidden) return 60000;
      if(!open) return 30000;
      return convId ? 5000 : 10000;
    }
    if(!saved.conv || document.hidden) return null;
    if(!open) return Date.now() - lastActivity < 30 * 60000 ? 20000 : 45000;
    return Date.now() - lastActivity < 120000 ? 4000 : 15000;
  }
  function schedule(ms){
    clearTimeout(timer);
    const wait = delay();
    if(wait === null) return;
    const current = ++version;
    timer = setTimeout(() => { if(current === version) poll(); }, ms === undefined ? wait : ms);
  }

  /* ---------- eventos ---------- */
  function setOpen(value){
    open = value;
    panel.hidden = !open;
    lastActivity = Date.now();
    if(open){ greeted = true; render(); }
    else launcher();
    schedule(open ? 0 : undefined);
  }
  toggle.addEventListener('click', () => setOpen(true));
  cloud.addEventListener('click', () => setOpen(true));
  humanBtn.addEventListener('click', async () => {
    const current = view;
    humanBtn.disabled = true;
    try{
      const data = await api('', { method:'POST', body: JSON.stringify({ conv:convId, handoff:true, app:inApp() }) });
      follow(data.conv, data.message.at);
      if(current !== view) return;
      paint([data.message, data.reply].filter(Boolean), true);
      setMode_(data.mode);
    }catch(err){
      showToast('No se pudo avisar. Intentá de nuevo.');
    }finally{
      humanBtn.disabled = false;
    }
  });
  closeBtn.addEventListener('click', () => setOpen(false));
  backBtn.addEventListener('click', () => { convId = null; render(); schedule(0); });
  delBtn.addEventListener('click', async () => {
    if(!confirm('¿Borrar esta conversación y todos sus mensajes?')) return;
    try{
      await api(`?conv=${convId}`, { method:'DELETE' });
      forget();
    }catch(err){ showToast('No se pudo borrar'); }
  });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && open) setOpen(false); });
  document.addEventListener('visibilitychange', () => schedule(document.hidden ? undefined : 0));

  function setMode(admin){
    if(admin === isAdmin) return;
    isAdmin = admin;
    convId = null;
    setUnread(0);
    render();
    schedule(0);
    openLatest();
  }
  document.addEventListener('admin-mode', e => setMode(e.detail));

  // consulta desde una publicación: el mensaje queda escrito y el cliente decide enviarlo
  document.addEventListener('chat-about', e => {
    if(isAdmin) return;
    setOpen(true);
    const text = foot.querySelector('textarea');
    text.value = e.detail;
    (foot.querySelector('input') || text).focus();
  });

  render();
  if(typeof adminMode !== 'undefined' && adminMode) setMode(true);
  else schedule(0);
  // al tocar el aviso "te respondimos" se abre el chat
  if(!isAdmin && new URLSearchParams(location.search).has('chat')) setOpen(true);
})();
