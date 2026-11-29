# Block or Chaos

Aplicación de votaciones interactivas para eventos de un servidor Minecraft. Está construida con Next.js App Router, Tailwind CSS, Framer Motion y Supabase; lista para desplegar en Vercel.

## Estructura

```text
src/
  app/
    api/poll/{start,vote,status}/route.ts
    overlay/page.tsx
    page.tsx
    layout.tsx
  components/
    poll-dashboard.tsx
    poll-overlay.tsx
  lib/
    supabase-admin.ts
    supabase-browser.ts
    types.ts
supabase/schema.sql
plugin/StreamPollMC/
.env.example
```

## Puesta en marcha

1. Crea un proyecto Supabase y ejecuta [`supabase/schema.sql`](./supabase/schema.sql) en el SQL Editor.
2. Copia `.env.example` a `.env.local` y define URL, anon key, service role key y un secreto API aleatorio. **Nunca expongas `SUPABASE_SERVICE_ROLE_KEY` ni `API_SECRET_KEY` en variables `NEXT_PUBLIC_*`.**
3. Ejecuta `npm install` y `npm run dev`. Para Vercel, configura las mismas variables de entorno en el proyecto.

El esquema activa Realtime en `polls` y `votes`; el panel también actualiza el estado cada cinco segundos como respaldo. Las RPC de escritura tienen privilegios solo para `service_role`.

## API para el plugin de Minecraft

`POST /api/poll/start` requiere `Authorization: Bearer <API_SECRET_KEY>` y JSON:

```json
{
  "optionA": { "title": "Creeper gigante", "description": "Un creeper enorme aparece cerca.", "difficulty": "Peligro extremo" },
  "optionB": { "title": "Lluvia de gallinas", "description": "Caen gallinas durante 30 segundos.", "difficulty": "Caos leve" },
  "durationSeconds": 45,
  "targetPlayer": "Steve"
}
```

Duración admitida: 5 a 3600 segundos. Iniciar encuesta cierra atómicamente una encuesta anterior. Si el medidor de caos ya está al 100%, la nueva encuesta se marca `double_event` y el medidor se reinicia.

`POST /api/poll/vote` recibe `{ "pollId": "<uuid>", "option": "A", "voterId": "<id estable del navegador>" }`. La unicidad por encuesta se aplica en PostgreSQL; el navegador conserva su identificador y voto en `localStorage`. Sin autenticación, esto impide el doble voto por identidad/navegador, no a una persona que cambie de dispositivo o borre sus datos.

`GET /api/poll/status` devuelve `poll`, `chaos` e `history` (hasta cinco eventos completados). Cuando el tiempo ha expirado, resuelve y persiste el ganador antes de responder. En empate elige una opción al azar y marca `tie_break: true`.

`GET /api/poll/status?pollId=<uuid>` consulta el estado de una encuesta concreta, incluso si ya terminó. `POST /api/poll/stop` (Bearer `API_SECRET_KEY`) recibe `{ "pollId": "<uuid>" }` y cierra una votación activa. `POST /api/poll/reset` (Bearer `API_SECRET_KEY`) pone el medidor de caos en cero y elimina los eventos completados del historial; requiere ejecutar una vez [`supabase/reset-poll-dashboard.sql`](./supabase/reset-poll-dashboard.sql) en Supabase.

La ruta `/overlay` es el overlay transparente para OBS. Usa como fuente de navegador la URL del despliegue más `/overlay`.

## Plugin de Minecraft StreamPollMC

El proyecto Java está en `plugin/StreamPollMC`. Está preparado para Paper/servidores compatibles con la API de Paper 1.21.11 y Java 21.

1. Instala Maven y compila desde la raíz:

   ```powershell
   cd plugin\StreamPollMC
   mvn clean package
   ```

2. Copia `plugin\StreamPollMC\target\StreamPollMC-1.0.0.jar` a la carpeta `plugins` del servidor y reinícialo.
3. En `plugins/StreamPollMC/config.yml`, configura `api.api-key` con el mismo valor de `API_SECRET_KEY` de Vercel. No subas ese archivo del servidor a GitHub.
4. Añade o edita opciones dentro de `options`. Cada una define `title`, `description`, `category` (`CHAOS`, `BUFF`, `TROLL`, `MOB`), `difficulty`, `outcome` (`HELP` o `PUNISHMENT`) y una lista `commands`.

Comandos de administración (permiso `streampoll.admin`, por defecto operadores):

- `/start [jugador]`: sortea dos opciones; si no se da jugador, usa quien ejecutó el comando.
- `/start category:BUFF [jugador]`: sortea dentro de una categoría. También acepta `/start category BUFF [jugador]`.
- `/start <id_opcion_A> <id_opcion_B> [jugador]`: fuerza un duelo concreto.
- `/streampoll reload`: recarga opciones y ajustes.
- `/streampoll start`: activa las encuestas automáticas; inicia una ahora y luego intenta otra cada dos minutos (ajustable en `auto-poll.interval-minutes`).
- `/streampoll stop`: desactiva el ciclo automático, detiene la encuesta web activa y quita el BossBar.
- `/streampoll clear`: reinicia el medidor de caos y borra los eventos completados del historial web, sin cancelar una encuesta activa.

Desde consola, especifica un jugador conectado, por ejemplo `/start Steve`. El BossBar muestra votos y tiempo; al completarse, el plugin presenta el resultado y ejecuta los comandos configurados en el hilo principal. La opción de categoría `BUFF` usa el sonido de ayuda y las demás categorías usan el sonido de castigo. Si la encuesta se marca `double_event`, duplica la intensidad de la opción ganadora: multiplica cantidades de `/give` y duración de efectos; repite los demás comandos externos configurados. Las acciones internas se ejecutan una vez. Por ejemplo, un premio de 5 diamantes entrega 10.

Al activar el modo automático se eligen al azar dos opciones distintas y un jugador conectado. Si no hay jugadores o ya existe una encuesta, ese ciclo se omite. Puedes activarlo al iniciar el servidor con `auto-poll.enabled-on-startup: true`.

Las acciones integradas `streampoll:shuffle_inventory` y `streampoll:drop_main_hand` no requieren comandos externos. El objeto soltado tiene cinco segundos de retraso para que no se recoja instantáneamente; se ajusta con `effects.drop-pickup-delay-seconds`. Los comandos de consola admiten `%player%`, `%world%`, `%x%`, `%y%` y `%z%`.

Al actualizar un plugin ya instalado, los valores nuevos de `config.yml` se agregan automáticamente sin reemplazar tu API key ni las opciones personalizadas.

Para instalaciones existentes de Supabase, ejecuta una vez [`supabase/reset-poll-dashboard.sql`](./supabase/reset-poll-dashboard.sql) en el SQL Editor. El comando requiere que el endpoint de reinicio esté desplegado en Vercel.

El plugin usa peticiones HTTP asíncronas y consulta el estado por UUID para no ejecutar el resultado de otra encuesta. La URL pública y la clave deben configurarse en el `config.yml` generado en el servidor.

## Notas de seguridad y operación

- Los endpoints de voto son públicos intencionalmente; si se necesita resistencia a abuso, se recomienda añadir autenticación o rate limiting en el borde.
- El plugin usa `GET /api/poll/status?pollId=<uuid>` para confirmar el resultado de su propia encuesta. El estado completado persiste aunque se inicie una encuesta posterior.
- Cada encuesta completada incrementa el medidor en 10 puntos, hasta 100.
