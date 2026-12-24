// Notificación al teléfono con la app gratuita ntfy (https://ntfy.sh).
// En Netlify: variable de entorno NTFY_TEMA = un nombre largo y difícil de adivinar.
// Quien conozca ese nombre puede leer los avisos, por eso no llevan datos del cliente.
export async function avisarTelefono(url) {
  const topic = (process.env.NTFY_TEMA || '').trim();
  if (!topic) return false;
  try {
    const res = await fetch('https://ntfy.sh/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        topic,
        title: 'Las Guaras: un cliente espera respuesta',
        message: 'Entrá al chat del sitio para contestarle.',
        priority: 4,
        click: 'lasguaras://abrir', // abre la app de Android
        actions: [{ action: 'view', label: 'Abrir en la web', url }], // para computadora o sin la app
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`ntfy ${res.status}`);
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}
