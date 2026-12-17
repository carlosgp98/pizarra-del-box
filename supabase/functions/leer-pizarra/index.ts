// Lee la foto de la pizarra con la API de Claude. La clave vive en los secretos de Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PUNTUA = ['Tiempo', 'Rondas + reps', 'Repeticiones', 'Peso (kg)', 'Calorías', 'Distancia', 'Sin puntuación'];

const REGLAS = `Indica SOLO los resultados que una persona apunta al terminar, con el menor número de partes posible (normalmente una o dos). Reglas: 1) IGNORA el trabajo intermedio y prescrito: peajes o tareas cada X minutos (remo, calorías, burpees, wall balls, etc. antes del ejercicio principal), calentamiento, preparación del WOD, técnica, EMOM o series con repeticiones y porcentaje ya fijados, y descansos. Nada de eso es una parte. 2) En un bloque de fuerza o halterofilia donde se sube de peso (build, heavy, AHAP, RM), pide una sola parte de "Peso (kg)": el peso máximo del último ejercicio del bloque, no los pasos previos. 3) Un máximo (MAX, max reps) de un ejercicio se apunta siempre en "Repeticiones". 4) Si el máximo del MISMO ejercicio se repite en varias rondas, series o bloques, aunque cambie el porcentaje o lo que se hace antes, pide UNA sola parte con el total sumado de repeticiones. Si son ejercicios distintos, una parte por ejercicio. 5) En un AMRAP o relevos que acaba en máximas repeticiones de un ejercicio, apunta solo esas repeticiones, no el trabajo prescrito anterior. 6) Si no hay máximos: For time es "Tiempo" y un AMRAP por rondas es "Rondas + reps". El nombre de cada parte dice qué apuntar y de qué ejercicio, por ejemplo "Máx. Snatch" o "Total reps S. to OH". Indica en "equipo" cuántas personas forman cada equipo (1 si es individual, 2 si es por parejas). En "cada", pon true si en un WOD por equipos cada persona tiene su propio resultado en esa parte (por ejemplo su peso en fuerza) y false si el resultado es común. Los tipos posibles son: ${PUNTUA.join(', ')}.`;
const FORMATO_PARTES = '"equipo":1,"partes":[{"nombre":"nombre corto","tipo":"tipo de puntuación","cada":false}]';

const INSTRUCCIONES =
  'La imagen es la pizarra de una clase de CrossFit. Transcribe en español SOLO la programación del entreno ' +
  '(calentamiento, fuerza, técnica, WOD), sin inventar nada. IGNORA por completo lo que se refiera a personas: ' +
  'nombres, apodos, iniciales, listas de asistentes, tiempos, rondas, pesos levantados, rankings y cualquier ' +
  'resultado apuntado. Conserva los pesos y tiempos prescritos por el entreno (RX, escalado, time cap). ' +
  'Mantén abreviaturas (AMRAP, EMOM, RM, T2B...). Si algo no se lee, escribe [?]. ' + REGLAS +
  ` Responde solo con JSON: {"titulo":"nombre corto de la sesión","texto":"bloques separados por líneas en blanco",${FORMATO_PARTES}}. ` +
  'Si no es una pizarra de entreno, deja titulo y texto vacíos y partes como lista vacía.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // Solo el admin puede gastar la API (los entrenos los sube solo él en esta versión)
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: admin } = await sb.rpc('es_admin');
  if (admin !== true) return json({ error: 'No autorizado' }, 401);

  const { imagen, texto: entreno } = await req.json().catch(() => ({}));
  const conImagen = typeof imagen === 'string' && imagen.length > 0 && imagen.length <= 300000;
  const conTexto = typeof entreno === 'string' && entreno.length > 0 && entreno.length <= 5000;
  if (!conImagen && !conTexto) return json({ error: 'Petición no válida' }, 400);
  const content = conImagen
    ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagen } }, { type: 'text', text: INSTRUCCIONES }]
    : [{ type: 'text', text: `Analiza este entreno de CrossFit. ${REGLAS} Responde solo con JSON: {${FORMATO_PARTES}}\n\nENTRENO:\n${entreno}` }];

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 4000,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!r.ok) {
    console.error(r.status, await r.text());
    return json({ error: 'No se pudo leer' }, 502);
  }
  const res = await r.json();
  const texto = res.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  try {
    const d = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1));
    return json({
      titulo: String(d.titulo ?? '').slice(0, 100),
      texto: String(d.texto ?? '').slice(0, 5000),
      equipo: Number(d.equipo) || 1,
      partes: Array.isArray(d.partes) ? d.partes.slice(0, 6) : [],
    });
  } catch {
    return json({ error: 'Respuesta no válida' }, 502);
  }
});
