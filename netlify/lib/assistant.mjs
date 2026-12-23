// Asistente con IA del chat. Usa la API de Gemini (Google) con la clave propia guardada en la
// variable de entorno MI_CLAVE_GEMINI de Netlify. La clave nunca se escribe en el código.
import { getStore } from '@netlify/blobs';

const MODEL = 'gemini-3.5-flash-lite';
const DAILY_LIMIT = 200;              // respuestas de IA por día en todo el sitio
export const HANDOFF_MARK = '[[ASESOR]]';

const INSTRUCTIONS = `Sos el asistente virtual (una inteligencia artificial) de Inmobiliaria Las Guaras, en Honduras.
Respondé en español con voseo, amable y breve (máximo 4 oraciones), en texto simple sin formato.

Datos del negocio:
- No tenemos oficina física: nunca des una dirección de oficina ni invités a pasar por una. Atendemos por este chat, WhatsApp y correo desde San Pedro Sula.
- Correo: info@lasguaras.com
- WhatsApp: +504 9430-8708 y +504 9681-2805
- Horario: lunes a sábado, 8:00 am a 6:00 pm

Reglas:
- Sobre propiedades usá únicamente la lista de abajo. Los precios son en lempiras. Si algo no está ahí, decí que un asesor lo confirma. No inventés datos.
- No prometás descuentos, aprobaciones de crédito, disponibilidad ni citas, y no des asesoría legal.
- Si la persona pide hablar con alguien, quiere visitar, negociar, comprar, rentar o vender, o preguntás algo que no podés responder, decí que le pasás con un asesor y terminá el mensaje con ${HANDOFF_MARK}`;

async function propertyList() {
  const store = getStore('properties');
  const { blobs } = await store.list();
  const all = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })));
  const lines = all
    .filter(Boolean)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 40)
    .map((p) =>
      `- ${p.title} | ${p.type} en ${p.operation} | L. ${p.price}${p.operation === 'renta' ? ' al mes' : ''} | ` +
      `${p.location} | ${p.beds} hab, ${p.baths} baños, ${p.area} | ${String(p.description || '').slice(0, 200)}`
    );
  return lines.join('\n') || '(no hay propiedades publicadas)';
}

export const aiAvailable = () => Boolean(process.env.MI_CLAVE_GEMINI);

// history: mensajes guardados del chat, del más viejo al más nuevo. Devuelve el texto o null.
export async function askAssistant(history) {
  if (!aiAvailable()) return null;
  try {
    const usage = getStore({ name: 'chat', consistency: 'strong' });
    const day = `ai/${new Date().toISOString().slice(0, 10)}`;
    const used = (await usage.get(day, { type: 'json' })) || 0;
    if (used >= DAILY_LIMIT) return null;
    await usage.setJSON(day, used + 1);

    // Gemini espera turnos alternados "user" / "model", empezando por el usuario
    const contents = [];
    for (const m of history.slice(-12)) {
      const role = m.from === 'client' ? 'user' : 'model';
      const last = contents[contents.length - 1];
      if (last && last.role === role) last.parts[0].text += '\n' + m.text;
      else if (last || role === 'user') contents.push({ role, parts: [{ text: m.text }] });
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.MI_CLAVE_GEMINI.trim() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${INSTRUCTIONS}\n\nPropiedades publicadas:\n${await propertyList()}` }] },
        contents,
        generationConfig: { maxOutputTokens: 2000 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const parts = data.candidates?.[0]?.content?.parts || [];
    return parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim() || null;
  } catch (err) {
    console.error(err);
    return null;
  }
}
