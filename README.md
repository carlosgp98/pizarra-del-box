# pizarra-del-box
Proyecto cerrado crossfit

Web móvil: foto de la pizarra leída con IA, calendario de entrenos, tablón semanal de logros, RM, marcas y perfiles.

## Archivos
| Archivo | Qué es |
|---|---|
| `index.html`, `styles.css`, `app.js` | La app |
| `config.js` | URL y clave pública de Supabase |
| `supabase/schema.sql` | Tablas y permisos |
| `supabase/functions/leer-pizarra` | Lectura de fotos (API de Claude) |

## Puesta en marcha (una vez)
1. Crea un proyecto en https://supabase.com (plan Free).
2. **SQL Editor**: pega y ejecuta `supabase/schema.sql`.
3. **Authentication → Sign In / Providers → Email**: desactiva *Confirm email*.
   El correo incluido en Supabase no sirve para enviar a tus usuarios; el acceso lo controlas aprobando cuentas.
4. Crea una clave en https://console.anthropic.com, añade saldo y pon un límite de gasto.
5. **Edge Functions**: crea una función `leer-pizarra` con el código de `index.ts`,
   desactiva *Verify JWT* (la función ya comprueba el usuario) y añade el secreto `ANTHROPIC_API_KEY`.
6. Copia la URL y la clave pública en `config.js` y súbelo.
7. En GitHub: **Settings → Pages → Deploy from a branch → `main` / root**.
8. Regístrate en la app y ejecuta en el SQL Editor el `update` del final de `schema.sql` con tu correo.

## Permisos
- Cuenta nueva: no ve nada hasta que el admin la aprueba.
- Usuario aprobado: edita su perfil, apunta sus marcas y resultados, y ve entrenos y ranking.
- Admin: además sube y edita entrenos y fotos, usa la IA, aprueba y elimina usuarios, y borra entrenos y marcas de cualquiera.
- Para que todos puedan subir entrenos, cambia `es_admin()` por `activo()` en las políticas de insert/update de `entrenos` y `fotos`, y en la función `leer-pizarra`.

## Trabajar en equipo
- El dueño invita en **Settings → Collaborators**.
- Cada cambio en su rama y con Pull Request; no subir directamente a `main` (lo que está en `main` se publica).
- Probar en local: `python3 -m http.server` y abrir http://localhost:8000
- Nunca subir claves secretas. Solo la pública va en `config.js`.

## Limitaciones
- No hay recuperación de contraseña (requiere configurar un servidor de correo propio).
- El plan Free de Supabase pausa el proyecto tras una semana sin actividad.
