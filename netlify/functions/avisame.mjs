// "Avisame": personas que dejan lo que buscan para que se les escriba cuando aparezca.
import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v || '').trim().slice(0, max);

export default async (req) => {
  const store = getStore({ name: 'interesados', consistency: 'strong' });
  if (req.method === 'POST') {
    const b = (await req.json().catch(() => null)) || {};
    if (b.web) return json({ ok: true }); // campo trampa
    const name = clean(b.name, 60);
    const phone = clean(b.phone, 30);
    if (name.length < 2 || phone.replace(/\D/g, '').length < 8) return json({ error: 'Faltan datos' }, 400);
    if ((await store.list()).blobs.length >= 500) return json({ error: 'Lista llena' }, 429);
    const id = crypto.randomUUID();
    await store.setJSON(id, {
      id, name, phone, type: clean(b.type, 20), operation: clean(b.operation, 10),
      max: Math.max(0, Number(b.max) || 0), zone: clean(b.zone, 60), at: Date.now(),
    });
    return json({ ok: true }, 201);
  }
  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  if (req.method === 'DELETE') {
    await store.delete(clean(new URL(req.url).searchParams.get('id'), 60));
    return json({ ok: true });
  }
  const { blobs } = await store.list();
  const all = await Promise.all(blobs.map((x) => store.get(x.key, { type: 'json' })));
  return json(all.filter(Boolean).sort((a, b) => b.at - a.at));
};

export const config = { path: '/api/avisame', rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
