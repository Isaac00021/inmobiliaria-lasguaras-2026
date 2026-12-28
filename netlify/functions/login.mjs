// Inicio de sesión del administrador y registro de dispositivos.
// La contraseña vive en la variable de entorno ADMIN_PASSWORD de Netlify, nunca en el código.
import { randomBytes, randomInt } from 'node:crypto';
import { adminStore, hash, codeTopic, mailConfig, codesEnabled, deviceOk, esAdmin, crearSesion, sesionOk, cerrarSesion, claveOk } from '../lib/admin.mjs';

const CODE_MINUTES = 10;
const MAX_TRIES = 5;       // intentos por código
const CODES_PER_DAY = 10;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-password, x-device-token',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
  });

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
  }).catch((err) => console.error(err));
  if (res && !res.ok) console.error(`${url} ${res.status}`, await res.text().catch(() => ''));
  return Boolean(res?.ok);
}

async function sendByMail(text) {
  const mail = mailConfig();
  if (!mail) return false;
  return post('https://api.resend.com/emails', { authorization: `Bearer ${mail.key}` }, {
    from: 'Las Guaras <onboarding@resend.dev>',
    to: [mail.to],
    subject: 'Las Guaras: código de acceso',
    text,
  });
}

// alternativa opcional, solo si existe NTFY_TEMA_ADMIN
async function sendByNtfy(text) {
  if (!codeTopic()) return false;
  return post('https://ntfy.sh/', {}, { topic: codeTopic(), title: 'Las Guaras: código de acceso', message: text, priority: 5 });
}

async function sendCode(store) {
  const pending = await store.get('code', { type: 'json' });
  if (pending && Date.now() - pending.sentAt < 60_000) return null; // ya se envió hace poco

  const day = `codes/${new Date().toISOString().slice(0, 10)}`;
  const used = (await store.get(day, { type: 'json' })) || 0;
  if (used >= CODES_PER_DAY) return 'Demasiados códigos hoy. Probá mañana.';

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const text = `${code} (vence en ${CODE_MINUTES} minutos). Si no fuiste vos, cambiá la contraseña.`;
  const sent = (await sendByMail(text)) || (await sendByNtfy(text));
  if (!sent) return 'No se pudo enviar el código. Intentá de nuevo.';

  await store.setJSON(day, used + 1);
  await store.setJSON('code', { hash: hash(code), sentAt: Date.now(), tries: 0 });
  return null;
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const store = adminStore();

  // Cerrar sesión: el token deja de servir
  if (req.method === 'DELETE' && new URL(req.url).searchParams.has('sesion')) {
    await cerrarSesion(req.headers.get('x-admin-password'));
    return json({ ok: true });
  }

  // Lista y borrado de dispositivos: solo un administrador ya registrado
  if (req.method === 'GET' || req.method === 'DELETE') {
    if (!codesEnabled() || !(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
    if (req.method === 'DELETE') {
      const id = new URL(req.url).searchParams.get('id') || '';
      if (!/^[0-9a-f]{64}$/.test(id)) return json({ error: 'Dispositivo no válido' }, 400);
      await store.delete(`device/${id}`);
      return json({ ok: true });
    }
    const current = hash(req.headers.get('x-device-token'));
    const { blobs } = await store.list({ prefix: 'device/' });
    const devices = await Promise.all(
      blobs.map(async ({ key }) => {
        const id = key.slice('device/'.length);
        return { id, current: id === current, ...(await store.get(key, { type: 'json' })) };
      })
    );
    return json(devices);
  }

  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const { password, code, sendCode: wantsCode, name } = (await req.json().catch(() => null)) || {};
  if (await sesionOk(password, req)) return json({ ok: true });
  if (!(await claveOk(password, req))) return json({ ok: false }, 401);
  if (await deviceOk(req)) return json({ ok: true, session: await crearSesion(req.headers.get('x-device-token')) });

  if (code) {
    const pending = await store.get('code', { type: 'json' });
    if (!pending || Date.now() - pending.sentAt > CODE_MINUTES * 60_000 || pending.tries >= MAX_TRIES) {
      return json({ ok: false, needsCode: true, error: 'El código venció. Tocá "Entrar" sin código para pedir otro.' }, 401);
    }
    if (hash(String(code).trim()) !== pending.hash) {
      await store.setJSON('code', { ...pending, tries: pending.tries + 1 });
      return json({ ok: false, needsCode: true, error: 'Código incorrecto' }, 401);
    }
    const token = randomBytes(32).toString('hex');
    await store.setJSON(`device/${hash(token)}`, { name: String(name || 'Dispositivo').slice(0, 60), createdAt: Date.now() });
    await store.delete('code');
    return json({ ok: true, device: token, session: await crearSesion(token) });
  }

  const error = wantsCode ? await sendCode(store) : null;
  return json({ ok: false, needsCode: true, ...(error ? { error } : {}) }, 401);
};

export const config = {
  path: '/api/login',
  // Máximo 10 intentos por minuto, para que no puedan adivinar la contraseña a la fuerza
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
