// Netlify la ejecuta sola cada día a las 8:00 am de Honduras (14:00 UTC).
import { getStore } from '@netlify/blobs';
import { avisarTelefono } from '../lib/aviso.mjs';

export default async () => {
  const store = getStore({ name: 'clientes', consistency: 'strong' });
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tegucigalpa' });
  const { blobs } = await store.list();
  const fichas = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })));
  // un solo aviso al día, sin nombres
  if (fichas.some((c) => c?.nextCall && c.nextCall <= hoy)) await avisarTelefono('https://inmobiliarialasguaras.netlify.app', 'llamar');
};

export const config = { schedule: '0 14 * * *' };
