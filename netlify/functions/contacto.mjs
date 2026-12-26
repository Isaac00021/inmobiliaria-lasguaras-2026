// Formulario de contacto. Cada envío queda como una conversación en la bandeja del administrador,
// así se avisa al teléfono igual que un chat y no se pierde aunque la persona no envíe el WhatsApp.
import { getStore } from '@netlify/blobs';
import { avisarTelefono } from '../lib/aviso.mjs';

const POR_DIA = 100; // freno contra envíos automáticos

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (value, max) => String(value || '').trim().slice(0, max);

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const body = (await req.json().catch(() => null)) || {};

  // campo trampa: las personas no lo ven, los programas automáticos suelen llenarlo
  if (body.web) return json({ ok: true });

  const name = clean(body.name, 60);
  const phone = clean(body.phone, 30);
  const email = clean(body.email, 100);
  const interest = clean(body.interest, 60);
  const msg = clean(body.msg, 800);
  if (name.length < 2 || phone.length < 7 || msg.length < 5) return json({ error: 'Faltan datos' }, 400);

  const store = getStore({ name: 'chat', consistency: 'strong' });
  const day = `contacto/${new Date().toISOString().slice(0, 10)}`;
  const used = (await store.get(day, { type: 'json' })) || 0;
  if (used >= POR_DIA) return json({ error: 'Demasiados envíos hoy' }, 429);
  await store.setJSON(day, used + 1);

  const id = crypto.randomUUID();
  const at = Date.now();
  const text = `📋 Formulario de contacto\nInterés: ${interest}\nTeléfono: ${phone}\nCorreo: ${email}\n\n${msg}`;
  const message = { id: `${at}-${id.slice(0, 8)}`, from: 'client', text, at };
  await store.setJSON(`m/${id}/${message.id}`, message);
  await store.setJSON(`c/${id}`, {
    id, name, phone, email, form: true, mode: 'human', needsHuman: true,
    createdAt: at, lastAt: at, lastClientAt: at, lastFrom: 'client', lastText: `📋 ${interest}: ${msg}`.slice(0, 80),
  });

  await avisarTelefono(new URL(req.url).origin);
  return json({ ok: true }, 201);
};

export const config = {
  path: '/api/contacto',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
