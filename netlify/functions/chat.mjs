import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';
import { askAssistant, aiAvailable, HANDOFF_MARK } from '../lib/assistant.mjs';
import { avisarTelefono, avisarAgenda, temaAvisos, temaAgenda, avisarCliente, temaCliente } from '../lib/aviso.mjs';
import { fueraDeHorario } from '../lib/horario.mjs';

// Chat en vivo entre visitantes y administrador, guardado en Netlify Blobs.
//   c/<conversación>                 datos de la conversación (nombre, teléfono, último mensaje)
//   m/<conversación>/<fecha>-<azar>  un registro por mensaje, así dos envíos a la vez no se pisan
//   r/<conversación>                 hasta dónde leyó el administrador
//
// El visitante solo puede ver su propia conversación: su id es aleatorio y nadie más lo conoce.
// El administrador se identifica con la misma contraseña ADMIN_PASSWORD del resto del sitio.

const MAX_TEXT = 1000;
const MAX_MESSAGES = 500;
const MAX_AI_REPLIES = 20; // por conversación; después pasa a un asesor
const HANDOFF_TEXT = 'Listo, ya avisé a nuestro equipo. Un asesor te responde por aquí en horario de atención (lunes a sábado, 8:00 am a 6:00 pm).';
const FAIL_TEXT = 'Perdoná, no pude responder en este momento. Intentá de nuevo en un minuto o tocá "Hablar con un asesor".';
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const clean = (value, max) => String(value || '').trim().slice(0, max);
const NOTIFY_EVERY = 60_000; // no más de un aviso por minuto por conversación

// La IA contesta en modo 'ai', y también fuera de horario si el asesor todavía no ha respondido
const aiAnswers = (conv) =>
  conv.mode === 'ai' || Boolean(conv.needsHuman && aiAvailable() && fueraDeHorario());

