// Videos de las publicaciones: se guardan en partes porque cada envío tiene un límite de tamaño.
//   <id>/<n>    partes del archivo
//   <id>/meta   tipo, tamaño y tamaño de cada parte
import { getStore } from '@netlify/blobs';

export const videoStore = () => getStore({ name: 'videos', consistency: 'strong' });
export const PARTE = 3 * 1024 * 1024;
export const MAX_VIDEO = 60 * 1024 * 1024;
export const esVideoId = (v) => /^[0-9a-f-]{36}$/.test(v || '');

// Un video borrado no se elimina de una vez: se marca y queda 60 días por si se recupera la propiedad.
// La marca es <id>/borrado. Los que nunca llegaron a una propiedad se eliminan al día siguiente.
export const DIAS_PAPELERA = 60;
const DIA = 86_400_000;

export async function borrarVideo(id) {
  if (!esVideoId(id)) return;
  await videoStore().setJSON(`${id}/borrado`, { at: Date.now(), dias: DIAS_PAPELERA });
}

export const videoBorrado = async (id) => Boolean(await videoStore().get(`${id}/borrado`, { type: 'json' }));

// lo saca de la papelera; devuelve false si ya no existe
export async function recuperarVideo(id) {
  if (!esVideoId(id)) return false;
  const store = videoStore();
  if (!(await store.get(`${id}/meta`, { type: 'json' }))) return false;
  await store.delete(`${id}/borrado`);
  return true;
}

// revisión diaria: enUso son los videos que alguna propiedad muestra hoy
export async function limpiarVideos(enUso, ahora = Date.now()) {
  const store = videoStore();
  const { blobs } = await store.list();
  const videos = new Map();
  for (const { key } of blobs) {
    const [id] = key.split('/');
    if (!videos.has(id)) videos.set(id, []);
    videos.get(id).push(key);
  }
  for (const [id, keys] of videos) {
    const marca = await store.get(`${id}/borrado`, { type: 'json' });
    if (enUso.has(id)) {
      if (marca) await store.delete(`${id}/borrado`);
    } else if (!marca) {
      // recién subido o a medias: se espera un día antes de eliminarlo
      await store.setJSON(`${id}/borrado`, { at: ahora, dias: 1 });
    } else if (ahora - marca.at >= marca.dias * DIA - 3_600_000) {
      await Promise.all(keys.map((key) => store.delete(key)));
    }
  }
}
