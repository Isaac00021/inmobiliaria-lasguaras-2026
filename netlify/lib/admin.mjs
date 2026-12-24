// Dispositivos registrados del administrador.
// Se activa al crear en Netlify la variable NTFY_TEMA_ADMIN (un tema de ntfy secreto, distinto al de clientes).
// Sin esa variable, todo funciona como antes (solo contraseña).
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const adminStore = () => getStore({ name: 'admin', consistency: 'strong' });
export const hash = (v) => createHash('sha256').update(String(v)).digest('hex');
export const codeTopic = () => (process.env.NTFY_TEMA_ADMIN || '').trim();

export const passwordOk = (password) => {
  const real = process.env.ADMIN_PASSWORD || '';
  return real.length > 0 && password === real;
};

export async function deviceOk(req) {
  if (!codeTopic()) return true;
  const token = req.headers.get('x-device-token');
  return Boolean(token && (await adminStore().get(`device/${hash(token)}`, { type: 'json' })));
}

// contraseña correcta Y dispositivo registrado
export const esAdmin = async (req) => passwordOk(req.headers.get('x-admin-password')) && (await deviceOk(req));
