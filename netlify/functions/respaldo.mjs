// Copias de seguridad: solo el administrador
import { esAdmin } from '../lib/admin.mjs';
import { crearRespaldo, listarRespaldos, leerRespaldo, recuperar } from '../lib/respaldo.mjs';
import { purgarCatalogo } from '../lib/cache.mjs';

const ID = /^(semanal|manual)\/[0-9T:.-]+Z$/;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req) => {
  if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('id');
    if (!id) return json(await listarRespaldos());
    const copia = ID.test(id) ? await leerRespaldo(id) : null;
    if (!copia) return json({ error: 'Esa copia no existe' }, 404);
    // las fotos antiguas incrustadas pesan demasiado para descargarlas
    copia.propiedades = copia.propiedades.map((p) => ({ ...p, photos: (p.photos || []).filter((v) => !String(v).startsWith('data:')) }));
    return json(copia);
  }
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { recuperar: id } = (await req.json().catch(() => null)) || {};
  if (!id) {
    await crearRespaldo('manual');
    return json({ ok: true }, 201);
  }
  const copia = ID.test(id) ? await leerRespaldo(id) : null;
  if (!copia) return json({ error: 'Esa copia no existe' }, 404);
  const resultado = await recuperar(copia);
  await purgarCatalogo();
  return json(resultado);
};

export const config = { path: '/api/respaldo' };
