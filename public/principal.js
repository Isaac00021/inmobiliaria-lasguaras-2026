/* ==================================================================
   DATA
================================================================== */
/* Las propiedades ya NO están escritas aquí: se cargan desde Netlify Blobs
   a través de las funciones en /netlify/functions/. Este arreglo empieza vacío
   y se llena con loadProperties() cuando carga la página. */
let PROPERTIES = [];
const API_BASE = '/api';
let adminMode = false;
let currentTypeFilter = 'todas';

const TESTIMONIALS = [
  { name:'María Fernández', role:'Compró casa en San Pedro Sula', text:'“El equipo de Las Guaras nos guió en cada paso. Encontramos nuestra casa en menos de un mes.”', color:'var(--red)' },
  { name:'Carlos Membreño', role:'Vendió terreno en Choloma', text:'“Vendieron mi terreno al precio que quería y sin complicaciones legales. Totalmente recomendados.”', color:'var(--blue)' },
  { name:'Ana Lucía Reyes', role:'Compró apartamento en Roatán', text:'“Atención personalizada de principio a fin. Se sintieron como parte de la familia.”', color:'var(--gold-deep)' },
];

/* ==================================================================
   ICON SVGs for property media (no external images needed)
================================================================== */
function propSVG(type){
  if(type === 'terreno'){
    return `<svg viewBox="0 0 400 210" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="210" fill="#EAF3FF"/>
      <rect y="140" width="400" height="70" fill="#8FC77B"/>
      <path d="M0 140 L60 118 L130 140 L200 112 L270 140 L340 116 L400 140" fill="none" stroke="#5FA24A" stroke-width="4"/>
      <rect x="40" y="150" width="90" height="46" fill="none" stroke="#1565C0" stroke-width="3" stroke-dasharray="6 6"/>
      <rect x="230" y="150" width="120" height="46" fill="none" stroke="#1565C0" stroke-width="3" stroke-dasharray="6 6"/>
      <circle cx="330" cy="45" r="26" fill="#F5B700" opacity="0.85"/>
    </svg>`;
  }
  if(type === 'apartamento'){
    return `<svg viewBox="0 0 400 210" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="210" fill="#FDEFE0"/>
      <rect x="120" y="20" width="160" height="190" fill="#E4231C"/>
      <rect x="140" y="40" width="30" height="30" fill="#FFF8EC"/>
      <rect x="185" y="40" width="30" height="30" fill="#FFF8EC"/>
      <rect x="230" y="40" width="30" height="30" fill="#FFF8EC"/>
      <rect x="140" y="85" width="30" height="30" fill="#FFF8EC"/>
      <rect x="185" y="85" width="30" height="30" fill="#FFF8EC"/>
      <rect x="230" y="85" width="30" height="30" fill="#FFF8EC"/>
      <rect x="140" y="130" width="30" height="30" fill="#FFF8EC"/>
      <rect x="185" y="130" width="30" height="30" fill="#FFF8EC"/>
      <rect x="230" y="130" width="30" height="30" fill="#FFF8EC"/>
      <rect x="180" y="170" width="40" height="40" fill="#0B3D66"/>
      <rect x="60" y="120" width="50" height="90" fill="#1565C0" opacity="0.85"/>
      <rect x="290" y="100" width="50" height="110" fill="#1565C0" opacity="0.7"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 400 210" xmlns="http://www.w3.org/2000/svg">
    <rect width="400" height="210" fill="#FFF1D9"/>
    <path d="M40 120 L200 30 L360 120 L340 120 L200 55 L60 120 Z" fill="#0B3D66"/>
    <path d="M40 120 L200 30 L360 120" fill="none" stroke="#F5B700" stroke-width="4"/>
    <rect x="80" y="120" width="240" height="80" fill="#E4231C"/>
    <rect x="180" y="150" width="40" height="50" fill="#1565C0"/>
    <rect x="105" y="135" width="34" height="34" fill="#FFF8EC"/>
    <rect x="261" y="135" width="34" height="34" fill="#FFF8EC"/>
    <circle cx="335" cy="55" r="20" fill="#F5B700" opacity="0.8"/>
  </svg>`;
}

/* ==================================================================
   RENDER PROPERTIES
================================================================== */
const propGrid = document.getElementById('propGrid');
const FAV_KEY = 'guaras_favoritos';
const favorites = new Set((()=>{
  try{ const saved = JSON.parse(localStorage.getItem(FAV_KEY)); return Array.isArray(saved) ? saved : []; }catch(e){ return []; }
})());
function saveFavorites(){
  try{ localStorage.setItem(FAV_KEY, JSON.stringify([...favorites])); }catch(e){ /* sin almacenamiento: duran hasta recargar */ }
}

/* visitas: cuenta una por propiedad, por día y por navegador (nunca las del administrador) */
let VIEWS = {};
const VIEWED_KEY = 'guaras_vistas';
function countView(id){
  if(adminMode || sessionStorage.getItem('adminPass')) return;
  const today = new Date().toDateString();
  let seen = {};
  try{ seen = JSON.parse(localStorage.getItem(VIEWED_KEY)) || {}; }catch(e){}
  if(seen[id] === today) return;
  seen[id] = today;
  try{ localStorage.setItem(VIEWED_KEY, JSON.stringify(seen)); }catch(e){}
  fetch(`${API_BASE}/views?id=${encodeURIComponent(id)}`, { method:'POST' }).catch(()=>{});
}
async function loadViews(){
  try{
    const res = await fetch(`${API_BASE}/views`, { headers:{ 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } });
    if(!res.ok) return;
    VIEWS = await res.json();
    renderProps(currentTypeFilter);
  }catch(e){ /* sin contador */ }
}

/* las vendidas solo las ve el administrador */
const visible = p => adminMode || p.status !== 'vendida';
function statusTag(p){
  if(p.status === 'reservada') return '<span class="status-tag">Reservada</span>';
  if(p.status === 'vendida') return `<span class="status-tag sold">${p.operation === 'renta' ? 'Rentada' : 'Vendida'}</span>`;
  return '';
}
function shareLink(p){
  const url = `${location.origin}/p/${encodeURIComponent(p.id)}`;
  return `https://wa.me/?text=${encodeURIComponent(`Mirá esta propiedad de Las Guaras: ${p.title}, ${fmtL(p.price)}\n${url}`)}`;
}

/* lo escrito por personas se muestra como texto, nunca como HTML */
function esc(v){
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
}
function fmtL(n){ return 'L. ' + Number(n||0).toLocaleString('es-HN'); }

/* Genera el HTML de una tarjeta de propiedad. Se usa tanto en el listado
   general como en los resultados de búsqueda, para no repetir código. */
function cardHTML(p){
  const cover = (p.photos && p.photos.length)
    ? `<img src="${esc(p.thumbs?.[0] || p.photos[0])}" alt="${esc(p.title)}" loading="lazy" decoding="async" style="width:100%; height:100%; object-fit:cover;">`
    : propSVG(p.type);
  const opLabel = p.operation === 'renta' ? 'Renta' : 'Venta';
  const priceLabel = fmtL(p.price) + (p.operation === 'renta' ? ' /mes' : '');
  return `
    <div class="prop-media">
      ${cover}
      <span class="prop-tag ${p.type==='terreno'?'terreno':''}">${opLabel} · ${esc(p.type)}</span>
      <button class="fav-btn ${favorites.has(String(p.id)) ? 'active' : ''}" data-id="${esc(p.id)}" aria-label="Guardar favorito">${favorites.has(String(p.id)) ? '❤️' : '🤍'}</button>
      <a class="share-btn" href="${shareLink(p)}" target="_blank" rel="noopener" aria-label="Compartir por WhatsApp"></a>
      ${statusTag(p)}
      ${adminMode ? `<button class="admin-del-btn" data-delete="${esc(p.id)}" aria-label="Eliminar propiedad">🗑️</button><button class="admin-edit-btn" data-edit="${esc(p.id)}" aria-label="Editar propiedad">✏️ Editar</button>` : ''}
    </div>
    <div class="prop-body">
      <div class="prop-price">${priceLabel}</div>
      ${p.prevPrice > p.price && p.status !== 'vendida' ? `<div class="bajo">⬇️ Bajó de precio <s>${fmtL(p.prevPrice)}</s></div>` : ''}
      ${adminMode ? `<div class="prop-views">👁️ ${Number(VIEWS[p.id]) || 0} visitas</div>` : ''}
      <div class="prop-title"><a href="/p/${encodeURIComponent(p.id)}" data-detail="${esc(p.id)}">${esc(p.title)}</a></div>
      <div class="prop-loc">📍 ${esc(p.location || p.loc || '')}</div>
      <div class="prop-specs">
        ${p.beds ? `<span>🛏️ ${p.beds} hab.</span>` : ''}
        ${p.baths ? `<span>🛁 ${p.baths} baños</span>` : ''}
        <span>📐 ${esc(p.area)}</span>
      </div>
      <button class="btn btn-outline-dark btn-sm prop-cta" data-detail="${esc(p.id)}">Ver detalles</button>
      ${p.operation !== 'renta' && p.price > 0 && p.status !== 'vendida' ? `<button class="btn btn-gold btn-sm" data-calc="${esc(p.id)}">🧮 Calcular cuota</button>` : ''}
      ${adminMode ? `<button class="btn btn-primary btn-sm" data-publicar="${esc(p.id)}">📣 Publicar en redes</button><button type="button" class="btn btn-outline-dark btn-sm" data-informe="${esc(p.id)}">📊 Informe al propietario</button>` : p.status !== 'vendida' ? `<button class="btn btn-outline-dark btn-sm" data-visita="${esc(p.id)}">📅 Agendar visita</button>` : ''}
      ${adminMode ? '' : `<button class="btn btn-primary btn-sm" data-chat="${esc(p.id)}">💬 Consultar en chat en vivo</button>`}
    </div>
  `;
}

/* reordena las tarjetas que se están viendo, sin perder el filtro ni la búsqueda */
function ordenarTarjetas(){
  const orden = document.getElementById('fOrden').value;
  const de = card => PROPERTIES.find(p => String(p.id) === card.querySelector('[data-detail]').dataset.detail) || {};
  const precio = p => Number(p.price) || (orden === 'menor' ? Infinity : 0);   // sin precio: al final
  [...propGrid.querySelectorAll('.prop-card')].map(card => [card, de(card)])
    .sort(([, a], [, b]) => (orden === 'menor' ? precio(a) - precio(b) : orden === 'mayor' ? precio(b) - precio(a) : 0) || (b.createdAt || 0) - (a.createdAt || 0))
    .forEach(([card]) => propGrid.append(card));
}
document.getElementById('fOrden').addEventListener('change', ordenarTarjetas);

function renderProps(filter='todas'){
  currentTypeFilter = filter;
  if(typeof fillZones === 'function' && typeof plano !== 'undefined') fillZones();
  propGrid.innerHTML = '';
  const list = PROPERTIES.filter(p => visible(p) && (filter === 'todas' || (filter === 'favoritos' ? favorites.has(String(p.id)) : p.type === filter)));
  if(list.length === 0){
    propGrid.innerHTML = `<p style="grid-column:1/-1; text-align:center; color:var(--ink-soft); padding:40px 0;">${filter === 'favoritos' ? 'Todavía no tenés favoritos. Tocá el 🤍 en una propiedad.' : PROPERTIES.length === 0 ? 'Todavía no hay propiedades publicadas. ¡Volvé pronto!' : 'No encontramos propiedades con esos filtros. Probá ajustando tu búsqueda.'}</p>`;
    return;
  }
  list.forEach(p => {
    const card = document.createElement('div');
    card.className = 'prop-card';
    card.setAttribute('data-aos','');
    card.innerHTML = cardHTML(p);
    propGrid.appendChild(card);
  });
  ordenarTarjetas();
  observeReveal();
}

/* ==================================================================
   CARGA DE PROPIEDADES DESDE NETLIFY BLOBS (vía función serverless)
================================================================== */
async function loadProperties(){
  propGrid.innerHTML = `<p style="grid-column:1/-1; text-align:center; color:var(--ink-soft); padding:40px 0;">Cargando propiedades...</p>`;
  try{
    const res = await fetch(`${API_BASE}/properties`);
    if(!res.ok) throw new Error('No se pudo cargar');
    PROPERTIES = await res.json();
  }catch(err){
    PROPERTIES = [];
    propGrid.innerHTML = `<p style="grid-column:1/-1; text-align:center; color:var(--ink-soft); padding:40px 0;">No se pudo conectar con el servidor de propiedades. Esto es normal si estás probando el archivo localmente: funciona una vez publicado en Netlify con las funciones activas.</p>`;
    return;
  }
  renderProps(currentTypeFilter);
  openShared();
}

/* ==================================================================
   ADMIN: LOGIN / LOGOUT
================================================================== */
const loginBtn = document.getElementById('loginBtn');
const loginOverlay = document.getElementById('loginOverlay');
const loginForm = document.getElementById('loginForm');
const loginClose = document.getElementById('loginClose');
const adminBar = document.getElementById('adminBar');

function setAdminUI(){
  loginBtn.dataset.icon = adminMode ? '🔓' : '🔑';
  loginBtn.textContent = adminMode ? '🔓 Cerrar sesión' : '🔑 Iniciar sesión';
  adminBar.style.display = adminMode ? 'block' : 'none';
  document.dispatchEvent(new CustomEvent('admin-mode', { detail: adminMode }));
  if(adminMode) loadViews();
}

loginBtn.addEventListener('click', ()=>{
  if(adminMode){
    adminMode = false;
    fetch(`${API_BASE}/login?sesion=1`, { method:'DELETE', keepalive:true, headers:{ 'x-admin-password': sessionStorage.getItem('adminPass') || '' } }).catch(()=>{});
    sessionStorage.removeItem('adminPass');
    window.LasGuarasApp?.borrarSesion();
    setAdminUI();
    renderProps(currentTypeFilter);
    showToast('Sesión de administrador cerrada');
  } else {
    loginOverlay.classList.add('open');
  }
});
loginClose.addEventListener('click', ()=> loginOverlay.classList.remove('open'));
loginOverlay.addEventListener('click', (e)=>{ if(e.target === loginOverlay) loginOverlay.classList.remove('open'); });

loginForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const password = document.getElementById('loginPass').value;
  try{
    const res = await fetch(`${API_BASE}/login`, {
      method:'POST', headers:{'Content-Type':'application/json', 'x-device-token': deviceToken()},
      body: JSON.stringify({ password, code: document.getElementById('loginCode').value.trim(), sendCode: true, name: deviceName() })
    });
    const data = await res.json();
    if(data.device) localStorage.setItem('guaras_device', data.device);
    if(data.ok){
      document.getElementById('loginCodeGroup').hidden = true;
      adminMode = true;
      // se guarda el token de sesión, nunca la contraseña
      sessionStorage.setItem('adminPass', data.session);
      window.LasGuarasApp?.guardarSesion(data.session, deviceToken());
      setAdminUI();
      renderProps(currentTypeFilter);
      loginOverlay.classList.remove('open');
      loginForm.reset();
      showToast('¡Bienvenido, administrador! 👋');
    } else if(data.needsCode){
      document.getElementById('loginCodeGroup').hidden = false;
      document.getElementById('loginCode').focus();
      showToast(data.error || 'Aparato nuevo: escribí el código que te llegó');
    } else {
      showToast('Contraseña incorrecta');
    }
  }catch(err){
    showToast('No se pudo conectar. ¿El sitio ya está publicado en Netlify?');
  }
});

