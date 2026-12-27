/* Expedientes de venta, comisiones y meta del mes (solo administrador) */
(function(){
  const bar = document.getElementById('adminBar');
  if(!bar) return;
  const MUNICIPALES = ['Municipal: solvencia del vendedor', 'Municipal: constancia de valor catastral', 'Municipal: bienes inmuebles al día'];
  const PASOS = ['Identidad', 'Escritura', ...MUNICIPALES, 'Precalificación del banco', 'Firma'];
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = 100000;
  overlay.innerHTML = '<div class="modal-box" style="max-width:640px"></div>';
  document.body.append(overlay);
  const box = overlay.firstChild;
  const close = () => overlay.classList.remove('open');
  overlay.addEventListener('click', e => { if(e.target === overlay || e.target.closest('.modal-close')) close(); });
  const show = html => { box.innerHTML = '<button type="button" class="modal-close" aria-label="Cerrar">✕</button>' + html; overlay.classList.add('open'); };
  document.addEventListener('admin-mode', e => { if(!e.detail){ close(); box.innerHTML = ''; } });

  const api = async (query = '', options = {}) => {
    const r = await fetch(`${API_BASE}/expedientes${query}`, { ...options, cache:'no-store',
      headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    const data = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error(data.error || 'Error de conexión');
    return data;
  };
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone:'America/Tegucigalpa' });
  const sum = list => list.reduce((t, n) => t + n, 0);
  const paid = x => sum(x.payments.map(p => p.amount));
  const owed = x => x.estado === 'cancelado' ? 0 : Math.max(0, x.commission - paid(x));
  const load = async () => { try{ return await api(); }catch(e){ showToast('No se pudo cargar'); return null; } };
  const tile = (n, label) => `<div class="pa-tile"><b style="font-size:19px">${n}</b><span>${label}</span></div>`;

  async function files(){
    const data = await load();
    if(!data) return;
    const order = { abierto:0, cerrado:1, cancelado:2 };
    const list = [...data.items].sort((a, b) => order[a.estado] - order[b.estado]);
    show(`<h3>Expedientes</h3><button type="button" class="btn btn-primary btn-sm" data-new>➕ Nuevo expediente</button>
      ${list.map(x => {
        const done = x.steps.filter(s => s.ok).length;
        const missing = x.steps.filter(s => !s.ok).map(s => s.t);
        const state = x.estado === 'cerrado' ? '✅ Cerrado' : x.estado === 'cancelado' ? '✖️ Cancelado' : `${done} de ${x.steps.length} listos`;
        return `<div class="cal-cita"><p><b>${esc(x.client)}</b> · ${state}</p><p>${esc(x.title)}</p>
          ${x.estado === 'abierto' && missing.length ? `<p>Falta: ${esc(missing.join(', '))}</p>` : ''}
          <div class="redes"><button type="button" class="btn btn-outline-dark btn-sm" data-open="${esc(x.id)}">Abrir</button></div></div>`;
      }).join('') || '<p style="margin-top:12px">Todavía no hay expedientes.</p>'}`);
    box.querySelector('[data-new]').onclick = () => edit();
    box.querySelectorAll('[data-open]').forEach(b => b.onclick = () => edit(data.items.find(x => x.id === b.dataset.open)));
  }

  function edit(old){
    const x = old ? structuredClone(old) : { client:'', phone:'', title:'', operation:'venta', price:'', commission:'', estado:'abierto', closedAt:'', notes:'', steps:PASOS.map(t => ({ t, ok:false })), payments:[] };
    const field = (id, label, value, type = 'text', extra = '') => `<div class="form-group"><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(value)}" ${extra}></div>`;
    const option = (value, label, current) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`;
    show(`<h3>${old ? 'Expediente' : 'Nuevo expediente'}</h3><form>
      <div class="form-row">${field('xClient', 'Cliente', x.client, 'text', 'required minlength="2" maxlength="60"')}${field('xPhone', 'Teléfono', x.phone, 'tel', 'maxlength="30"')}</div>
      ${field('xTitle', 'Propiedad', x.title, 'text', 'list="xProps" maxlength="120"')}
      <datalist id="xProps">${PROPERTIES.map(p => `<option value="${esc(p.title)}">`).join('')}</datalist>
      <div class="form-row"><div class="form-group"><label for="xOp">Operación</label><select id="xOp">${option('venta', 'Venta', x.operation)}${option('renta', 'Renta', x.operation)}</select></div>
      ${field('xPrice', 'Precio (L.)', x.price || '', 'number', 'min="0" step="any"')}</div>
      <div class="form-row">${field('xPct', 'Comisión %', '', 'number', 'min="0" max="100" step="any" placeholder="opcional"')}${field('xCom', 'Comisión (L.)', x.commission || '', 'number', 'min="0" step="any"')}</div>
      <h4 style="margin:8px 0">Trámites</h4><div id="xSteps"></div>
      <button type="button" class="btn btn-outline-dark btn-sm" data-muni>Agregar trámites municipales</button>
      <div style="display:flex;gap:8px;margin:8px 0 16px"><input id="xNew" maxlength="80" placeholder="Otro trámite" style="flex:1;min-width:0;padding:8px"><button type="button" class="btn btn-outline-dark btn-sm" data-add>Agregar</button></div>
      <h4 style="margin:8px 0">Cobros de la comisión</h4><div id="xPays"></div>
      <div style="display:flex;gap:8px;margin:8px 0 16px;flex-wrap:wrap"><input id="xAmount" type="number" min="0" step="any" placeholder="Monto (L.)" style="flex:1;min-width:110px;padding:8px"><input id="xDate" type="date" value="${today()}" style="padding:8px"><button type="button" class="btn btn-outline-dark btn-sm" data-pay>Anotar cobro</button></div>
      <div class="form-row"><div class="form-group"><label for="xState">Estado</label><select id="xState">${option('abierto', 'En trámite', x.estado)}${option('cerrado', 'Cerrado (firmado)', x.estado)}${option('cancelado', 'Cancelado', x.estado)}</select></div>
      ${field('xClosed', 'Fecha de cierre', x.closedAt, 'date')}</div>
      <div class="form-group"><label for="xNotes">Notas</label><textarea id="xNotes" maxlength="800">${esc(x.notes)}</textarea></div>
      <button class="btn btn-primary btn-block">Guardar expediente</button></form>
      <div class="redes" style="margin-top:10px"><button type="button" class="btn btn-outline-dark btn-sm" data-back>‹ Volver</button>${old ? '<button type="button" class="btn btn-outline-dark btn-sm" data-delete>🗑️ Borrar</button>' : ''}</div>`);
    const el = id => box.querySelector(id);
    const steps = () => {
      el('#xSteps').innerHTML = x.steps.map((s, i) => `<div style="display:flex;gap:10px;align-items:center;padding:5px 0"><label style="flex:1;display:flex;gap:10px;align-items:center"><input type="checkbox" data-i="${i}" ${s.ok ? 'checked' : ''} style="width:20px;height:20px">${esc(s.t)}</label><button type="button" class="btn btn-outline-dark btn-sm" data-rm="${i}" aria-label="Quitar ${esc(s.t)}">✕</button></div>`).join('');
      el('#xSteps').querySelectorAll('[data-i]').forEach(c => c.onchange = () => x.steps[c.dataset.i].ok = c.checked);
      el('#xSteps').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { x.steps.splice(b.dataset.rm, 1); steps(); });
    };
    const pays = () => {
      el('#xPays').innerHTML = x.payments.map((p, i) => `<div style="display:flex;gap:10px;align-items:center;padding:3px 0"><span style="flex:1">${p.date.split('-').reverse().join('/')} · ${fmtL(p.amount)}</span><button type="button" class="btn btn-outline-dark btn-sm" data-rm="${i}" aria-label="Quitar cobro">✕</button></div>`).join('') || '<p>Sin cobros todavía.</p>';
      el('#xPays').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { x.payments.splice(b.dataset.rm, 1); pays(); });
    };
    steps(); pays();
    const percent = () => { if(el('#xPct').value) el('#xCom').value = Math.round(Number(el('#xPrice').value) * Number(el('#xPct').value)) / 100; };
    el('#xPct').oninput = percent;
    el('#xPrice').oninput = percent;
    el('[data-muni]').onclick = () => {
      const have = new Set(x.steps.map(s => s.t));
      const add = MUNICIPALES.filter(t => !have.has(t));
      if(!add.length) return showToast('Ya están en la lista');
      x.steps.push(...add.map(t => ({ t, ok:false }))); steps();
    };
    el('[data-add]').onclick = () => { const t = el('#xNew').value.trim(); if(t){ x.steps.push({ t, ok:false }); el('#xNew').value = ''; steps(); } };
    const addPay = () => {
      const amount = Number(el('#xAmount').value);
      if(amount > 0){ x.payments.push({ amount, date: el('#xDate').value || today() }); el('#xAmount').value = ''; pays(); }
      return amount > 0;
    };
    el('[data-pay]').onclick = () => { if(!addPay()) showToast('Escribí el monto cobrado'); };
    el('[data-back]').onclick = files;
    el('[data-delete]')?.addEventListener('click', async () => {
      if(!confirm(`¿Borrar el expediente de ${x.client}, con sus cobros?`)) return;
      try{ await api('?id=' + encodeURIComponent(x.id), { method:'DELETE' }); files(); }catch(e){ showToast('No se pudo borrar'); }
    });
    el('form').onsubmit = async e => {
      e.preventDefault();
      addPay(); // un monto escrito y sin anotar no se pierde
      const button = e.target.querySelector('.btn-block');
      button.disabled = true;
      const body = { ...x, client:el('#xClient').value, phone:el('#xPhone').value, title:el('#xTitle').value, operation:el('#xOp').value, price:el('#xPrice').value, commission:el('#xCom').value, estado:el('#xState').value, closedAt:el('#xClosed').value, notes:el('#xNotes').value };
      try{
        await api(old ? '?id=' + encodeURIComponent(x.id) : '', { method: old ? 'PUT' : 'POST', body: JSON.stringify(body) });
        showToast('Expediente guardado');
        files();
      }catch(err){ showToast(err.message); button.disabled = false; }
    };
  }

  async function money(month = today().slice(0, 7)){
    const data = await load();
    if(!data) return;
    const inMonth = x => x.payments.filter(p => p.date.startsWith(month));
    const earned = sum(data.items.flatMap(x => inMonth(x).map(p => p.amount)));
    const closed = data.items.filter(x => x.estado === 'cerrado' && x.closedAt.startsWith(month));
    const due = data.items.filter(x => x.estado === 'cerrado' && owed(x) > 0);
    const coming = sum(data.items.filter(x => x.estado === 'abierto').map(owed));
    const pct = data.meta ? Math.round(earned / data.meta * 100) : 0;
    const name = new Date(month + '-15T12:00').toLocaleDateString('es-HN', { month:'long', year:'numeric' });
    show(`<h3>Comisiones y meta</h3>
      <div class="form-group"><label for="mMonth">Mes</label><input id="mMonth" type="month" value="${month}"></div>
      <div class="pa-tiles">${tile(fmtL(earned), 'Cobrado en el mes')}${tile(fmtL(sum(due.map(owed))), 'Por cobrar (cerrados)')}${tile(fmtL(coming), 'En trámite')}${tile(closed.length, 'Cierres del mes')}</div>
      <h4 style="margin:16px 0 6px">Meta de ${name}</h4>
      ${data.meta ? `<div role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" style="height:14px;border-radius:99px;background:#eee;overflow:hidden"><div style="height:100%;width:${Math.min(100, pct)}%;background:var(--red)"></div></div>
        <p style="margin-top:6px">${pct}% de ${fmtL(data.meta)}${earned >= data.meta ? ' · ¡Meta cumplida!' : ` · faltan ${fmtL(data.meta - earned)}`}</p>` : '<p>Todavía no pusiste una meta.</p>'}
      <form style="display:flex;gap:8px;margin:10px 0 16px"><input id="mGoal" type="number" min="0" step="any" value="${data.meta || ''}" placeholder="Meta mensual (L.)" style="flex:1;min-width:0;padding:8px"><button class="btn btn-primary btn-sm">Guardar meta</button></form>
      <h4 style="margin:8px 0">Por cobrar</h4>
      ${due.map(x => `<div class="cal-cita"><p><b>${esc(x.client)}</b> · ${fmtL(owed(x))}</p><p>${esc(x.title)}</p></div>`).join('') || '<p>No hay comisiones pendientes.</p>'}`);
    box.querySelector('#mMonth').onchange = e => { if(e.target.value) money(e.target.value); };
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      try{ await api('', { method:'POST', body: JSON.stringify({ meta: box.querySelector('#mGoal').value }) }); showToast('Meta guardada'); money(month); }
      catch(err){ showToast('No se pudo guardar'); }
    };
  }

  for(const [text, open] of [['📁 Expedientes', files], ['💰 Comisiones', () => money()]]){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-outline-dark btn-sm';
    b.style.margin = '8px';
    b.textContent = text;
    b.onclick = open;
    bar.append(b);
  }
})();
