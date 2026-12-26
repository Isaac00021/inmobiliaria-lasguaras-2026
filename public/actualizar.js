/* Dentro de la app de Android: avisa cuando hay un APK más nuevo (ver version.json) */
(async () => {
  if(!window.LasGuarasApp || !/; wv\)/.test(navigator.userAgent)) return;
  try{ if(sessionStorage.getItem('luego')) return; }catch(e){ /* sin almacenamiento */ }
  const latest = await fetch('/version.json', { cache:'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
  // las versiones anteriores a la 2.3 no saben decir cuál son: cuentan como viejas
  const installed = window.LasGuarasApp.versionApp?.() || 0;
  if(!latest || !(latest.code > installed)) return;
  const box = document.createElement('div');
  box.className = 'aviso-version';
  box.setAttribute('role', 'alert');
  // "http" a propósito: así el enlace sale al navegador, que sí puede descargar el APK
  box.innerHTML = `<p><b>Hay una versión nueva de la app</b><span>Tocá Actualizar, abrí el archivo descargado e instalalo.</span></p>
    <a class="btn btn-primary btn-sm" href="http://${location.host}/LasGuaras.apk?v=${Number(latest.code)}">Actualizar</a>
    <button type="button" class="btn btn-outline-dark btn-sm">Más tarde</button>`;
  box.querySelector('button').onclick = () => {
    try{ sessionStorage.setItem('luego', '1'); }catch(e){ /* sin almacenamiento */ }
    box.remove();
  };
  // desde la 2.4 la app descarga e instala sola, sin abrir el navegador
  if(window.LasGuarasApp.instalarActualizacion){
    box.querySelector('span').textContent = 'Tocá Actualizar y confirmá la instalación.';
    box.querySelector('a').onclick = e => { e.preventDefault(); window.LasGuarasApp.instalarActualizacion(); };
  }
  document.body.append(box);
})();
