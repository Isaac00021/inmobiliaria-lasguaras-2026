// Cálculos y cifras que usan el chat con IA y la calculadora de la página. La IA NO hace las cuentas.
// Este archivo es público (lo descarga el navegador): no pongás claves ni datos privados aquí.
//
// >>> REVISÁ ESTAS CIFRAS CON TU BANCO Y TU NOTARIO <<<
// Son referencias publicadas en 2026 y cambian. Para actualizarlas, editá solo este bloque.
export const CIFRAS = {
  actualizado: 'diciembre 2026',
  planes: {
    banco:            { nombre: 'Banco privado',           tasa: 12,  plazo: 20, primaMinima: 10 },
    banhprovi_social: { nombre: 'BANHPROVI vivienda social', tasa: 4, plazo: 30, primaMinima: 10, maximo: 1_300_000 },
    banhprovi_media:  { nombre: 'BANHPROVI clase media',   tasa: 7,   plazo: 30, primaMinima: 10, maximo: 4_000_000 },
    rap:              { nombre: 'RAP (afiliados)',         tasa: 10.5, plazo: 30, primaMinima: 10, maximo: 5_000_000 },
  },
  impuestoTradicion: 1.5,        // % del valor
  notario: [1, 3],               // % del valor (mínimo, máximo)
  registroBase: 200,             // L.
  registroPorMillar: 1.5,        // L. por cada L. 1,000 o fracción
  cuotaMaximaIngreso: 35,        // % del ingreso mensual
};

const L = (n) => 'L. ' + Math.round(n).toLocaleString('en-US');
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const entre = (v, min, max) => Math.min(max, Math.max(min, v));
const PLANES = CIFRAS.planes;

function cuotaMensual(monto, tasa, anos) {
  const n = anos * 12;
  const r = tasa / 100 / 12;
  return r === 0 ? monto / n : (monto * r) / (1 - (1 + r) ** -n);
}

// Toma el plan y deja que el cliente cambie prima, tasa o plazo
function condiciones({ plan, valor, prima_porcentaje, prima_lempiras, tasa_anual, anos }) {
  const p = PLANES[plan] || PLANES.banco;
  let primaPct = p.primaMinima;
  if (num(prima_lempiras) > 0) primaPct = (num(prima_lempiras) / valor) * 100;
  else if (prima_porcentaje !== undefined) primaPct = num(prima_porcentaje);
  return {
    p,
    primaPct: entre(primaPct, 0, 100),
    tasa: entre(tasa_anual === undefined ? p.tasa : num(tasa_anual), 0, 40),
    anos: entre(num(anos) || p.plazo, 1, 30),
  };
}

export function gastosCierre({ valor }) {
  const v = num(valor);
  if (v <= 0) return { error: 'Falta el valor de la propiedad' };
  const tradicion = (v * CIFRAS.impuestoTradicion) / 100;
  const registro = CIFRAS.registroBase + Math.ceil(v / 1000) * CIFRAS.registroPorMillar;
  const [a, b] = CIFRAS.notario.map((pct) => (v * pct) / 100);
  return {
    valor: L(v),
    impuesto_de_tradicion: L(tradicion),
    registro_aproximado: L(registro),
    notario: `${L(a)} a ${L(b)}`,
    total_gastos: `${L(tradicion + registro + a)} a ${L(tradicion + registro + b)}`,
    nota: 'Estimado. No incluye avalúo, comisiones del banco ni seguros. Confirmar con notario.',
  };
}

export function calcularCuota(args) {
  const valor = num(args.valor);
  if (valor <= 0) return { error: 'Falta el valor de la propiedad' };
  const c = condiciones({ ...args, valor });
  const prima = (valor * c.primaPct) / 100;
  const monto = valor - prima;
  const cuota = monto > 0 ? cuotaMensual(monto, c.tasa, c.anos) : 0;
  const gastos = gastosCierre({ valor });
  const avisos = [];
  if (c.p.maximo && valor > c.p.maximo) avisos.push(`El tope de referencia de ${c.p.nombre} es ${L(c.p.maximo)}: puede que no aplique.`);
  if (c.primaPct < c.p.primaMinima) avisos.push(`La prima usual mínima es ${c.p.primaMinima}%.`);
  return {
    plan: c.p.nombre,
    valor: L(valor),
    prima: `${L(prima)} (${+c.primaPct.toFixed(1)}%)`,
    monto_financiado: L(monto),
    tasa_anual: `${c.tasa}%`,
    plazo: `${c.anos} años`,
    cuota_mensual_sin_seguros: L(cuota),
    total_intereses: L(Math.max(0, cuota * c.anos * 12 - monto)),
    ingreso_mensual_sugerido: L(cuota / (CIFRAS.cuotaMaximaIngreso / 100)),
    gastos_de_cierre: gastos.total_gastos,
    avisos,
  };
}

