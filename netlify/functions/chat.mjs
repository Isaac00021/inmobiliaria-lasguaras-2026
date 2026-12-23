import { getStore } from '@netlify/blobs';

// Chat en vivo entre visitantes y administrador, guardado en Netlify Blobs.
//   c/<conversación>                 datos de la conversación (nombre, teléfono, último mensaje)
//   m/<conversación>/<fecha>-<azar>  un registro por mensaje, así dos envíos a la vez no se pisan
//   r/<conversación>                 hasta dónde leyó el administrador
//
// El visitante solo puede ver su propia conversación: su id es aleatorio y nadie más lo conoce.
// El administrador se identifica con la misma contraseña ADMIN_PASSWORD del resto del sitio.

const MAX_TEXT = 1000;
const MAX_MESSAGES = 500;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const clean = (value, max) => String(value || '').trim().slice(0, max);

export default async (req) => {
  // "strong": un mensaje recién enviado se ve de inmediato del otro lado.
  const store = getStore({ name: 'chat', consistency: 'strong' });
  const url = new URL(req.url);

  const sent = req.headers.get('x-admin-password');
  const real = process.env.ADMIN_PASSWORD || '';
  const isAdmin = real.length > 0 && sent === real;
  if (sent !== null && !isAdmin) return json({ error: 'No autorizado' }, 401);

  const keysOf = async (prefix) => (await store.list({ prefix })).blobs.map((b) => b.key);

  if (req.method === 'GET') {
    // Bandeja de entrada del administrador
    if (url.searchParams.has('list')) {
      if (!isAdmin) return json({ error: 'No autorizado' }, 401);
      const keys = await keysOf('c/');
      const all = await Promise.all(
        keys.map(async (key) => {
          const conv = await store.get(key, { type: 'json' });
          if (!conv) return null;
          const read = (await store.get(`r/${conv.id}`, { type: 'json' })) || 0;
          return { ...conv, unread: conv.lastFrom === 'client' && conv.lastAt > read };
        })
      );
      return json(all.filter(Boolean).sort((a, b) => b.lastAt - a.lastAt));
    }

    // Mensajes de una conversación (solo los posteriores a "since")
    const id = url.searchParams.get('conv') || '';
    if (!ID_RE.test(id)) return json({ error: 'Conversación no válida' }, 400);
    const conv = await store.get(`c/${id}`, { type: 'json' });
    if (!conv) return json({ error: 'La conversación no existe' }, 404);

    const since = Number(url.searchParams.get('since')) || 0;
    const prefix = `m/${id}/`;
    const keys = (await keysOf(prefix))
      .filter((k) => parseInt(k.slice(prefix.length), 10) >= since)
      .sort();
    const messages = await Promise.all(keys.map((k) => store.get(k, { type: 'json' })));

    if (isAdmin) {
      const read = (await store.get(`r/${id}`, { type: 'json' })) || 0;
      if (conv.lastAt > read) await store.setJSON(`r/${id}`, conv.lastAt);
    }
    return json({ messages: messages.filter(Boolean) });
  }

  if (req.method === 'POST') {
    const body = (await req.json().catch(() => null)) || {};
    const text = clean(body.text, MAX_TEXT);
    if (!text) return json({ error: 'El mensaje está vacío' }, 400);

    let id = String(body.conv || '');
    let conv = null;
    const now = Date.now();

    if (id) {
      if (!ID_RE.test(id)) return json({ error: 'Conversación no válida' }, 400);
      conv = await store.get(`c/${id}`, { type: 'json' });
      if (!conv) return json({ error: 'La conversación no existe' }, 404);
      if ((await keysOf(`m/${id}/`)).length >= MAX_MESSAGES) {
        return json({ error: 'Esta conversación llegó al límite de mensajes' }, 429);
      }
    } else {
      // Solo un visitante abre conversaciones nuevas
      const name = clean(body.name, 60);
      if (isAdmin || name.length < 2) return json({ error: 'Falta el nombre' }, 400);
      id = crypto.randomUUID();
      conv = { id, name, phone: clean(body.phone, 30), createdAt: now };
    }

    const message = {
      id: `${now}-${crypto.randomUUID().slice(0, 8)}`,
      from: isAdmin ? 'admin' : 'client',
      text,
      at: now,
    };
    await store.setJSON(`m/${id}/${message.id}`, message);
    await store.setJSON(`c/${id}`, {
      ...conv,
      lastAt: now,
      lastText: text.slice(0, 80),
      lastFrom: message.from,
    });
    return json({ conv: id, message }, 201);
  }

  if (req.method === 'DELETE') {
    if (!isAdmin) return json({ error: 'No autorizado' }, 401);
    const id = url.searchParams.get('conv') || '';
    if (!ID_RE.test(id)) return json({ error: 'Conversación no válida' }, 400);
    await store.delete(`c/${id}`);
    await store.delete(`r/${id}`);
    await Promise.all((await keysOf(`m/${id}/`)).map((k) => store.delete(k)));
    return json({ ok: true });
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config = {
  path: '/api/chat',
  // Freno contra spam: máximo de peticiones por minuto desde una misma conexión
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
