// El catálogo se guarda 60 s en la red de Netlify y se borra al instante cuando cambia algo.
import { purgeCache } from '@netlify/functions';

export const CACHE_CATALOGO = {
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=60',
  'Netlify-Cache-Tag': 'propiedades',
  'Netlify-Vary': 'query',
};

// si falla, la copia vieja caduca sola en un minuto
export const purgarCatalogo = () => purgeCache({ tags: ['propiedades'] }).catch((err) => console.error(err));
