// Fichas de clientes: notas, presupuesto y cuándo volver a llamarles. Solo para el administrador.
import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v || '').trim().slice(0, max);

export default async (req) => {
  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  const store = getStore({ name: 'clientes', consistency: 'strong' });
  const id = clean(new URL(req.url).searchParams.get('id'), 60);

  if (req.method === 'GET') {
    const { blobs } = await store.list();
    return json((await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })))).filter(Boolean));
  }
  if (req.method === 'DELETE') {
    await store.delete(id);
    return json({ ok: true });
  }
  if (req.method !== 'POST' && req.method !== 'PUT') return json({ error: 'Método no permitido' }, 405);
  const b = (await req.json().catch(() => null)) || {};
  const old = req.method === 'PUT' ? await store.get(id, { type: 'json' }) : null;
  if (req.method === 'PUT' && !old) return json({ error: 'La ficha no existe' }, 404);
  const name = clean(b.name, 60);
  if (name.length < 2) return json({ error: 'Falta el nombre' }, 400);
  const item = {
    id: old?.id || crypto.randomUUID(),
    name,
    phone: clean(b.phone, 30),
    budget: Math.min(1e10, Math.max(0, Number(b.budget) || 0)),
    notes: clean(b.notes, 1500),
    nextCall: /^\d{4}-\d{2}-\d{2}$/.test(b.nextCall) ? b.nextCall : '',
    createdAt: old?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
  await store.setJSON(item.id, item);
  return json(item, old ? 200 : 201);
};

export const config = { path: '/api/clientes', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
