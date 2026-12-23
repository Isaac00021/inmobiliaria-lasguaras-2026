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
  let view = 0;               // cambia al cambiar de vista
  let version = 0;            // descarta consultas que quedaron viejas
  let lastActivity = Date.now();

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
  async function api(query, options = {}){
    const headers = { 'Content-Type':'application/json' };
    if(isAdmin) headers['x-admin-password'] = sessionStorage.getItem('adminPass') || '';
    const res = await fetch('/api/chat' + query, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw Object.assign(new Error(data.error || 'Error de conexión'), { status: res.status });
    return data;
  }

  /* ---------- estructura ---------- */
  const badge = el('span', { className:'chat-badge', hidden:true });
  const toggleText = el('span');
  const toggle = el('button', { type:'button', className:'chat-toggle' }, toggleText, badge);
  const title = el('b');
  const subtitle = el('span');
  const backBtn = el('button', { type:'button', textContent:'‹', ariaLabel:'Volver a la lista' });
  const delBtn = el('button', { type:'button', textContent:'🗑️', ariaLabel:'Borrar conversación' });
  const closeBtn = el('button', { type:'button', textContent:'✕', ariaLabel:'Cerrar chat' });
  const head = el('div', { className:'chat-head' }, backBtn, el('div', { className:'chat-title' }, title, subtitle), delBtn, closeBtn);
  const body = el('div', { className:'chat-body' });
  body.setAttribute('aria-live', 'polite');
  const foot = el('div');
  const panel = el('div', { className:'chat-panel', hidden:true }, head, body, foot);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Chat en vivo');
  document.body.append(panel, toggle);

  function setUnread(n){
    unread = n;
    badge.textContent = n;
    badge.hidden = n === 0;
    document.title = n ? `(${n}) Mensaje nuevo · ${pageTitle}` : pageTitle;
  }

  function beep(){
    try{
      const ctx = new AudioContext();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      gain.gain.value = 0.08;
      osc.frequency.value = 880;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
      osc.onended = () => ctx.close();
    }catch(e){ /* sin sonido */ }
  }

  /* ---------- vistas ---------- */
  function render(){
    view++;
    shown = new Set();
    lastAt = 0;
    body.replaceChildren();
    foot.replaceChildren();
    toggleText.textContent = isAdmin ? '📥 Chats' : '💬 Chat en vivo';
    backBtn.hidden = !(isAdmin && convId);
    delBtn.hidden = !(isAdmin && convId);

    if(isAdmin){
      title.textContent = convId ? convName : 'Conversaciones';
      subtitle.textContent = convId ? (convPhone || 'Sin teléfono') : 'Mensajes de tus clientes';
      if(convId) foot.append(composer());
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
  }

  function paint(messages){
    const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
    let added = false;
    messages.forEach(m => {
      if(shown.has(m.id)) return;
      shown.add(m.id);
      lastAt = Math.max(lastAt, m.at);
      const mine = (m.from === 'admin') === isAdmin;
      body.append(el('div', { className:'chat-msg ' + (mine ? 'mine' : 'theirs') }, m.text, el('time', { textContent: when(m.at) })));
      added = true;
    });
    if(added && atBottom) body.scrollTop = body.scrollHeight;
    if(added) lastActivity = Date.now();
  }

  function startForm(){
    const name = el('input', { placeholder:'Tu nombre', maxLength:60, required:true, ariaLabel:'Tu nombre' });
    const phone = el('input', { placeholder:'Teléfono (opcional)', maxLength:30, type:'tel', ariaLabel:'Teléfono' });
    const text = el('textarea', { placeholder:'¿En qué te ayudamos?', maxLength:1000, rows:2, required:true, ariaLabel:'Mensaje' });
    const button = el('button', { type:'submit', textContent:'Iniciar chat' });
    const form = el('form', { className:'chat-form start' }, name, phone, text, button);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if(name.value.trim().length < 2 || !text.value.trim()) return showToast('Escribí tu nombre y tu consulta');
      button.disabled = true;
      try{
        const data = await api('', { method:'POST', body: JSON.stringify({ name:name.value, phone:phone.value, text:text.value }) });
        save({ conv:data.conv, name:name.value.trim(), seen:data.message.at });
        render();
        paint([data.message]);
        schedule(0);
      }catch(err){
        showToast('No se pudo enviar. Intentá de nuevo.');
        button.disabled = false;
      }
    });
    return form;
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
      try{
        const data = await api('', { method:'POST', body: JSON.stringify({ conv:convId, text:value }) });
        if(current !== view) return;
        text.value = '';
        paint([data.message]);
        body.scrollTop = body.scrollHeight;
        schedule(3000);
      }catch(err){
        if(current !== view) return;
        if(err.status === 404) return forget();
        showToast('No se pudo enviar. Intentá de nuevo.');
      }finally{
        button.disabled = false;
      }
    });
    return form;
  }

  function paintInbox(list){
    const items = list.map(c => {
      const item = el('button', { type:'button', className:'chat-item' + (c.unread ? ' unread' : '') },
        el('b', {}, c.name, el('small', { textContent: when(c.lastAt) })),
        el('span', { textContent: (c.lastFrom === 'admin' ? 'Vos: ' : '') + c.lastText }));
      item.addEventListener('click', () => {
        convId = c.id;
        convName = c.name;
        convPhone = c.phone;
        if(c.unread) setUnread(Math.max(0, unread - 1));
        render();
        schedule(0);
      });
      return item;
    });
    body.replaceChildren(...(items.length ? items : [el('p', { className:'chat-note', textContent:'Todavía no hay mensajes.' })]));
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
        const n = list.filter(c => c.unread).length;
        if(n > unread) beep();
        setUnread(n);
        if(open && !convId) paintInbox(list);
      } else if(convId){
        if(isAdmin && ++ticks % 4 === 0){
          const others = (await api('?list=1')).filter(c => c.unread && c.id !== convId).length;
          if(current !== version) return;
          if(others > unread) beep();
          setUnread(others);
        }
        const reading = open && !document.hidden;
        const from = reading ? lastAt : (saved.seen || 0);
        // se piden 10 s hacia atrás por si dos mensajes llegaron casi a la vez
        const data = await api(`?conv=${convId}&since=${Math.max(0, from - 10000)}`);
        if(current !== version) return;
        if(reading){
          paint(data.messages);
          if(!isAdmin){ save({ ...saved, seen: Math.max(saved.seen || 0, lastAt) }); setUnread(0); }
        } else if(!isAdmin){
          const n = data.messages.filter(m => m.from === 'admin' && m.at > (saved.seen || 0)).length;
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

  /* Cada cuánto consultar: más seguido mientras se conversa, para no gastar de más en Netlify */
  function delay(){
    if(isAdmin){
      if(document.hidden) return 60000;
      if(!open) return 30000;
      return convId ? 5000 : 10000;
    }
    if(!saved.conv || document.hidden) return null;
    if(!open) return 45000;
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
    if(open){ render(); }
    schedule(open ? 0 : undefined);
  }
  toggle.addEventListener('click', () => setOpen(!open));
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
})();
