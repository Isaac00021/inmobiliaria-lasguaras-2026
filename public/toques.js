/* Cuenta los toques a WhatsApp del negocio (nunca los del administrador). No guarda quién fue. */
function contarToque(tipo, id){
  try{ if(sessionStorage.getItem('adminPass') || window.LasGuarasApp?.leerClave()) return; }catch(e){ /* sin almacenamiento */ }
  fetch(`/api/views?tipo=${tipo}&id=${encodeURIComponent(id || 'general')}`, { method:'POST', keepalive:true }).catch(()=>{});
}
document.addEventListener('click', e => {
  const link = e.target.closest?.('a[href^="https://wa.me/504"]');
  if(!link) return;
  // dentro de la ficha abierta se anota a esa propiedad
  contarToque('whatsapp', link.closest('#modalBox')?.dataset.prop);
}, true);
