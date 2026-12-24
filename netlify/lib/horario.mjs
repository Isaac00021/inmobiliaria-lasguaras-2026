// Horario de los asesores: lunes a sábado, 8:00 am a 6:00 pm (Honduras, UTC-6 todo el año).
export function fueraDeHorario(now = Date.now()) {
  const local = new Date(now - 6 * 3600_000);
  const day = local.getUTCDay(); // 0 = domingo
  const hour = local.getUTCHours();
  return day === 0 || hour < 8 || hour >= 18;
}
