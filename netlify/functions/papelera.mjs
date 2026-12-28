// Papelera de propiedades: solo el administrador
import { esAdmin } from '../lib/admin.mjs';
import { listarPapelera, restaurar } from '../lib/papelera.mjs';
import { purgarCatalogo } from '../lib/cache.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req) => {
  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  if (req.method === 'GET') return json(await listarPapelera());
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { restaurar: id } = (await req.json().catch(() => null)) || {};
  if (!id || !(await restaurar(String(id)))) return json({ error: 'Ya no está en la papelera' }, 404);
  await purgarCatalogo();
  return json({ ok: true });
};

export const config = { path: '/api/papelera' };
