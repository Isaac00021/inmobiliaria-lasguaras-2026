// Propiedades borradas: se guardan 60 días para poder restaurarlas desde el panel.
import { getStore } from '@netlify/blobs';
import { recuperarFoto } from './fotos.mjs';
import { recuperarVideo, DIAS_PAPELERA } from './videos.mjs';

const papelera = () => getStore({ name: 'papelera-propiedades', consistency: 'strong' });
const propiedades = () => getStore({ name: 'properties', consistency: 'strong' });
const leer = (s, key) => s.get(key, { type: 'json' });
const PLAZO = DIAS_PAPELERA * 86_400_000;

export const aPapelera = (prop) => papelera().setJSON(prop.id, { at: Date.now(), prop });

// lo vigente, lo más reciente primero; de paso quita lo vencido y lo que ya volvió por una copia
export async function listarPapelera(ahora = Date.now()) {
  const s = papelera(), p = propiedades();
  const { blobs } = await s.list();
  const items = await Promise.all(blobs.map(async ({ key }) => {
    const item = await leer(s, key);
    if (!item) return null;
    if (ahora - item.at >= PLAZO || (await leer(p, key))) {
      await s.delete(key);
      return null;
    }
    const { title, price, location } = item.prop;
    return { id: key, title, price, location, at: item.at, dias: Math.ceil((item.at + PLAZO - ahora) / 86_400_000) };
  }));
  return items.filter(Boolean).sort((a, b) => b.at - a.at);
}

export async function restaurar(id) {
  const s = papelera(), p = propiedades();
  const item = await leer(s, id);
  if (!item) return false;
  if (!(await leer(p, id))) {
    const { prop } = item;
    for (const ref of prop.photos || []) await recuperarFoto(ref);
    const conVideo = prop.videoFile && (await recuperarVideo(prop.videoFile));
    await p.setJSON(id, prop.videoFile && !conVideo ? { ...prop, videoFile: '' } : prop);
  }
  await s.delete(id);
  return true;
}
