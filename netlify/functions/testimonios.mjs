// Testimonios: cualquiera envía uno, pero solo se ve cuando el administrador lo aprueba.
import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';
import { avisarTelefono } from '../lib/aviso.mjs';

const MAX_PENDIENTES = 100;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v || '').trim().slice(0, max);

export default async (req) => {
  const store = getStore({ name: 'testimonios', consistency: 'strong' });
  const params = new URL(req.url).searchParams;
  const todos = async () => {
    const { blobs } = await store.list();
    return (await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })))).filter(Boolean);
  };

  if (req.method === 'POST') {
    const b = (await req.json().catch(() => null)) || {};
    if (b.web) return json({ ok: true }); // campo trampa
    const name = clean(b.name, 60);
    const text = clean(b.text, 280);
    if (name.length < 2 || text.length < 10) return json({ error: 'Faltan datos' }, 400);
    if ((await todos()).filter((t) => !t.aprobado).length >= MAX_PENDIENTES) return json({ error: 'No se pueden recibir más por ahora' }, 429);
    const id = crypto.randomUUID();
    const stars = Math.min(5, Math.max(1, Math.round(Number(b.stars)) || 5));
    await store.setJSON(id, { id, name, text, stars, role: clean(b.role, 80), aprobado: false, at: Date.now() });
    await avisarTelefono(new URL(req.url).origin, 'testimonio');
    return json({ ok: true }, 201);
  }

  if (req.method === 'GET') {
    if (params.has('todos')) {
      if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
      return json((await todos()).sort((a, b) => b.at - a.at));
    }
    return json((await todos()).filter((t) => t.aprobado).sort((a, b) => b.at - a.at).slice(0, 30)
      .map(({ name, text, stars, role }) => ({ name, text, stars, role })));
  }

  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  const id = clean(params.get('id'), 60);
  if (req.method === 'PATCH') {
    const item = await store.get(id, { type: 'json' });
    if (!item) return json({ error: 'No existe' }, 404);
    await store.setJSON(id, { ...item, aprobado: true });
    return json({ ok: true });
  }
  if (req.method === 'DELETE') {
    await store.delete(id);
    return json({ ok: true });
  }
  return json({ error: 'Método no permitido' }, 405);
};

export const config = { path: '/api/testimonios', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
