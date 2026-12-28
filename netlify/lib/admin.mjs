// Dispositivos registrados del administrador.
// El código de acceso llega por correo: se activa al crear en Netlify RESEND_API_KEY y CORREO_ADMIN.
// Sin esas variables (ni NTFY_TEMA_ADMIN como alternativa), se entra solo con contraseña.
import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const adminStore = () => getStore({ name: 'admin', consistency: 'strong' });
export const hash = (v) => createHash('sha256').update(String(v)).digest('hex');
export const codeTopic = () => (process.env.NTFY_TEMA_ADMIN || '').trim();
export const mailConfig = () => {
  const key = (process.env.RESEND_API_KEY || '').trim();
  const to = (process.env.CORREO_ADMIN || '').trim();
  return key && to ? { key, to } : null;
};
export const codesEnabled = () => Boolean(mailConfig() || codeTopic());

export const passwordOk = (password) => {
  const real = process.env.ADMIN_PASSWORD || '';
  return real.length > 0 && password === real;
};

export async function deviceOk(req) {
  if (!codesEnabled()) return true;
  const token = req.headers.get('x-device-token');
  return Boolean(token && (await adminStore().get(`device/${hash(token)}`, { type: 'json' })));
}

// Sesiones: la página y la app guardan un token que vence y se puede anular, no la contraseña.
const DIAS = 60;
const plazo = () => Date.now() + DIAS * 86_400_000;
const claveSesion = (token) => `session/${hash(token)}`;
const huellaClave = () => hash(process.env.ADMIN_PASSWORD || '');
const esToken = (v) => /^s\.[0-9a-f]{64}$/.test(v || '');

export async function crearSesion(deviceToken) {
  const store = adminStore();
  // de paso se borran las vencidas
  const { blobs } = await store.list({ prefix: 'session/' });
  await Promise.all(blobs.map(async ({ key }) => {
    const s = await store.get(key, { type: 'json' });
    if (!s || s.exp < Date.now()) await store.delete(key);
  }));
  const token = `s.${randomBytes(32).toString('hex')}`;
  await store.setJSON(claveSesion(token), { pw: huellaClave(), device: deviceToken ? hash(deviceToken) : '', exp: plazo() });
  return token;
}

// válida si no venció, no cambió la contraseña y viene del mismo dispositivo registrado
export async function sesionOk(token, req) {
  if (!esToken(token)) return false;
  const store = adminStore();
  const s = await store.get(claveSesion(token), { type: 'json' });
  if (!s || s.exp < Date.now() || s.pw !== huellaClave()) return false;
  if (codesEnabled() && (s.device !== hash(req.headers.get('x-device-token') || '') || !(await deviceOk(req)))) return false;
  // mientras se use, se renueva (como mucho una vez al día)
  if (s.exp < plazo() - 86_400_000) await store.setJSON(claveSesion(token), { ...s, exp: plazo() });
  return true;
}

export async function cerrarSesion(token) {
  if (esToken(token)) await adminStore().delete(claveSesion(token));
}

// Límite de intentos: 10 contraseñas malas desde una misma red la bloquean 15 minutos.
// Las sesiones ya abiertas siguen funcionando.
const MAX_FALLOS = 10;
const BLOQUEO = 15 * 60_000;

export async function claveOk(value, req) {
  if (!value || esToken(value)) return false;
  const store = adminStore();
  const key = `fallos/${hash(req.headers.get('x-nf-client-connection-ip') || 'sin-ip')}`;
  const previo = await store.get(key, { type: 'json' });
  const vigente = previo && Date.now() - previo.desde < BLOQUEO ? previo : null;
  if (vigente?.n >= MAX_FALLOS) return false;
  if (passwordOk(value)) return true;
  await store.setJSON(key, { n: (vigente?.n || 0) + 1, desde: vigente?.desde || Date.now() });
  return false;
}

// sesión válida, o contraseña correcta Y dispositivo registrado
export const esAdmin = async (req) => {
  const value = req.headers.get('x-admin-password');
  return (await sesionOk(value, req)) || ((await claveOk(value, req)) && (await deviceOk(req)));
};
