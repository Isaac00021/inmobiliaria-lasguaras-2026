// Horas ya confirmadas de un día. Es pública, por eso devuelve solo las horas.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  const date = new URL(req.url).searchParams.get('fecha') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response('[]', { status: 400 });
  const { blobs } = await getStore({ name: 'chat', consistency: 'strong' }).list({ prefix: `v/${date}/` });
  return new Response(JSON.stringify(blobs.map((b) => b.key.split('/')[2])), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};

export const config = { path: '/api/horarios' };
