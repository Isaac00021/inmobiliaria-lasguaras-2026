import { getStore } from '@netlify/blobs';

// Enlace para compartir: /p/<id>. WhatsApp y Facebook leen de aquí la foto y el precio
// para armar la vista previa; a la persona la manda a la propiedad en el sitio.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export default async (req, context) => {
  const { origin } = new URL(req.url);
  const id = context.params.id;
  const p = await getStore('properties').get(id, { type: 'json' });
  if (!p) return Response.redirect(`${origin}/?p=${encodeURIComponent(id)}`, 302);

  const price = 'L. ' + Number(p.price || 0).toLocaleString('en-US') + (p.operation === 'renta' ? ' al mes' : '');
  const status = p.status === 'reservada' ? 'RESERVADA · ' : p.status === 'vendida' ? 'YA NO DISPONIBLE · ' : '';
  const title = `${status}${p.title} - ${price}`;
  const description = [p.location, p.beds && `${p.beds} hab.`, p.baths && `${p.baths} baños`, p.area].filter(Boolean).join(' · ');
  const image = p.photos?.length
    ? `${origin}/api/properties?photo=${encodeURIComponent(p.id)}&n=0&v=${p.updatedAt || p.createdAt || 0}`
    : `${origin}/logo.jpg`;
  const target = `/?p=${encodeURIComponent(p.id)}`;

  return new Response(`<!doctype html>
<html lang="es"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Inmobiliaria Las Guaras">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(`${origin}/p/${encodeURIComponent(p.id)}`)}">
<meta name="twitter:card" content="summary_large_image">
</head><body>
<p><a href="${esc(target)}">Ver ${esc(p.title)}</a></p>
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')});</script>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
};

export const config = { path: '/p/:id' };
