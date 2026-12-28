import { getStore } from '@netlify/blobs';
import { fotoUrl } from '../lib/fotos.mjs';

// Página propia de cada propiedad: /p/<id>. La leen las personas, Google, WhatsApp y Facebook.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WHATSAPP = '50494308708';

const page = (head, body, status = 200) =>
  new Response(`<!doctype html>
<html lang="es"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<link rel="icon" href="/logo-mini.jpg">
<style>
  body{margin:0;font-family:system-ui,sans-serif;background:#FFF8EC;color:#241E1B;line-height:1.6}
  header{background:#fff;border-bottom:1px solid #eee;padding:12px 16px}
  header a{display:flex;align-items:center;gap:10px;color:#0B3D66;font-weight:800;text-decoration:none}
  header img{height:44px;width:44px;object-fit:contain}
  main{max-width:860px;margin:0 auto;padding:20px 16px 48px}
  h1{color:#0B3D66;line-height:1.2;margin:16px 0 4px}
  .precio{font-size:26px;font-weight:800;color:#A81812}
  .foto{width:100%;border-radius:14px;margin-bottom:12px;display:block}
  .desc{white-space:pre-line}
  .botones{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
  .botones a{padding:13px 22px;border-radius:99px;text-decoration:none;font-weight:800;border:2px solid #0B3D66;color:#0B3D66}
  .botones a.principal{background:#E4231C;border-color:#E4231C;color:#fff}
  footer{text-align:center;font-size:13px;padding:20px;color:#5B534E}
a[href^="https://wa.me/"]::before{content:'';display:inline-block;width:1.15em;height:1.15em;margin-right:.35em;vertical-align:-.2em;background:currentColor;-webkit-mask:url(/whatsapp.svg) center/contain no-repeat;mask:url(/whatsapp.svg) center/contain no-repeat}
</style>
</head><body>
<header><a href="/"><img src="/logo-mini.jpg" alt="">Inmobiliaria Las Guaras</a></header>
<main>${body}</main>
<footer><a href="/#propiedades">Ver todas las propiedades</a> · <a href="/privacidad.html">Privacidad</a></footer>
</body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });

export default async (req, context) => {
  const { origin } = new URL(req.url);
  const id = context.params.id;
  const p = await getStore('properties').get(id, { type: 'json' });
  if (!p) {
    return page('<title>Propiedad no disponible | Las Guaras</title><meta name="robots" content="noindex">',
      '<h1>Esta propiedad ya no está disponible</h1><div class="botones"><a class="principal" href="/#propiedades">Ver otras propiedades</a></div>', 404);
  }

  const price = 'L. ' + Number(p.price || 0).toLocaleString('en-US') + (p.operation === 'renta' ? ' al mes' : '');
  const sold = p.status === 'vendida';
  const status = p.status === 'reservada' ? 'RESERVADA · ' : sold ? 'YA NO DISPONIBLE · ' : '';
  const title = `${status}${p.title} - ${price}`;
  const specs = [p.location, p.beds && `${p.beds} hab.`, p.baths && `${p.baths} baños`, p.area].filter(Boolean).join(' · ');
  const summary = [specs, String(p.description || '').replace(/\s+/g, ' ')].filter(Boolean).join('. ').slice(0, 200);
  const photos = (p.photos || []).map((photo, n) => new URL(fotoUrl(p, photo, n), origin).href);
  const image = photos[0] || `${origin}/portada.jpg`;
  const url = `${origin}/p/${encodeURIComponent(p.id)}`;
  const home = `/?p=${encodeURIComponent(p.id)}`;
  // si vino de una red, se conserva en el enlace de la vista previa (Facebook abre ese)
  const de = new URL(req.url).searchParams.get('de');
  const ogUrl = ['facebook', 'instagram', 'tiktok', 'whatsapp'].includes(de) ? `${url}?de=${de}` : url;

  // datos para buscadores
  const data = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: summary, image: photos.length ? photos : [image], url,
    ...(p.price > 0 ? { offers: { '@type': 'Offer', price: p.price, priceCurrency: 'HNL', url,
      availability: `https://schema.org/${sold ? 'SoldOut' : p.status === 'reservada' ? 'LimitedAvailability' : 'InStock'}` } } : {}),
  };

  return page(`<title>${esc(`${title} | Las Guaras`)}</title>
<meta name="description" content="${esc(summary)}">
${sold ? '<meta name="robots" content="noindex">' : ''}
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Inmobiliaria Las Guaras">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(specs)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(ogUrl)}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
`<h1>${esc(status + p.title)}</h1>
<div class="precio">${esc(price)}</div>
<p>📍 ${esc(specs)}</p>
${photos.map((src, i) => `<img class="foto" src="${esc(src)}" alt="${esc(`${p.title}, foto ${i + 1}`)}"${i ? ' loading="lazy"' : ''}>`).join('\n')}
<p class="desc">${esc(p.description)}</p>
${p.videoFile ? `<video controls playsinline preload="metadata" src="/api/video?id=${esc(p.videoFile)}" style="width:100%;max-height:60vh;background:#000"></video>` : ''}
${/^https:\/\//.test(p.video || '') ? `<div class="botones"><a href="${esc(p.video)}" target="_blank" rel="noopener">🎥 Ver video o recorrido</a></div>` : ''}
<div class="botones">
  ${sold ? '<a class="principal" href="/#propiedades">Ver otras propiedades</a>' : `<a class="principal" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hola, me interesa la propiedad: ${p.title} ${url}`)}" target="_blank" rel="noopener">Consultar por WhatsApp</a>
  <a href="${esc(home + '&visita=1')}">📅 Agendar visita</a>
  <a href="${esc(home)}">Chat en vivo y calculadora</a>`}
</div>
<script>
// cuenta la visita: una por día y navegador, nunca la del administrador
(function(){
  try{
    if(sessionStorage.getItem('adminPass') || (window.LasGuarasApp && window.LasGuarasApp.leerClave())) return;
    var id = ${JSON.stringify(String(p.id)).replace(/</g, '\\u003c')};
    var seen = JSON.parse(localStorage.getItem('guaras_vistas')) || {}, today = new Date().toDateString();
    if(seen[id] === today) return;
    seen[id] = today;
    localStorage.setItem('guaras_vistas', JSON.stringify(seen));
    fetch('/api/views?id=' + encodeURIComponent(id), { method:'POST' });
  }catch(e){}
})();
</script>
<script>window.PROP_ID = ${JSON.stringify(String(p.id)).replace(/</g, '\\u003c')};</script>
<script src="/toques.js"></script>`);
};

export const config = { path: '/p/:id' };