export default async (req) => {
  // "strong": un mensaje recién enviado se ve de inmediato del otro lado.
  const store = getStore({ name: 'chat', consistency: 'strong' });
  const url = new URL(req.url);

  const sent = req.headers.get('x-admin-password');
  const isAdmin = sent !== null && (await esAdmin(req));
  if (sent !== null && !isAdmin) return json({ error: 'No autorizado' }, 401);

  const keysOf = async (prefix) => (await store.list({ prefix })).blobs.map((b) => b.key);

  if (req.method === 'GET') {
    // Canal de avisos de ntfy, para que la app del administrador lo escuche
    if (url.searchParams.has('canal')) {
      if (!isAdmin) return json({ error: 'No autorizado' }, 401);
      return json({ canal: temaAvisos(), agenda: temaAgenda() });
    }

    // Novedades para la app del cliente (solo quien tiene el id de su conversación)
    if (url.searchParams.has('aviso')) {
      const id = url.searchParams.get('aviso');
      const conv = ID_RE.test(id) ? await store.get(`c/${id}`, { type: 'json' }) : null;
      if (!conv) return json({ error: 'La conversación no existe' }, 404);
      return json({ canal: temaCliente(id), respuesta: conv.lastAdminAt || 0, visita: conv.visit || null, visitaAt: conv.visitaAt || 0 });
    }

    // Bandeja de entrada del administrador
    if (url.searchParams.has('list')) {
      if (!isAdmin) return json({ error: 'No autorizado' }, 401);
      const keys = await keysOf('c/');
      const all = await Promise.all(
        keys.map(async (key) => {
          const conv = await store.get(key, { type: 'json' });
          if (!conv) return null;
          const read = (await store.get(`r/${conv.id}`, { type: 'json' })) || 0;
          const clientAt = conv.lastClientAt || (conv.lastFrom === 'client' ? conv.lastAt : 0);
          return { ...conv, lastClientAt: clientAt, unread: clientAt > read };
        })
      );
      return json(all.filter(Boolean).sort((a, b) => b.lastAt - a.lastAt));
    }

    // Respaldo completo para el administrador
    if (url.searchParams.has('export')) {
      if (!isAdmin) return json({ error: 'No autorizado' }, 401);
      const get = (key) => store.get(key, { type: 'json' });
      const convs = (await Promise.all((await keysOf('c/')).map(get))).filter(Boolean);
      const data = [];
      for (const conv of convs.sort((a, b) => a.createdAt - b.createdAt)) {
        const keys = (await keysOf(`m/${conv.id}/`)).sort();
        data.push({ ...conv, messages: (await Promise.all(keys.map(get))).filter(Boolean) });
      }
      return json(data);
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
    return json({ messages: messages.filter(Boolean), mode: aiAnswers(conv) ? 'ai' : 'human' });
  }

  // Seguimiento del cliente: solo el administrador
  if (req.method === 'PATCH') {
    if (!isAdmin) return json({ error: 'No autorizado' }, 401);
    const body = (await req.json().catch(() => null)) || {};
    const id = String(body.conv || '');
    // libera la hora que tenía reservada esta conversación
    const free = async (c) => {
      if (!c.visit?.confirmada) return;
      const key = `v/${c.visit.date}/${c.visit.time}`;
      if ((await store.get(key, { type: 'json' })) === c.id) await store.delete(key);
    };

    // Borrar solo la visita: el cliente y sus mensajes se conservan
    if (body.borrarVisita === true) {
      if (!ID_RE.test(id)) return json({ error: 'Datos no válidos' }, 400);
      const conv = await store.get(`c/${id}`, { type: 'json' });
      if (!conv) return json({ error: 'La conversación no existe' }, 404);
      if (!conv.visit) return json({ ok: true });
      await free(conv);
      const { visit, ...rest } = conv;
      // si solo esperaba respuesta por la visita, deja de estar pendiente
      const onlyVisit = String(conv.lastText || '').startsWith('📅');
      await store.setJSON(`c/${id}`, { ...rest, ...(conv.estado === 'visita' ? { estado: 'contactado' } : {}), ...(onlyVisit ? { needsHuman: false } : {}), visitaAt: Date.now() });
      await avisarAgenda();
      if (conv.app) await avisarCliente(id); // para que se quite su recordatorio
      return json({ ok: true });
    }

    // "Ya le escribí": reinicia la cuenta de días sin seguimiento
    if (body.seguimiento === true) {
      if (!ID_RE.test(id)) return json({ error: 'Datos no válidos' }, 400);
      const conv = await store.get(`c/${id}`, { type: 'json' });
      if (!conv) return json({ error: 'La conversación no existe' }, 404);
      await store.setJSON(`c/${id}`, { ...conv, seguimientoAt: Date.now() });
      return json({ ok: true });
    }

    // Confirmar una visita o proponer otra hora
    if (body.visit) {
      const { date = '', time = '', confirmada } = body.visit;
      if (!ID_RE.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return json({ error: 'Datos no válidos' }, 400);
      const conv = await store.get(`c/${id}`, { type: 'json' });
      if (!conv) return json({ error: 'La conversación no existe' }, 404);
      const owner = await store.get(`v/${date}/${time}`, { type: 'json' });
      if (owner && owner !== id) return json({ error: 'Esa hora ya está ocupada' }, 409);
      await free(conv);
      if (confirmada) await store.setJSON(`v/${date}/${time}`, id);
      await store.setJSON(`c/${id}`, { ...conv, visit: { date, time, confirmada: Boolean(confirmada) }, estado: confirmada ? 'visita' : 'contactado', needsHuman: false, visitaAt: Date.now() });
      await avisarAgenda();
      if (conv.app) await avisarCliente(id);
      return json({ ok: true });
    }

    if (!ID_RE.test(id) || !['nuevo', 'contactado', 'visita', 'cerrado'].includes(body.estado)) return json({ error: 'Datos no válidos' }, 400);
    const conv = await store.get(`c/${id}`, { type: 'json' });
    if (!conv) return json({ error: 'La conversación no existe' }, 404);
    if (body.estado === 'cerrado') {
      await free(conv);
      if (conv.visit) conv.visit.confirmada = false;
    }
    await store.setJSON(`c/${id}`, { ...conv, estado: body.estado, estadoAt: Date.now() });
    if (conv.visit) {
      await avisarAgenda();
      if (conv.app) await avisarCliente(id); // para que se quite su recordatorio
    }
    return json({ ok: true });
  }

  if (req.method === 'POST') {
    const body = (await req.json().catch(() => null)) || {};
    const handoff = body.handoff === true && !isAdmin;
    const text = handoff ? 'Quiero hablar con un asesor' : clean(body.text, MAX_TEXT);
    if (!text) return json({ error: 'El mensaje está vacío' }, 400);

    let id = String(body.conv || '');
    let conv = null;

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
      if (isAdmin || handoff || name.length < 2) return json({ error: 'Falta el nombre' }, 400);
      id = crypto.randomUUID();
      conv = { id, name, phone: clean(body.phone, 30), createdAt: Date.now(), mode: aiAvailable() ? 'ai' : 'human' };
    }

    // Guarda un mensaje y actualiza el resumen de la conversación
    const add = async (from, value, changes = {}) => {
      const at = Date.now();
      const message = { id: `${at}-${crypto.randomUUID().slice(0, 8)}`, from, text: value, at };
      await store.setJSON(`m/${id}/${message.id}`, message);
      conv = {
        ...conv,
        ...changes,
        lastAt: at,
        lastText: value.slice(0, 80),
        lastFrom: from,
        ...(from === 'client' ? { lastClientAt: at } : {}),
        ...(from === 'admin' ? { lastAdminAt: at } : {}),
      };
      await store.setJSON(`c/${id}`, conv);
      return message;
    };
    if (!isAdmin && body.app === true) conv.app = true; // usa la app: se le puede avisar
    const toHuman = { mode: 'human', needsHuman: true };
    const wasWaiting = Boolean(conv.needsHuman);

    // Cuando responde el administrador, la IA deja de contestar en esta conversación
    const message = await add(
      isAdmin ? 'admin' : 'client',
      text,
      isAdmin ? { mode: 'human', needsHuman: false, notifiedAt: 0, ...(!conv.estado || conv.estado === 'nuevo' ? { estado: 'contactado' } : {}) } : handoff ? toHuman : {}
    );
    let reply = null;
    if (isAdmin && conv.app) await avisarCliente(id);

    // Aviso al teléfono cuando un cliente queda esperando a un asesor
    const avisarSiEspera = async () => {
      if (isAdmin || !conv || conv.mode === 'ai') return;
      const isNew = conv.needsHuman && !wasWaiting && !conv.notifiedAt;
      if (!isNew && Date.now() - (conv.notifiedAt || 0) <= NOTIFY_EVERY) return;
      if (!(await avisarTelefono(url.origin))) return;
      conv = { ...conv, notifiedAt: Date.now() };
      const fresh = await store.get(`c/${id}`, { type: 'json' });
      if (fresh) await store.setJSON(`c/${id}`, { ...fresh, notifiedAt: conv.notifiedAt });
    };
    await avisarSiEspera(); // primero el aviso: la IA puede tardar varios segundos

    if (handoff) {
      const extra = aiAvailable() && fueraDeHorario() ? ' Mientras tanto, puedo seguir ayudándote.' : '';
      reply = await add('ai', HANDOFF_TEXT + extra);
    } else if (!isAdmin && aiAnswers(conv)) {
      const prefix = `m/${id}/`;
      const keys = (await keysOf(prefix)).sort();
      const history = (await Promise.all(keys.slice(-12).map((k) => store.get(k, { type: 'json' })))).filter(Boolean);
      const limit = (conv.aiReplies || 0) >= MAX_AI_REPLIES;
      const answer = limit ? null : await askAssistant(history);

      // Mientras la IA pensaba, el administrador pudo haber tomado la conversación
      conv = (await store.get(`c/${id}`, { type: 'json' })) || null;
      // Ya avisado el asesor y sin más respuestas de IA disponibles: no repetir el aviso al cliente
      const silent = conv?.needsHuman && answer === null;
      if (conv && aiAnswers(conv) && !silent) {
        const failed = answer === false; // error de Gemini: la IA sigue activa
        const passes = !failed && (!answer || answer.includes(HANDOFF_MARK));
        const clear = answer ? answer.split(HANDOFF_MARK).join('').trim() : '';
        reply = await add('ai', failed ? FAIL_TEXT : clear || HANDOFF_TEXT, {
          aiReplies: (conv.aiReplies || 0) + 1,
          ...(passes ? toHuman : {}),
        });
      }
    }
    await avisarSiEspera(); // por si la IA acaba de pasarlo a un asesor
    return json({ conv: id, message, reply, mode: conv && aiAnswers(conv) ? 'ai' : 'human' }, 201);
  }

  if (req.method === 'DELETE') {
    if (!isAdmin) return json({ error: 'No autorizado' }, 401);
    const id = url.searchParams.get('conv') || '';
    if (!ID_RE.test(id)) return json({ error: 'Conversación no válida' }, 400);
    const gone = await store.get(`c/${id}`, { type: 'json' });
    if (gone?.visit?.confirmada) await store.delete(`v/${gone.visit.date}/${gone.visit.time}`);
    await store.delete(`c/${id}`);
    await store.delete(`r/${id}`);
    await Promise.all((await keysOf(`m/${id}/`)).map((k) => store.delete(k)));
    if (gone?.visit) {
      await avisarAgenda();
      if (gone.app) await avisarCliente(id);
    }
    return json({ ok: true });
  }

  return json({ error: 'Método no permitido' }, 405);
};

export const config = {
  path: '/api/chat',
  // Freno contra spam: máximo de peticiones por minuto desde una misma conexión
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
