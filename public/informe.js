/* Informe para el propietario: lo ve solo el administrador y lo comparte él */
(function(){
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.zIndex = 100000;
  overlay.innerHTML = '<div class="modal-box" style="max-width:560px"></div>';
  document.body.append(overlay);
  const box = overlay.firstChild;
  const close = () => { overlay.classList.remove('open'); box.innerHTML = ''; };
  overlay.addEventListener('click', e => { if(e.target === overlay || e.target.closest('.modal-close')) close(); });
  const show = html => { box.innerHTML = '<button type="button" class="modal-close" aria-label="Cerrar">✕</button>' + html; overlay.classList.add('open'); };
  document.addEventListener('admin-mode', e => { if(!e.detail) close(); });
  const load = src => new Promise(done => { const img = new Image(); img.onload = () => done(img); img.onerror = () => done(null); img.src = src; });
  const get = async path => {
    const r = await fetch(API_BASE + path, { cache:'no-store', headers:{ 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    if(!r.ok) throw new Error('error');
    return r.json();
  };

  async function report(p){
    showToast('Preparando el informe...');
    let views, taps;
    try{ [views, taps] = await Promise.all([get('/views'), get('/views?toques=1')]); }
    catch(e){ return showToast('No se pudieron cargar las cifras'); }
    const n = { vistas: Number(views[p.id]) || 0, whatsapp: taps[p.id]?.whatsapp || 0, visitas: taps[p.id]?.visita || 0 };
    const days = Math.max(1, Math.ceil((Date.now() - (p.createdAt || Date.now())) / 864e5));
    const price = fmtL(p.price) + (p.operation === 'renta' ? ' al mes' : '');
    const date = new Date().toLocaleDateString('es-HN', { day:'numeric', month:'long', year:'numeric', timeZone:'America/Tegucigalpa' });
    const summary = note => `Informe de su propiedad: ${p.title}\n${date}\n\nPrecio publicado: ${price}\nDías publicada: ${days}\nVeces que la vieron: ${n.vistas}\nToques a WhatsApp: ${n.whatsapp}\nVisitas pedidas: ${n.visitas}${note ? `\n\n${note}` : ''}\n\nInmobiliaria Las Guaras`;

    async function file(note){
      const canvas = Object.assign(document.createElement('canvas'), { width:1240, height:1754 });
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754);
      const [logo, photo] = await Promise.all([load('/intro.webp'), p.photos?.[0] ? load(p.photos[0]) : null]);
      if(logo) g.drawImage(logo, 80, 40, 120, 158);
      let y = 0;
      const write = (text, size, color = '#222', bold = false) => {
        g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; g.fillStyle = color;
        let line = '';
        for(const word of String(text).split(/\s+/)){
          if(line && g.measureText(line + ' ' + word).width > 1080){ g.fillText(line, 80, y); y += size * 1.35; line = word; }
          else line = line ? line + ' ' + word : word;
        }
        g.fillText(line, 80, y); y += size * 1.35;
      };
      g.font = 'bold 46px sans-serif'; g.fillStyle = '#E4231C'; g.fillText('Inmobiliaria Las Guaras', 230, 115);
      g.font = '30px sans-serif'; g.fillStyle = '#555'; g.fillText(`Informe para el propietario · ${date}`, 230, 165);
      y = 230;
      if(photo){
        const k = Math.max(1080 / photo.width, 560 / photo.height);
        g.drawImage(photo, (photo.width - 1080 / k) / 2, (photo.height - 560 / k) / 2, 1080 / k, 560 / k, 80, y, 1080, 560);
        y += 630;
      } else y += 40;
      write(p.title, 46, '#0B3D66', true);
      write(`${price} · ${days} ${days === 1 ? 'día publicada' : 'días publicada'}`, 34, '#E4231C', true);
      y += 10;
      [['Veces que la vieron', n.vistas], ['Toques a WhatsApp', n.whatsapp], ['Visitas pedidas', n.visitas]].forEach(([label, value], i) => {
        const x = 80 + i * 370;
        g.fillStyle = '#FFF1D9'; g.fillRect(x, y, 340, 190);
        g.textAlign = 'center';
        g.fillStyle = '#0B3D66'; g.font = 'bold 76px sans-serif'; g.fillText(String(value), x + 170, y + 105);
        g.font = '27px sans-serif'; g.fillText(label, x + 170, y + 155);
        g.textAlign = 'left';
      });
      y += 260;
      if(note) write(note.replace(/\s+/g, ' '), 30);
      g.font = '22px sans-serif'; g.fillStyle = '#777';
      g.fillText('Cifras aproximadas registradas por el sitio web y la app.', 80, 1660);
      g.font = 'bold 30px sans-serif'; g.fillStyle = '#0B3D66';
      g.fillText('WhatsApp +504 9430-8708', 80, 1710);
      return new File([pdfDeImagen(canvas.toDataURL('image/jpeg', 0.9))], 'informe-las-guaras.pdf', { type:'application/pdf' });
    }

    show(`<h3>Informe para el propietario</h3><p style="margin-bottom:10px"><b>${esc(p.title)}</b></p>
      <div class="pa-tiles"><div class="pa-tile"><b>${n.vistas}</b><span>Veces vista</span></div><div class="pa-tile"><b>${n.whatsapp}</b><span>Toques a WhatsApp</span></div><div class="pa-tile"><b>${n.visitas}</b><span>Visitas pedidas</span></div></div>
      <div class="form-group" style="margin-top:12px"><label for="rNote">Comentario para el propietario (opcional)</label><textarea id="rNote" maxlength="300" placeholder="Ej. Le recomendamos revisar el precio..."></textarea></div>
      <div class="form-group"><label for="rPhone">WhatsApp del propietario (opcional)</label><input id="rPhone" type="tel" maxlength="30"></div>
      <div class="redes"><button type="button" class="btn btn-primary btn-sm" data-share>📤 Compartir PDF</button>
      <button type="button" class="btn btn-gold btn-sm" data-wa>Enviar mensaje por WhatsApp</button></div>`);
    const el = id => box.querySelector(id);
    // el PDF se arma antes del toque: el teléfono solo deja compartir justo al tocar el botón
    let ready = await file('');
    let version = 0;
    const share = el('[data-share]');
    el('#rNote').oninput = async () => {
      const mine = ++version;
      share.disabled = true;
      const next = await file(el('#rNote').value.trim());
      if(mine === version){ ready = next; share.disabled = false; }
    };
    share.onclick = async () => {
      const text = `Informe de su propiedad: ${p.title}`;
      if(window.LasGuarasApp?.archivoListo) return appArchivo(ready, ready.name, 'compartir', text);
      if(navigator.canShare?.({ files:[ready] })) return navigator.share({ files:[ready], text }).catch(()=>{});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(ready);
      a.download = ready.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      showToast('PDF descargado: adjuntalo en WhatsApp');
    };
    el('[data-wa]').onclick = () => {
      let phone = el('#rPhone').value.replace(/\D/g, '');
      if(phone.length === 8) phone = '504' + phone;
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(summary(el('#rNote').value.trim()))}`, '_blank', 'noopener');
    };
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-informe]');
    if(!b || !adminMode) return;
    const p = PROPERTIES.find(x => String(x.id) === String(b.dataset.informe));
    if(p) report(p);
  });
})();
