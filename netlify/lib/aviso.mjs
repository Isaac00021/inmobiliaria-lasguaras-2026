import { createHash } from 'node:crypto';
// Notificación al teléfono con la app gratuita ntfy (https://ntfy.sh).
// En Netlify: variable de entorno NTFY_TEMA = un nombre largo y difícil de adivinar.
// Quien conozca ese nombre puede leer los avisos, por eso no llevan datos del cliente.
const AVISOS = {
  chat: { title: 'Las Guaras: un cliente espera respuesta', message: 'Entrá al chat del sitio para contestarle.' },
  visita: { title: 'Las Guaras: piden una visita', message: 'Entrá a la agenda para confirmarla.' },
  propietario: { title: 'Las Guaras: un propietario ofrece su casa', message: 'Entrá a Propietarios para verlo.' },
  testimonio: { title: 'Las Guaras: nuevo testimonio', message: 'Entrá al Panel para revisarlo.' },
  llamar: { title: 'Las Guaras: tenés clientes por llamar', message: 'Entrá a Clientes para verlos.' },
  contacto: { title: 'Las Guaras: nuevo formulario de contacto', message: 'Entrá al chat del sitio para verlo.' },
};

// Canal de cada cliente: no se puede adivinar ni sirve para saber cuál es su conversación
export const temaCliente = (id) =>
  (temaAvisos() ? `lg-${createHash('sha256').update(`${temaAvisos()}:${id}`).digest('hex').slice(0, 40)}` : '');

export const temaAvisos = () => (process.env.NTFY_TEMA || '').trim();
// Canal aparte y silencioso: solo le dice a la app que vuelva a leer la agenda (ntfy admite 64 caracteres)
export const temaAgenda = () => (temaAvisos() ? `${temaAvisos().slice(0, 57)}-agenda` : '');

async function publicar(body) {
  try {
    const res = await fetch('https://ntfy.sh/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`ntfy ${res.status}`);
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}

export async function avisarTelefono(url, tipo = 'chat') {
  const topic = temaAvisos();
  if (!topic) return false;
  return publicar({
    topic,
    ...AVISOS[tipo],
    tags: [tipo], // la app usa esto para saber qué aviso mostrar
    priority: 4,
    click: 'lasguaras://abrir', // abre la app de Android
    actions: [{ action: 'view', label: 'Abrir en la web', url }], // para computadora o sin la app
  });
}

export async function avisarAgenda() {
  const topic = temaAgenda();
  if (!topic) return false;
  return publicar({ topic, message: 'La agenda cambió', priority: 1 });
}

// Solo dice "hay novedad": la app del cliente le pregunta a la web qué pasó
export async function avisarCliente(id) {
  const topic = temaCliente(id);
  if (!topic) return false;
  return publicar({ topic, message: 'Novedad', priority: 1 });
}
