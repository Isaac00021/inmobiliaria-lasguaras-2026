import { getStore } from '@netlify/blobs';
import { purgarCatalogo, CACHE_CATALOGO } from '../lib/cache.mjs';
import { esAdmin } from '../lib/admin.mjs';
import { fotoStore, fotoUrl, guardarFotos, borrarFotos, MAX_FOTOS } from '../lib/fotos.mjs';
import { videoStore, esVideoId, borrarVideo, recuperarVideo } from '../lib/videos.mjs';
import { aPapelera } from '../lib/papelera.mjs';

export default async (req) => {
  // "strong": las fotos llegan en varias tandas y cada una debe ver la anterior
  const store = getStore({ name: 'properties', consistency: 'strong' });
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-password, x-device-token',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  // Cualquier visitante puede LEER la lista de propiedades (sitio público)
  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams;

    if (params.has('img')) {
      const key = params.get('img') + (params.has('m') ? '-m' : '');
      const bytes = await fotoStore().get(key, { type: 'arrayBuffer' });
      if (!bytes) return new Response('Foto no encontrada', { status: 404, headers: cors });
      return new Response(bytes, {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', ...cors },
      });
    }

    // Una sola foto como imagen, para que el navegador la cargue aparte y la guarde en caché
    if (params.has('photo')) {
      const item = await store.get(params.get('photo'), { type: 'json' });
      const data = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(item?.photos?.[Number(params.get('n')) || 0] || '');
      if (!data) return new Response('Foto no encontrada', { status: 404, headers: cors });
      return new Response(Buffer.from(data[2], 'base64'), {
        headers: {
          'Content-Type': data[1],
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          ...cors,
        },
      });
    }

    const { blobs } = await store.list();
    const properties = await Promise.all(
      blobs.map((b) => store.get(b.key, { type: 'json' }))
    );
    properties.sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
    // La lista lleva solo la dirección de cada foto; "v" cambia al editar, para no ver fotos viejas
    const light = properties.filter(Boolean).map((p) => ({
      ...p,
      photos: (p.photos || []).map((photo, n) => fotoUrl(p, photo, n)),
      thumbs: (p.photos || []).map((photo, n) => fotoUrl(p, photo, n, true)),
    }));
    return new Response(JSON.stringify(light), {
      headers: { 'Content-Type': 'application/json', ...CACHE_CATALOGO, ...cors },
    });
  }

  // Crear (POST) o editar (PUT) una propiedad: solo el administrador
  if (req.method === 'POST' || req.method === 'PUT') {
    if (!(await esAdmin(req))) {
      return new Response(JSON.stringify({ error: 'No autorizado' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }
    const body = await req.json();
    let old = null;
    if (req.method === 'PUT') {
      const editId = new URL(req.url).searchParams.get('id');
      old = editId ? await store.get(editId, { type: 'json' }) : null;
      if (!old) {
        return new Response(JSON.stringify({ error: 'La propiedad no existe' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json', ...cors },
        });
      }
    }
    const id = old?.id || (globalThis.crypto?.randomUUID?.() ?? 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2));

    // tanda extra de fotos: se agregan a las que ya tiene, sin tocar lo demás
    if (old && body.append === true) {
      const libres = MAX_FOTOS - (old.photos || []).length;
      const nuevas = libres > 0 ? await guardarFotos(id, (body.photos || []).slice(0, libres)) : [];
      const property = { ...old, photos: [...(old.photos || []), ...nuevas], updatedAt: Date.now() };
      await store.setJSON(id, property);
      await purgarCatalogo();
      return new Response(JSON.stringify(property), { headers: { 'Content-Type': 'application/json', ...cors } });
    }

    // fotos nuevas van a su almacén; si no hay, se conservan (y las antiguas se mueven ahí)
    let photos = Array.isArray(body.photos) && body.photos.length ? await guardarFotos(id, body.photos) : [];
    const replaced = photos.length > 0;
    if (!replaced) {
      photos = [];
      for (const v of old?.photos || []) {
        const moved = String(v).startsWith('data:image/jpeg') ? await guardarFotos(id, [v]) : [];
        photos.push(moved[0] || v);
      }
    }

    // video subido: si no llega el campo se conserva; vacío lo quita
    let videoFile = old?.videoFile || '';
    if (body.videoFile === '') videoFile = '';
    else if (esVideoId(body.videoFile) && (await videoStore().get(`${body.videoFile}/meta`, { type: 'json' }))) videoFile = body.videoFile;

    const property = {
      id,
      videoFile,
      title: String(body.title || '').slice(0, 120),
      description: String(body.description || '').slice(0, 1000),
      price: Number(body.price) || 0,
      type: ['casa', 'terreno', 'apartamento'].includes(body.type) ? body.type : 'casa',
      operation: body.operation === 'renta' ? 'renta' : 'venta',
      status: ['disponible', 'reservada', 'vendida'].includes(body.status) ? body.status : old?.status || 'disponible',
      location: String(body.location || '').slice(0, 120),
      beds: Number(body.beds) || 0,
      baths: Number(body.baths) || 0,
      area: String(body.area || '').slice(0, 40),
      photos,
      // solo enlaces https; si no llega el campo se conserva el que había
      video: /^https:\/\/[^\s"'<>]+$/.test(body.video ?? old?.video ?? '') ? String(body.video ?? old.video).slice(0, 300) : '',
      createdAt: old?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    // etiqueta "Bajó de precio": se recuerda el precio anterior mientras siga rebajada
    const before = old?.operation === property.operation ? (property.price < old.price ? old.price : old.prevPrice) : 0;
    if (property.price > 0 && before > property.price) property.prevPrice = before;

    await store.setJSON(id, property);
    if (videoFile) await recuperarVideo(videoFile);
    if (replaced) await borrarFotos(old?.photos);
    if (old?.videoFile && old.videoFile !== videoFile) await borrarVideo(old.videoFile);
    await purgarCatalogo();
    return new Response(JSON.stringify(property), {
      status: old ? 200 : 201,
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  // Borrar una propiedad: solo el administrador
  if (req.method === 'DELETE') {
    if (!(await esAdmin(req))) {
      return new Response(JSON.stringify({ error: 'No autorizado' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }
    const id = new URL(req.url).searchParams.get('id');
    if (!id) {
      return new Response(JSON.stringify({ error: 'Falta el id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...cors },
      });
    }
    const gone = await store.get(id, { type: 'json' });
    if (gone) await aPapelera(gone);
    await store.delete(id);
    await borrarFotos(gone?.photos);
    await borrarVideo(gone?.videoFile);
    await purgarCatalogo();
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  return new Response('Método no permitido', { status: 405, headers: cors });
};

export const config = { path: '/api/properties' };
