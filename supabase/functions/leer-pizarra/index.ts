// Lee la foto de la pizarra con la API de Claude. La clave vive en los secretos de Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PUNTUA = ['Tiempo', 'Rondas + reps', 'Repeticiones', 'Peso (kg)', 'Calorías', 'Distancia', 'Sin puntuación'];

const INSTRUCCIONES =
  'La imagen es la pizarra de una clase de CrossFit. Transcribe en español SOLO la programación del entreno ' +
  '(calentamiento, fuerza, técnica, WOD), sin inventar nada. IGNORA por completo lo que se refiera a personas: ' +
  'nombres, apodos, iniciales, listas de asistentes, tiempos, rondas, pesos levantados, rankings y cualquier ' +
  'resultado apuntado. Conserva los pesos y tiempos prescritos por el entreno (RX, escalado, time cap). ' +
  'Mantén abreviaturas (AMRAP, EMOM, RM, T2B...). Si algo no se lee, escribe [?]. ' +
  'Deduce además qué se puntúa en el WOD principal según su formato (For time: Tiempo; AMRAP: Rondas + reps; ' +
  'búsqueda de RM: Peso (kg); etc.). Responde solo con JSON: {"titulo":"nombre corto de la sesión",' +
  `"texto":"bloques separados por líneas en blanco","puntua":"uno de: ${PUNTUA.join(', ')}"}. ` +
  'Si no es una pizarra de entreno, deja los tres vacíos.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // Solo usuarios aprobados pueden gastar la API
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: activo } = await sb.rpc('activo');
  if (activo !== true) return json({ error: 'No autorizado' }, 401);

  const { imagen } = await req.json().catch(() => ({}));
  if (typeof imagen !== 'string' || !imagen || imagen.length > 300000) return json({ error: 'Imagen no válida' }, 400);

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
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imagen } },
          { type: 'text', text: INSTRUCCIONES },
        ],
      }],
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
    return json({ titulo: String(d.titulo ?? '').slice(0, 100), texto: String(d.texto ?? '').slice(0, 5000), puntua: PUNTUA.includes(d.puntua) ? d.puntua : '' });
  } catch {
    return json({ error: 'Respuesta no válida' }, 502);
  }
});
