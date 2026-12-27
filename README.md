# Radar Cruzado — UC 2027

Proyecto independiente de portafolio: seguimiento de fichajes en Chile, noticias con enlace a su fuente, formación 4-3-3 y trazabilidad editorial. No tiene afiliación con Cruzados SADP.

## Arquitectura MVP

```mermaid
flowchart LR
    RSS[API Cruzados + RSS] --> ETL[Python · GitHub Actions]
    ETL -->|POST con token| W[Cloudflare Worker]
    E[Datos editoriales versionados] -->|POST con token separado| W
    W --> D[(D1 · SQLite)]
    D --> W
    W -->|API JSON| UI[Portal estático]
    GH[GitHub · CI/CD] -->|Wrangler| W
```

- Frontend: HTML/CSS + ES modules, responsive; transición posible a React/Vite + TypeScript.
- API: Worker JavaScript, API REST JSON.
- D1: estados de los jugadores, historial, noticias y metadatos.
- Python 3.12 sin dependencias externas: API WordPress y RSS, normalización, deduplicación y clasificación preliminar; no declara fichajes oficiales.
- GitHub Actions: pruebas, despliegue por cambios en main y job horario de ingesta.
- Motor de formación: optimización de asignaciones por rol, preferencias editoriales y disponibilidad; nunca reutiliza un jugador en dos puestos.

## Estado
Snapshot editorial fechado 26 de diciembre de 2026 a las 20:00 (Chile); reproduce el seguimiento de la conversación, no un estado en vivo hasta desplegar. Incluye fuentes vinculadas. "Vigente" significa plantel actual sin baja anunciada, no inscripción definitiva 2027. La banca presenta exclusivamente el plantel vigente y las incorporaciones o renovaciones oficializadas que no aparecen como titulares. Los acuerdos, negociaciones y renovaciones pendientes restantes quedan en una sección independiente; la cantera no se contabiliza como primer equipo. La cancha muestra hasta dos alternativas por posición, ordenadas por preferencia editorial, además de las necesidades de refuerzo. Las alternativas pueden repetirse en las listas inferiores, pero no en distintos puestos de la cancha.

### Demostración local sin instalar dependencias
En Windows (PowerShell) o Linux, desde raíz:
```bash
python -m http.server 8000 --directory public
```
Abrir http://localhost:8000. Se usa el snapshot si la API no responde; la interfaz informa "Vista de demostración".

### Pruebas
```bash
node --test tests/*.test.mjs
```
```bash
python -m unittest discover -s tests -p "test_*.py" -v
```
```bash
node --check src/worker.mjs
```
Ingesta de prueba, sin escribir en la base:
```bash
python scripts/ingest.py --dry-run
```
La fuente primaria utiliza la API pública de WordPress de Cruzados para obtener título, fecha GMT, enlace, slug y extracto público (no el contenido completo del artículo). Google News RSS es un descubrimiento no contractual: puede fallar o cambiar. Ambas fuentes producen candidatos; el comunicado oficial también requiere revisión editorial antes de modificar jugadores. Este MVP no descarga artículos completos ni evade restricciones; compara condiciones de uso antes de activar nuevas fuentes. Si una fuente falla, se preserva la información anterior y el sistema marca el estado parcial/error.

### Clasificación preliminar y cola de revisión

`scripts/market.py` extrae indicios del titular, enlaza alias conocidos a IDs de jugadores y compara la fecha de la noticia con el último estado editorial de ese jugador. La clasificación determinista no requiere servicios de IA de pago. Cada noticia de ingesta guarda un objeto JSON `assessment` (versión, tipo de indicio, prioridad de revisión, procedencia y estado/fecha de referencia). El API conserva compatibilidad con noticias sin clasificación histórica.

- **Revisar fuente oficial:** la API directa del club presenta un posible anuncio; requiere lectura y validación humana.
- **Posible cambio / contradicción:** un titular posterior al corte sugiere un estado distinto o un retroceso en la negociación. No demuestra que el cambio realmente haya sucedido.
- **Mismo estado / anterior al corte:** se conserva como contexto, no aparece en la cola de posibles novedades.
- **Sin resolver:** jugador desconocido, titular con varios jugadores o indicio ambiguo. No se crea un fichaje ni se infiere un jugador de forma automática.

