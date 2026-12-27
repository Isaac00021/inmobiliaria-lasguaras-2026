/* Fichas de clientes y recordatorio de llamadas (solo administrador) */
(function(){
  const bar = document.getElementById('adminBar');
  if(!bar) return;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = 100000;
  overlay.innerHTML = '<div class="modal-box" style="max-width:640px"></div>';
  document.body.append(overlay);
  const box = overlay.firstChild;
  const close = () => overlay.classList.remove('open');
  overlay.addEventListener('click', e => { if(e.target === overlay || e.target.closest('.modal-close')) close(); });
  const show = html => { box.innerHTML = '<button type="button" class="modal-close" aria-label="Cerrar">✕</button>' + html; overlay.classList.add('open'); };

  const api = async (query = '', options = {}, path = '/clientes') => {
    const r = await fetch(API_BASE + path + query, { ...options, cache:'no-store',
      headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    const data = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(data.error || 'Error de conexión');
    return data;
  };
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone:'America/Tegucigalpa' });
  const dmy = d => d.split('-').reverse().join('/');
  const wa = c => {
    let n = String(c.phone || '').replace(/\D/g, '');
    if(n.length === 8) n = '504' + n;
    return n.length < 8 ? '' : `<a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(`Hola ${c.name}, le saluda Inmobiliaria Las Guaras. `)}">WhatsApp</a>`;
  };

  async function list(){
    let all;
    try{ all = await api(); }catch(e){ return showToast('No se pudo cargar'); }
    all.sort((a, b) => (a.nextCall || '9999').localeCompare(b.nextCall || '9999') || a.name.localeCompare(b.name, 'es'));
    show(`<h3>Clientes</h3><button type="button" class="btn btn-primary btn-sm" data-new>➕ Nueva ficha</button>
      <input id="cfSearch" type="search" placeholder="Buscar por nombre, teléfono o nota" aria-label="Buscar cliente" style="width:100%;padding:10px;margin:12px 0">
      <div id="cfList"></div>`);
    const paint = () => {
      const q = plano(box.querySelector('#cfSearch').value);
      const found = all.filter(c => plano(`${c.name} ${c.phone} ${c.notes}`).includes(q));
      box.querySelector('#cfList').innerHTML = found.map(c => `<div class="cal-cita"><p><b>${esc(c.name)}</b> ${esc(c.phone)}</p>
        ${c.nextCall ? `<p>${c.nextCall <= today() ? '📞 <b>Llamar ya</b>' : '📅 Llamar'} · ${dmy(c.nextCall)}</p>` : ''}
        ${c.budget ? `<p>Presupuesto: ${fmtL(c.budget)}</p>` : ''}${c.notes ? `<p style="white-space:pre-line">${esc(c.notes)}</p>` : ''}
        <div class="redes">${wa(c)}<button type="button" class="btn btn-outline-dark btn-sm" data-open="${esc(c.id)}">Editar</button>
        ${c.nextCall && c.nextCall <= today() ? `<button type="button" class="btn btn-outline-dark btn-sm" data-done="${esc(c.id)}">Ya le llamé</button>` : ''}</div></div>`).join('') || '<p>No hay fichas.</p>';
      box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => edit(all.find(c => c.id === b.dataset.open)));
      box.querySelectorAll('[data-done]').forEach(b => b.onclick = async () => {
        const c = all.find(x => x.id === b.dataset.done);
        b.disabled = true;
        try{
          await api('?id=' + encodeURIComponent(c.id), { method:'PUT', body: JSON.stringify({ ...c, nextCall:'' }) });
          showToast('Anotado. Si querés otra llamada, poné una fecha nueva.');
          list();
        }catch(e){ b.disabled = false; showToast('No se pudo guardar'); }
      });
    };
    box.querySelector('#cfSearch').oninput = paint;
    box.querySelector('[data-new]').onclick = () => edit();
    paint();
  }

  async function edit(old){
    const c = old || { name:'', phone:'', budget:'', notes:'', nextCall:'' };
    const field = (id, label, value, type = 'text', extra = '') => `<div class="form-group"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value)}" ${extra}></div>`;
    show(`<h3>${old ? 'Ficha del cliente' : 'Nueva ficha'}</h3>
      ${old ? '' : '<div class="form-group"><label for="cfFrom">Traer de tus contactos (opcional)</label><select id="cfFrom"><option value="">Escribir a mano</option></select></div>'}
      <form><div class="form-row">${field('cfName', 'Nombre', c.name, 'text', 'required minlength="2" maxlength="60"')}${field('cfPhone', 'Teléfono', c.phone, 'tel', 'maxlength="30"')}</div>
      <div class="form-row">${field('cfBudget', 'Presupuesto (L.)', c.budget || '', 'number', 'min="0" step="any"')}${field('cfNext', 'Volver a llamar el', c.nextCall, 'date')}</div>
      <div class="form-group"><label for="cfNotes">Notas</label><textarea id="cfNotes" maxlength="1500" placeholder="Tiene la prima lista, busca cerca del colegio...">${esc(c.notes)}</textarea></div>
      <button class="btn btn-primary btn-block">Guardar ficha</button></form>
      <div class="redes" style="margin-top:10px"><button type="button" class="btn btn-outline-dark btn-sm" data-back>‹ Volver</button>${old ? '<button type="button" class="btn btn-outline-dark btn-sm" data-delete>🗑️ Borrar</button>' : ''}</div>`);
    const el = id => box.querySelector(id);
    el('[data-back]').onclick = list;
    el('[data-delete]')?.addEventListener('click', async () => {
      if(!confirm(`¿Borrar la ficha de ${c.name}?`)) return;
      try{ await api('?id=' + encodeURIComponent(c.id), { method:'DELETE' }); list(); }catch(e){ showToast('No se pudo borrar'); }
    });
    el('form').onsubmit = async e => {
      e.preventDefault();
      const button = e.target.querySelector('button'); button.disabled = true;
      const body = { name:el('#cfName').value, phone:el('#cfPhone').value, budget:el('#cfBudget').value, notes:el('#cfNotes').value, nextCall:el('#cfNext').value };
      try{
        await api(old ? '?id=' + encodeURIComponent(c.id) : '', { method: old ? 'PUT' : 'POST', body: JSON.stringify(body) });
        showToast('Ficha guardada');
        list();
      }catch(err){ showToast(err.message); button.disabled = false; }
    };
    const from = el('#cfFrom');
    if(!from) return;
    const chats = await api('?list=1', {}, '/chat').catch(() => []);
    chats.forEach((x, i) => from.append(new Option(`${x.name} ${x.phone || ''}`, i)));
    from.onchange = () => { const x = chats[from.value]; el('#cfName').value = x?.name || ''; el('#cfPhone').value = x?.phone || ''; };
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-outline-dark btn-sm';
  button.style.margin = '8px';
  button.textContent = '👥 Clientes';
  button.onclick = list;
  bar.append(button);

  // al tocar el aviso de llamada (o de testimonio) se abre lo que corresponde
  let pedir = new URLSearchParams(location.search).get('abrir');
  const abrir = () => {
    if(pedir !== 'clientes' && pedir !== 'panel') return;
    const what = pedir; pedir = null;
    history.replaceState(null, '', location.pathname);
    what === 'clientes' ? list() : document.getElementById('panelBtn')?.click();
  };
  document.addEventListener('admin-mode', e => { if(e.detail) abrir(); else { close(); box.innerHTML = ''; } });
  if(adminMode) abrir();
})();
