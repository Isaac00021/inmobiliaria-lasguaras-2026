import { getStore } from '@netlify/blobs';
import { esAdmin } from '../lib/admin.mjs';

export default async (req) => {
  const store = getStore('properties');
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
      photos: (p.photos || []).map((photo, n) =>
        String(photo).startsWith('data:')
          ? `/api/properties?photo=${encodeURIComponent(p.id)}&n=${n}&v=${p.updatedAt || p.createdAt || 0}`
          : photo),
    }));
    return new Response(JSON.stringify(light), {
      headers: { 'Content-Type': 'application/json', ...cors },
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

    const property = {
      id,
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
      // al editar, si no se suben fotos nuevas se conservan las anteriores
      photos: Array.isArray(body.photos) && body.photos.length ? body.photos.slice(0, 6) : old?.photos || [],
      createdAt: old?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    await store.setJSON(id, property);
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
    await store.delete(id);
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json', ...cors },
    });
  }

  return new Response('Método no permitido', { status: 405, headers: cors });
};

export const config = { path: '/api/properties' };
