// Netlify la ejecuta sola cada día a las 3:00 am de Honduras (09:00 UTC).
import { getStore } from '@netlify/blobs';
import { limpiarVideos } from '../lib/videos.mjs';
import { listarPapelera } from '../lib/papelera.mjs';

export default async () => {
  await listarPapelera(); // quita las propiedades con más de 60 días
  const store = getStore({ name: 'properties', consistency: 'strong' });
  const { blobs } = await store.list();
  // si una propiedad no se puede leer, falla todo y no se borra nada
  const props = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })));
  await limpiarVideos(new Set(props.map((p) => p?.videoFile).filter(Boolean)));
};

export const config = { schedule: '0 9 * * *' };
