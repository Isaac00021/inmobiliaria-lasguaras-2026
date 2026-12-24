// Dispositivos registrados del administrador.
// El código de acceso llega por correo: se activa al crear en Netlify RESEND_API_KEY y CORREO_ADMIN.
// Sin esas variables (ni NTFY_TEMA_ADMIN como alternativa), se entra solo con contraseña.
import { createHash } from 'node:crypto';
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

// contraseña correcta Y dispositivo registrado
export const esAdmin = async (req) => passwordOk(req.headers.get('x-admin-password')) && (await deviceOk(req));
