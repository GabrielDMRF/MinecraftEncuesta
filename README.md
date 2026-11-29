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

La ruta `/overlay` es el overlay transparente para OBS. Usa como fuente de navegador la URL del despliegue más `/overlay`.

## Notas de seguridad y operación

- Los endpoints de voto son públicos intencionalmente; si se necesita resistencia a abuso, se recomienda añadir autenticación o rate limiting en el borde.
- El plugin debe consultar `GET /api/poll/status` con el UUID de la encuesta para confirmar el resultado a ejecutar. El estado completado persiste aunque se inicie una encuesta posterior.
- Cada encuesta completada incrementa el medidor en 10 puntos, hasta 100.
