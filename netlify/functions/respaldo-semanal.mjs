// Netlify la ejecuta sola una vez por semana (sábado 6:00 pm de Honduras)
import { crearRespaldo } from '../lib/respaldo.mjs';

export default async () => {
  await crearRespaldo('semanal');
};

export const config = { schedule: '@weekly' };