/* dispositivos del administrador */
function deviceToken(){
  try{ return localStorage.getItem('guaras_device') || ''; }catch(e){ return ''; }
}
function deviceName(){
  const ua = navigator.userAgent;
  const system = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone / iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'Otro';
  return system + (/; wv\)/.test(ua) ? ' (app)' : ' (navegador)');
}
const devicesList = document.getElementById('devicesList');
// dibujo según el nombre guardado: teléfono, computadora con Windows u otra computadora
function deviceIcon(name){
  const svg = body => `<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  if(/Android|iPhone/i.test(name)) return svg('<rect x="13" y="4" width="22" height="40" rx="5"/><path d="M21 38h6"/>');
  const screen = '<rect x="4" y="7" width="40" height="27" rx="3"/><path d="M24 34v7M15 42h18"/>';
  return svg(/Windows/i.test(name) ? screen + '<path fill="currentColor" stroke="none" d="M16 13h7v7h-7zM25 13h7v7h-7zM16 22h7v7h-7zM25 22h7v7h-7z"/>' : screen);
}
async function showDevices(){
  const headers = { 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() };
  const res = await fetch(`${API_BASE}/login`, { headers }).catch(()=>null);
  if(!res || !res.ok){ showToast('El registro de dispositivos no está activado o no hay conexión'); return; }
  devicesList.replaceChildren(...(await res.json()).map(d=>{
    const row = document.createElement('div');
    row.className = 'equipo';
    const remove = document.createElement('button');
    row.innerHTML = `${deviceIcon(d.name)}<span><b>${esc(d.name)}</b>${d.current ? ' <em>Este equipo</em>' : ''}<small>Desde ${new Date(d.createdAt).toLocaleDateString('es-HN')}</small></span>`;
    remove.type = 'button';
    remove.className = 'btn btn-outline-dark btn-sm';
    remove.textContent = 'Quitar';
    /* se toca dos veces para confirmar (la app de Android no muestra ventanas de confirmación) */
    remove.addEventListener('click', async ()=>{
      if(remove.textContent === 'Quitar'){ remove.textContent = '¿Seguro? Tocá otra vez'; return; }
      await fetch(`${API_BASE}/login?id=${d.id}`, { method:'DELETE', headers });
      if(d.current) location.reload(); else showDevices();
    });
    row.append(remove);
    return row;
  }));
  devicesList.hidden = false;
}
document.getElementById('devicesBtn').addEventListener('click', ()=>{
  if(devicesList.hidden) showDevices(); else devicesList.hidden = true;
});

/* si ya había una sesión guardada, la restauramos.
   En la app de Android se guarda cifrada en el teléfono, así no se pierde al cerrarla. */
(function restoreSession(){
  const saved = sessionStorage.getItem('adminPass') || window.LasGuarasApp?.leerClave();
  if(!saved) return;
  sessionStorage.setItem('adminPass', saved);
  fetch(`${API_BASE}/login`, { method:'POST', headers:{'Content-Type':'application/json', 'x-device-token': deviceToken()}, body: JSON.stringify({password:saved}) })
    .then(async r=>{
      const d = await r.json();
      if(d.ok){
        adminMode = true;
        // si había quedado guardada la contraseña (versión anterior), se cambia por un token
        const token = d.session || saved;
        sessionStorage.setItem('adminPass', token);
        window.LasGuarasApp?.guardarSesion(token, deviceToken());
        setAdminUI();
        renderProps(currentTypeFilter);
      } else if(r.status === 401){   // cambió la contraseña o se quitó el dispositivo
        sessionStorage.removeItem('adminPass');
        window.LasGuarasApp?.borrarSesion();
      }
    })
    .catch(()=>{});
})();

/* ==================================================================
   ADMIN: AGREGAR PROPIEDAD (con fotos comprimidas)
================================================================== */
const addPropertyBtn = document.getElementById('addPropertyBtn');
const propFormOverlay = document.getElementById('propFormOverlay');
const propForm = document.getElementById('propForm');
const propFormClose = document.getElementById('propFormClose');
const pPhotos = document.getElementById('pPhotos');
const pPhotosCount = document.getElementById('pPhotosCount');

let editingId = null;   // null: publicación nueva
const propFormTitle = propFormOverlay.querySelector('h3');
const PROP_FIELDS = { pTitle:'title', pType:'type', pOperation:'operation', pStatus:'status', pPrice:'price', pLocation:'location', pBeds:'beds', pBaths:'baths', pArea:'area', pDesc:'description' };

function openPropForm(p){
  editingId = p ? p.id : null;
  document.getElementById('pVideoFile').value = '';
  document.getElementById('pVideoQuitar').checked = false;
  document.getElementById('pVideoQuitarFila').style.display = p?.videoFile ? 'block' : 'none';
  propForm.reset();
  if(p) Object.entries(PROP_FIELDS).forEach(([field, key])=>{ document.getElementById(field).value = p[key] ?? ''; });
  if(p) document.getElementById('pStatus').value = p.status || 'disponible';
  propFormTitle.textContent = p ? 'Editar publicación' : 'Agregar nueva publicación';
  document.getElementById('propFormSubmit').textContent = p ? 'Guardar cambios' : 'Publicar propiedad';
  pPhotosCount.textContent = p ? 'Sin fotos nuevas: se conservan las actuales' : 'Ninguna foto seleccionada';
  propFormOverlay.classList.add('open');
}
function editProperty(id){
  const p = PROPERTIES.find(x=>String(x.id)===String(id));
  if(p) openPropForm(p);
}

addPropertyBtn.addEventListener('click', ()=> openPropForm(null));
propFormClose.addEventListener('click', ()=> propFormOverlay.classList.remove('open'));
propFormOverlay.addEventListener('click', (e)=>{ if(e.target === propFormOverlay) propFormOverlay.classList.remove('open'); });

pPhotos.addEventListener('change', ()=>{
  const n = pPhotos.files.length;
  pPhotosCount.textContent = n ? `${n} foto(s) seleccionada(s)` : 'Ninguna foto seleccionada';
});

/* comprime cada foto a un tamaño razonable antes de guardarla, para no llenar la base de datos */
function compressImage(file){
  return new Promise((resolve, reject)=>{
    const url = URL.createObjectURL(file);
    const img = new Image();
    const draw = (max, quality)=>{
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', quality);
    };
    img.onload = ()=>{
      let quality = 0.84, full = draw(1600, quality);
      while(full.length > 700000 && quality > 0.5){ quality -= 0.08; full = draw(1600, quality); }
      resolve({ full, thumb: draw(640, 0.8) });
      URL.revokeObjectURL(url);
    };
    img.onerror = reject;
    img.src = url;
  });
}

propForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const submitBtn = document.getElementById('propFormSubmit');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Subiendo fotos...';

  try{
    const files = Array.from(pPhotos.files).slice(0, 15);
    const photos = [];
    for(const f of files) photos.push(await compressImage(f)); // de una en una, para no agotar la memoria del teléfono
    // el servidor recibe hasta 6 MB por envío: las fotos van en tandas
    const batches = [[]];
    let size = 0;
    for(const photo of photos){
      const n = photo.full.length + photo.thumb.length;
      if(batches.at(-1).length && size + n > 4000000){ batches.push([]); size = 0; }
      batches.at(-1).push(photo);
      size += n;
    }

    const payload = {
      title: document.getElementById('pTitle').value.trim(),
      type: document.getElementById('pType').value,
      operation: document.getElementById('pOperation').value,
      status: document.getElementById('pStatus').value,
      price: document.getElementById('pPrice').value,
      location: document.getElementById('pLocation').value.trim(),
      beds: document.getElementById('pBeds').value,
      baths: document.getElementById('pBaths').value,
      area: document.getElementById('pArea').value.trim(),
      description: document.getElementById('pDesc').value.trim(),
      video: document.getElementById('pVideo').value.trim(),
      photos: batches[0]
    };
    if(payload.video && !payload.video.startsWith('https://')){ showToast('El enlace del video debe empezar con https://'); return; }

    const videoNuevo = document.getElementById('pVideoFile').files[0];
    if(videoNuevo){
      try{ payload.videoFile = await subirVideo(videoNuevo, pct => submitBtn.textContent = `Subiendo video ${pct}%…`); }
      catch(e){ showToast(e.message); return; }
    } else if(document.getElementById('pVideoQuitar').checked) payload.videoFile = '';

    const query = editingId ? `?id=${encodeURIComponent(editingId)}` : '';
    const res = await fetch(`${API_BASE}/properties${query}`, {
      method: editingId ? 'PUT' : 'POST',
      headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() },
      body: JSON.stringify(payload)
    });
    if(!res.ok) throw new Error('Error al publicar');
    const saved = await res.json().catch(() => null);
    const savedId = editingId || saved?.id;
    let missing = false;
    for(const batch of batches.slice(1)){
      const more = await fetch(`${API_BASE}/properties?id=${encodeURIComponent(savedId)}`, {
        method:'PUT',
        headers:{ 'Content-Type':'application/json', 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() },
        body: JSON.stringify({ append:true, photos:batch })
      }).catch(() => null);
      if(!more?.ok){ missing = true; break; }
    }
    if(!editingId){
      document.dispatchEvent(new CustomEvent('propiedad-publicada', { detail:{ ...payload, photos:undefined, id: savedId } }));
    }

    propForm.reset();
    pPhotosCount.textContent = 'Ninguna foto seleccionada';
    propFormOverlay.classList.remove('open');
    showToast(missing ? 'Se guardó, pero faltaron fotos. Editala y volvé a elegirlas.' : editingId ? 'Cambios guardados ✅' : '¡Propiedad publicada con éxito! 🎉');
    await loadProperties();
  }catch(err){
    showToast('No se pudo guardar. Verificá tu conexión o que el sitio esté en Netlify.');
  }finally{
    submitBtn.disabled = false;
    submitBtn.textContent = editingId ? 'Guardar cambios' : 'Publicar propiedad';
  }
});

/* sube el video en partes de 3 MB y devuelve su identificador */
async function subirVideo(file, avance){
  const PARTE = 3 * 1024 * 1024;
  if(!['video/mp4','video/webm','video/quicktime'].includes(file.type)) throw new Error('Ese formato de video no se admite. Usá MP4.');
  if(file.size > 60 * 1024 * 1024) throw new Error('El video pesa más de 60 MB. Recortalo o bajale la calidad.');
  const id = crypto.randomUUID();
  const enviar = async (query, type, body) => {
    const res = await fetch(`${API_BASE}/video?id=${id}&${query}`, { method:'POST', body,
      headers:{ 'Content-Type':type, 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() } }).catch(() => null);
    if(!res?.ok) throw new Error('No se pudo subir el video. Revisá tu conexión e intentá de nuevo.');
  };
  for(let n = 0; n * PARTE < file.size; n++){
    avance(Math.round(n * PARTE / file.size * 100));
    await enviar(`n=${n}`, 'application/octet-stream', file.slice(n * PARTE, (n + 1) * PARTE));
  }
  await enviar('fin=1', 'application/json', JSON.stringify({ type:file.type, size:file.size }));
  return id;
}

/* ==================================================================
   ADMIN: ELIMINAR PROPIEDAD
================================================================== */
async function deleteProperty(id){
  if(!confirm('¿Seguro que querés eliminar esta propiedad?')) return;
  try{
    const res = await fetch(`${API_BASE}/properties?id=${encodeURIComponent(id)}`, {
      method:'DELETE',
      headers:{ 'x-admin-password': sessionStorage.getItem('adminPass') || '', 'x-device-token': deviceToken() }
    });
    if(!res.ok) throw new Error('No autorizado');
    showToast('Propiedad eliminada');
    await loadProperties();
  }catch(err){
    showToast('No se pudo eliminar la propiedad');
  }
}

/* filter tabs */
document.querySelectorAll('.filter-tabs button').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    document.querySelectorAll('.filter-tabs button').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    renderProps(btn.dataset.filter);
  });
});

/* footer quick links to filtered categories */
document.querySelectorAll('[data-goto]').forEach(a=>{
  a.addEventListener('click', (e)=>{
    const type = a.dataset.goto;
    const btn = document.querySelector(`.filter-tabs button[data-filter="${type}"]`);
    if(btn){
      document.querySelectorAll('.filter-tabs button').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      renderProps(type);
    }
  });
});

/* favorites + modal via delegation */
propGrid.addEventListener('click', (e)=>{
  const favBtn = e.target.closest('.fav-btn');
  if(favBtn){
    const id = favBtn.dataset.id;
    if(favorites.has(id)){ favorites.delete(id); favBtn.textContent='🤍'; favBtn.classList.remove('active'); }
    else{ favorites.add(id); favBtn.textContent='❤️'; favBtn.classList.add('active'); showToast('Guardado en tus favoritos ❤️'); }
    saveFavorites();
    if(currentTypeFilter === 'favoritos') renderProps('favoritos');
    return;
  }
  const detailBtn = e.target.closest('[data-detail]');
  if(detailBtn){ e.preventDefault(); openModal(detailBtn.dataset.detail); return; }
  const calcBtn = e.target.closest('[data-calc]');
  if(calcBtn){ calcProperty(calcBtn.dataset.calc); return; }
  const editBtn = e.target.closest('[data-edit]');
  if(editBtn){ editProperty(editBtn.dataset.edit); return; }
  const chatBtn = e.target.closest('[data-chat]');
  if(chatBtn){ askInChat(chatBtn.dataset.chat); return; }
  const delBtn = e.target.closest('[data-delete]');
  if(delBtn){ deleteProperty(delBtn.dataset.delete); }
});

/* ==================================================================
   MODAL
================================================================== */
const modalOverlay = document.getElementById('modalOverlay');
const modalBox = document.getElementById('modalBox');

function openModal(id){
  const p = PROPERTIES.find(x=>String(x.id)===String(id));
  if(!p) return;
  modalBox.dataset.prop = p.id;
  const photos = p.photos || [];
  const cover = photos.length
    ? `<img id="modalPhoto" src="${esc(photos[0])}" alt="${esc(p.title)}">${photos.length > 1
        ? '<button type="button" class="photo-nav prev" data-step="-1" aria-label="Foto anterior">‹</button><button type="button" class="photo-nav next" data-step="1" aria-label="Foto siguiente">›</button><span class="photo-count" id="photoCount"></span>' : ''}`
    : propSVG(p.type);
  const opLabel = p.operation === 'renta' ? 'Renta' : 'Venta';
  const priceLabel = fmtL(p.price) + (p.operation === 'renta' ? ' /mes' : '');
  modalBox.innerHTML = `
    <button class="modal-close" id="modalClose" aria-label="Cerrar">✕</button>
    <div class="prop-media modal-photo">${cover}${statusTag(p)}</div>
    ${photos.length > 1 ? `<div class="modal-gallery">${photos.map((ph,i)=>`<button type="button" data-photo="${i}" aria-label="Ver foto ${i+1}"><img src="${esc(p.thumbs?.[i] || ph)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    <h3>${esc(p.title)}</h3>
    <div class="prop-price">${priceLabel} <span style="font-size:13px; color:var(--ink-soft); font-weight:700;">· ${opLabel}</span></div>
    <div class="prop-loc" style="margin-bottom:14px;">📍 ${esc(p.location || '')}</div>
    <p class="modal-desc">${esc(p.description || '')}</p>
    ${/^https:\/\//.test(p.video || '') ? `<a class="btn btn-gold btn-block" style="margin-bottom:14px" href="${esc(p.video)}" target="_blank" rel="noopener">🎥 Ver video o recorrido</a>` : ''}
    ${p.videoFile ? `<video controls playsinline preload="metadata" src="${API_BASE}/video?id=${esc(p.videoFile)}" style="width:100%; max-height:60vh; border-radius:12px; background:#000; margin-bottom:14px;"></video>` : ''}
    <ul class="modal-features">
      ${p.beds ? `<li>${p.beds} habitaciones</li>` : ''}
      ${p.baths ? `<li>${p.baths} baños</li>` : ''}
      ${p.area ? `<li>${esc(p.area)}</li>` : ''}
    </ul>
    <div style="display:flex; gap:12px; flex-wrap:wrap;">
      <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Hola, me interesa la propiedad: ' + p.title)}" target="_blank" rel="noopener" class="btn btn-primary">Consultar por WhatsApp</a>
      ${p.operation !== 'renta' && p.price > 0 && p.status !== 'vendida' ? '<button class="btn btn-gold" id="modalCalcBtn">🧮 Calcular cuota</button>' : ''}
      ${adminMode ? '' : '<button class="btn btn-gold" id="modalChatBtn">💬 Consultar en chat en vivo</button>'}
      <a href="${shareLink(p)}" target="_blank" rel="noopener" class="btn btn-outline-dark">📤 Compartir</a>
      ${adminMode ? `<button class="btn btn-primary" data-publicar="${esc(p.id)}">📣 Publicar en redes</button><button type="button" class="btn btn-outline-dark" data-informe="${esc(p.id)}">📊 Informe al propietario</button>` : p.status !== 'vendida' ? `<button class="btn btn-outline-dark" data-visita="${esc(p.id)}">📅 Agendar visita</button>` : ''}
      <button type="button" class="btn btn-outline-dark" data-ficha="${esc(p.id)}">📄 Ficha PDF</button>
      <button class="btn btn-outline-dark" id="modalCloseBtn">Cerrar</button>
    </div>
    ${similarHTML(p)}
  `;
  modalBox.querySelectorAll('[data-similar]').forEach(b => b.onclick = () => {
    openModal(b.dataset.similar);
    modalBox.scrollTop = 0;
    modalOverlay.scrollTop = 0;
  });
  modalOverlay.classList.add('open');
  countView(p.id);
  if(photos.length > 1) startGallery(photos);
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
  document.getElementById('modalCalcBtn')?.addEventListener('click', ()=> calcProperty(p.id));
  document.getElementById('modalChatBtn')?.addEventListener('click', ()=> askInChat(p.id));
}
function closeModal(){ modalOverlay.classList.remove('open'); }

/* hasta tres de la misma operación y tipo, de la misma zona o con precio cercano */
function similarHTML(p){
  const city = x => plano(String(x.location || '').split(',').pop().trim());
  const gap = x => p.price > 0 && x.price > 0 ? Math.abs(x.price - p.price) / p.price : 9;
  const score = x => (city(p) && city(x) === city(p) ? 2 : 0) + (gap(x) <= 0.35 ? 1 : 0);
  const list = PROPERTIES
    .filter(x => String(x.id) !== String(p.id) && x.status !== 'vendida' && x.type === p.type && x.operation === p.operation && score(x) > 0)
    .sort((a, b) => score(b) - score(a) || gap(a) - gap(b))
    .slice(0, 3);
  if(!list.length) return '';
  return `<div class="similar"><h4>Propiedades parecidas</h4>${list.map(x => `<button type="button" data-similar="${esc(x.id)}">
      ${x.photos?.length ? `<img src="${esc(x.thumbs?.[0] || x.photos[0])}" alt="" loading="lazy">` : ''}
      <span><b>${esc(x.title)}</b><small>📍 ${esc(x.location || '')}</small><em>${fmtL(x.price)}${x.operation === 'renta' ? ' /mes' : ''}</em></span></button>`).join('')}</div>`;
}

/* galería: miniaturas, flechas y deslizar con el dedo */
function startGallery(photos){
  const big = document.getElementById('modalPhoto');
  const thumbs = modalBox.querySelectorAll('[data-photo]');
  let current = 0, startX = null;
  function show(i){
    current = (i + photos.length) % photos.length;
    big.src = photos[current];
    document.getElementById('photoCount').textContent = `${current + 1} / ${photos.length}`;
    thumbs.forEach((t, n) => t.classList.toggle('active', n === current));
  }
  thumbs.forEach(t => t.addEventListener('click', ()=> show(Number(t.dataset.photo))));
  modalBox.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', ()=> show(current + Number(b.dataset.step))));
  big.addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive:true });
  big.addEventListener('touchend', e => {
    const move = e.changedTouches[0].clientX - startX;
    if(Math.abs(move) > 40) show(current + (move < 0 ? 1 : -1));
  });
  show(0);
}

/* un enlace compartido (?p=...) abre esa propiedad */
let sharedId = new URLSearchParams(location.search).get('p');
function openShared(){
  if(!sharedId) return;
  const p = PROPERTIES.find(x => String(x.id) === sharedId);
  sharedId = null;
  if(p && visible(p)) openModal(p.id);
  else showToast('Esa propiedad ya no está disponible');
}

/* abre el chat en vivo con la consulta sobre esa propiedad ya escrita */
function askInChat(id){
  const p = PROPERTIES.find(x=>String(x.id)===String(id));
  if(!p) return;
  closeModal();
  const price = fmtL(p.price) + (p.operation === 'renta' ? ' /mes' : '');
  const text = `Hola, me interesa la propiedad: ${p.title} (${p.location || 'sin ubicación'}, ${price})`;
  document.dispatchEvent(new CustomEvent('chat-about', { detail: text }));
}
modalOverlay.addEventListener('click', (e)=>{ if(e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', (e)=>{ if(e.key === 'Escape') closeModal(); });

/* ==================================================================
   SEARCH
================================================================== */
/* sin tildes ni mayúsculas, para comparar ubicaciones */
const plano = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

document.getElementById('searchBtn').addEventListener('click', ()=>{
  const loc = document.getElementById('fLocation').value;
  const type = document.getElementById('fType').value;
  const price = document.getElementById('fPrice').value;
  const operation = document.getElementById('fOperation').value;
  const beds = Number(document.getElementById('fBeds').value);

  document.querySelectorAll('.filter-tabs button').forEach(b=>b.classList.remove('active'));
  const matchBtn = document.querySelector(`.filter-tabs button[data-filter="${type||'todas'}"]`);
  if(matchBtn) matchBtn.classList.add('active');

  propGrid.innerHTML = '';
  let list = PROPERTIES.filter(p=>{
    let ok = visible(p);
    if(loc) ok = ok && plano(p.location).includes(plano(loc));
    if(type) ok = ok && p.type === type;
    if(operation) ok = ok && p.operation === operation;
    if(beds) ok = ok && Number(p.beds) >= beds;
    if(price){
      const [min, max] = price.split('-').map(Number);   // max vacío: sin tope
      ok = ok && p.price > 0 && (min ? p.price > min : true) && (max ? p.price <= max : true);
    }
    return ok;
  });
  if(list.length === 0){
    propGrid.innerHTML = `<p style="grid-column:1/-1; text-align:center; color:var(--ink-soft); padding:40px 0;">No encontramos propiedades con esos criterios. Probá ampliando tu búsqueda.</p>`;
  } else {
    list.forEach(p=>{
      const card = document.createElement('div');
      card.className = 'prop-card';
      card.innerHTML = cardHTML(p);
      propGrid.appendChild(card);
    });
  }
  ordenarTarjetas();
  document.getElementById('propiedades').scrollIntoView({behavior:'smooth'});
  showToast(`${list.length} propiedad(es) encontradas`);
});

/* las zonas salen de lo publicado, así no se ofrecen lugares sin propiedades */
function fillZones(){
  const select = document.getElementById('fLocation');
  const zones = new Map();
  PROPERTIES.filter(visible).forEach(p => {
    const full = String(p.location || '').trim();
    [full.split(',').pop().trim(), full].forEach(z => { if(z) zones.set(plano(z), z); });
  });
  if(!zones.size) return;
  const chosen = select.value;
  select.replaceChildren(new Option('Todas las zonas', ''), ...[...zones.values()].sort((a, b) => a.localeCompare(b, 'es')).map(z => new Option(z)));
  select.value = chosen;
  if(select.selectedIndex < 0) select.value = '';
}

/* los alquileres se buscan por precio mensual */
const salePrices = [...document.getElementById('fPrice').options].map(o => new Option(o.text, o.value));
document.getElementById('fOperation').addEventListener('change', e => {
  const rent = [['Cualquier precio', ''], ...[8000, 15000, 25000, 40000].map(n => [`Hasta ${fmtL(n)} al mes`, `0-${n}`]), ['Más de L. 40,000 al mes', '40000-']];
  document.getElementById('fPrice').replaceChildren(...(e.target.value === 'renta' ? rent.map(r => new Option(...r)) : salePrices));
});

document.getElementById('clearBtn').addEventListener('click', ()=>{
  ['fOperation','fLocation','fType','fBeds'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('fOperation').dispatchEvent(new Event('change'));
  document.getElementById('fPrice').value = '';
  document.querySelector('.filter-tabs button[data-filter="todas"]').click();
});

/* portada en el teléfono: se apartan los botones flotantes mientras se ven las cifras */
new IntersectionObserver(([e]) => document.body.classList.toggle('viendo-cifras', e.isIntersecting))
  .observe(document.querySelector('.hero-stats'));

/* ==================================================================
   LOAN CALCULATOR
================================================================== */
const calcValue = document.getElementById('calcValue');
const calcDown = document.getElementById('calcDown');
const calcRate = document.getElementById('calcRate');
const calcYears = document.getElementById('calcYears');

const calcValueOut = document.getElementById('calcValueOut');
const calcDownOut = document.getElementById('calcDownOut');
const calcRateOut = document.getElementById('calcRateOut');
const calcYearsOut = document.getElementById('calcYearsOut');

const calcMonthly = document.getElementById('calcMonthly');
const calcFinanced = document.getElementById('calcFinanced');
const calcDownAmount = document.getElementById('calcDownAmount');
const calcInterest = document.getElementById('calcInterest');
const calcTotal = document.getElementById('calcTotal');
const calcBarFill = document.getElementById('calcBarFill');
const calcCta = document.getElementById('calcCta');

function fmtLps(n){ return 'L. ' + Math.round(n).toLocaleString('es-HN'); }

function sliderFillPercent(input){
  const min = Number(input.min), max = Number(input.max), val = Number(input.value);
  return ((val - min) / (max - min)) * 100;
}
function paintSlider(input){ input.style.setProperty('--fill', sliderFillPercent(input) + '%'); }

function calculateLoan(){
  const propertyValue = Number(calcValue.value);
  const downPct = Number(calcDown.value);
  const annualRate = Number(calcRate.value);
  const years = Number(calcYears.value);

  const downAmount = propertyValue * (downPct / 100);
  const financed = propertyValue - downAmount;
  const monthlyRate = (annualRate / 100) / 12;
  const numPayments = years * 12;

  let monthlyPayment;
  if(monthlyRate === 0){
    monthlyPayment = financed / numPayments;
  } else {
    monthlyPayment = financed * (monthlyRate * Math.pow(1 + monthlyRate, numPayments)) / (Math.pow(1 + monthlyRate, numPayments) - 1);
  }
  if(!isFinite(monthlyPayment) || numPayments === 0) monthlyPayment = 0;

  const totalPaid = monthlyPayment * numPayments;
  const totalInterest = totalPaid - financed;

  /* update labels */
  calcValueOut.textContent = fmtLps(propertyValue);
  calcDownOut.textContent = downPct + '%';
  calcRateOut.textContent = annualRate + '%';
  calcYearsOut.textContent = years + (years === 1 ? ' año' : ' años');

  /* update result */
  calcMonthly.textContent = fmtLps(monthlyPayment);
  calcFinanced.textContent = fmtLps(financed);
  calcDownAmount.textContent = fmtLps(downAmount);
  calcInterest.textContent = fmtLps(totalInterest > 0 ? totalInterest : 0);
  calcTotal.textContent = fmtLps(totalPaid > 0 ? totalPaid : financed);

  /* capital vs interest bar */
  const capitalPct = totalPaid > 0 ? Math.max(6, Math.min(94, (financed / totalPaid) * 100)) : 50;
  calcBarFill.style.width = capitalPct + '%';

  /* whatsapp CTA carries the numbers along */
  const waMsg = `Hola, quiero precalificar un préstamo:
Valor de la propiedad: ${fmtLps(propertyValue)}
Prima: ${fmtLps(downAmount)} (${downPct}%)
Tasa: ${annualRate}%
Plazo: ${years} años
Cuota mensual estimada: ${fmtLps(monthlyPayment)}`;
  calcCta.setAttribute('data-wa', encodeURIComponent(waMsg));

  [calcValue, calcDown, calcRate, calcYears].forEach(paintSlider);
}

[calcValue, calcDown, calcRate, calcYears].forEach(input=>{
  input.addEventListener('input', calculateLoan);
});

calcCta.addEventListener('click', (e)=>{
  e.preventDefault();
  const waMsg = calcCta.getAttribute('data-wa') || '';
  window.open(`https://wa.me/${WHATSAPP_NUMBERS.ventas}?text=${waMsg}`, '_blank', 'noopener');
  contarToque('whatsapp');
});

calculateLoan();

/* lleva el precio de una publicación a la calculadora */
function calcProperty(id){
  const p = PROPERTIES.find(x=>String(x.id)===String(id));
  if(!p) return;
  modalOverlay.classList.remove('open');
  document.body.style.overflow = '';
  calcValue.step = 1;   // para no redondear el precio
  calcValue.min = Math.min(300000, p.price);
  calcValue.max = Math.max(15000000, p.price);
  calcValue.value = p.price;
  calcValue.dispatchEvent(new Event('input'));
  document.getElementById('calculadora').scrollIntoView({ behavior:'smooth' });
}
/* al mover el control a mano vuelve a avanzar de 50 en 50 mil */
['pointerdown','keydown'].forEach(type => calcValue.addEventListener(type, ()=>{ calcValue.step = 50000; }));

/* ==================================================================
   TESTIMONIALS CAROUSEL
================================================================== */
let testiIndex = 0;
const testiCard = document.getElementById('testiCard');
const testiDots = document.getElementById('testiDots');

function initials(name){ return name.split(' ').map(w=>w[0]).slice(0,2).join(''); }

function renderTesti(){
  const t = TESTIMONIALS[testiIndex];
  const n = Math.min(5, Math.max(1, Math.round(Number(t.stars)) || 5));
  const stars = '★'.repeat(n) + '☆'.repeat(5 - n);
  testiCard.innerHTML = `
    ${t.isNew ? '<div class="testi-badge-new">NUEVO</div>' : ''}
    <div class="testi-stars">${stars}</div>
    <p class="testi-quote">${esc(t.text)}</p>
    <div class="testi-person">
      <div class="testi-avatar" style="background:${esc(t.color)}">${esc(initials(t.name))}</div>
      <div style="text-align:left;">
        <b>${esc(t.name)}</b>
        <span>${esc(t.role)}</span>
      </div>
    </div>
  `;
  testiDots.innerHTML = TESTIMONIALS.map((_,i)=>`<button class="${i===testiIndex?'active':''}" data-i="${i}" aria-label="Testimonio ${i+1}"></button>`).join('');
}
document.getElementById('testiPrev').addEventListener('click', ()=>{ testiIndex = (testiIndex - 1 + TESTIMONIALS.length) % TESTIMONIALS.length; renderTesti(); });
document.getElementById('testiNext').addEventListener('click', ()=>{ testiIndex = (testiIndex + 1) % TESTIMONIALS.length; renderTesti(); });
testiDots.addEventListener('click', (e)=>{ const b=e.target.closest('button'); if(b){ testiIndex = Number(b.dataset.i); renderTesti(); } });
renderTesti();
let testiAuto = setInterval(()=>{ testiIndex = (testiIndex + 1) % TESTIMONIALS.length; renderTesti(); }, 7000);

/* ==================================================================
   TESTIMONIAL SUBMISSION FORM
================================================================== */
const testiToggle = document.getElementById('testiToggle');
const testiFormCard = document.getElementById('testiFormCard');
const testiForm = document.getElementById('testiForm');
const testiCancel = document.getElementById('testiCancel');
const testiMsg = document.getElementById('testiMsg');
const starPicker = document.getElementById('starPicker');
const starLabel = document.getElementById('starLabel');
const tText = document.getElementById('tText');
const tCount = document.getElementById('tCount');

const AVATAR_COLORS = ['var(--red)','var(--blue)','var(--gold-deep)','var(--blue-deep)','var(--red-deep)'];
const STAR_LABELS = {1:'Mala', 2:'Regular', 3:'Buena', 4:'Muy buena', 5:'Excelente'};
let selectedStars = 5;

/* abrir / cerrar formulario */
testiToggle.addEventListener('click', ()=>{
  testiFormCard.classList.toggle('open');
  testiToggle.textContent = testiFormCard.classList.contains('open') ? '✕ Cerrar formulario' : '✍️ Dejá tu testimonio';
  if(testiFormCard.classList.contains('open')){
    testiFormCard.scrollIntoView({behavior:'smooth', block:'center'});
  }
});
testiCancel.addEventListener('click', ()=>{
  testiFormCard.classList.remove('open');
  testiToggle.textContent = '✍️ Dejá tu testimonio';
  testiForm.reset();
});

/* selector de estrellas */
function paintStars(n){
  starPicker.querySelectorAll('button').forEach(b=>{
    b.classList.toggle('on', Number(b.dataset.star) <= n);
  });
  starLabel.textContent = STAR_LABELS[n];
}
starPicker.addEventListener('click', (e)=>{
  const b = e.target.closest('button[data-star]');
  if(!b) return;
  selectedStars = Number(b.dataset.star);
  paintStars(selectedStars);
});
paintStars(selectedStars);

/* contador de caracteres */
tText.addEventListener('input', ()=>{ tCount.textContent = tText.value.length; });

/* los aprobados por el equipo se suman a los de siempre */
fetch(`${API_BASE}/testimonios`).then(r => r.ok ? r.json() : []).then(list => {
  list.forEach((t, i) => TESTIMONIALS.push({ name:t.name, role:t.role, stars:t.stars, text:`“${t.text}”`, color:AVATAR_COLORS[i % AVATAR_COLORS.length] }));
  if(list.length) renderTesti();
}).catch(()=>{});

/* envío del testimonio */
testiForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const name = document.getElementById('tName').value.trim();
  const role = document.getElementById('tRole').value;
  const city = document.getElementById('tCity').value;
  const text = tText.value.trim();

  let valid = true;
  setInvalid('grpTName', name.length < 2); if(name.length < 2) valid = false;
  setInvalid('grpTText', text.length < 10); if(text.length < 10) valid = false;
  if(!valid){ showToast('Revisá los campos marcados en rojo'); return; }

  const send = testiForm.querySelector('[type="submit"]');
  send.disabled = true;
  try{
    const res = await fetch(`${API_BASE}/testimonios`, {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body: JSON.stringify({ name, text, stars:selectedStars, role:`${role} en ${city}`, web:document.getElementById('tWeb').value })
    });
    if(!res.ok) throw new Error('error');
    testiMsg.classList.add('show');
    testiForm.reset();
    selectedStars = 5; paintStars(5); tCount.textContent = '0';
    showToast('¡Gracias por tu testimonio! 🎉');
    setTimeout(()=>{
      testiMsg.classList.remove('show');
      testiFormCard.classList.remove('open');
      testiToggle.textContent = '✍️ Dejá tu testimonio';
    }, 5000);
  }catch(err){
    showToast('No se pudo enviar. Revisá tu internet e intentá de nuevo.');
  }finally{
    send.disabled = false;
  }
});

