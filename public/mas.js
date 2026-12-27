/* Ventas, comparar, compartir favoritos, propietarios y ficha PDF */
(function(){
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = 1001;
  overlay.innerHTML = '<div class="modal-box" style="max-width:640px"></div>';
  document.body.append(overlay);
  const box = overlay.firstChild;
  const close = () => overlay.classList.remove('open');
  overlay.addEventListener('click', e => { if(e.target === overlay || e.target.closest('.modal-close')) close(); });
  const show = html => { box.innerHTML = '<button type="button" class="modal-close" aria-label="Cerrar">✕</button>' + html; overlay.classList.add('open'); };
  const find = id => PROPERTIES.find(p => String(p.id) === String(id));
  const price = p => fmtL(p.price) + (p.operation === 'renta' ? ' /mes' : '');
  const headers = () => ({ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() });
  const api = async (query, options = {}) => {
    const r = await fetch(`${API_BASE}/mas?${query}`, { ...options, headers: headers(), cache:'no-store' });
    if(!r.ok) throw new Error('error');
    return r.json();
  };
  const button = (text, cls, onclick) => Object.assign(document.createElement('button'), { type:'button', className:`btn ${cls} btn-sm`, textContent:text, onclick });

  // ---- comparar (hasta 3) ----
  const chosen = new Set();
  const bar = button('', 'btn-primary', compare);
  bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:90;display:none';
  document.body.append(bar);
  function mark(){
    document.querySelectorAll('[data-comparar]').forEach(b => b.textContent = chosen.has(b.dataset.comparar) ? '✔️ Elegida para comparar' : '⚖️ Comparar');
    bar.style.display = chosen.size ? '' : 'none';
    bar.textContent = `⚖️ Comparar (${chosen.size})`;
  }
  function addButtons(){
    propGrid.querySelectorAll('.prop-body').forEach(body => {
      const id = body.querySelector('[data-detail]')?.dataset.detail;
      if(!id || body.querySelector('[data-comparar]')) return;
      const b = button('', 'btn-outline-dark', () => {
        if(chosen.has(id)) chosen.delete(id);
        else if(chosen.size < 3) chosen.add(id);
        else return showToast('Podés comparar hasta 3');
        mark();
      });
      b.dataset.comparar = id;
      body.append(b);
    });
    mark();
  }
  new MutationObserver(addButtons).observe(propGrid, { childList:true });
  addButtons();
  async function compare(){
    const list = [...chosen].map(find).filter(Boolean);
    if(list.length < 2) return showToast('Elegí al menos 2 propiedades');
    const { calcularCuota } = await import('./finanzas.js');
    const row = (label, value) => `<tr><th>${label}</th>${list.map(p => `<td>${value(p) || '-'}</td>`).join('')}</tr>`;
    show(`<h3>Comparar</h3><div style="overflow-x:auto"><table class="comparar">
      ${row('', p => (p.photos?.[0] ? `<img src="${esc(p.thumbs?.[0] || p.photos[0])}" alt="">` : '') + `<b>${esc(p.title)}</b>`)}
      ${row('Precio', price)}${row('Zona', p => esc(p.location))}${row('Área', p => esc(p.area))}
      ${row('Habitaciones', p => p.beds)}${row('Baños', p => p.baths)}
      ${row('Cuota aprox.', p => p.operation === 'venta' && p.price > 0 ? calcularCuota({ valor:p.price, plan:'banco' }).cuota_mensual_sin_seguros : '')}
      </table></div><p class="redes-nota">Cuota estimada con banco privado y la prima mínima, sin seguros.</p>`);
    box.append(button('Quitar selección', 'btn-outline-dark', () => { chosen.clear(); mark(); close(); }));
  }

  // ---- compartir favoritos y ofrecer propiedad ----
  const actions = document.createElement('div');
  actions.className = 'redes';
  actions.style.justifyContent = 'center';
  actions.append(button('❤️ Compartir mis favoritos', 'btn-outline-dark', () => {
    const list = PROPERTIES.filter(p => favorites.has(String(p.id)));
    if(!list.length) return showToast('Primero marcá favoritos con el 🤍');
    const text = 'Mirá las propiedades que me gustaron:\n\n' + list.map(p => `${p.title}, ${price(p)}\n${location.origin}/p/${p.id}`).join('\n\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }), button('🏠 Quiero vender o rentar mi casa', 'btn-gold', () => { pick(true); document.getElementById('contacto').scrollIntoView({ behavior:'smooth' }); }));
  propGrid.after(actions);

  // un solo formulario en Contacto: el cliente elige si compra o si ofrece su propiedad
  const buy = document.getElementById('contactForm');
  const sell = document.createElement('div');
  sell.hidden = true;
  sell.innerHTML = `<form>
      <div class="form-group"><label for="oName">Tu nombre</label><input id="oName" required minlength="2" maxlength="60"></div>
      <div class="form-group"><label for="oPhone">WhatsApp</label><input id="oPhone" type="tel" required minlength="8" maxlength="30"></div>
      <div class="form-row"><div class="form-group"><label for="oOp">Quiero</label><select id="oOp"><option value="venta">Venderla</option><option value="renta">Rentarla</option></select></div>
      <div class="form-group"><label for="oPrice">Precio en lempiras</label><input id="oPrice" type="number" min="0"></div></div>
      <div class="form-group"><label for="oLoc">Ubicación</label><input id="oLoc" required maxlength="120"></div>
      <div class="form-group"><label for="oDet">Detalles</label><textarea id="oDet" maxlength="600"></textarea></div>
      <div class="form-group"><label for="oPics">Fotos (hasta 4)</label><input id="oPics" type="file" accept="image/*" multiple></div>
      <p class="redes-nota">Al enviar aceptás que guardemos estos datos y fotos y que te contactemos.</p>
      <button class="btn btn-primary btn-block">Enviar mi propiedad</button></form>`;
  const toggle = document.createElement('div');
  toggle.className = 'redes elegir';
  const options = [button('Comprar o rentar', 'btn-outline-dark', () => pick(false)), button('Vender o alquilar la mía', 'btn-outline-dark', () => pick(true))];
  toggle.append(...options);
  buy.before(toggle);
  buy.after(sell);
  function pick(selling){
    buy.hidden = selling;
    sell.hidden = !selling;
    options.forEach((b, n) => { b.classList.toggle('elegida', Boolean(n) === selling); b.setAttribute('aria-pressed', String(Boolean(n) === selling)); });
  }
  pick(false);
  document.addEventListener('click', e => { if(e.target.closest('[data-vender]')) pick(true); });
  {
    const form = sell.querySelector('form'), send = form.querySelector('button');
    form.onsubmit = async e => {
      e.preventDefault();
      const v = id => form.querySelector(id).value.trim();
      send.disabled = true; send.textContent = 'Enviando...';
      try{
        const photos = await Promise.all([...form.querySelector('#oPics').files].slice(0, 4).map(compressImage));
        const data = { name:v('#oName'), phone:v('#oPhone'), operation:v('#oOp'), price:v('#oPrice'), location:v('#oLoc'), details:v('#oDet') };
        await api('que=propietarios', { method:'POST', body: JSON.stringify({ ...data, photos }) });
        // también cae en la bandeja, con su notificación
        await fetch(`${API_BASE}/contacto`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ name:data.name, phone:data.phone,
          interest:'Propietario', msg:`Quiero ${data.operation === 'renta' ? 'rentar' : 'vender'} mi propiedad en ${data.location}. Las fotos están en "Propietarios".` }) }).catch(() => {});
        form.reset(); send.disabled = false; send.textContent = 'Enviar mi propiedad';
        showToast('Recibido. Un asesor te contactará.');
      }catch(err){
        send.disabled = false; send.textContent = 'Enviar mi propiedad';
        showToast('No se pudo enviar. Intentá de nuevo.');
      }
    };
  }

  // ---- administrador: propietarios ----
  async function owners(){
    let list;
    try{ list = await api('que=propietarios'); }catch(e){ return showToast('No se pudo cargar'); }
    show('<h3>Propietarios</h3>' + (list.sort((a, b) => b.at - a.at).map(o => `<div class="cal-cita"><p><b>${esc(o.name)}</b> ${esc(o.phone)}</p>
      <p>${o.operation === 'renta' ? 'Renta' : 'Venta'} en ${esc(o.location)}${o.price ? ', ' + fmtL(o.price) : ''}</p><p>${esc(o.details)}</p>
      <div class="redes">${(o.photos || []).map(f => { const src = `/api/properties?img=${encodeURIComponent(f.slice(5))}`; return `<a href="${src}" target="_blank"><img src="${src}&m=1" alt="Foto" width="90"></a>`; }).join('')}</div>
      <div class="redes"><a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="https://wa.me/${o.phone.replace(/\D/g, '').replace(/^(\d{8})$/, '504$1')}">WhatsApp</a>
      <button type="button" class="btn btn-outline-dark btn-sm" data-del="${esc(o.id)}">Borrar</button></div></div>`).join('') || '<p>Todavía no hay solicitudes.</p>'));
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if(!confirm('¿Borrar esta solicitud y sus fotos?')) return;
      try{ await api(`que=propietarios&id=${b.dataset.del}`, { method:'DELETE' }); b.closest('.cal-cita').remove(); }catch(e){ showToast('No se pudo borrar'); }
    });
  }

  // ---- administrador: ventas y rentas cerradas ----
  async function sales(){
    let list;
    try{ list = await api('que=ventas'); }catch(e){ return showToast('No se pudo cargar'); }
    const months = {};
    list.sort((a, b) => b.date.localeCompare(a.date)).forEach(s => (months[s.date.slice(0, 7)] ||= []).push(s));
    const sum = (items, op) => items.filter(s => s.operation === op);
    const line = (items, op) => `${sum(items, op).length} ${op === 'venta' ? 'ventas' : 'rentas'}: ${fmtL(sum(items, op).reduce((t, s) => t + s.amount, 0))}`;
    show(`<h3>Ventas y rentas cerradas</h3><form>
      <div class="form-group"><label for="sProp">Propiedad</label><select id="sProp"><option value="">Otra</option>${PROPERTIES.map(p => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select></div>
      <div class="form-group"><label for="sTitle">Descripción</label><input id="sTitle" required maxlength="120"></div>
      <div class="form-row"><div class="form-group"><label for="sOp">Tipo</label><select id="sOp"><option value="venta">Venta</option><option value="renta">Renta</option></select></div>
      <div class="form-group"><label for="sAmount">Monto (L.)</label><input id="sAmount" type="number" min="1" step="any" required></div></div>
      <div class="form-group"><label for="sDate">Fecha</label><input id="sDate" type="date" required value="${new Date().toLocaleDateString('en-CA')}"></div>
      <button class="btn btn-primary btn-block">Registrar</button></form>
      ${Object.entries(months).map(([m, items]) => `<h4 style="margin-top:16px">${new Date(m + '-15').toLocaleDateString('es-HN', { month:'long', year:'numeric' })}</h4>
        <p><b>${line(items, 'venta')} · ${line(items, 'renta')}</b></p>${items.map(s => `<div class="cal-cita"><p>${s.date.split('-').reverse().join('/')} ${esc(s.title)}: ${fmtL(s.amount)} (${s.operation})</p>
        <button type="button" class="btn btn-outline-dark btn-sm" data-del="${esc(s.id)}">Borrar</button></div>`).join('')}`).join('')}`);
    const form = box.querySelector('form'), el = id => form.querySelector(id);
    el('#sProp').onchange = () => { const p = find(el('#sProp').value); if(p){ el('#sTitle').value = p.title; el('#sAmount').value = p.price; el('#sOp').value = p.operation; } };
    form.onsubmit = async e => {
      e.preventDefault();
      try{
        await api('que=ventas', { method:'POST', body: JSON.stringify({ title:el('#sTitle').value, operation:el('#sOp').value, amount:el('#sAmount').value, date:el('#sDate').value }) });
        sales();
      }catch(err){ showToast('No se pudo registrar'); }
    };
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if(!confirm('¿Borrar este registro?')) return;
      try{ await api(`que=ventas&id=${b.dataset.del}`, { method:'DELETE' }); sales(); }catch(e){ showToast('No se pudo borrar'); }
    });
  }
  for(const [text, fn] of [['💰 Ventas', sales], ['🏠 Propietarios', owners]]){
    const b = button(text, 'btn-outline-dark', fn);
    b.style.margin = '8px';
    document.getElementById('adminBar').append(b);
  }

  // ---- funciones de la app: enviar archivos y deslizar para actualizar ----
  window.appArchivo = async (blob, name, mode, text = '') => {
    const app = window.LasGuarasApp;
    const data = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = fail; r.readAsDataURL(blob); });
    app.archivoNuevo(name);
    // partes múltiplo de 4 para que cada una se pueda decodificar sola
    for(let i = 0; i < data.length; i += 400000) if(!app.archivoParte(data.slice(i, i + 400000))) return showToast('No se pudo preparar el archivo');
    app.archivoListo(mode, blob.type || 'application/json', text);
  };
  if(window.LasGuarasApp){
    let from = null;
    addEventListener('touchstart', e => {
      const busy = document.querySelector('.modal-overlay.open') || e.target.closest('.panel-admin, [class*="chat"], input, textarea, select');
      from = !busy && scrollY <= 0 && e.touches.length === 1 ? { x:e.touches[0].clientX, y:e.touches[0].clientY } : null;
    }, { passive:true });
    addEventListener('touchend', e => {
      if(!from) return;
      const t = e.changedTouches[0], down = t.clientY - from.y, startX = from.x;
      from = null;
      if(scrollY <= 0 && down > 180 && down > Math.abs(t.clientX - startX) * 2 && !document.querySelector('.modal-overlay.open')){
        showToast('Actualizando...'); location.reload();
      }
    }, { passive:true });
  }
  // al tocar el aviso de un propietario
  if(new URLSearchParams(location.search).get('abrir') === 'propietarios'){
    let pending = true;
    const open = () => { if(!pending) return; pending = false; history.replaceState(null, '', location.pathname); owners(); };
    document.addEventListener('admin-mode', e => { if(e.detail) open(); });
    if(typeof adminMode !== 'undefined' && adminMode) open();
  }

  // ---- ficha en PDF: se dibuja una hoja y se guarda como PDF ----
  const load = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  function pdf(jpeg){
    const bytes = Uint8Array.from(atob(jpeg.split(',')[1]), c => c.charCodeAt(0));
    const draw = 'q 595 0 0 842 0 0 cm /I Do Q';
    const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>',
      [`<</Type/XObject/Subtype/Image/Width 1240/Height 1754/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${bytes.length}>>stream\n`, bytes, '\nendstream'],
      `<</Length ${draw.length}>>stream\n${draw}\nendstream`];
    const parts = ['%PDF-1.4\n'], at = [];
    let size = parts[0].length;
    const add = x => { parts.push(x); size += x.length; };
    objects.forEach((o, n) => { at.push(size); add(`${n + 1} 0 obj\n`); [].concat(o).forEach(add); add('\nendobj\n'); });
    const xref = size;
    add(`xref\n0 6\n0000000000 65535 f \n${at.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type:'application/pdf' });
  }
  window.pdfDeImagen = pdf;
  async function sheet(p){
    // la app no puede guardar archivos: se abre en el navegador ("http" hace que salga de la app)
    if(/; wv\)/.test(navigator.userAgent) && !window.LasGuarasApp?.archivoListo){ location.href = `http://${location.host}/?p=${encodeURIComponent(p.id)}&ficha=1`; return; }
    showToast('Preparando la ficha...');
    const canvas = Object.assign(document.createElement('canvas'), { width:1240, height:1754 });
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754);
    const [logo, ...photos] = await Promise.all(['/intro.webp', ...(p.photos || []).slice(0, 3)].map(load));
    const cover = (img, x, y, w, h) => {
      if(!img) return;
      const k = Math.max(w / img.width, h / img.height);
      g.drawImage(img, (img.width - w / k) / 2, (img.height - h / k) / 2, w / k, h / k, x, y, w, h);
    };
    let y = 0;
    const write = (text, size, color = '#222', gap = 1.35) => {
      g.font = `${size > 30 ? 'bold ' : ''}${size}px sans-serif`; g.fillStyle = color;
      let line = '';
      for(const word of String(text).split(/\s+/)){
        if(line && g.measureText(line + ' ' + word).width > 1080){ g.fillText(line, 80, y); y += size * gap; line = word; }
        else line = line ? line + ' ' + word : word;
      }
      g.fillText(line, 80, y); y += size * gap;
    };
    if(logo) g.drawImage(logo, 80, 40, 120, 158);
    g.font = 'bold 48px sans-serif'; g.fillStyle = '#E4231C'; g.fillText('Inmobiliaria Las Guaras', 230, 135);
    cover(photos[0], 80, 230, 1080, 640);
    cover(photos[1], 80, 890, 530, 300); cover(photos[2], 630, 890, 530, 300);
    y = photos[1] ? 1260 : photos[0] ? 950 : 300;
    write(p.title, 46, '#0B3D66');
    write(price(p) + (p.operation === 'renta' ? ' (renta)' : ' (venta)'), 42, '#E4231C');
    write([p.location, p.area, p.beds && p.beds + ' habitaciones', p.baths && p.baths + ' baños'].filter(Boolean).join('  ·  '), 28);
    write((p.description || '').slice(0, 450), 26, '#444');
    g.font = 'bold 30px sans-serif'; g.fillStyle = '#0B3D66';
    g.fillText(`WhatsApp +504 9430-8708  ·  ${location.host}`, 80, 1710);
    const file = new File([pdf(canvas.toDataURL('image/jpeg', 0.88))], 'ficha-las-guaras.pdf', { type:'application/pdf' });
    show(`<h3>Ficha lista</h3><p style="margin-bottom:12px">${esc(p.title)}</p><div class="redes"></div>`);
    const row = box.querySelector('.redes');
    if(window.LasGuarasApp?.archivoListo){
      row.append(button('Enviar PDF', 'btn-primary', () => appArchivo(file, file.name, 'compartir')),
        button('Guardar PDF', 'btn-outline-dark', () => appArchivo(file, file.name, 'guardar')));
      return;
    }
    const link = Object.assign(document.createElement('a'), { className:'btn btn-primary btn-sm', textContent:'Descargar PDF', href:URL.createObjectURL(file), download:file.name });
    row.append(link);
    if(navigator.canShare?.({ files:[file] })) row.append(button('Enviar PDF', 'btn-gold', () => navigator.share({ files:[file] }).catch(() => {})));
  }
  document.addEventListener('click', e => { const p = find(e.target.closest('[data-ficha]')?.dataset.ficha); if(p) sheet(p); });
  const query = new URLSearchParams(location.search);
  if(query.has('ficha')){
    let tries = 0;
    const wait = setInterval(() => { const p = find(query.get('p')); if(p || ++tries > 40){ clearInterval(wait); if(p) sheet(p); } }, 250);
  }
})();