En Noticias, los filtros **Posibles novedades** y **Sin resolver** permiten revisar estos casos. El portal muestra el estado editorial vigente y el enlace original. La ingesta no escribe en `players` ni en `player_events`; el estado oficial y la formación solo cambian con revisión editorial. Una noticia antigua o un titular repetido no constituyen un cambio material por sí solos. La clasificación usa solo metadatos, por lo que puede tener falsos positivos o no reconocer titulares indirectos.

### Resolución de entidades (v0.5)

`scripts/entities.py` y `data/entity_aliases.json` separan nombres completos, alias cortos revisados, menciones sin ficha y cuerpo técnico. Los alias cortos distinguen mayúsculas, evitan coincidencias ambiguas y no identifican a una persona cuando el titular muestra otro nombre de pila. Las menciones sin ficha se extraen de contextos explícitos del titular con una heurística conservadora, o de una lista editorial de nombres ya observados. No son altas de jugadores ni evidencia de su posición o continuidad.

Los titulares genéricos sin nombre se conservan sin vincular. No se intenta adivinar su contenido ni acceder a artículos completos. Si la noticia no tiene un jugador único, se usa el corte editorial global para separar publicaciones anteriores de posibles novedades. **Anterior al corte** solo indica la fecha; no garantiza que la noticia haya sido revisada. Las menciones de cuerpo técnico u otros clubes se etiquetan fuera del mercado masculino UC solo cuando las reglas detectan un caso explícito; permanecen disponibles para revisión.

El objeto `assessment` v2 agrega procedencia de la coincidencia, nombres no vinculados, alcance y corte global. El Worker acepta también v1 y registros antiguos sin evaluación. Los filtros Nombres por revisar, Anteriores al corte y Fuera de alcance ayudan a mantener la cola de novedades limpia. Los nombres potenciales nunca crean jugadores ni alteran la formación. Para titulares anónimos sigue siendo necesario consultar la fuente original.

### Enriquecimiento de fuentes y reclasificación histórica (v0.6)

La API oficial de Cruzados expone `excerpt` y `slug`. Si el titular del club no identifica a un jugador, el pipeline puede obtener menciones adicionales desde los metadatos oficiales acotados (extracto de máximo 700 caracteres y slug de máximo 350). Se guardan los nombres/IDs y la procedencia de la coincidencia, no el texto del extracto. Un nombre en el extracto no necesariamente es el protagonista; la clasificación v3 utiliza una prioridad específica **Nombre en metadatos · verificar**, conserva las menciones múltiples como ambiguas y no modifica estados oficiales. Las noticias cuya fuente es Google News continúan usando únicamente el titular: sus enlaces opacos no proporcionan por sí mismos el contenido del artículo.

Al finalizar una consulta real, el job lee el estado público del radar y reclasifica hasta 50 registros de origen feed con evaluación anterior a v3 o sin evaluación, que no aparezcan en los resultados frescos. Conserva ID, URL y fecha original. No reescribe noticias editoriales ni vuelve a procesar registros ya actualizados por esta vía. La lectura está acotada a las 150 noticias expuestas por el API; no es una migración del historial completo. Si no puede leer el estado, registra una ingesta parcial y conserva las noticias anteriores para un futuro intento.

Los metadatos de ingesta agregan `reclassified`, `enriched`, `assessment_version` y `backlog_status`; son compatibles con registros históricos. `count` sigue indicando las noticias recogidas en las fuentes, no las reclasificadas. No se crean tablas, servicios o secretos adicionales.

## Despliegue, objetivo $0
Mantener explícitamente Workers Free, D1 Free y repositorio sin runners de pago. Revisar antes de activar cualquier modalidad de pago. Los límites Free (a diciembre de 2026) están publicados en https://developers.cloudflare.com/workers/platform/limits/ y https://developers.cloudflare.com/d1/platform/pricing/. Los recursos excesivos pueden fallar, y las políticas pueden cambiar. El subdominio workers.dev no requiere comprar dominio.

