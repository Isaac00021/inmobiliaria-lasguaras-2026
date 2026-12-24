// Asistente con IA del chat. Usa la API de Gemini (Google) con la clave propia guardada en la
// variable de entorno MI_CLAVE_GEMINI de Netlify. La clave nunca se escribe en el código.
import { getStore } from '@netlify/blobs';
import { CIFRAS, calcularCuota, compararPlanes, gastosCierre, capacidadCompra, planAhorro, buscarPropiedades } from '../../public/finanzas.js';

const MODEL = 'gemini-3.5-flash-lite';
const DAILY_LIMIT = 200;              // respuestas de IA por día en todo el sitio
export const HANDOFF_MARK = '[[ASESOR]]';

const INSTRUCTIONS = `Sos el asistente virtual (una inteligencia artificial) de Inmobiliaria Las Guaras, en Honduras.
Respondé en español con voseo, amable y claro, en texto simple: sin asteriscos, tablas ni markdown.
Respondé corto (máximo 4 oraciones). Solo en cálculos, comparaciones o listas podés usar hasta 10 líneas cortas.

Datos del negocio:
- No tenemos oficina física: nunca des una dirección de oficina ni invités a pasar por una. Atendemos por este chat, WhatsApp y correo desde San Pedro Sula.
- Correo: info@lasguaras.com
- WhatsApp: +504 9430-8708 y +504 9681-2805
- Horario: lunes a sábado, 8:00 am a 6:00 pm

Reglas:
- Sobre propiedades usá únicamente la lista de abajo. Los precios son en lempiras. Si algo no está ahí, decí que un asesor lo confirma. No inventés datos.
- No prometás descuentos, aprobaciones de crédito, disponibilidad ni citas, y no des asesoría legal.
- Cuotas, prima, gastos de cierre, capacidad de compra y ahorro: usá SIEMPRE las herramientas. Nunca hagás cuentas vos ni inventés tasas. Copiá las cifras tal como vienen.
- Si falta un dato necesario (valor, ingreso o ahorro mensual), pedí solo ese. Para lo demás usá los valores por defecto y decí cuáles usaste (prima, tasa y plazo).
- Aclará que son estimados y que el banco o el notario confirman. Las cifras de referencia son de ${CIFRAS.actualizado}.
- Si una propiedad dice RESERVADA, avisá que está reservada. Si preguntan por una que no está en la lista, puede que ya no esté disponible.
- Los cálculos de préstamo son para compras, no para rentas. Si preguntan por una propiedad de la lista, usá su precio.
- Requisitos usuales de un préstamo (varían según el banco): identidad, constancia de trabajo o de ingresos, recibos de servicios, historial de crédito y documentos de la propiedad.
- Podés explicar términos (prima, tasa, plazo, escritura, tradición) y ayudar a comparar propiedades de la lista.
- Después de un cálculo, ofrecé en una línea el siguiente paso útil (comparar planes, gastos o un asesor). No pasés con un asesor solo porque preguntan por costos.
- Si la persona pide hablar con alguien, quiere visitar, negociar, comprar, rentar o vender, o preguntás algo que no podés responder, decí que le pasás con un asesor y terminá el mensaje con ${HANDOFF_MARK}`;

const N = (description) => ({ type: 'NUMBER', description });
const PLAN = { type: 'STRING', enum: Object.keys(CIFRAS.planes), description: 'Plan de financiamiento; banco si no dicen' };
const fn = (name, description, properties, required) => ({
  name, description, parameters: { type: 'OBJECT', properties, ...(required ? { required } : {}) },
});
const PRIMA = { prima_porcentaje: N('Prima en %'), prima_lempiras: N('Prima en lempiras, si la dan como monto') };