/* ==================================================================
   CONTACT FORM VALIDATION
================================================================== */
const form = document.getElementById('contactForm');
const formMsg = document.getElementById('formMsg');

function setInvalid(id, invalid){
  const grp = document.getElementById(id);
  grp.classList.toggle('invalid', invalid);
}

/* Redes sociales: pegá entre las comillas el enlace de cada página.
   El ícono solo aparece si tiene enlace. */
const REDES = {
  facebook: 'https://www.facebook.com/imobilarialas.guaras/',
  instagram: 'https://www.instagram.com/inmobiliarialasguaras',
  tiktok: 'https://www.tiktok.com/@inmobiliarialasguarashn'
};
document.querySelectorAll('[data-red]').forEach(a=>{
  const url = REDES[a.dataset.red];
  if(url){ a.href = url; a.hidden = false; }
});

/* Números de WhatsApp del negocio. Cambiar aquí si algún número cambia. */
const WHATSAPP_NUMBERS = {
  ventas: '50494308708',   // +504 9430-8708
  atencion: '50496812805'  // +504 9681-2805
};
const WHATSAPP_NUMBER = WHATSAPP_NUMBERS.ventas; // número por defecto (botón flotante, tarjetas de propiedad)

form.addEventListener('submit', (e)=>{
  e.preventDefault();
  const name = document.getElementById('cName').value.trim();
  const phone = document.getElementById('cPhone').value.trim();
  const email = document.getElementById('cEmail').value.trim();
  const interest = document.getElementById('cInterest').value;
  const line = document.getElementById('cLine').value;
  const msg = document.getElementById('cMsg').value.trim();

  let valid = true;
  setInvalid('grpName', name.length < 2); if(name.length<2) valid = false;
  const phoneOk = /^[0-9+\-\s()]{7,}$/.test(phone);
  setInvalid('grpPhone', !phoneOk); if(!phoneOk) valid = false;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  setInvalid('grpEmail', !emailOk); if(!emailOk) valid = false;
  setInvalid('grpMsg', msg.length < 5); if(msg.length<5) valid = false;

  if(!valid){ showToast('Revisá los campos marcados en rojo'); return; }

  /* Arma el mensaje con todos los datos del formulario */
  const waText =
`Hola, soy ${name}.
Interés: ${interest}
Teléfono: ${phone}
Correo: ${email}
Mensaje: ${msg}`;

  const waUrl = `https://wa.me/${line}?text=${encodeURIComponent(waText)}`;

  /* primero se guarda en la bandeja del equipo; "keepalive" lo envía aunque se cambie de app */
  fetch(`${API_BASE}/contacto`, {
    method:'POST', keepalive:true, headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ name, phone, email, interest, msg, web: document.getElementById('cWeb').value })
  }).then(res=>{
    if(!res.ok) return;
    formMsg.textContent = '✅ Recibimos tus datos. Si querés una respuesta más rápida, enviá también el mensaje de WhatsApp.';
    formMsg.classList.add('show');
    setTimeout(()=> formMsg.classList.remove('show'), 9000);
  }).catch(()=>{});

  formMsg.textContent = '✅ Te llevamos a WhatsApp para confirmar tu mensaje...';
  formMsg.classList.add('show');
  showToast('Abriendo WhatsApp...');
  /* se abre de inmediato: con una pausa, algunos navegadores bloquean la ventana */
  window.open(waUrl, '_blank', 'noopener');
  contarToque('whatsapp');
  form.reset();
});

