// Copias de propiedades y conversaciones, guardadas en Netlify Blobs.
//   copia/<tipo>/<fecha>   los datos
//   info/<tipo>/<fecha>    cuántas propiedades y conversaciones tiene
// Las fotos no se copian cada semana: se apartan en "papelera-fotos" cuando se borran (ver fotos.mjs).
import { getStore } from '@netlify/blobs';
import { fotoStore, papeleraStore } from './fotos.mjs';

const GUARDAR = { semanal: 8, manual: 3 }; // cuántas se conservan de cada tipo

const store = () => getStore({ name: 'respaldos', consistency: 'strong' });
const propiedades = () => getStore({ name: 'properties', consistency: 'strong' });
const chat = () => getStore({ name: 'chat', consistency: 'strong' });
const claves = async (s, prefix = '') => (await s.list({ prefix })).blobs.map((b) => b.key);
const leer = (s, key) => s.get(key, { type: 'json' });

export async function crearRespaldo(tipo) {
  const p = propiedades(), c = chat(), r = store();
  const props = (await Promise.all((await claves(p)).map((k) => leer(p, k)))).filter(Boolean);
  const convs = [];
  for (const key of await claves(c, 'c/')) {
    const conv = await leer(c, key);
    if (!conv) continue;
    const mensajes = (await Promise.all((await claves(c, `m/${conv.id}/`)).map((k) => leer(c, k)))).filter(Boolean);
    convs.push({ conv, leido: await leer(c, `r/${conv.id}`), mensajes });
  }
  const at = Date.now();
  const id = `${tipo}/${new Date(at).toISOString()}`;
  await r.setJSON(`copia/${id}`, { at, propiedades: props, conversaciones: convs });
  await r.setJSON(`info/${id}`, { id, at, propiedades: props.length, conversaciones: convs.length });
  const viejas = (await claves(r, `info/${tipo}/`)).sort().slice(0, -GUARDAR[tipo]);
  for (const key of viejas) {
    await r.delete(key.replace('info/', 'copia/'));
    await r.delete(key);
  }
}

export async function listarRespaldos() {
  const r = store();
  const info = await Promise.all((await claves(r, 'info/')).map((k) => leer(r, k)));
  return info.filter(Boolean).sort((a, b) => b.at - a.at);
}

export const leerRespaldo = (id) => leer(store(), `copia/${id}`);

async function recuperarFoto(ref) {
  if (!String(ref).startsWith('foto:')) return;
  for (const key of [ref.slice(5), `${ref.slice(5)}-m`]) {
    if (await fotoStore().get(key, { type: 'arrayBuffer' })) continue;
    const bytes = await papeleraStore().get(key, { type: 'arrayBuffer' });
    if (bytes) await fotoStore().set(key, new Blob([bytes]));
  }
}

// Solo vuelve a crear lo que falta: nunca pisa algo que existe hoy
export async function recuperar(copia) {
  const p = propiedades(), c = chat();
  let nProps = 0, nConvs = 0;
  for (const prop of copia.propiedades) {
    if (await leer(p, prop.id)) continue;
    for (const ref of prop.photos || []) await recuperarFoto(ref);
    await p.setJSON(prop.id, prop);
    nProps++;
  }
  for (const { conv, leido, mensajes } of copia.conversaciones) {
    if (await leer(c, `c/${conv.id}`)) continue;
    for (const m of mensajes) await c.setJSON(`m/${conv.id}/${m.id}`, m);
    if (leido) await c.setJSON(`r/${conv.id}`, leido);
    let restaurada = conv;
    if (conv.visit?.confirmada) {
      const hora = `v/${conv.visit.date}/${conv.visit.time}`;
      // si otra persona ya tomó esa hora, vuelve sin confirmar
      if (await leer(c, hora)) restaurada = { ...conv, visit: { ...conv.visit, confirmada: false } };
      else await c.setJSON(hora, conv.id);
    }
    await c.setJSON(`c/${conv.id}`, restaurada);
    nConvs++;
  }
  return { propiedades: nProps, conversaciones: nConvs };
}