const TOOLS = [{ functionDeclarations: [
  fn('calcular_cuota', 'Cuota mensual, prima, intereses, ingreso sugerido y gastos de cierre de una compra',
    { valor: N('Valor de la propiedad en L.'), plan: PLAN, ...PRIMA, tasa_anual: N('Tasa anual % si la da el cliente'), anos: N('Plazo en años') }, ['valor']),
  fn('comparar_planes', 'Compara la cuota entre banco, BANHPROVI y RAP',
    { valor: N('Valor en L.'), ...PRIMA, anos: N('Plazo en años') }, ['valor']),
  fn('calcular_gastos', 'Gastos de cierre y escrituración', { valor: N('Valor en L.') }, ['valor']),
  fn('capacidad_compra', 'Hasta qué precio puede comprar según su ingreso',
    { ingreso_mensual: N('Ingreso mensual en L.'), deudas_mensuales: N('Cuotas que ya paga'), plan: PLAN, tasa_anual: N('Tasa %'), anos: N('Plazo'), prima_porcentaje: N('Prima %') }, ['ingreso_mensual']),
  fn('plan_ahorro', 'En cuántos meses junta la prima y los gastos',
    { valor: N('Valor en L.'), ahorro_mensual: N('Ahorro por mes'), ya_ahorrado: N('Lo que ya tiene'), prima_porcentaje: N('Prima %'), incluir_gastos: { type: 'BOOLEAN' } }, ['valor', 'ahorro_mensual']),
  fn('buscar_propiedades', 'Filtra las propiedades publicadas',
    { tipo: { type: 'STRING', enum: ['casa', 'terreno', 'apartamento'] }, operacion: { type: 'STRING', enum: ['venta', 'renta'] },
      ubicacion: { type: 'STRING' }, precio_maximo: N('L.'), habitaciones_minimas: N('Mínimo') }),
] }];

function runTool(name, args, properties) {
  const tools = {
    calcular_cuota: calcularCuota, comparar_planes: compararPlanes, calcular_gastos: gastosCierre,
    capacidad_compra: capacidadCompra, plan_ahorro: planAhorro,
    buscar_propiedades: (a) => buscarPropiedades(properties, a),
  };
  return Object.hasOwn(tools, name) ? tools[name](args || {}) : { error: 'Herramienta desconocida' };
}

async function loadProperties() {
  const store = getStore('properties');
  const { blobs } = await store.list();
  const all = await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' })));
  // las vendidas o rentadas no se le muestran a la IA
  return all.filter((p) => p && p.status !== 'vendida').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function propertyList(properties) {
  const lines = properties
    .slice(0, 40)
    .map((p) =>
      `- ${p.title} | ${p.type} en ${p.operation} | L. ${p.price}${p.operation === 'renta' ? ' al mes' : ''} | ` +
      `${p.status === 'reservada' ? 'RESERVADA | ' : ''}${p.location} | ${p.beds} hab, ${p.baths} baños, ${p.area} | ${String(p.description || '').slice(0, 200)}`
    );
  return lines.join('\n') || '(no hay propiedades publicadas)';
}

export const aiAvailable = () => Boolean(process.env.MI_CLAVE_GEMINI);

// history: mensajes guardados del chat, del más viejo al más nuevo.
// Devuelve el texto; null si no hay IA (sin clave o límite diario); false si Gemini falló.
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

    const properties = await loadProperties();
    const system = { parts: [{ text: `${INSTRUCTIONS}\n\nPropiedades publicadas:\n${propertyList(properties)}` }] };
    const signal = AbortSignal.timeout(25000); // tiempo total, incluidas las herramientas

    let calculated = false; // si ya hizo un cálculo, esa respuesta no pasa al asesor

    // Si Gemini pide un cálculo, lo hacemos aquí y le devolvemos el resultado
    for (let round = 0; round < 4; round++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.MI_CLAVE_GEMINI.trim() },
        body: JSON.stringify({
          systemInstruction: system,
          contents,
          tools: TOOLS,
          generationConfig: { maxOutputTokens: 2000 },
        }),
        signal,
      });
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const data = await res.json();
      const content = data.candidates?.[0]?.content;
      const parts = content?.parts || [];
      const calls = parts.filter((p) => p.functionCall);
      if (!calls.length) {
        let text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
        if (calculated) text = text.split(HANDOFF_MARK).join('').trim();
        return text || false;
      }
      if (calls.some((p) => p.functionCall.name !== 'buscar_propiedades')) calculated = true;

      // se devuelve el turno del modelo tal cual: incluye la firma (thoughtSignature) que Gemini exige
      contents.push(content);
      contents.push({
        role: 'user',
        parts: calls.map(({ functionCall: c }) => ({
          functionResponse: { name: c.name, ...(c.id ? { id: c.id } : {}), response: runTool(c.name, c.args, properties) },
        })),
      });
    }
    return false;
  } catch (err) {
    console.error(err);
    return false;
  }
}