/* ==================================================================
   HEADER SCROLL + MOBILE MENU
================================================================== */
const header = document.getElementById('siteHeader');
window.addEventListener('scroll', ()=>{
  header.classList.toggle('scrolled', window.scrollY > 10);
});
const burgerBtn = document.getElementById('burgerBtn');
const navLinks = document.getElementById('navLinks');
burgerBtn.addEventListener('click', ()=> navLinks.classList.toggle('open'));
navLinks.querySelectorAll('a').forEach(a=> a.addEventListener('click', ()=> navLinks.classList.remove('open')));

/* ==================================================================
   TOAST
================================================================== */
let toastTimer;
function showToast(text){
  const toast = document.getElementById('toast');
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> toast.classList.remove('show'), 3200);
}

/* ==================================================================
   COUNTER ANIMATION
================================================================== */
function animateCount(el, target, suffix=''){
  let start = 0;
  const duration = 1400;
  const startTime = performance.now();
  function tick(now){
    const progress = Math.min((now - startTime)/duration, 1);
    const eased = 1 - Math.pow(1-progress, 3);
    el.textContent = Math.floor(eased * target) + suffix;
    if(progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
let countersStarted = false;
function maybeStartCounters(){
  const el = document.getElementById('statProps');
  if(!el || countersStarted) return;
  const rect = el.getBoundingClientRect();
  if(rect.top < window.innerHeight){
    countersStarted = true;
    animateCount(document.getElementById('statProps'), 180, '+');
    animateCount(document.getElementById('statYears'), 10, '+');
    animateCount(document.getElementById('statClients'), 640, '+');
  }
}
window.addEventListener('scroll', maybeStartCounters);

/* ==================================================================
   SCROLL REVEAL
================================================================== */
let observer;
function observeReveal(){
  if(!observer){
    observer = new IntersectionObserver((entries)=>{
      entries.forEach(entry=>{
        if(entry.isIntersecting){ entry.target.classList.add('aos-in'); observer.unobserve(entry.target); }
      });
    }, { threshold:0.12 });
  }
  document.querySelectorAll('[data-aos]:not(.aos-in)').forEach(el=> observer.observe(el));
}

/* ==================================================================
   INIT
================================================================== */
document.getElementById('year').textContent = new Date().getFullYear();
loadProperties();
observeReveal();
maybeStartCounters();

/* al cerrar la ficha, el video deja de sonar */
new MutationObserver(() => {
  if(!modalBox.parentElement.classList.contains('open')) modalBox.querySelector('video')?.pause();
}).observe(modalBox.parentElement, { attributes:true, attributeFilter:['class'] });
