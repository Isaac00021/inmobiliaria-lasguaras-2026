// Mapa del sitio para Google: la portada y una página por cada propiedad disponible.
import { getStore } from '@netlify/blobs';

const SITIO = 'https://inmobiliarialasguaras.netlify.app';

export default async () => {
  const store = getStore('properties');
  const { blobs } = await store.list();
  const props = (await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })))).filter((p) => p && p.status !== 'vendida');
  const url = (loc, at) => `<url><loc>${loc}</loc>${at ? `<lastmod>${new Date(at).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const lista = [url(`${SITIO}/`), ...props.map((p) => url(`${SITIO}/p/${encodeURIComponent(p.id)}`, p.updatedAt || p.createdAt))];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lista.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};

export const config = { path: '/sitemap.xml' };
