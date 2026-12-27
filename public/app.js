/* Catálogo sin internet (web y app) y deslizar para recargar (solo en la app). */
(function(){
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});

  const aviso = document.createElement('div');
  aviso.setAttribute('role', 'status');
  aviso.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:100001;background:#0B3D66;color:#fff;text-align:center;padding:9px 12px;font-size:13px;font-weight:700';
  aviso.textContent = 'Sin internet: estás viendo lo último que se guardó';
  const estado = () => navigator.onLine ? aviso.remove() : document.body.append(aviso);
  addEventListener('online', estado);
  addEventListener('offline', estado);
  estado();

  if(!window.LasGuarasApp) return;

  // accesos directos del ícono (la agenda se abre desde extras.js)
  const atajo = new URLSearchParams(location.search).get('atajo');
  if(atajo === 'chat'){
    history.replaceState(null, '', location.pathname);
    document.querySelector('.chat-toggle')?.click();
  }
  if(atajo === 'nueva'){
    // espera a que la sesión del administrador esté lista
    const abrir = () => {
      document.removeEventListener('admin-mode', alEntrar);
      history.replaceState(null, '', location.pathname);
      document.getElementById('addPropertyBtn').click();
    };
    const alEntrar = e => { if(e.detail) abrir(); };
    if(adminMode) abrir(); else document.addEventListener('admin-mode', alEntrar);
  }
  const marca = document.createElement('div');
  marca.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:100002;background:#fff;color:#0B3D66;border-radius:99px;padding:8px 16px;font-size:13px;font-weight:800;box-shadow:0 4px 14px rgba(0,0,0,.2)';
  let inicio = null, listo = false;
  const soltar = () => { inicio = null; listo = false; marca.remove(); };
  // no se activa dentro de ventanas, chat, panel ni campos: ahí el dedo sirve para otra cosa
  const ocupado = el => el.closest('input,textarea,select,.modal-overlay,.panel-admin,[class*="chat"]') || document.querySelector('.modal-overlay.open,.panel-admin:not([hidden])');
  addEventListener('touchstart', e => {
    soltar();
    if(e.touches.length === 1 && scrollY <= 0 && !ocupado(e.target)) inicio = { x:e.touches[0].clientX, y:e.touches[0].clientY };
  }, { passive:true });
  addEventListener('touchmove', e => {
    if(!inicio) return;
    const dy = e.touches[0].clientY - inicio.y, dx = Math.abs(e.touches[0].clientX - inicio.x);
    if(dy < 0 || dx > dy || scrollY > 0) return soltar();
    if(dy < 40) return;
    listo = dy > 140;
    marca.textContent = listo ? 'Soltá para recargar' : '↓ Deslizá para recargar';
    document.body.append(marca);
  }, { passive:true });
  addEventListener('touchend', () => {
    const recargar = listo;
    soltar();
    if(recargar) location.reload();
  });
  addEventListener('touchcancel', soltar);
})();
