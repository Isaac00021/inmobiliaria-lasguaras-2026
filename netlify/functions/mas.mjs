// Registro de ventas y rentas (solo administrador) y propietarios que ofrecen su propiedad.
import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';
import { guardarFotos, borrarFotos } from '../lib/fotos.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v || '').trim().slice(0, max);

export default async (req) => {
  const params = new URL(req.url).searchParams;
  const kind = params.get('que');
  if (!['ventas', 'propietarios'].includes(kind)) return json({ error: 'No existe' }, 404);
  const store = getStore({ name: kind, consistency: 'strong' });
  const offer = kind === 'propietarios' && req.method === 'POST';
  if (!offer && !(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);

  if (req.method === 'POST') {
    const b = (await req.json().catch(() => null)) || {};
    const id = crypto.randomUUID();
    if (offer) {
      if (b.web) return json({ ok: true }); // campo trampa
      const name = clean(b.name, 60);
      const phone = clean(b.phone, 30);
      if (name.length < 2 || phone.replace(/\D/g, '').length < 8) return json({ error: 'Faltan datos' }, 400);
      if ((await store.list()).blobs.length >= 100) return json({ error: 'No se pueden recibir más solicitudes' }, 429);
      const photos = await guardarFotos(id, (Array.isArray(b.photos) ? b.photos : []).slice(0, 4));
      await store.setJSON(id, { id, name, phone, operation: clean(b.operation, 10), location: clean(b.location, 120), price: Number(b.price) || 0, details: clean(b.details, 600), photos, at: Date.now() });
    } else {
      const amount = Number(b.amount) || 0;
      const date = clean(b.date, 10);
      if (amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Faltan datos' }, 400);
      await store.setJSON(id, { id, title: clean(b.title, 120), operation: b.operation === 'renta' ? 'renta' : 'venta', amount, date });
    }
    return json({ ok: true, id }, 201);
  }

  if (req.method === 'DELETE') {
    const id = clean(params.get('id'), 60);
    const old = await store.get(id, { type: 'json' });
    if (old?.photos) await borrarFotos(old.photos);
    await store.delete(id);
    return json({ ok: true });
  }

  const { blobs } = await store.list();
  return json((await Promise.all(blobs.map((x) => store.get(x.key, { type: 'json' })))).filter(Boolean));
};

export const config = { path: '/api/mas', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
