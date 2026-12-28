/* Cuenta los toques a WhatsApp del negocio (nunca los del administrador). No guarda quién fue. */
const REDES_ORIGEN = ['facebook', 'instagram', 'tiktok', 'whatsapp'];
/* de qué red llegó: por el enlace (?de=facebook) o, si no lo trae, por la página anterior */
const origen = (() => {
  const enlace = new URLSearchParams(location.search).get('de');
  const previa = REDES_ORIGEN.find(r => { try{ return new RegExp(`(^|\\.)${r}\\.com$`).test(new URL(document.referrer).hostname); }catch(e){ return false; } });
  const nuevo = REDES_ORIGEN.includes(enlace) ? enlace : previa;
  try{
    const antes = sessionStorage.getItem('origen');
    if(!nuevo) return antes || 'otros';
    if(nuevo !== antes){
      sessionStorage.setItem('origen', nuevo);
      if(!sessionStorage.getItem('adminPass') && !window.LasGuarasApp?.leerClave())
        fetch(`/api/views?tipo=llegada&de=${nuevo}`, { method:'POST', keepalive:true }).catch(()=>{});
    }
  }catch(e){ /* sin almacenamiento */ }
  return nuevo || 'otros';
})();

function contarToque(tipo, id){
  try{ if(sessionStorage.getItem('adminPass') || window.LasGuarasApp?.leerClave()) return; }catch(e){ /* sin almacenamiento */ }
  fetch(`/api/views?tipo=${tipo}&id=${encodeURIComponent(id || 'general')}&de=${origen}`, { method:'POST', keepalive:true }).catch(()=>{});
}
document.addEventListener('click', e => {
  const link = e.target.closest?.('a[href^="https://wa.me/504"]');
  if(!link) return;
  // dentro de la ficha abierta se anota a esa propiedad
  contarToque('whatsapp', link.closest('#modalBox')?.dataset.prop || window.PROP_ID);
}, true);
