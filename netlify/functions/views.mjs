import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

// Contador de visitas por propiedad. Cualquiera suma una visita; solo el administrador ve los totales.
// Es aproximado: si dos personas entran en el mismo instante, puede contarse una sola.
export default async (req) => {
  const store = getStore({ name: 'views', consistency: 'strong' });
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  if (req.method === 'POST') {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!id || !(await getStore('properties').get(id, { type: 'json' }))) return json({ error: 'No existe' }, 404);
    await store.setJSON(id, ((await store.get(id, { type: 'json' })) || 0) + 1);
    return json({ ok: true });
  }

  if (req.method === 'GET') {
    if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
    const { blobs } = await store.list();
    const entries = await Promise.all(blobs.map(async (b) => [b.key, await store.get(b.key, { type: 'json' })]));
    return json(Object.fromEntries(entries));
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config = {
  path: '/api/views',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
