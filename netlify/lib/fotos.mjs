// Las fotos viven aparte de los datos de cada propiedad, para que el catálogo pese poco.
// En la propiedad queda "foto:<clave>"; las publicadas antes siguen como "data:..." hasta que se editen.
import { getStore } from '@netlify/blobs';

export const fotoStore = () => getStore({ name: 'fotos', consistency: 'strong' });
// fotos borradas o reemplazadas: quedan aquí para poder recuperarlas
export const papeleraStore = () => getStore({ name: 'papelera-fotos', consistency: 'strong' });
const DATA = /^data:image\/jpeg;base64,(.+)$/;

export function fotoUrl(p, photo, n, mini = false) {
  const value = String(photo);
  if (value.startsWith('foto:')) return `/api/properties?img=${encodeURIComponent(value.slice(5))}${mini ? '&m=1' : ''}`;
  if (value.startsWith('data:')) return `/api/properties?photo=${encodeURIComponent(p.id)}&n=${n}&v=${p.updatedAt || p.createdAt || 0}`;
  return value;
}

async function guardar(id, full, thumb) {
  const big = DATA.exec(String(full || ''));
  if (!big) return null;
  const small = DATA.exec(String(thumb || '')) || big;
  const key = `${id}/${crypto.randomUUID()}`;
  await fotoStore().set(key, new Blob([Buffer.from(big[1], 'base64')]));
  await fotoStore().set(`${key}-m`, new Blob([Buffer.from(small[1], 'base64')]));
  return `foto:${key}`;
}

export const MAX_FOTOS = 15;

export async function guardarFotos(id, photos) {
  const saved = [];
  for (const p of photos.slice(0, MAX_FOTOS)) {
    const ref = typeof p === 'string' ? await guardar(id, p) : await guardar(id, p?.full, p?.thumb);
    if (ref) saved.push(ref);
  }
  return saved;
}

export async function borrarFotos(photos = []) {
  for (const ref of photos.filter((v) => String(v).startsWith('foto:'))) {
    for (const key of [ref.slice(5), `${ref.slice(5)}-m`]) {
      const bytes = await fotoStore().get(key, { type: 'arrayBuffer' });
      if (bytes) await papeleraStore().set(key, new Blob([bytes]));
      await fotoStore().delete(key);
    }
  }
}

// trae de la papelera una foto que ya no está
export async function recuperarFoto(ref) {
  if (!String(ref).startsWith('foto:')) return;
  for (const key of [ref.slice(5), `${ref.slice(5)}-m`]) {
    if (await fotoStore().get(key, { type: 'arrayBuffer' })) continue;
    const bytes = await papeleraStore().get(key, { type: 'arrayBuffer' });
    if (bytes) await fotoStore().set(key, new Blob([bytes]));
  }
}