export function compararPlanes({ valor, prima_porcentaje, prima_lempiras, anos }) {
  if (num(valor) <= 0) return { error: 'Falta el valor de la propiedad' };
  return {
    opciones: Object.entries(PLANES)
      .filter(([, p]) => !p.maximo || num(valor) <= p.maximo)
      .map(([plan]) => calcularCuota({ plan, valor, prima_porcentaje, prima_lempiras, anos }))
      .map(({ plan, prima, tasa_anual, plazo, cuota_mensual_sin_seguros }) =>
        ({ plan, prima, tasa_anual, plazo, cuota_mensual_sin_seguros })),
    nota: 'Cada programa tiene sus propios requisitos; el banco confirma si califica.',
  };
}

export function capacidadCompra({ ingreso_mensual, deudas_mensuales, plan, tasa_anual, anos, prima_porcentaje }) {
  const ingreso = num(ingreso_mensual);
  if (ingreso <= 0) return { error: 'Falta el ingreso mensual' };
  const cuota = (ingreso * CIFRAS.cuotaMaximaIngreso) / 100 - num(deudas_mensuales);
  if (cuota <= 0) return { error: 'Con esas deudas no queda espacio para una cuota; consultar con un asesor.' };
  const c = condiciones({ plan, valor: 1, tasa_anual, anos, prima_porcentaje });
  if (c.primaPct >= 100) return { error: 'La prima debe ser menor que 100%' };
  let monto = cuota / cuotaMensual(1, c.tasa, c.anos);
  let valor = monto / (1 - c.primaPct / 100);
  const topado = Boolean(c.p.maximo && valor > c.p.maximo);
  if (topado) {
    valor = c.p.maximo;
    monto = valor * (1 - c.primaPct / 100);
  }
  return {
    plan: c.p.nombre,
    tasa_anual: `${c.tasa}%`,
    plazo: `${c.anos} años`,
    cuota_maxima: L(cuota),
    prestamo_aproximado: L(monto),
    propiedad_hasta: L(valor),
    prima_necesaria: L(valor - monto),
    limitado_por_tope_del_programa: topado,
    nota: `Cuota calculada al ${CIFRAS.cuotaMaximaIngreso}% del ingreso. No es una precalificación.`,
  };
}

export function planAhorro({ valor, prima_porcentaje, ahorro_mensual, ya_ahorrado, incluir_gastos }) {
  const v = num(valor);
  const ahorro = num(ahorro_mensual);
  if (v <= 0 || ahorro <= 0) return { error: 'Faltan el valor de la propiedad y cuánto puede ahorrar al mes' };
  const prima = (v * entre(prima_porcentaje === undefined ? 10 : num(prima_porcentaje), 0, 100)) / 100;
  // gastos de cierre con el notario en el punto medio
  const medio = (CIFRAS.notario[0] + CIFRAS.notario[1]) / 2;
  const gastos = incluir_gastos === false ? 0
    : (v * (CIFRAS.impuestoTradicion + medio)) / 100 + CIFRAS.registroBase + Math.ceil(v / 1000) * CIFRAS.registroPorMillar;
  const meta = prima + gastos;
  const falta = Math.max(0, meta - num(ya_ahorrado));
  return { prima: L(prima), gastos_estimados: L(gastos), meta_total: L(meta), falta: L(falta), meses: Math.ceil(falta / ahorro) };
}

// properties: registros tal como se guardan en Netlify Blobs
export function buscarPropiedades(properties, { tipo, operacion, ubicacion, precio_maximo, habitaciones_minimas }) {
  const plano = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const found = properties.filter((p) =>
    p.status !== 'vendida' &&
    (!tipo || p.type === tipo) &&
    (!operacion || p.operation === operacion) &&
    (!ubicacion || plano(`${p.location} ${p.title}`).includes(plano(ubicacion))) &&
    (!num(precio_maximo) || (p.price > 0 && p.price <= num(precio_maximo))) &&
    (!num(habitaciones_minimas) || p.beds >= num(habitaciones_minimas)));
  return {
    total: found.length,
    propiedades: found.slice(0, 8).map((p) => ({
      titulo: p.title, estado: p.status || 'disponible', tipo: p.type, operacion: p.operation, ubicacion: p.location,
      precio: p.price > 0 ? L(p.price) : 'consultar', habitaciones: p.beds, banos: p.baths, area: p.area,
    })),
  };
}
