import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

// Contador de visitas por propiedad. Cualquiera suma una visita; solo el administrador ve los totales.
// Es aproximado: si dos personas entran en el mismo instante, puede contarse una sola.
export default async (req) => {
  const store = getStore({ name: 'views', consistency: 'strong' });
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

  const params = new URL(req.url).searchParams;
  const tipo = params.get('tipo');
  const toques = getStore({ name: 'toques', consistency: 'strong' });

  // de qué red llegan: cuántas personas y cuántos toques a WhatsApp
  const origenes = getStore({ name: 'origenes', consistency: 'strong' });
  const de = params.get('de');
  const sumar = async (red, campo) => {
    const total = (await origenes.get(red, { type: 'json' })) || {};
    await origenes.setJSON(red, { ...total, [campo]: (total[campo] || 0) + 1 });
  };
  const REDES = ['facebook', 'instagram', 'tiktok', 'whatsapp'];
  if (req.method === 'POST' && tipo === 'llegada') {
    if (!REDES.includes(de)) return json({ error: 'No válido' }, 400);
    await sumar(de, 'llegada');
    return json({ ok: true });
  }
  if (req.method === 'GET' && params.has('origenes')) {
    if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
    const { blobs } = await origenes.list();
    return json(Object.fromEntries(await Promise.all(blobs.map(async (b) => [b.key, await origenes.get(b.key, { type: 'json' })]))));
  }

  // toques a WhatsApp y visitas pedidas, por propiedad o "general"
  if (req.method === 'POST' && tipo) {
    const id = params.get('id') || 'general';
    if (!['whatsapp', 'visita'].includes(tipo)) return json({ error: 'No válido' }, 400);
    if (id !== 'general' && !(await getStore('properties').get(id, { type: 'json' }))) return json({ error: 'No existe' }, 404);
    const total = (await toques.get(id, { type: 'json' })) || {};
    await toques.setJSON(id, { ...total, [tipo]: (total[tipo] || 0) + 1 });
    if (tipo === 'whatsapp') await sumar(REDES.includes(de) ? de : 'otros', 'whatsapp');
    return json({ ok: true });
  }
  if (req.method === 'GET' && params.has('toques')) {
    if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
    const { blobs } = await toques.list();
    return json(Object.fromEntries(await Promise.all(blobs.map(async (b) => [b.key, await toques.get(b.key, { type: 'json' })]))));
  }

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
