// Expedientes de venta o renta, con sus trámites, comisión y cobros. Solo para el administrador.
import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v || '').trim().slice(0, max);
const money = (v) => Math.min(1e10, Math.max(0, Number(v) || 0));
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });

export default async (req) => {
  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  const store = getStore({ name: 'expedientes', consistency: 'strong' });
  const ventas = getStore({ name: 'ventas', consistency: 'strong' });
  const id = clean(new URL(req.url).searchParams.get('id'), 60);

  if (req.method === 'GET') {
    const { blobs } = await store.list({ prefix: 'e/' });
    const items = (await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })))).filter(Boolean);
    return json({ items: items.sort((a, b) => b.createdAt - a.createdAt), meta: (await store.get('meta', { type: 'json' })) || 0 });
  }

  if (req.method === 'DELETE') {
    const old = await store.get(`e/${id}`, { type: 'json' });
    if (old?.estado === 'cerrado') await ventas.delete(old.id);
    await store.delete(`e/${id}`);
    return json({ ok: true });
  }

  if (req.method !== 'POST' && req.method !== 'PUT') return json({ error: 'Método no permitido' }, 405);
  const b = (await req.json().catch(() => null)) || {};

  if (b.meta !== undefined) {
    await store.setJSON('meta', money(b.meta));
    return json({ ok: true });
  }

  const old = req.method === 'PUT' ? await store.get(`e/${id}`, { type: 'json' }) : null;
  if (req.method === 'PUT' && !old) return json({ error: 'El expediente no existe' }, 404);
  const client = clean(b.client, 60);
  if (client.length < 2) return json({ error: 'Falta el nombre del cliente' }, 400);
  const estado = ['abierto', 'cerrado', 'cancelado'].includes(b.estado) ? b.estado : 'abierto';
  const item = {
    id: old?.id || crypto.randomUUID(),
    client,
    phone: clean(b.phone, 30),
    title: clean(b.title, 120),
    operation: b.operation === 'renta' ? 'renta' : 'venta',
    price: money(b.price),
    commission: money(b.commission),
    estado,
    closedAt: estado === 'cerrado' ? fecha(b.closedAt) || old?.closedAt || hoy() : '',
    notes: clean(b.notes, 800),
    steps: (Array.isArray(b.steps) ? b.steps : []).slice(0, 30).map((s) => ({ t: clean(s?.t, 80), ok: Boolean(s?.ok) })).filter((s) => s.t),
    payments: (Array.isArray(b.payments) ? b.payments : []).slice(0, 50).map((p) => ({ amount: money(p?.amount), date: fecha(p?.date) || hoy() })).filter((p) => p.amount > 0),
    createdAt: old?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
  await store.setJSON(`e/${item.id}`, item);
  // al cerrarlo queda anotado en "Ventas" (mismo id, así no se repite)
  if (estado === 'cerrado' && item.price > 0) {
    await ventas.setJSON(item.id, { id: item.id, title: item.title || item.client, operation: item.operation, amount: item.price, date: item.closedAt });
  } else if (old?.estado === 'cerrado') await ventas.delete(item.id);
  return json(item, old ? 200 : 201);
};

export const config = { path: '/api/expedientes', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
