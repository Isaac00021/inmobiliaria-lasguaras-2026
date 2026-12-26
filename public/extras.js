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
  const find = id => PROPERTIES.find(x => String(x.id) === String(id));
  const price = p => fmtL(p.price) + (p.operation === 'renta' ? ' al mes' : '');

  function textFor(p, red){
    const link = `${location.origin}/p/${encodeURIComponent(p.id)}`;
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
    const hours = ['08:00','09:00','10:00','11:00','13:00','14:00','15:00','16:00','17:00'];
    show(`<h3>Agendar visita</h3><p style="margin-bottom:14px">${esc(p.title)}</p>
      <form id="visitForm">
        <div class="form-group"><label for="vName">Tu nombre</label><input id="vName" required minlength="2" maxlength="60" autocomplete="name"></div>
        <div class="form-group"><label for="vPhone">Teléfono o WhatsApp</label><input id="vPhone" type="tel" required minlength="7" maxlength="30" autocomplete="tel"></div>
        <div class="form-row"><div class="form-group"><label for="vDate">Día (lunes a sábado)</label><input id="vDate" type="date" min="${min}" required></div>
        <div class="form-group"><label for="vTime">Hora</label><select id="vTime">${hours.map(h => `<option>${h}</option>`).join('')}</select></div></div>
        <button class="btn btn-primary btn-block">Pedir visita</button>
      </form>`);
    const form = box.querySelector('form');
    form.onsubmit = async e => {
      e.preventDefault();
      const val = id => form.querySelector(id).value.trim();
      const date = val('#vDate'), time = val('#vTime');
      if(new Date(date + 'T12:00').getDay() === 0) return showToast('Los domingos no hay visitas. Elegí otro día.');
      const button = form.querySelector('button'); button.disabled = true;
      const res = await fetch(`${API_BASE}/contacto`, { method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ name: val('#vName'), phone: val('#vPhone'), interest: 'Visita', visit: { date, time },
          msg: `Quiero visitar: ${p.title}\n${location.origin}/p/${p.id}` }) }).catch(() => null);
      button.disabled = false;
      if(!res?.ok) return showToast('No se pudo enviar. Intentá de nuevo en un minuto.');
      close();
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
  if(bar && !/; wv\)/.test(navigator.userAgent)){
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
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(list)], { type:'application/json' }));
        a.download = `respaldo-propiedades-${new Date().toLocaleDateString('en-CA')}.json`;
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
})();