1. Crear una cuenta Cloudflare y un repositorio personal GitHub (público si se quiere mostrar el código). En Cloudflare Workers & Pages habilitar el subdominio de workers.dev y crear la base D1 `radar-cruzado`. Copiar el UUID (no es un secreto).
2. Generar en Cloudflare un token API restringido a la cuenta personal; permisos mínimos para editar Workers Scripts y D1. No usar Global API Key ni una cuenta empresarial.
3. Crear dos secretos de aplicación independientes, aleatorios, de 32 bytes o más: INGEST_TOKEN y EDITOR_TOKEN. No enviarlos por chat ni guardarlos en Git.
4. En el repo, configurar Actions secrets `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `INGEST_TOKEN`, `EDITOR_TOKEN`. Configurar Actions variables `D1_DATABASE_ID` y `RADAR_URL` (ej. https://radar-cruzado.TU-SUBDOMINIO.workers.dev). Los primeros dos también deben estar disponibles en el entorno GitHub `production`; puede heredar secretos a nivel repo.
5. **Primer despliegue manual:** configurar el archivo Wrangler en una máquina con Node/npm y autenticar Cloudflare. Ejemplo Bash/Git Bash, reemplazando UUID:
```bash
D1_DATABASE_ID=UUID_REAL python scripts/configure.py
```
```bash
npx --yes wrangler@4 login
```
```bash
npx --yes wrangler@4 d1 migrations apply DB --remote
```
```bash
npx --yes wrangler@4 deploy
```
**Estos comandos provisionan o modifican recursos externos y npx descarga Wrangler.** Ejecutarlos solo tras aprobar el plan y confirmar cuenta/proyecto. No cambian de plan ni crean recursos de pago por sí mismos.
6. Guardar secretos de una en una, en el Worker desde Settings → Variables and Secrets, la misma pareja de valores guardada en GitHub; o mediante prompts:
```bash
npx --yes wrangler@4 secret put INGEST_TOKEN
```
```bash
npx --yes wrangler@4 secret put EDITOR_TOKEN
```
7. Validar GET /api/health, GET /api/state. Subir el contenido al repositorio y habilitar workflows. Ejecutar Deploy Cloudflare Free manual y luego Ingest RSS manual. Validar que el portal diga API conectada y muestre fecha/estado de ingesta.
8. En GitHub, revisar el costo de Actions y la política de repos públicos; la ejecución horaria puede sufrir retrasos y pausarse por inactividad. No activar runners pagos. En Cloudflare, revisar Analytics/Observability y cuotas Free.
9. Si el nombre del Worker está ocupado en tu cuenta, cambiar name en wrangler.template.json y la variable RADAR_URL de forma consistente.

### Operación editorial
- Editar `data/editorial.json`: modificar el estado del jugador, fecha fuente/nota y updated_at. Si se crea jugador, agregar id único, roles/ranks y valores restantes siguiendo modelo.
- Añadir evento con id único y fecha UTC en `events`; nunca modificar el historial publicado. Actualizar editorial_at. Añadir noticias originales resumidas (sin copiar el artículo).
- Regenerar `public/snapshot.js` mediante python scripts/generate_seed.py. No modificar la migración 0002 una vez desplegada.
- El flujo Deploy aplica migraciones pendientes, publica y sincroniza editorial a D1. Un candidato RSS jamás puede editar players o player_events. Un cambio oficial requiere revisión de fuente primaria. La automatización de seguimiento ya existente se podrá conectar a GitHub para proponer cambios tras autorizar el repo.
- Deshabilitar el workflow Ingest RSS si se desea dejar de consultar fuentes.

## Seguridad
Las escrituras requieren tokens separados. El API de ingesta valida esquema y nunca cambia estados. SQL parametrizado. La interfaz usa textContent y valida destinos externos. Los secretos permanecen exclusivamente en el gestor de secretos. El API público solo lee datos de fútbol públicos. No incluir información personal ni credenciales en el repo.

## Limitaciones actuales
- Verificado en entorno local con pruebas del motor, SQLite y parser RSS; el despliegue remoto y los feeds reales requieren acceso a cuentas e internet. El snapshot es estático hasta que se conecte D1.
- Los indicios de prensa se detectan por palabras clave, no son verificación. Incorporaciones desconocidas requieren revisión y alta editorial.
- No se incluye scoring estadístico de rendimiento ni presupuestos; los ranks expresan una hipótesis táctica revisable.
- Se recomienda evolucionar a TypeScript/React una vez aprobada la maqueta y antes de publicar como versión 1.0.
