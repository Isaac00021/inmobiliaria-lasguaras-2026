import { esAdmin } from '../lib/admin.mjs';
import { videoStore, esVideoId, videoBorrado, PARTE, MAX_VIDEO } from '../lib/videos.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const TIPOS = ['video/mp4', 'video/webm', 'video/quicktime'];

export default async (req) => {
  const params = new URL(req.url).searchParams;
  const id = params.get('id');
  if (!esVideoId(id)) return json({ error: 'No válido' }, 400);
  const store = videoStore();

  // Subir (solo el administrador): primero las partes y al final ?fin=1
  if (req.method === 'POST') {
    if (!(await esAdmin(req))) return json({ error: 'No autorizado' }, 401);
    if (await store.get(`${id}/meta`, { type: 'json' })) return json({ error: 'Ese video ya existe' }, 409);
    if (params.has('fin')) {
      const { type, size } = await req.json();
      const total = Math.ceil(size / PARTE);
      const { blobs } = await store.list({ prefix: `${id}/` });
      if (!TIPOS.includes(type) || !(size > 0 && size <= MAX_VIDEO) || blobs.filter((b) => /\/\d+$/.test(b.key)).length !== total) return json({ error: 'El video llegó incompleto' }, 400);
      await store.setJSON(`${id}/meta`, { type, size });
      return json({ ok: true });
    }
    const n = Number(params.get('n'));
    const bytes = await req.arrayBuffer();
    if (!Number.isInteger(n) || n < 0 || n >= Math.ceil(MAX_VIDEO / PARTE) || !bytes.byteLength || bytes.byteLength > PARTE) return json({ error: 'Parte no válida' }, 400);
    await store.set(`${id}/${n}`, new Blob([bytes]));
    return json({ ok: true });
  }

  // Ver: el navegador pide el video por trozos (Range) y así puede adelantarlo
  const meta = await store.get(`${id}/meta`, { type: 'json' });
  if (!meta || (await videoBorrado(id))) return new Response('Video no encontrado', { status: 404 });
  const leer = async (n) => new Uint8Array(await store.get(`${id}/${n}`, { type: 'arrayBuffer' }));
  const headers = { 'Content-Type': meta.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' };

  const rango = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!rango || (!rango[1] && !rango[2])) {
    let n = 0;
    const todo = new ReadableStream({
      async pull(c) {
        if (n * PARTE >= meta.size) return c.close();
        c.enqueue(await leer(n++));
      },
    });
    return new Response(todo, { headers });
  }
  const inicio = rango[1] ? Number(rango[1]) : Math.max(meta.size - Number(rango[2]), 0);
  if (inicio >= meta.size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${meta.size}` } });
  // como mucho hasta el final de la parte donde empieza
  const n = Math.floor(inicio / PARTE);
  const pedido = rango[1] && rango[2] ? Number(rango[2]) : meta.size - 1;
  const fin = Math.min(pedido, meta.size - 1, (n + 1) * PARTE - 1);
  const parte = await leer(n);
  return new Response(parte.slice(inicio - n * PARTE, fin - n * PARTE + 1), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${inicio}-${fin}/${meta.size}` },
  });
};

export const config = { path: '/api/video' };
