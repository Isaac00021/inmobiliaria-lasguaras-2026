// Videos de las publicaciones: se guardan en partes porque cada envío tiene un límite de tamaño.
//   <id>/<n>    partes del archivo
//   <id>/meta   tipo, tamaño y tamaño de cada parte
import { getStore } from '@netlify/blobs';

export const videoStore = () => getStore({ name: 'videos', consistency: 'strong' });
export const PARTE = 3 * 1024 * 1024;
export const MAX_VIDEO = 60 * 1024 * 1024;
export const esVideoId = (v) => /^[0-9a-f-]{36}$/.test(v || '');

export async function borrarVideo(id) {
  if (!esVideoId(id)) return;
  const store = videoStore();
  const { blobs } = await store.list({ prefix: `${id}/` });
  await Promise.all(blobs.map((b) => store.delete(b.key)));
}
