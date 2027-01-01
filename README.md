# Datos Cruzados — UC 2027

**Nombre público:** Datos Cruzados (antes Radar Cruzado). Los identificadores técnicos `radar-cruzado` del repositorio, Worker y base D1 se conservan durante la transición para mantener la continuidad del servicio.

Proyecto independiente de portafolio: seguimiento de fichajes en Chile, noticias con enlace a su fuente, formaciones 4-2-3-1 y 4-3-3 y trazabilidad editorial. No tiene afiliación con Cruzados SADP.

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
El snapshot editorial inicial está fechado el 26 de diciembre de 2026 a las 20:00 (Chile). La fecha vigente se toma de `data/editorial.json` y se publica al desplegar. Incluye fuentes vinculadas. "Vigente" significa plantel actual sin baja anunciada, no inscripción definitiva 2027. La banca presenta exclusivamente el plantel vigente y las incorporaciones o renovaciones oficializadas que no aparecen como titulares. Los acuerdos, negociaciones y renovaciones pendientes restantes quedan en una sección independiente; la cantera no se contabiliza como primer equipo. La cancha muestra hasta dos alternativas por posición, ordenadas por preferencia editorial, y muestra recomendaciones calculadas en un panel independiente. Las alternativas pueden repetirse en las listas inferiores, pero no en distintos puestos de la cancha.

### Análisis de cobertura del plantel

El selector utiliza 4-2-3-1 por defecto y permite 4-3-3, sistemas reportados durante el trabajo de Pellerano en Atlanta. El 4-4-2 descrito como organización defensiva no se presenta como un once inicial independiente. Las fuentes están en `public/tactics.mjs`. No se trata de una alineación oficial ni de una predicción del DT.

- Cada sistema requiere 11 titulares y propone 23 plazas de plantel (dos por puesto de campo y tres porteros). Es una meta editorial ajustable, no una exigencia del club.
- El motor de cobertura asigna jugadores elegibles una sola vez entre titulares y recambios dentro de cada sistema; la cantera se muestra aparte. Los jugadores polifuncionales no ocupan simultáneamente dos plazas. El escenario de proyección cuenta los acuerdos reportados; el de rumores añade candidatos aún menos seguros.
- El índice de necesidad (0–100) combina 35% de vacantes titulares, 30% de déficit de profundidad, 20% de incertidumbre contractual y hasta 15% de déficit ponderado por importancia táctica. Los coeficientes editoriales de disponibilidad son 1 para vigentes/oficiales, 0,7 acuerdo, 0,5 renovación pendiente, 0,3 negociación y 0,1 rumor. No son probabilidades de fichaje. La prioridad es alta si falta un titular o el pivote carece de recambio confirmado y profundidad; media para los demás déficits; baja si las plazas se completan con pendientes.
- `public/positions-data.mjs` amplía los roles de siete perfiles contrastados (Palavecino, González Metilli, Giani, Martínez, Ruiz, Valencia y Corral), con fuentes en su ficha. Conserva roles y rangos editoriales previos, añade preferencias para roles nuevos y no modifica contratos, estados ni estadísticas. El resto de los perfiles aún usa las posiciones editoriales existentes.
- Las recomendaciones reflejan cobertura de posiciones y disponibilidad, no rendimiento, lesiones, minutos ni presupuesto. La asignación de planificación puede diferir del once elegido por las preferencias editoriales de la cancha.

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

### Experiencia de usuario (v0.9)

La interfaz responsiva usa la misma proyección del motor en tres vistas: **Profundidad** (titulares y alternativas), **Once** (solo titulares y necesidades) y **Lista** (nombres completos por rol). Los modos vigente/oficial, proyección y con rumores conservan sus reglas originales. Por defecto se muestra profundidad. En móvil, la navegación de secciones sigue visible y el plantel usa tarjetas sin desplazamiento horizontal; la tabla de escritorio conserva filtros y paginación.

Las tarjetas de resumen llevan al filtro de mercado correspondiente. El buscador ignora tildes, y ambos listados permiten cargar más resultados. Las noticias abren inicialmente en Revisadas; se puede seleccionar Por revisar, Todas o categorías específicas. Se muestran por separado el corte editorial y la última ingesta. En caso de desconexión, la interfaz distingue una demostración estática de una copia previa de datos conectados. El favicon es un monograma propio, no el escudo oficial. La presentación v0.9 no añade dependencias de frontend, cambios de API o escrituras en D1.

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

### Flujo editorial versionado (v0.7)

La detección automática y la publicación editorial son etapas distintas. La ingesta nunca modifica jugadores. Un revisor comprueba el artículo original, identifica al jugador y propone solo cambios materiales respecto al último corte editorial. El script `scripts/apply_editorial.py` valida la propuesta sin usar D1 ni servicios pagos; la generación de la formación sigue a cargo del motor existente.

```mermaid
flowchart LR
    F[Noticias detectadas] --> R[Revisión de evidencia]
    R --> P[Propuesta JSON]
    P --> V[Validar y previsualizar]
    V --> B[Rama editorial y pull request]
    B -->|Merge manual| M[main]
    M --> D[Deploy y sincronización D1]
    D --> U[Formación actualizada]
```

**Modos de Editorial review** (`.github/workflows/editorial.yml`):

- `check`: valida el snapshot vigente, ejecuta las pruebas y verifica que el snapshot estático sea reproducible. No requiere una propuesta ni modifica datos.
- `preview`: valida una propuesta revisada y muestra el cambio de estado, sin escribir archivos.
- `propose`: repite las validaciones, aplica la propuesta en una rama, guarda el JSON de auditoría y abre un PR. No fusiona automáticamente ni usa secretos de Cloudflare.

Desde Git Bash con GitHub CLI autenticado:

```bash
gh workflow run editorial.yml --ref main -f mode=check
```

Para una propuesta real ya revisada, usando un archivo JSON local:

```bash
gh workflow run editorial.yml --ref main -f mode=preview -f "proposal_json=$(cat propuesta.json)"
```

```bash
gh workflow run editorial.yml --ref main -f mode=propose -f "proposal_json=$(cat propuesta.json)"
```

GitHub debe permitir la creación de PR por Actions en este repositorio. Configurar solo si se quiere usar el modo propose: Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests. El workflow solo crea PR, nunca los aprueba. Si dicha opción está bloqueada o el PR no se puede abrir, la rama propuesta queda disponible para abrirlo manualmente. Los checks PR iniciados con el token automático pueden requerir aprobación de ejecución; las pruebas se ejecutan también antes de crear la rama. Véase [GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token) y [permisos de Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/automatic-token-authentication).

#### Contrato de propuesta

Ejemplo **esquemático**, no una noticia ni un JSON listo para ejecutar. Sustituir los campos por evidencia real revisada y la fecha editorial actual.

```json
{
  "proposal_id": "id-unico-de-propuesta",
  "expected_editorial_at": "CORTE_EDITORIAL_UTC",
  "reviewed_at": "FECHA_REVISION_UTC",
  "reviewed_by": "Nombre del revisor",
  "changes": [
    {
      "player_id": "ID_EXISTENTE",
      "expected_status": "rumor",
      "status": "negociacion",
      "contradiction": false,
      "note": "Síntesis revisada del cambio material",
      "evidence": {
        "kind": "reported_negotiation",
        "source": "Medio identificable",
        "reporter": "Autor o periodista identificable",
        "url": "URL_HTTPS_ARTICULO_ORIGINAL",
        "published_at": "FECHA_PUBLICACION_UTC",
        "title": "Titular original",
        "summary": "Síntesis propia de la evidencia"
      }
    }
  ]
}
```

Fechas en UTC con segundos (`AAAA-MM-DDTHH:MM:SSZ`). Un cambio debe corresponder al estado previo y a un corte editorial exacto; si otra propuesta se fusiona primero, generar nuevamente la propuesta. No se aceptan cambios repetidos del mismo jugador, actualizaciones sin cambio de estado o contradicción, ni regresiones de continuidad confirmada a rumores de ingreso.

Estados y tipo de evidencia:

| Estado | Tipo requerido |
|---|---|
| rumor | reported_rumor |
| negociacion, renovacion_pendiente | reported_negotiation |
| acuerdo | reported_agreement |
| oficial, renovacion_oficial, salida_oficial | official_announcement |
| salida_reportada | reported_departure |
| descartado | verified_discard |

Las oficializaciones requieren enlace concreto a un comunicado de Cruzados (`/news/detail/...`) o publicación en su cuenta oficial de X; una nota de prensa que afirma que alguien firmó no basta. La validación de URL y esquema no certifica la autenticidad o el contenido del artículo: la revisión previa debe comprobarlo. Mantener la bandera de contradicción cuando las fuentes discrepen; no usarla para afirmar un estado oficial.

Para jugadores desconocidos se requiere `expected_status: null` y objeto `new_player` con `name`, `roles`, `ranks` (por rol, 1–100), `nationality`, `age_group`, `aliases`. No convertir retornos o juveniles en plantel confirmado por una mención. Las preferencias tácticas de los jugadores existentes no se modifican al cambiar su estado. El campo histórico `needs` se conserva en el esquema por compatibilidad, pero ya no determina las recomendaciones del frontend.

Uso local: `python scripts/apply_editorial.py --check` para verificar el estado; `python scripts/apply_editorial.py --proposal propuesta.json` para previsualizar. Con `--apply` escribe `data/editorial.json`, `public/snapshot.js` y `data/editorial_proposals/<id>.json`. Los archivos se escriben individualmente; validar y versionar juntos antes de fusionar. No modificar la migración 0002 desplegada. Las pruebas de regresión usan un fixture histórico inmutable para no bloquear cambios reales de plantel.

El despliegue existente publica la formación actualizada al fusionar el PR a main. No hace falta otro servicio, secreto ni modelo de IA. La integración del seguimiento horario se realiza mediante la bandeja editorial descrita a continuación. Deshabilitar Ingest RSS si se quiere detener la detección automática.


### Bandeja editorial del seguimiento horario (v0.8)

La tarea horaria Mercado UC 2027 consulta las fuentes originales y compara las novedades materiales con `main:data/editorial.json`. La integración utiliza el conector GitHub autorizado por el propietario; no añade una API de IA, secreto, servidor ni escritura directa a D1.

```mermaid
flowchart LR
  S[Seguimiento horario] -->|Solo novedades verificadas| I[Rama editorial-inbox]
  I -->|GitHub Actions| V[Valida propuesta y ejecuta pruebas]
  V --> B[Rama editorial preparada]
  B --> P[PR creado por el seguimiento]
  P -->|Merge manual| M[main]
  M --> D[Deploy existente y D1]
```

Contrato de entrada:

- La automatización crea desde el SHA de main una rama `editorial-inbox/<proposal_id>` y un único archivo nuevo `data/editorial_inbox/<proposal_id>.json` con el esquema de v0.7. No cambia el código ni publica el archivo en main.
- `Editorial inbox` se dispara únicamente al recibir el JSON en esa familia de ramas. El workflow trabaja desde main, verifica que el commit de entrada añade exclusivamente el archivo indicado y que su padre pertenece al historial de main. Nunca ejecuta código de la rama de entrada.
- Si la evidencia y el corte son válidos, aplica el JSON localmente, ejecuta todas las pruebas y crea `editorial/<proposal_id>` con los tres archivos generados: datos editoriales, snapshot público y JSON de auditoría. La rama de salida no se sobrescribe. No se usa el token de Cloudflare.
- La tarea horaria comprueba que la rama preparada existe, que su propuesta coincide con la entrada y que su base editorial sigue vigente; abre un PR hacia main utilizando el conector GitHub, sin fusionarlo. Si la preparación tarda, puede recuperar la rama en su próxima revisión. El pipeline de entrada no necesita permiso para crear/aprobar PR mediante GitHub Actions.
- El ID es determinista para el corte editorial y las transiciones propuestas. La tarea evita ramas y PR duplicados; si el corte cambia por una publicación, debe reconstruir las propuestas pendientes. Una propuesta cerrada no se vuelve a abrir automáticamente.
- Sin cambios materiales no se crean ramas, commits ni despliegues. Si hay un PR editorial pendiente, se conserva y se evita abrir otro que compita por el mismo corte. No se presenta un rumor como oficial ni se incorpora a la banca un retorno de préstamo o juvenil sin continuidad confirmada.

Validación remota sin modificar datos:

```bash
gh workflow run editorial_inbox.yml --ref main -f mode=check
```

Si existe una rama de entrada real y el disparo automático no ocurrió o falló antes de generar la rama preparada, puede solicitarse un nuevo intento (reemplazar el identificador por uno existente):

```bash
gh workflow run editorial_inbox.yml --ref main -f mode=retry -f proposal_id=ID_EXISTENTE
```

El modo retry no sobrescribe ramas de salida. Nunca se utiliza una noticia sintética en GitHub para probar una transferencia. La integración de extremo a extremo se valida con la primera novedad material real; las pruebas locales utilizan repositorios Git temporales y datos sintéticos. En caso de conflicto entre propuestas, revisar las fuentes y generar una propuesta actualizada al último corte en main antes del merge.


## Seguridad
Las escrituras requieren tokens separados. El API de ingesta valida esquema y nunca cambia estados. SQL parametrizado. La interfaz usa textContent y valida destinos externos. Los secretos permanecen exclusivamente en el gestor de secretos. El API público solo lee datos de fútbol públicos. No incluir información personal ni credenciales en el repo.

## Limitaciones actuales
- Las pruebas locales cubren motor, SQLite, ingesta, clasificación, validación editorial y API simulada. Los workflows y la sincronización remota se validan en GitHub y Cloudflare; un snapshot estático se usa si la API no responde.
- Los indicios de prensa se detectan por palabras clave, no son verificación. Incorporaciones desconocidas requieren revisión y alta editorial.
- No se incluye scoring estadístico de rendimiento ni presupuestos; los ranks expresan una hipótesis táctica revisable.
- Se recomienda evolucionar a TypeScript/React una vez aprobada la maqueta y antes de publicar como versión 1.0.

### Ficha deportiva y calendario (v0.9.1)

La sección Alternativas no oficializadas es un inventario de todos los acuerdos, negociaciones, rumores y renovaciones pendientes, incluso si un candidato figura en el once proyectado. No modifica el motor de formación ni la banca oficial.

`public/sports-data.mjs` contiene información deportiva separada de los estados del mercado. Los dorsales y datos físicos registrados provienen de la ficha pública del primer equipo de Cruzados consultada el 27 de diciembre de 2026. Los dorsales existentes son referencias de la temporada 2026, no asignaciones 2027. Para confirmar un dorsal nuevo, registrar `number` y `numberSeason: 2027` con evidencia. Los campos desconocidos permanecen pendientes, sin inferencias. La ficha usa los roles/estados vigentes del API, no cambia el jugador editorial. El escudo del club identifica al equipo en el calendario y no sustituye el logo de Datos Cruzados.

La temporada 2027 se inicializa como no iniciada: las estadísticas oficiales con UC son cero para 2027; la temporada histórica 2026 se consulta por separado. Desde que comienza el año de competición, sin datos individuales verificados se muestra — en vez de asumir cero. Desde V7.3 la fuente de estadísticas individuales de la interfaz es `public/player-stats-data.mjs`; no escribir estadísticas nuevas en el antiguo `season.statistics` de `public/sports-data.mjs`, que se mantiene por compatibilidad. Los perfiles físicos se conservan en el módulo deportivo. El calendario se versiona separadamente según V7.1.

### Calendario internacional (v0.9.2a)

La programación oficial de CONMEBOL publicada el 19 de diciembre de 2026 confirma la primera fase de la Sudamericana 2027 entre Universidad Católica y Deportes La Serena: ida 25 de febrero a las 19:00 en Claro Arena; vuelta 4 de marzo a las 19:00, sede por confirmar. Horas de Chile, guardadas en UTC. Fuente: https://gol.conmebol.com/sudamericana/es/noticias/conmebol-sudamericana-2027-calendario-primera-fase

### Calendario versionado y revisión automática (V7.1)

La única fuente de datos de calendario para el frontend es `public/calendar-data.mjs`. Es un módulo de datos puro con el prefijo `export const calendarData = `, un único objeto JSON válido y un punto y coma final. Las pruebas comprueban este contrato, los equipos, las fechas, las fuentes oficiales permitidas, los identificadores y los duplicados. La tarjeta y la lista se recalculan cuando transcurre el horario del partido, sin escribir en D1.

- `season`: temporada; `checkedOn`: fecha de revisión de la evidencia, en Chile (no representa una consulta en vivo).
- `coverage`: `pending`, `partial` o `complete` por competición, únicamente cuando la evidencia lo permita. La cobertura inicial nacional está pendiente; Sudamericana tiene primera fase publicada.
- `teams`: ID estable, nombre, siglas y escudo local. Un nuevo rival puede registrarse con `crest: null, source: null`; se muestran sus siglas hasta revisar una imagen. Nunca descargar un escudo automáticamente.
- `fixtures`: ID estable por temporada/competición/fase/partido, equipos local/visitante, competición (`competitionId` y nombre), fase, estadio o null, fuente oficial concreta y estado. No cambiar el ID al reprogramar.
- `scheduled`: `kickoff` UTC ISO 8601 con segundos y Z, `date: null`. `date_only`: día confirmado en Chile, `kickoff: null`. `weekend`: fecha de referencia del fin de semana (último día), `kickoff: null`; no asignar hora ni día exacto. `undated`, `postponed`, `cancelled`: ambos campos null. `played`: conservar fecha UTC o día exacto verificado si no se conoce la hora; requiere resultado final (contrato V7.2). Los encuentros sin fecha quedan en el calendario desplegable; los aplazados, cancelados y jugados no se anuncian como próximo partido con horario confirmado.
- La tarjeta identifica el siguiente encuentro conocido, no necesariamente el primer partido real de la temporada. La lista permite revisar el resto y su fuente; no inventa sedes ni horarios. Las fechas con hora se muestran en Chile, aunque el partido se dispute en otro país.

La actualización programada puede revisar a diario las publicaciones oficiales de Cruzados, Campeonato Chileno/ANFP y CONMEBOL, contrastarlas con `main:public/calendar-data.mjs` y preparar un PR de calendario que cambie exclusivamente ese archivo. El propietario revisa la evidencia y fusiona manualmente; el workflow Validate y el despliegue Cloudflare existentes validan y publican. Si no hay cambios materiales, una fuente falla o existe una propuesta pendiente, no se reemplaza el calendario anterior. Nunca se infiere un resultado, se borran partidos por ausencia en una página ni se cambian datos de jugadores. V7.2 amplía el mismo archivo de calendario a resultados y clasificación, con el mismo flujo de aprobación. V7.3 define una excepción limitada para el nuevo registro individual de partidos, solo si su módulo y pruebas ya existen en main. La revisión es automática; la publicación conserva aprobación humana. No utiliza nuevas claves ni servicios de datos de pago.

Fuentes de búsqueda: https://cruzados.cl/campeonato-nacional/, https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/ y los comunicados de https://gol.conmebol.com/. Registrar el enlace concreto de cada programación/reprogramación en lugar de la portada.


### Competición y rendimiento (V7.2)

La sección independiente utiliza únicamente `public/calendar-data.mjs`. Mantiene filtros de resultados UC y clasificación por Liga de Primera, Copa Chile, Copa de la Liga y CONMEBOL Sudamericana. El saldo V/E/D, goles y últimos cinco resultados se derivan de los resultados oficiales registrados (no de la programación ni de las estadísticas individuales). La forma ordena de más reciente a más antigua; un empate con definición por penales cuenta como empate del encuentro y la tanda se muestra aparte. Las cifras no garantizan cobertura de todos los partidos. Una fecha transcurrida sin marcador no se convierte en un partido jugado. No se publican resultados administrativos de partidos no disputados en esta iteración.

**Resultado final de un encuentro:** conservar el ID y los demás campos del partido. Cambiar a `status: "played"` únicamente con evidencia oficial del marcador. `kickoff` y `date` mantienen uno de los dos valores: hora UTC con fecha null o día exacto en Chile con kickoff null, respectivamente. Añadir `result` con:
- `homeGoals`, `awayGoals`: enteros no negativos (marcador final, incluida prórroga cuando corresponda, sin sumar tandas).
- `homePenalties`, `awayPenalties`: ambos null si no hubo tanda documentada; ambos enteros no negativos distintos si está documentada. En serie de dos partidos puede existir tanda aunque el marcador de ese partido no sea un empate.
- `source`: URL oficial concreta del resultado, nunca deducido del horario, de una nota de prensa o de una clasificación. Conservar también la fuente de programación `fixture.source`.
- `confirmedOn`: fecha de revisión del resultado en Chile, no anterior al encuentro ni posterior a `checkedOn`. No añadir resultados a encuentros futuros, aplazados, anulados o sin marcador verificado.

**Clasificaciones:** `standings` tiene una entrada por los cuatro identificadores de competición. Cada entrada incluye `status` (`pending`: aún sin tabla, `published`: publicado, `not_applicable`: fase de eliminación directa con `phase` y `source` oficiales) y `tables` (array). Se conservan tablas de fases previas si la fase actual no admite clasificación. Para una clasificación publicada, guardar:
- `id` estable para la fase/grupo, `phase` (etiqueta oficial), `asOf` (fecha de referencia o consulta de esa tabla), `source` oficial concreta, `coverage` (`complete` si consta la tabla completa de la fase/grupo relevante de la UC, `partial` si solo se publica un extracto con posiciones oficiales) y `rows`.
- Cada fila contiene `team` (ID registrado en teams, añadir rivales sin escudo con crest y source null), `rank` (posición oficial positiva), `points` (puntos oficiales incluidos descuentos), `played`, `wins`, `draws`, `losses`, `goalsFor`, `goalsAgainst`, `goalDifference`. Los últimos siete campos son null cuando la fuente no los publique. No calcular una clasificación nacional desde los partidos de la UC ni inventar posiciones o puntos. La tabla debe contener la fila UC; las pruebas comprueban coherencia, unicidad, cobertura y procedencia.
- Mantener un registro actualizado por ID de tabla (no crear una tabla nueva por cada jornada); conservar las fases previas y no actualizar `asOf` o `checkedOn` por una consulta sin novedades materiales. La primera fase Sudamericana 2027 es una eliminatoria ida y vuelta, por eso inicia como `not_applicable`. No afirmar que una fase de grupos está programada para UC hasta confirmación.

La revisión programada existente puede generar un único PR si cambia el calendario, un resultado o una tabla oficial. Solo modifica el módulo de datos puro de calendario, salvo la extensión V7.3 documentada abajo. Sigue requiriendo revisión y merge manual; no consulta ni escribe D1, no instala dependencias ni cambia el pipeline. Las pruebas con marcadores sintéticos viven exclusivamente en tests, no en los datos publicados.

### Estadísticas individuales y comparación por posición (V7.3)

La interfaz incorpora una sección de comparación y actualiza las fichas de jugadores. Separa temporada, competición y, en la comparación, posición. Compara jugadores vigentes, refuerzos y renovaciones oficiales, sin sumar rumores o cantera no oficializada. La temporada 2027 es la única disponible inicialmente. No hay cifras 2026 importadas; un histórico futuro requiere sus propios resultados, fuentes e identidades conciliadas.

**Contrato del archivo `public/player-stats-data.mjs`:** prefijo exacto `export const playerStatsData = `, objeto JSON puro, punto y coma final. Contiene `schemaVersion: 1`, `checkedOn` (día de Chile de la última modificación material) y `seasons`, con clave de año y objeto `{matches: []}`. En 2027, cada registro en matches:
- `fixtureId`: ID de un encuentro de UC ya registrado con resultado final oficial y estado played en `calendar-data.mjs`. Exactamente una ficha por partido; incorporar o corregir haciendo unión por ID, nunca duplicando. No inventar partidos.
- `checkedOn`: día de Chile de la revisión del registro, no anterior al partido ni posterior al checkedOn global.
- `sources`: arreglo no vacío de enlaces HTTPS oficiales concretos. Priorizar fichas oficiales del organizador, informes arbitrales enlazados desde ellas y publicaciones del club. Registrar los enlaces de evidencia de todas las métricas. Una noticia de prensa, una alineación probable o una tabla de goleadores incompleta no prueba las cifras de otros jugadores.
- `appearanceCoverage`: complete solo si existe evidencia de todos los jugadores UC que participaron efectivamente (titulares y sustitutos utilizados); partial si no. No confundir convocados, suplentes no utilizados y participantes. `disciplineComplete`: true solo si se verificaron todos los eventos disciplinarios relevantes de UC, incluidos jugadores en banca; false si no.
- `players`: filas por `playerId` estable de `data/editorial.json`, identificado inequívocamente. No crear jugadores ni modificar el mercado desde este proceso. Cada fila tiene `matches` (1 si jugó, 0 por no jugar explícitamente verificado), `starts`, `minutes`, `goals`, `assists`, `yellow`, `red`, `cleanSheets`, `saves`, `goalsConceded`. Todos estos campos deben existir; usar enteros no negativos o null (excepto matches, siempre 0 o 1). Starts es 0 o 1 si se conoce. Las métricas de arquero pueden ser null para jugadores de campo. No asignar autogoles al goleador UC ni sumar tandas. Registrar minutos, asistencias, atajadas y goles recibidos del arquero únicamente con evidencia individual suficiente; no convertir el minuto de sustitución a minutos jugados si no consta una convención verificable. Valla invicta individual solo si la fuente la atribuye inequívocamente. No asumir una tarjeta o asistencia cero por silencio de una fuente parcial.
- Si existen jugadores no identificados o datos incompatibles, no declarar cobertura completa; preservar hechos anteriores y pedir revisión si es material. Los datos de otros clubes no se agregan a las estadísticas UC.

Cada métrica se suma desde partidos verificados, sin duplicar jugadores por encuentro. Las ausencias de una ficha completa de participaciones se interpretan como no participación para estadísticas de juego; para tarjetas se exige cobertura disciplinaria completa. Los registros parciales muestran asterisco en el total conocido; — significa sin evidencia. Los partidos con fecha transcurrida pero sin resultado oficial también reducen la cobertura. La temporada futura muestra cero antes de iniciarse el año de competición, y el dato desconocido no se transforma en cero durante la temporada. Goles y asistencias por 90 se calculan solo si sus propios datos y minutos están completos sobre los partidos conocidos y los minutos son positivos. La cobertura no garantiza que estén incorporados todos los partidos reales de la competición. Los enlaces de fuentes por partido aparecen en la ficha individual.

**Actualización programada:** mantener el monitor de calendario existente y sus condiciones V7.1/V7.2. Solo cuando `public/player-stats-data.mjs` y `tests/player-stats.test.mjs` estén en main, puede proponer cambios de métricas verificadas en ese archivo. Si la misma revisión requiere un resultado o calendario nuevo, un solo PR con ambos módulos de datos puros; de lo contrario solo el que corresponda. No se autoriza tocar perfiles, mercado, workflows, D1 ni infraestructura. Preservar registros anteriores frente a fuentes incompletas; corregir únicamente con evidencia concreta; sin novedades materiales, no actualizar fechas ni generar PR. Un PR abierto se conserva y no se duplica. El propietario revisa y fusiona manualmente. V7.3 no necesita servicios de pago ni dependencias adicionales.

### Histórico de competición y jugadores 2026 (V7.4)

- `public/history-data.mjs` es una exportación JSON pura (`historyData`), independiente del calendario y estadísticas actualizables 2027. Incluye 54 resultados UC (30 Liga, 8 Copa Chile, 6 Copa de la Liga, 8 Libertadores y 2 Supercopa), las tablas oficiales correspondientes y registros individuales parciales. Desde V7.5 las fichas usan una nómina histórica independiente; véase el contrato siguiente.
- El selector de temporada separa las competiciones y conserva 2027 como valor inicial. El histórico no modifica el próximo partido, la formación o el mercado de 2027. Los penales se mantienen separados del marcador. Las fechas internacionales se muestran sin hora cuando no hay conversión local inequívoca; los horarios nacionales se guardan en UTC a partir de America/Santiago. Las tablas conservan los campos no publicados como null.
- Las fuentes son el archivo 2026, fichas oficiales y planillas Sub-21 de Campeonato Chileno/ANFP, publicaciones concretas de Cruzados y actas oficiales de los ocho encuentros de CONMEBOL. Las actas aportan titularidad, sustituciones verificadas, goles y tarjetas de los jugadores identificados. Para Bernedo, que disputó completos los ocho partidos, permiten comprobar goles recibidos y vallas invictas. No se deducen minutos exactos de las sustituciones. Las fichas individuales oficiales son incompletas; la planilla Sub-21 solo aporta celdas numéricas confirmadas, no convierte blancos en ausencias. V7.5 incorpora también futbolistas históricos documentados, con sus identificadores propios. En el módulo histórico, cada fila conserva también sus fuentes específicas; los partidos no registrados no se interpretan como ausencias.
- `officialTotals` es excepcional: cada entrada tiene `playerId`, `competitionId`, `metric`, `value`, `source` y `checkedOn`. Solo para totales finales explícitamente publicados de una competición con resultados completos. El total sustituye la suma parcial de esa competición (no se suma doble); todas las competiciones siguen mostrando asterisco si cualquier cobertura falta. Las tasas por 90 requieren métricas y minutos completos. Ejemplo: 28 partidos y 30 goles de Zampedri en Liga, según la Gala Crack ANFP; 4 goles en Libertadores según CONMEBOL.
- El archivo histórico no está sujeto al monitor automático de 2027. Cualquier revisión histórica posterior requiere evidencia oficial y revisión del propietario. No se cambian fuentes de mercado, flujos ni infraestructura.

### Planteles históricos por temporada (V7.5)

- `public/historical-roster-data.mjs` es una exportación JSON pura (`historicalRosterData`): `schemaVersion:1`, `seasons[year]` con `checkedOn`, `coverage`, `sources` y `players`. Las filas contienen `id`, `name`, `roles` (grupo de registro POR/DEF/MED/DEL), `number`, `numberContext`, `sources` y `departureSource` (URL oficial o null). Identidades del histórico independientes de los estados de mercado; se reutiliza el ID exacto si el futbolista coincide con el registro vigente. El dorsal es una referencia al registro indicado, no se presume un número único entre competiciones. Una inscripción no prueba que el futbolista haya participado.
- 2026: 45 futbolistas documentados, nómina parcial (inscripciones de CONMEBOL, nómina de Cruzados y actas nacionales); incluye las 11 salidas comunicadas por el club al terminar 2026. No se afirma exhaustividad ni inscripción para 2027. Los grupos posicionales se mantienen amplios según el registro publicado, sin inferir puestos tácticos precisos. Los exjugadores no entran al motor de formación, mercado ni estadísticas vigentes.
- `history-data.mjs` amplía el respaldo de 2026: 50 de los 54 encuentros con algún dato individual, 8 actas de Libertadores con alineaciones completas y eventos, y 31 informes nacionales con participaciones/titularidades explícitas (20 con goles reconciliados al marcador). Las actas nacionales conservan cobertura parcial: no se deducen minutos de cambios ni ceros por ausencia en registros incompletos. Se conservan totales oficiales y mediciones anteriores. Las estadísticas de jugadores sin registro histórico no se rellenan con ceros.
- La comparación filtra por temporada, competición y posición registrada. Ordenar por una métrica prioriza totales completos, luego parciales y finalmente desconocidos; no es un ranking absoluto de rendimiento. La ficha histórica abre en la temporada y competición seleccionadas y ofrece comparación entre temporadas; usa — si no hay registro en la nómina de esa temporada o si la competición no corresponde. Los ceros de pretemporada siguen distinguidos de estadísticas jugadas.
- Fotografías: se reutilizan únicamente las imágenes locales licenciadas de identidades coincidentes; los demás muestran silueta. Atribuciones permanecen en el botón de información. No se descargan nuevas imágenes en esta revisión. El calendario, el mercado, las estadísticas y los automatismos de 2027 permanecen independientes.


### Análisis de rendimiento (V7.6)

- `performance.mjs` deriva los indicadores de los módulos de calendario, resultados e individuales ya verificados. No agrega otra fuente, ni modifica los datos históricos o el mercado. `playerMatchMetrics` usa exclusivamente fichas válidas del ámbito de competición y temporada; nunca distribuye un total oficial entre encuentros. Se conservan — para valores desconocidos, 0 para valores acreditados y los ceros de no participación únicamente cuando constan en la fila o la alineación completa.
- La ficha del jugador incorpora evolución cronológica por partido (minutos, goles, asistencias), con cobertura explícita de cada métrica, selección del encuentro, detalle de titularidad/participación y vínculo con su fuente oficial. Los resultados no validados no se grafican como partidos jugados; su cantidad se informa separadamente.
- En estadísticas, seleccionar una posición permite comparar dos jugadores distintos de la misma temporada, competición y grupo posicional. Cada barra muestra el total y su cobertura; las barras rayadas indican parciales, los desconocidos no tienen barra. Los totales oficiales finales se mantienen en la comparación, pero no se imputan a los partidos del gráfico cronológico. No se calcula un ranking de calidad ni se comparan directamente totales parciales.
- El balance colectivo desglosa la condición nominal local/visita según `home` / `away` de los partidos verificados. Incluye PJ, victorias, empates, derrotas, GF/GC, promedios y porcentaje de victorias; los encuentros en sede neutral conservan su localía nominal y las tandas de penales se mantienen fuera del balance. Una división sin encuentros no tiene porcentaje ni promedio. La cobertura incompleta se indica de forma visible.
- El modelo táctico V6 mantiene las prioridades, asignaciones únicas y criterio base de profundidad. Como señal secundaria experimental **de continuidad competitiva**, toma exclusivamente PJ completos de la Liga de Primera inmediatamente anterior, para el plantel actual oficial documentado en esa temporada. Exige calendario de Liga completo, todos los resultados validados, al menos 12 partidos conocidos y totales completos para todos los jugadores asignados. Si falla cualquier condición (incluidas altas nuevas sin registro UC, pendientes o cobertura parcial), el ajuste es 0. Si se cumplen y una posición no está cubierta según el criterio táctico, se añade al puntaje base para ordenar dentro de su misma prioridad: `round(10 * max(0, (0.5 - promedioPJ / partidosLiga) / 0.5))`, con tope final 100. Si la posición está cubierta no se añade puntaje. El promedio usa participaciones de los jugadores, sin asumir que jugaron en su posición actual. El umbral de 50%, mínimo de 12 encuentros y máximo de 10 puntos son supuestos heurísticos, no una evaluación oficial ni una medida de calidad, rendimiento externo, lesión o disponibilidad. Con los datos actuales de 2026 no se modifica ninguna prioridad ni puntaje de V7.5. La UI muestra la cobertura y explica cuándo no procede el ajuste.
- Sin dependencias, servicios de pago ni cambios de workflows, almacenamiento o automatismos.


### Usabilidad del gráfico por partido (V7.6.1)

- La evolución individual abre en el encuentro más reciente con valor verificado para la métrica seleccionada (un cero acreditado también es válido); si no existe ninguna medición, usa el encuentro más reciente con resultado oficial, sin inventar un valor. Al cambiar de métrica mantiene el partido seleccionado si hay dato; en caso contrario selecciona el último valor conocido, o conserva la selección si toda la métrica está ausente.
- Las flechas permiten recorrer los encuentros cronológicamente, incluidos los que no tienen medición. Se informa el número de partido dentro del filtro. Al seleccionar un encuentro o desplegar el gráfico, se centra su marca en el área horizontal sin desplazar verticalmente la ficha; el detalle y la selección se mantienen sincronizados. La navegación manual por desplazamiento horizontal permanece disponible.
- Las etiquetas se simplifican a Local y Visitante; se conserva la aclaración de localía nominal en el balance colectivo. No se cambian datos, criterios deportivos ni cálculos.

### Historial de enfrentamientos por rival (V7.7)

- Los antecedentes se calculan a partir de los resultados oficiales existentes en los calendarios de cada temporada disponible (actualmente 2026 y 2027); no constituyen un historial de todas las épocas.
- Filtros independientes de rival, temporada y competición en **Competición y rendimiento**. Se muestran el balance UC, goles, diferencia, victorias porcentuales, localía y los últimos cinco encuentros, con acceso a los anteriores y fuentes oficiales por partido.
- El próximo partido incluye un resumen ante su rival y un acceso directo al historial correspondiente, sin modificar el calendario ni el mercado.
- Identidad por ID de equipo, sin mezclar homónimos. Los partidos programados, cancelados o sin resultado validado no cuentan. Los penales se registran aparte; local/visitante es nominal y la cobertura pendiente o parcial se advierte. Sin partidos verificados la tasa de victoria es desconocida.
- `head-to-head.mjs` deriva estos datos sin escribir en los módulos de datos puros; `head-to-head-ui.mjs` presenta los resultados. No requiere dependencias, servicios externos, cambios de infraestructura ni nuevas tareas programadas.

### Análisis previo al partido (V7.8)

- Sección independiente para el próximo encuentro conocido con rival y fecha verificada; acceso desde la tarjeta del próximo partido. Presenta la forma UC de los últimos cinco resultados oficiales, comparación de ataque y defensa frente al promedio de liga, once del sistema/escenario elegido y jugadores destacados cuya métrica individual es completa. No se atribuye una forma reciente al rival sin una serie independiente de resultados. El once no es oficial.
- Compara ambos equipos en **una misma tabla oficial de Liga de Primera**, de la temporada del encuentro o la anterior, publicada antes del encuentro y disponible al corte de revisión. Se requiere tabla completa, al menos diez equipos con diez partidos como mínimo, datos coherentes y totales UC de PJ/V/E/D/GF/GC reconciliados con los resultados oficiales. GC se puede derivar exactamente de GF − DG cuando no se publica directamente; el promedio de liga usa GF totales / apariciones de equipos en partidos. Se comprueban los balances de goles y resultados de la liga.
- Modelo experimental Poisson independiente de goles a 90 minutos: media UC = (GF/PJ UC en su localía nominal) × (GC/PJ rival en liga) / promedio de liga; media rival = (GF/PJ rival en liga) × (GC/PJ UC en su localía nominal) / promedio de liga. Exige al menos diez encuentros verificados de la UC en esa localía. No usa localía específica del rival porque no está registrada, ni planteles, lesiones, entrenador o resultados de otras competiciones como un ajuste predictivo. Los porcentajes enteros se asignan por resto mayor y suman 100. No se calcula clasificación de una llave, prórroga ni penales.
- Sin evidencia suficiente no se presentan probabilidades. El modelo no ha sido calibrado mediante pruebas retrospectivas y se identifica como referencia experimental, no pronóstico oficial. La estimación ante La Serena en febrero de 2027 utiliza la Liga de Primera 2026, no el rendimiento de la temporada 2027.
- Los jugadores destacados requieren condición oficial, pertenecer al once de referencia y tener métricas positivas completas de la liga de referencia. No se comparan totales parciales ni se usa el resultado del modelo para modificar el once, mercado o prioridades de contratación.
- `match-preview.mjs` y `match-preview-ui.mjs` calculan y presentan el análisis sin escribir en los módulos de datos. Sin nuevos servicios, dependencias, tareas programadas, modificaciones al calendario o despliegue automático adicional.

### Archivo de liga completo y evaluación retrospectiva (V7.9)

- `public/league-history-data.mjs` es un objeto JSON puro e independiente del calendario actual, del mercado y del histórico individual UC. Registra los 240 marcadores y fechas efectivamente publicados por el Campeonato Chileno para Liga de Primera 2026 (16 equipos, 30 fechas, 676 goles). Fuente de resultados: https://www.campeonatochileno.cl/pagina-2026/ ; tabla: https://www.campeonatochileno.cl/table/liga-de-primera-grupo-1/ . No se añaden horas desconocidas, no se deducen marcadores de la clasificación y se usa la fecha real, no necesariamente el orden de jornada.
- El archivo exige los 240 cruces dirigidos únicos, 15 localías y 15 visitas por club, una aparición de cada equipo por jornada, resultados enteros y fechas válidas, reconciliación exacta de PJ/V/E/D/GF/GC con los 16 registros de la tabla oficial y coincidencia exacta de ID, rivales, marcador y fecha con los 30 partidos UC existentes. Si falla, no se publica el análisis alternativo ni el historial de liga completo. Se conservan los datos y el modelo de referencia V7.8.
- El explorador plegable de competición permite seleccionar cualquiera de los 16 equipos y filtrar localía; la previa compara forma de liga (últimos cinco, más reciente primero) y localías de los dos equipos cuando la temporada de referencia coincide con el archivo disponible. El menú incluye acceso a Previa.
- Variante experimental V7.9: tasas de ataque y defensa en la localía relevante de ambos equipos, suavizadas hacia su media general mediante cinco partidos equivalentes; mezcla fija 85% de tasa suavizada y 15% de los últimos cinco partidos de liga. La media Poisson por equipo combina su ataque y la defensa rival, normalizada por la media de goles de liga en la localía correspondiente. Requiere 80 partidos de liga previos, diez de cada equipo y diez en cada localía relevante. Se excluye todo resultado del mismo día o posterior al encuentro. Si no hay archivo comparable, se mantiene exclusivamente V7.8.
- Evaluación retrospectiva sin usar resultados del encuentro ni de fechas posteriores: mismos partidos elegibles para V7.8 (UC como referencia en sus partidos, local en los demás), V7.9 y frecuencia previa V/E/D del equipo local de toda la liga. Se muestran acierto del resultado de mayor probabilidad (empates de probabilidades con crédito fraccional), Brier multiclase (suma de tres errores cuadrados, 0–2) y pérdida logarítmica natural (probabilidades truncadas a 1e−15 solo en el cálculo de esta métrica), más comparaciones retrospectivas ante rivales UC. No son predicciones emitidas históricamente.
- Resultado de la muestra fija: 75 de 240 partidos elegibles, 10 de la UC, entre 31-08 y 06-12-2026. V7.8: 54,7% de acierto, Brier 0,637, pérdida logarítmica 1,065. Variante V7.9: 49,3%, 0,667 y 1,107. Frecuencia previa de liga: 52,0%, 0,620 y 1,032. La alternativa **no demuestra una mejora** y el benchmark simple obtiene mejores pérdidas que ambos modelos Poisson. No se elige ni ajusta un modelo con esta misma muestra; V7.8 sigue como referencia experimental y V7.9 se muestra en paralelo.
- La evaluación no prueba precisión futura en Sudamericana ni calibra probabilidades; requiere temporadas adicionales y una validación prospectiva independiente. Sin nuevos servicios ni dependencias. No se modifica la programación automática, el calendario activo, la infraestructura ni los estados de mercado.

### Navegación e identidad visual (V8.0)

- Ocho vistas independientes: Inicio (resumen de mercado, próximo encuentro, último resultado oficial y noticias revisadas), Plantilla (once, banca, alternativas, cantera y recomendaciones tácticas), Mercado (tabla filtrable y radar), Competición (próximos encuentros, resultados, clasificación y localía), Estadísticas, Análisis (previa y evaluación retrospectiva), Histórico (temporadas, enfrentamientos y archivo completo de liga), y Noticias.
- Las rutas de hash funcionan sin cambios en el servidor ni redirecciones. Se conserva una sola instancia de cada control y de la ficha de jugador; cambiar de vista no reinicia los filtros ni la formación. Los enlaces anteriores a `#analisis-previo`, `#enfrentamientos`, `#historial-liga` siguen funcionando; este último abre el detalle de la liga. Las tarjetas de mercado de Inicio llevan a la tabla con el filtro correspondiente. El último resultado oficial de Inicio enlaza a su temporada real y no se cuenta como resultado de la temporada actual.
- El calendario de próximos encuentros se alimenta de las mismas funciones verificadas de calendario de V7.1/V7.2. No modifica sus registros, ni agrega programación, resultados o datos estadísticos. Los accesos históricos seleccionan explícitamente la temporada correspondiente en los controles existentes.
- Nuevo monograma vectorial original DC: fondo blanco, franja azul, letras rojas mayúsculas angulares con borde blanco y contorno cuadrado de esquinas continuas. `public/logo.svg` es el original editable; `favicon.png` (512×512) y `apple-touch-icon.png` (180×180) son exportaciones locales del mismo dibujo. No requiere tipografías, imágenes ni servicios externos.
- El menú indica la vista vigente con `aria-current="page"`, admite navegación atrás/adelante, enlaces directos y disposición adaptable a pantallas pequeñas. La aplicación conserva todas las funciones, datos históricos y modelos existentes y no añade dependencias ni altera la infraestructura, el pipeline o las automatizaciones editoriales.

### Rendimiento, SEO y PWA (V8.1)

- Inicio presenta solo el resumen, último resultado, noticias destacadas y próximo encuentro. El DOM de las otras vistas se crea al abrirlas; los cambios de datos invalidan las vistas sin reconstruir las ocultas. La previa breve reutiliza exactamente la fórmula V7.8, sin ejecutar el backtest ni las estadísticas individuales. La vista Análisis sigue mostrando las dos variantes, las fuentes y la evaluación original. La actualización periódica se pausa cuando la pestaña está oculta y se reanuda al volver o recuperar conexión. Los módulos de datos todavía se cargan inicialmente por sus dependencias compartidas.
- Menú móvil con botones de 44 px, controles de selección y búsqueda más cómodos, foco de teclado visible, zonas seguras laterales y respeto por movimiento reducido. Se conserva la navegación de V8.0, filtros y fichas; la landing con fotografías y el rediseño visual quedan para V8.2.
- Título, descripción, idioma es-CL, metadatos Open Graph y Twitter, tarjeta social original de 1200 × 630 px (`social-card.svg` es su fuente editable). El script de configuración ya invocado por el despliegue genera el enlace canónico, las URL absolutas de imagen y un sitemap del inicio utilizando la variable existente `RADAR_URL` (origen HTTPS, sin ruta ni credenciales). No se inventa el dominio; el checkout local sin esa variable conserva metadatos básicos y no genera sitemap. `robots.txt` permite rastreo público y excluye `/api/`. Las rutas hash siguen siendo vistas de una sola página: no se anuncian ocho URL indexables. No se solicita indexación automáticamente ni se garantiza posición en buscadores.
- PWA de instalación opcional: manifiesto con iconos locales de 192/512, variante maskable y accesos rápidos. Desde V8.2.1 las instrucciones de instalación están al final de Inicio; en navegadores que ofrecen el evento de instalación aparece el botón. iPhone puede usar Compartir → Agregar a pantalla de inicio. El service worker en HTTPS guarda exclusivamente una página de desconexión y su icono. Conserva la consulta en red del portal y de la API; no almacena módulos deportivos, snapshot, noticias ni resultados como datos vigentes. Si la conexión falla dentro de una sesión abierta se conserva la identificación de datos de demostración o de la última consulta, según corresponda.
- Validación local: `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`. Después de desplegar, revisar `/manifest.webmanifest`, `/sw.js`, `/robots.txt`, `/sitemap.xml`, el HTML con metadatos absolutos, la instalación efectiva en dispositivos reales y el comportamiento sin internet. No se cambian workflows, secretos, D1, servicios ni cuotas.

### Portada editorial y experiencia móvil (V8.2)

- Inicio incorpora una fotografía real del Claro Arena durante el partido inaugural (Beto Comunicaciones, 23-08-2025, Wikimedia Commons, CC BY-SA 4.0). Los dos WebP locales de 640 y 1000 px suman aproximadamente 209 KiB; el navegador elige una variante mediante `srcset`. La atribución accesible desde el icono de información de la portada incluye enlace al original, licencia y modificaciones; detalle en `public/media/README.md`. No hay hotlink, fuentes ni imágenes externas en tiempo de ejecución. Se conserva un fondo azul con texto legible si la imagen no carga.
- Portada prioriza el próximo encuentro y el último resultado oficial, seguido por indicadores de mercado, últimas tres noticias editoriales y accesos a plantilla, estadísticas, análisis e histórico. El calendario desplegable, antecedentes y estimación experimental siguen disponibles; el registro de corte editorial e ingesta se conserva al final de Inicio.
- Cuenta regresiva local en `public/home.mjs`: solo para un partido futuro con estado `scheduled`, hora UTC válida y fuente deportiva oficial concreta. Calcula días, horas y minutos sin consultar API, se actualiza cada 30 segundos exclusivamente con Inicio visible y no presenta hora ficticia para fechas parciales, encuentros aplazados o cancelados. Al pasar el inicio, se selecciona el siguiente encuentro futuro conforme al calendario, sin inferir un resultado. El cálculo depende del reloj del dispositivo y el calendario puede ser parcial o reprogramarse.
- Menú móvil de una fila desplazable con objetivos de toque de 44 px y desplazamiento local hasta la pestaña activa; conserva las ocho vistas y sus enlaces hash, historial de navegación, estado de filtros e identidad PWA de V8.1. En pantallas anchas se mantiene el menú completo. No modifica modelos, datos, API, infraestructura, SEO ni service worker. El rediseño de vistas interiores queda para una fase posterior.

### Limpieza visual (V8.2.1)

- Los créditos de la fotografía permanecen accesibles desde un botón de información discreto sobre la portada; se elimina la línea de atribución bajo la imagen. El pie de página contiene únicamente el nombre y la declaración de independencia. El corte editorial y última ingesta permanecen en Inicio, junto a las instrucciones opcionales de instalación PWA fuera del pie de página. No se alteran los datos ni las funcionalidades.

### V8.3 — interfaz interior
Sistema visual de las siete vistas interiores: encabezados, paneles, cancha, tarjetas, tablas, probabilidades y controles móviles. Conserva la portada V8.2.1, los identificadores DOM, los retratos con créditos y toda la lógica deportiva. Sin dependencias nuevas.

### V8.4 — Identidad de clubes y fuentes de mercado

- 16 escudos locales del archivo Liga 2026 (14 nuevos, máximo 192 px por lado, sin deformación). Procedencia y alcance del uso identificativo en `public/crests/README.md`. El módulo histórico conserva sus registros originales, solo cambia la información de escudos de los equipos. No se presume que esos 16 clubes integren la Liga 2027.
- `team-identity.mjs` unifica los escudos y nombres en calendario, resultados, clasificación, historial de liga, enfrentamientos y previa. Si un equipo del calendario futuro carece de escudo, puede reutilizar el del histórico solo por ID exacto. Si no hay imagen o falla la carga, aparecen las siglas. Las imágenes son locales y no se modifica la CSP.
- César Luis Merlo (https://x.com/CLMerlo) está incluido como fuente de mercado no oficial en Noticias. La tarea horaria Mercado UC 2027 ya contempla revisar prioritariamente sus publicaciones originales y artículos. Si X no permite leer la publicación, no se presupone su contenido. Se añade una búsqueda RSS de descubrimiento de artículos relacionados con Merlo en medios reconocidos: mantiene la misma clasificación de prensa y deduplicación existentes, no atribuye automáticamente autoría al periodista y no constituye un feed directo de X. No hay API de X, scraping, ni servicios de pago añadidos. Ningún reporte cambia estados automáticamente; las oficializaciones requieren evidencia original de Cruzados y revisión editorial.

### V8.4.1 — Escudos, competiciones, transmisiones y tabla

- Los escudos de resultados quedan confinados a una caja de tamaño fijo, con imagen contenida y sin cambiar la proporción. Los seis logos de competición son locales; procedencia en `public/competitions/README.md`. El nombre sigue visible aunque falle una imagen.
- La tabla final verificada de Primera 2026 distingue campeón, clasificados a Libertadores o Sudamericana y descendidos. Los destinos confirmados (incluidas reasignaciones y copas) provienen del organizador; no son bandas de posiciones genéricas. Las tablas de otros años o torneos no adoptan los colores sin evidencia de sus propios reglamentos/cupos. Las etiquetas y enlaces explican el color, y la fila UC conserva su énfasis.
- `public/broadcast-data.mjs` es un módulo de datos puro: prefijo exacto `export const broadcastData = `, objeto JSON, punto y coma final. `matches` es un objeto indexado por ID exacto del calendario o histórico. Cada registro incluye `home, away, competitionId, kickoff` (UTC exacta que coincide con el fixture), `tv, stream` (listas de cadenas no vacías, al menos un medio), `source` (URL HTTPS de la programación concreta en Chile). Si se reprograma, el anuncio antiguo no se muestra hasta verificar la nueva programación. No inferir un canal de los derechos generales. `rights` contiene el contexto por torneo y ciclo, nunca confirma la emisión de un encuentro. Si no hay programación específica, se muestra «Transmisión por confirmar (Chile)». La fuente del último encuentro 2026 es una nota informativa de La Tercera, no un acta deportiva.
- La actualización programada puede proponer únicamente datos de transmisiones 2027 cuando el módulo y `tests/competition-extras.test.mjs` estén desplegados; conservar los límites y aprobación manual del monitor de calendario. Para nuevas transmisiones usar fuentes originales de operadores/organizador/club que identifiquen ambos equipos, fecha/hora, competencia y canal/plataforma para Chile. Mantener el histórico y los derechos previos; no inventar, no copiar información de otros territorios. No alterar horarios ni resultados sobre la base de una parrilla televisiva.

### V8.5 — Recorrido de copas y eliminatorias

En Competición, el selector de la tabla también controla «Fases y eliminatorias».
El módulo puro `public/cup-data.mjs` contiene formatos documentados, por temporada,
con sus fuentes reglamentarias. No se heredan reglas entre temporadas. Históricos
2026: Copa Chile, Copa de la Liga, Libertadores y Supercopa. 2027: Sudamericana
(primera fase, grupos, playoff, octavos, cuartos, semifinal y final) y Libertadores
(fases 1–3, grupos y eliminación directa, si se incorpora al calendario UC).
Los formatos nacionales 2027 no se muestran hasta verificación. El recorrido es de
la UC, no una llave completa de todos los clubes de la competición.

`public/cup.mjs` deriva los cruces desde IDs estables y partidos del calendario.
La fase del fixture debe coincidir con el nombre de la fase del formato (ej. Primera
fase, Fase de grupos, Playoff de octavos de final, Octavos de final, Cuartos de final,
Semifinal, Final; para Libertadores Fase 1, Fase 2, Fase 3), con sufijos
` · Ida` / ` · Vuelta` para eliminatorias a dos partidos. Los encuentros de grupos
usan `Fase de grupos · Fecha N`. Solo se presentan ganadores cuando todas las partes
de una llave válida tienen resultado oficial, con localías recíprocas en ida/vuelta,
orden temporal consistente y penales exclusivamente ante empate global. Un marcador
parcial no determina clasificación; no se crean fechas, rivales ni partidos ficticios.
La clasificación por grupos se deriva de la tabla oficial completa, cuatro equipos,
seis partidos por equipo y fase `Grupo X · Clasificación final`. Una tabla parcial
o sin confirmación de cierre conserva colores neutros. Mantener las tablas previas
al avanzar de ronda. Los colores indican destinos de grupo, no predicciones.
Si se confirma una fase o formato no compatible aún, proponer datos solo cuando
el contrato permita representarlos sin ambigüedad; para ampliar reglas, revisión
manual previa del módulo y pruebas. No se modifica automáticamente cup-data.mjs.
Las automatizaciones continúan proponiendo cambios de datos únicamente, usando los
mismos controles de fuentes, PR y aprobación humana. No se modifica el modelo de
predicción, D1, mercado, estadísticas ni los resultados históricos.

Pruebas: `tests/cup.test.mjs` y flujo de selección de temporada/competición en
`tests/app.test.mjs`.

### V8.8 — Tablas históricas completas y rankings verificables

- La vista Competición completa los campos faltantes de Primera 2026 a partir
  de los 240 resultados reconciliados del archivo de liga y los del Grupo D
  de Libertadores 2026 a partir de sus 12 partidos. Los seis cruces ajenos
  a UC están documentados con dos páginas oficiales CONMEBOL por partido en
  `public/standings-evidence.mjs`. Copa Chile y Copa de la Liga 2026 ya tenían
  todos los campos publicados. No se alteran las tablas fuente, posiciones,
  puntos, resultados UC, zonas ni el modelo predictivo. El asterisco y el
  desplegable indican valores derivados y sus enlaces de evidencia. Si falla
  la reconciliación, permanecen los campos originales sin completar.
- En Estadísticas, los filtros existentes determinan seis rankings: goles,
  asistencias, minutos, titularidades, goles/90 y asistencias/90. Hasta cinco
  posiciones con empates incluidos; los valores iguales comparten puesto.
  Solo se ordenan valores positivos completos para los partidos conocidos.
  Para tasas se requieren al menos 450 minutos completos (criterio editorial,
  no reglamentario). Se informa número elegible, parcial, desconocido, cero y
  bajo mínimo según corresponda. No se presenta un ranking de pretemporada ni
  se atribuyen ceros a jugadores sin registro. Los enlaces de jugador abren
  la ficha existente con la temporada y competición seleccionadas. Una
  nómina histórica parcial no representa a todos los futbolistas del torneo.
- Pruebas: `tests/standings-evidence.test.mjs`, `tests/player-rankings.test.mjs`
  y pruebas de integración de la interfaz. Los datos de la fuente no se
  sustituyen por estimaciones y no hay modificación de infraestructura.

### V8.8.1 — Cobertura continental y tarjetas compactas

- Rankings en tres columnas (dos y una en pantallas menores), tarjetas de altura
  natural, podio y miniaturas locales con créditos. Los totales positivos
  parciales se muestran sin puesto, por orden alfabético, como límites inferiores
  (≥); no se mezclan con las clasificaciones de cobertura completa.
- `public/continental-evidence-data.mjs` conserva los minutos de entrada/salida
  publicados en ocho alineaciones de CONMEBOL Libertadores 2026, revisados el
  29-12-2026, y cinco asistencias documentadas en crónicas oficiales (dos
  encuentros con ambos pases de gol identificados, uno con un pase identificado,
  dos sin goles). No se atribuye una asistencia sin evidencia.
- `public/continental-evidence.mjs` comprueba identidades, titulares, cambios
  recíprocos, 11 titulares por encuentro, ausencia de expulsiones UC y suma
  de 990 minutos-jugador reglamentarios por partido. Calcula una aproximación
  común con los minutos de cambio publicados, acotando el añadido a 45/90.
  Las cifras se marcan ≈, se presentan exclusivamente como minutos reglamentarios
  calculados en los rankings de Libertadores 2026 y en la ficha como información
  separada. G/90 utiliza ese mismo denominador y requiere 450 minutos; A/90 no
  se calcula si el numerador es parcial. No se mezcla con minutos oficiales
  nacionales ni se usa en modelos deportivos. Si falla la validación se
  conserva la vista de datos originales. Las asistencias se incorporan al
  alcance estadístico solo después de la fecha real de revisión.
- Las tablas de comparación y la evolución conservan las definiciones de minutos
  oficiales. La cobertura de Primera y las copas nacionales continúa incompleta.

### V8.9 — Perfiles y distribución posicional

- Cuatro fotografías históricas adicionales (Gary Medel, Fernando Zuqui,
  Eugenio Mena y Agustín Farías), con autor, fecha de la imagen, fuente,
  licencia y modificaciones en los créditos. No son retratos de la temporada
  actual. Sin una fotografía reutilizable se conserva la silueta.
- El mapa de posiciones iniciales usa los diagramas de las ocho alineaciones
  oficiales CONMEBOL Libertadores 2026 (88 titulares documentados). Se
  normaliza el sentido de ataque en local/visita y se agrupan las coordenadas
  en cinco líneas y tres zonas laterales. Cada marcador cuenta titularidades
  en la zona, no minutos, contactos, desplazamientos ni coordenadas de tracking.
- El filtro «Todas las competiciones» conserva la etiqueta y cobertura
  exclusivamente continental de esta muestra. No se infieren posiciones de
  suplentes ni se muestran datos para otros torneos. Se verifican la fuente,
  identidad y conjunto de once titulares por partido. No altera el modelo
  táctico ni los totales estadísticos.

### V8.9.1 — Cruce estadístico 2026

- Archivo de 55 partidos: la definición Chile 4 (UC 1–3 Everton, 14/12/2026) se presenta por separado de las 30 fechas de Liga de Primera.
- Se agregan actas oficiales de la definición y de la ida ante Unión La Calera por Copa Chile; se reconcilian los 15 goles de Copa Chile y los cuatro de Supercopa con las crónicas oficiales y resultados sin goles.
- Las cifras de referencia (†) están separadas de la evidencia oficial: FotMob para Liga de Primera; Excel aportado contrastado con el archivo de temporada para Copa de la Liga y asistencias de Libertadores, más apariciones/asistencias de las copas nacionales cerradas antes del corte de Soccerway. Se conserva el criterio de una fuente y no se sustituye un total oficial ni se reduce un subtotal verificado.
- La cobertura completa de una métrica en una competición no equivale a una nómina histórica completa. Los valores de referencia no se distribuyen por encuentro ni alimentan las recomendaciones tácticas o el modelo. El Excel de Copa Chile, Supercopa y resumen general presenta discrepancias; no se importa sin comprobación. Los datos aún no acreditados siguen como parciales o sin dato.

### V8.9.2 — Limpieza visual de rankings

- El indicador de fuente de referencia (†) se conserva en la tabla detallada, con la metodología y fuentes al pie. Los rankings muestran las cifras sin ese símbolo; la procedencia sigue disponible al consultar el valor. No cambia ningún dato ni cálculo.

### V8.9.3 — Rankings de acumulados disponibles

- Goles, asistencias, minutos y titularidades ordenan todos los acumulados positivos documentados (completos o parciales) sin confundir ausencia de dato con cero. Los parciales conservan ≥; las posiciones son provisionales cuando existe cobertura incompleta en la población filtrada.
- Los empates se mantienen, y un detalle desplegable muestra el resto de los acumulados positivos sin duplicados. Los indicadores de referencia (†) permanecen en la tabla y metodología al pie, no en las tarjetas.
- Las tasas por 90 minutos conservan el requisito de numerador y denominador completos y mínimo de 450 minutos. Para no mezclar convenciones, los minutos reglamentarios aproximados siguen limitados a la vista de Libertadores 2026. No se alteran datos, fuentes ni el motor de análisis táctico.

### V9.0 — API-Football: archivo histórico de referencia 2024

- Nuevo archivo independiente en **Histórico → Temporada 2024 (Referencia ·
  API-Football)**. Los 240 resultados de liga se reconcilian internamente con
  las 16 filas de la clasificación (30 partidos por equipo), no constituyen
  una verificación independiente del organizador. Se presentan además tres
  encuentros UC de Copa Chile y uno de Sudamericana. La tabla preserva los
  puntos/rangos publicados por el proveedor; no se infieren cupos.
- La fuente es una extracción aportada el 29-12-2026. La API devolvió 116
  encuentros de Copa Chile, incluidos encuentros ajenos a la UC; solo se
  publican los tres correspondientes al club. No se copia el JSON bruto,
  fotografías, claves ni URLs de retratos al sitio. Se registran hashes de
  los archivos recibidos; enlace general a la fuente del proveedor.
- 60 registros de jugadores procedentes de 3 de 4 páginas; página 4 bloqueada
  por el plan gratuito. 18 tienen PJ positivos, 18 PJ cero explícito y 24 PJ
  desconocidos. No se considera una nómina completa ni se supone que todos
  pertenecieron a la UC ese año. Por ejemplo, aparecen asistencias con PJ
  desconocidos; estos registros no compiten con los de participación positiva.
  Se conservan los nulos y no se calculan tasas a partir de esta muestra.
- Los nueve candidatos de vinculación local están revisados por ID y nombre
  completo del proveedor. No se fusionan con los perfiles oficiales. Vicente
  Bernedo aparece como 201905 en 2024 y 309608 en el listado de plantel
  consultado el 29-12-2026; no se asigna automáticamente ninguno a la ficha
  local. Las fotos existentes no cambian. El uso de retratos de terceros
  requiere comprobar autorización (https://api-sports.io/terms).
- El importador local no requiere API key ni realiza llamadas de red. Valida
  errores HTTP-200 de la API, paginación, ámbito de competición/temporada,
  duplicados, marcadores y reconciliación de resultados y tabla. El archivo
  generado se usa únicamente en el módulo de referencia, no en historial
  oficial, rankings oficiales, recomendaciones, modelo predictivo, mercado,
  calendario ni D1. Las temporadas 2022/2023 pueden procesarse con sus propios
  archivos de entrada y revisión, no se incorporan automáticamente.
- Para reproducir la importación 2024 (mantener ZIP original fuera de Git):
  `python scripts/import_api_football.py "$HOME/Downloads/datos-cruzados-api-2024.zip" --season 2024 --output public/api-football-data.mjs`
- Pruebas: `tests/api-football.test.mjs`, `tests/test_api_football.py` e
  integración en `tests/app.test.mjs`.

### V9.1 — Identidades y perfiles de referencia / presentación histórica

- Extracción de 38 fichas individuales del endpoint de perfiles, aportada el
  29-12-2026. Los datos se guardan en un módulo independiente con huellas SHA-256
  del JSON original. Se asocian 26 registros a 25 identidades locales mediante
  revisión explícita de ID y nombre completo (dos IDs de Vicente Bernedo,
  201905 y 309608, con fecha de nacimiento coincidente). Las otras fichas se
  mantienen separadas: tres asociaciones por revisar y nueve registros con
  nombre abreviado o datos insuficientes. No se enlazan Contreras ni otros
  juveniles por inicial y apellido.
- Ignacio Pérez y Matías Palavecino tienen fechas de nacimiento distintas
  del registro local; Martín Gómez requiere contraste adicional. No se
  rellenan sus fichas con valores de la API. El enlace se vuelve a comprobar
  contra el nombre y fecha local al renderizar la ficha, y queda en revisión
  ante discrepancias de nacimiento.
- La nacionalidad editorial no se reemplaza por la del proveedor. Nacimiento,
  ciudad y país de nacimiento, y nacionalidad declarada por API-Football se
  distinguen. Una diferencia de nacionalidad puede reflejar doble nacionalidad,
  naturalización o desactualización; no se presume ninguna ni se descarta una
  identidad solo por esto. Por ejemplo, en Zampedri se conserva Chile en la
  ficha local y se documenta Argentina según la API.
- Datos físicos locales prevalecen. Los faltantes de identidades enlazadas se
  muestran con la etiqueta «ref. API» en la ficha actual, y las diferencias
  quedan en un desplegable con fecha y procedencia. Edad actual derivada de
  la fecha de nacimiento y fecha de Chile; no se usa la edad reportada.
  La ficha histórica no retrotrae medidas obtenidas después de la temporada.
  No se modifican dorsales, posiciones, estados, datos de mercado, estadísticas
  o predicciones. Ni las fotos ni los datos físicos de perfiles sin enlace
  se incorporan automáticamente. Las imágenes de la API no se publican:
  falta autorización de reutilización (https://api-sports.io/terms).
- Histórico 2024: tarjetas de partido compactas con marcador centrado,
  resultados V/E/D relativos al equipo seleccionado, fase en español,
  escudos locales reutilizados por ID exacto para 12 de 18 clubes registrados,
  logo de competición de referencia y tabla con identidad visual de club.
  Los seis clubes sin escudo usan iniciales. Los logos locales son de
  referencia visual, no se atribuyen a la edición 2024. Se reutilizan
  retratos locales autorizados cuando coinciden la vinculación histórica y
  la revisión de perfil, con créditos al pie. Se preservan marcadores y
  totales del archivo V9.0.
- Importación reproducible, sin red ni API key. Mantener el ZIP fuera de Git:
  `python scripts/import_api_profiles.py "$HOME/Downloads/datos-cruzados-api-perfiles.zip" --checked-on 2026-12-29 --output public/api-profile-data.mjs`
- Pruebas específicas: `tests/api-profiles.test.mjs`,
  `tests/test_api_profiles.py`, `tests/api-football.test.mjs` y
  `tests/app.test.mjs`.

### V9.2 — Evidencia por partido de la UC 2024 (referencia)

- Importación independiente de los 34 partidos del archivo V9.0: 30 Liga,
  3 Copa Chile y 1 Sudamericana. Verifica IDs, fechas, competición, equipos,
  marcador, penales, XI, sustituciones y goles antes de generar el módulo.
  35 jugadores convocados, 31 utilizados, 528 participaciones, 48 goles
  conciliados con resultados y 32 asistencias documentadas (no oficiales).
- Estadísticas de jugadores y colectivas en 31 encuentros. Copa Chile carece
  de estos bloques; las alineaciones, cambios y goles sí están presentes.
  Minutos reportados sin redistribución; 482/528 participaciones con dato.
  No se interpretan nulos como cero; las asistencias de eventos dan mínimos
  cuando no existe valor explícito. Tasas solo con minutos completos y 450
  como mínimo. Las tarjetas de eventos se mantienen separadas de las métricas.
- Thomas Gillier: ID de alineación 311291 e ID de estadísticas 352295,
  reconciliados solo con coincidencia de nombre, dorsal 13 único y puesto G
  por partido. Se conserva el ID fuente. Un registro ID 0 sin minutos
  positivos permanece sin vincular. No se transfieren datos al plantel actual.
- Histórico 2024 incluye promedios con denominadores, estadísticas filtrables
  por competición, fichas accesibles desde tarjetas UC (XI, suplentes,
  formación informada, datos colectivos, individuales y cronología de
  eventos). Los 18 jugadores con diferencias entre los endpoints de liga
  se documentan en un desplegable; no se mezclan los totales originales.
  Ejemplo: Zampedri 18 goles en endpoint de temporada vs 19 en eventos
  reconciliados. Requiere contraste independiente con fuente oficial.
- Reproducible sin red ni credenciales; conservar el ZIP fuente fuera de Git:
  `python scripts/import_api_match_details.py "$HOME/Downloads/datos-cruzados-api-partidos-2024.zip"`.
  Se publican solo campos seleccionados y hash SHA-256 de cada respuesta.
  Sin cambios en D1, histórico oficial 2026, calendario 2027 ni modelo.

### V9.2.1 — Ficha de partido en ventana superpuesta

- Las tarjetas de resultados UC de 2024 abren un diálogo modal con marcador,
  fecha, competición, dos formaciones tácticas y dorsales, cronología
  comparativa por equipo, titulares y suplentes de ambos clubes, estadísticas
  colectivas y estadísticas individuales UC. El selector de fichas sigue
  disponible en el histórico. Cierre por botón, Escape o fondo, con retorno
  de foco y sin alterar los filtros de la tabla de rendimiento.
- Se amplía el archivo de referencia a schemaVersion 2: 68 onces (748
  titularidades de ambos equipos) procedentes de los mismos 34 JSON. 62
  formaciones con cuadrícula completa (31 encuentros). Los otros seis onces
  (tres partidos de Copa Chile) se muestran como listas, sin inferir
  posiciones. La cancha es un esquema, no seguimiento posicional; los
  marcadores distinguen UC y rival, no reproducen indumentaria histórica.
- El importador valida ambos onces, identidades y sustituciones por equipo.
  Los agregados UC, resultados y trazabilidad de V9.2 se mantienen
  independientes de estas alineaciones. No se agregan fotos o URLs nuevas
  ni se requieren llamadas a la API. La estadística individual sigue siendo
  UC; los datos de jugadores rivales no se incorporan al ranking.

### V9.2.2 — Identidad del histórico y novedades de mercado

- Los 18 clubes del archivo de referencia **2024** tienen un escudo local identificado por ID de API-Football. Las temporadas 2023 y 2025 no se incorporan con este cambio.
- El job horario existente de ingesta amplía las búsquedas RSS de mercado, negociaciones, salidas y menciones a César Luis Merlo/CLMerlo. Conserva la API oficial de Cruzados, filtro de medios, deduplicación y clasificación preliminar.
- Inicio, Mercado y el filtro predeterminado Recientes de Noticias muestran publicaciones revisadas y detecciones posteriores al corte, excluyendo los indicios clasificados fuera de alcance o anteriores al corte. Los filtros existentes permiten consultar todos los registros. Las detecciones se identifican como pendientes de revisión.
- No se añade una API de X, no se almacenan credenciales nuevas ni se altera la frecuencia del job. Las búsquedas RSS cubren reportes de prensa que citan a Merlo, no garantizan recuperar todos sus posts. El flujo editorial sigue separado: ninguna detección modifica jugadores, eventos o estados oficiales.
- Tras desplegar, lanzar opcionalmente `gh workflow run ingest.yml --ref main` para solicitar una ingesta inmediata y comprobar la ejecución. El portal consulta el API cuando está activo y conectado.

### V9.2.3 — Fuentes prioritarias de mercado

- Se agregan [@M_EscobarAlvear](https://x.com/M_EscobarAlvear) (prioritaria junto con [@CLMerlo](https://x.com/CLMerlo)) y [@BSampieri](https://x.com/BSampieri) (complementaria) a las fuentes visibles en Noticias y a las búsquedas de reportes en medios mediante RSS. El monitoreo horario externo también contempla las tres cuentas.
- RSS descubre artículos que mencionan las cuentas; no lee directamente X ni garantiza cobertura completa. Se conserva el filtro de medios, la revisión editorial y la confirmación oficial exclusiva de Cruzados.

### V9.3 — Radar y revisión de noticias

- Titular y alternativa usan la misma paleta de estado (vigente/oficial azul, acuerdo amarillo, negociación/rumor/renovación pendiente naranja, cantera violeta). Las camisetas, asignaciones y motor táctico no cambian.
- Mercado distingue la última comprobación RSS, el corte del plantel y la última revisión de noticias; ofrece acceso a las detecciones recientes pendientes y a nombres no vinculados. Fichas de jugadores muestran noticias vinculadas, sin asumir que varias publicaciones constituyen fuentes independientes.
- **Revisadas** incluye las noticias editoriales y detecciones con una decisión registrada. **Por revisar** contiene las detecciones recientes no revisadas y dentro del alcance (no exclusivamente las clasificadas como posibles cambios). Las anteriores al corte o fuera de alcance siguen disponibles en sus filtros. Duplicadas y fuera de alcance revisadas no aparecen en Recientes.
- Una detección no es un cambio de estado: revisar una noticia solo añade evidencia y una decisión a `data/news_reviews.json`. El despliegue envía el registro por la API editorial existente (token editorial), separado de jugadores, eventos y corte editorial. Ingest RSS no puede escribir ese registro. La revisión conserva el ID de la detección incluso si se reclasifica con nuevas reglas. Límite inicial: 150 revisiones; el API publica las últimas 150 noticias y no es un archivo completo.
- **Revisión desde GitHub:** abrir Noticias, revisar la fuente original y copiar el ID desplegando «Referencia para revisión editorial». En Actions → Review detected news → Run workflow, elegir main e ingresar ID, decisión, URL original y nota. El workflow prepara PR de un único archivo, valida y no fusiona. Verificar el enlace y aprobar el PR para que el despliegue publique la revisión. No requiere API de X ni un nuevo secreto. GitHub debe permitir crear PR desde Actions (como el flujo editorial existente).
- Decisiones: `sin_cambio`, `duplicada`, `fuera_alcance`, `propuesta_pendiente`. La última significa que todavía se requiere una propuesta editorial; **no** confirma fichaje ni ejecuta cambios de jugadores. Si el reporte es material, sigue el flujo existente de Bandeja editorial y aprueba la propuesta separada con evidencia suficiente.
- Alternativa Git Bash (solo lectura, lista de detecciones para verificar manualmente):

```bash
curl -fsS "$(gh variable get RADAR_URL)/api/state" -o "$HOME/Downloads/dc-news-state.json" && python scripts/review_news.py --state "$HOME/Downloads/dc-news-state.json" --list
```

  El script tiene modo de previsualización por defecto; con `--id`, `--decision`, `--url`, `--note` y `--apply` escribe únicamente el registro local. No se deben registrar noticias sin leer su fuente. El portal permanece de lectura pública, sin botones que permitan editar D1.

### V9.3.1 — Supercopa 2027 y estados de plantilla

La programación del organizador (29-12-2026) incorpora las semifinales Coquimbo Unido–Universidad de Chile (19 de enero, 18:30) y Colo-Colo–Universidad Católica (20 de enero, 18:30), y la final del 24 de enero sin hora ni participantes confirmados. Sede: Estadio Municipal Francisco Sánchez Rumoroso. Se muestra la competición por separado con su logo de 2027; únicamente el encuentro confirmado de la UC entra en su calendario, próximos partidos y estadísticas. La final queda condicionada a la clasificación; la transmisión no se presupone. Los estados de titulares y alternativas comparten colores y la etiqueta queda debajo del nombre.

### V9.4 — Radar editorial agrupado

- En Noticias, el radar agrupa detecciones recientes pendientes por ID de jugador. Los nombres nuevos y los titulares ambiguos se mantienen separados, sin crear perfiles. Identifica coincidencias de URL o título, prioriza confirmaciones institucionales para revisión, reportes atribuidos a @CLMerlo y @M_EscobarAlvear, y secundariamente @BSampieri. Una mención en un titular no es un tuit leído ni una fuente independiente. Un recuento de medios tampoco demuestra corroboración: varios pueden citar el mismo periodista.
- Las sugerencias son orientativas, no cambios. Si hay versiones cruzadas, asociación por metadatos o identidad ambigua, se requiere revisión humana; un titular de prensa que dice “oficial” no puede sugerir un estado oficial. Los registros ya revisados, fuera de alcance y anteriores al corte no integran esta bandeja. El listado de noticias original sigue disponible, incluidas las coincidencias.
- El workflow existente **Ingest RSS**, que se ejecuta a los 17 minutos de cada hora (UTC, sujeto a disponibilidad de Actions), genera un resumen de solo lectura en la pestaña Summary de cada ejecución satisfactoria, sin nuevos secretos ni cambios en D1. Las búsquedas de las tres cuentas siguen siendo referencias indexadas por Google News RSS, no lectura directa de sus timelines en X; las publicaciones directas se identifican solo por enlaces específicos. No se implementa scraping de X ni se contrata una API. El monitor externo horario sigue siendo independiente.
- Para descargar el estado y ver la misma bandeja en terminal (Git Bash):
  ```bash
  curl -fsS "$(gh variable get RADAR_URL)/api/state" -o "$HOME/Downloads/dc-market-state.json" && node scripts/market-report.mjs "$HOME/Downloads/dc-market-state.json"
  ```
- Si una detección puede cambiar un jugador registrado, se puede generar un borrador incompleto local tras elegir su ID y estado. El comando no modifica el repositorio ni producción. Reemplazar los valores de ejemplo por datos reales:
  ```bash
  python scripts/draft_market_proposal.py --state "$HOME/Downloads/dc-market-state.json" --id ID_DETECCION --player ID_JUGADOR --status acuerdo --reviewer "Revisión editorial" > "$HOME/Downloads/dc-market-proposal.json"
  ```
- Abrir el archivo y rellenar la evidencia original (URL específica, fuente, autor, fecha UTC, titular, resumen y nota) solo después de verificarla. Actualizar la fecha de revisión si corresponde. El borrador incompleto no pasa el validador. Para previsualizar:
  ```bash
  python scripts/apply_editorial.py --proposal "$HOME/Downloads/dc-market-proposal.json"
  ```
- Utilizar el workflow **Editorial review** existente (modo propose, JSON completado) o la bandeja editorial existente para preparar una rama/PR; solo la aprobación y fusión manual a main despliega el cambio con su evento histórico. Revisar el titular por separado mediante **Review detected news** si corresponde. Los jugadores nuevos requieren una ficha editorial con evidencia de identidad y posiciones; este borrador no la inventa. No se modifican las restricciones de este workflow ni los tokens.

### V9.5 — Propuestas editoriales automáticas y noticias móviles

- El job horario **Ingest RSS** conserva su frecuencia y permisos. Un segundo
  job, tras una ingesta satisfactoria, lee el estado público y compara corte
  y plantel completo con main. Requiere una ingesta completa y reciente
  (máximo 30 minutos); si no coincide, no prepara cambios. No usa el token
  editorial ni realiza escrituras en D1.
- Se prepara como máximo un lote automático por corte editorial. Solo
  transiciones hacia adelante de jugadores ya registrados, con nombre completo,
  titular inequívoco y fuente original que se pueda volver a consultar. Para
  estados oficiales se contrasta el permalink, título y fecha con la API
  WordPress de Cruzados. Para acuerdos y salidas reportadas de prensa se
  exige una URL directa de un medio admitido y coincidencia de título, URL y
  fecha con los metadatos de la página original. No se deducen destinos ni
  contratos. Los enlaces de Google News, publicaciones X sin lectura directa,
  versiones cruzadas y nombres nuevos siguen en la bandeja manual. Las tres
  cuentas priorizadas se mantienen en las búsquedas RSS; no se añade una API X.
- El job prepara el snapshot en un checkout aislado, ejecuta las pruebas y
  abre un PR de revisión humana (sin fusionar ni aprobar automáticamente).
  No crea otro mientras exista un PR editorial abierto; la rama determinista
  evita repetir un lote incluso si el anterior fue cerrado. Una rama preparada
  cuyo PR no pudo abrirse se enlaza en Summary para recuperación manual. Si
  se rechaza un lote, se puede continuar por el flujo Editorial review manual.
  Revisar fuentes y también las demás detecciones antes de fusionar: el corte
  editorial avanzará y las anteriores quedarán en los filtros históricos.
- Para probar: `gh workflow run ingest.yml --ref main`. Consultar Summary
  del último Ingest RSS y `gh pr list --state open`. Si no existen titulares
  elegibles o no se puede verificar la fuente, que no aparezca un PR es
  comportamiento esperado. Se mantienen los permisos de lectura generales y
  el permiso de crear PR habilitado para Actions. Si GitHub requiere aprobación
  de los checks de un PR creado por Actions, iniciarlos desde el propio PR.
- Las tarjetas de Inicio, Mercado y Noticias ajustan texto y metadatos al
  ancho disponible. Las URLs de respaldo dentro de resúmenes y notas se
  muestran como enlaces con el dominio y conservan su dirección completa.
  No se altera el texto de origen guardado ni se corta la evidencia.

### V9.6 — Anuncios oficiales de Instagram (revisión humana)

- Se incorpora el perfil institucional [@cruzados_oficial](https://www.instagram.com/cruzados_oficial/)
  a Fuentes de mercado. Instagram no se incorpora como feed automático: un
  permalink por sí solo no identifica ni autentica a su autor.
- El flujo **Editorial review** permite un anuncio oficial procedente de un
  post o reel específico, sin parámetros de seguimiento, únicamente con
  evidencia `source: Cruzados`, `reporter: @cruzados_oficial` y una
  declaración explícita `instagram_review` con cuenta, método
  `human_visual`, fecha de observación UTC y base temporal. El revisor debe
  abrir la publicación original o disponer de evidencia visual verificable
  de la cuenta y el contenido. El validador comprueba la estructura, no
  autentica la cuenta ni el contenido de Instagram.
- Si la hora exacta de publicación no consta, se registra la hora de
  observación ( `time_basis: observed`, `published_at == observed_at` ),
  marcada expresamente en el resumen; no se inventa un horario.
  Con hora exacta documentada se admite `time_basis: published`.
- La propuesta debe pasar validaciones, PR y aprobación manual como antes.
  No se habilitan lecturas de Instagram, automatización de anuncios sociales,
  nuevas credenciales ni cambios en D1. El detector automático conserva
  la lista de fuentes y restricciones V9.5; no considera Instagram una
  fuente automáticamente verificable.

### V9.6.2 — Privacidad editorial

Las publicaciones públicas, fichas, eventos, necesidades y revisiones deben usar lenguaje impersonal y atribuir las novedades a las cuentas oficiales o fuentes periodísticas correspondientes. No incluir nombres, usuarios, correos, identificadores ni otros datos personales de responsables, revisores o personas que faciliten evidencia. Usar «Revisión editorial» para identificar la revisión; conservar la fuente original, sus datos verificables y los límites de verificación. No sustituir nombres de futbolistas, periodistas ni autores de las fuentes. Un control preventivo detecta expresiones habituales de atribución de capturas a personas, pero no sustituye la revisión humana. La redacción del anuncio de Salinas se corrige sin cambiar su estado, fecha ni identificadores; una migración puntual corrige también las copias ya persistidas en D1.

### V9.7 — Alertas editoriales por GitHub (activación opcional)

- Se utiliza una única incidencia de GitHub, independiente de la web pública. Se notifica por comentario al detectar una propuesta editorial abierta o una novedad material de mercado. La suscripción de cada persona se gestiona desde GitHub; no se asigna ni menciona automáticamente a nadie. No se incorporan servicios de pago, tokens nuevos ni datos personales a la web. GitHub Actions continúa sujeto a su cuota de uso.
- En los avisos de mercado se conserva la agrupación de la bandeja existente: se priorizan fuentes institucionales, menciones/publicaciones de las cuentas periodísticas seleccionadas (distinguiendo ambas) y posibles cambios de estado de jugadores vinculados. Las identidades ambiguas, titulares ya revisados, noticias anteriores al corte y noticias de más de 48 horas no generan nuevos avisos. Para nombres nuevos se exige una fuente priorizada. Una alerta no constituye corroboración ni oficialización.
- Se deduplica por jugador (o nombre detectado), revisión individual y tipo de cambio, no por titular ni por el corte global. Otra noticia sobre el mismo acuerdo no genera un segundo aviso; una contradicción material o un PR nuevo tiene su propia alerta. Se guardan claves en comentarios del bot en la incidencia; no se guardan datos en D1 ni se altera el plantel. Conservar los comentarios para mantener la deduplicación. Se consultan todas las páginas de comentarios/PRs y se envían hasta 25 alertas en un solo comentario por ejecución. Si la ingesta no es completa y reciente (máximo 60 minutos), solo se avisa de PRs pendientes.
- El flujo compartido se ejecuta después de **Ingest RSS** y de la creación manual de una propuesta en **Editorial review**, o se puede lanzar mediante **Editorial alerts**. Las ejecuciones se serializan. El permiso de escritura se limita a Issues en este job; no usa el token editorial, no fusiona, no cambia producción. No se requiere asignar la incidencia a una cuenta personal.
- Activación (solo una vez): comprobar que Issues está habilitado, crear la incidencia con el título y marcador exactos, y configurar la variable de repositorio con su número. Desde Git Bash:
  ```bash
  gh repo view --json hasIssuesEnabled
  ```
  ```bash
  gh issue create --title "Datos Cruzados · Alertas editoriales" --body "<!-- dc-editorial-alerts:v1 --> Bandeja de avisos para revisión humana. No publicar datos personales."
  ```
  ```bash
  gh variable set EDITORIAL_ALERT_ISSUE --body NUMERO_DE_INCIDENCIA
  ```
  Abrir dicha incidencia en GitHub y pulsar **Subscribe** si no está suscrita. Configurar correo o bandeja de GitHub desde las preferencias de notificaciones. La incidencia y comentarios son visibles a quienes tienen acceso al repositorio, y la entrega efectiva depende de la configuración de notificaciones de GitHub.
- Prueba manual: `gh workflow run editorial_alerts.yml --ref main`. Revisar el Summary de la ejecución y la incidencia; si no hay noticias o PRs elegibles no se crea comentario. Repetir sin cambios no debe generar otro comentario. Para pausar, eliminar la variable `gh variable delete EDITORIAL_ALERT_ISSUE` (no elimina comentarios ni modifica producción). No se utiliza una identidad personal en contenido de los avisos.

### V9.7.1 — Compatibilidad de GitHub Actions con Node.js 24

- Todos los workflows actualizan `actions/setup-node@v4` a `@v5` y `actions/setup-python@v5` a `@v6`. Ambas Actions utilizan Node.js 24 para su runtime interno. Se mantienen las versiones del proyecto (Node.js 22 y Python 3.12), el checkout existente y los permisos, programación, validaciones y pasos de despliegue. Se desactiva la detección automática de caché npm con `package-manager-cache: false` para conservar el comportamiento sin caché.
- Las versiones seleccionadas requieren runner 2.327.1 o posterior; se usan runners hospedados por GitHub. No se modifican D1, datos editoriales, secretos ni la web. Revisar los logs de Validate, Deploy Cloudflare Free e Ingest RSS (incluido notify-editorial) después de publicar. Los avisos de obsolescencia de Node.js 20 de estas dos Actions deben desaparecer.

### V9.8 · Perfiles de jugadores
- Se amplían las fichas de Reyes, Pavez, Servín, Salinas, Ruiz, González Metilli y Lago con datos biográficos consultados el 30-12-2026 en clubes o federaciones. Los datos físicos son de referencia, no mediciones actuales de UC; para Lago se registra solo la fecha de nacimiento del anuario CONMEBOL 2022.
- Se reutilizan las fotos locales con licencia en el seguimiento de mercado y la lista filtrable de jugadores. Si no existe una imagen autorizada o falla su carga, se muestra la silueta; los créditos siguen disponibles en la ficha.
- No se publican retratos descargados de API-Football sin autorización, ni se modifican nacionalidades, estados de mercado, dorsales oficiales o estadísticas por incorporar estas referencias.

### V9.8.1 · Gestor local de retratos

El gestor de fotografías no modifica estados de mercado ni usa credenciales en el sitio. La búsqueda y la publicación son acciones separadas. Ejecutar desde la raíz del repositorio con Node.js 22 o superior:

- `node scripts/player-portraits.mjs scan`: inventario y galería local en `~/Downloads/datos-cruzados-retratos/index.html`. No consume consultas de API; usa los IDs previamente vinculados. Abrir la galería solicita las miniaturas externas al navegador.
- `node scripts/player-portraits.mjs scan --lookup commons --limit 8`: busca archivos de Commons por nombre, con metadatos de licencia declarados por la fuente. Revisar identidad y licencia antes de usar. No usa una clave.
- `node scripts/player-portraits.mjs scan --lookup api --limit 8`: busca perfiles faltantes por apellido (primera página), usando `API_FOOTBALL_KEY` del entorno local. Conserva candidatos ya asociados y pausa ante errores o límites. No publica imágenes. Se puede usar `--lookup all` para ambos proveedores.
- Las búsquedas guardan resultados en `candidates-cache.json`, fuera del repositorio; al repetir, se continúa con los pendientes. `--refresh` vuelve a buscar los primeros seleccionados. `--limit` es el máximo de consultas **por proveedor** (1–30). No se garantiza que haya una foto real ni permiso de reutilización. Códigos, resultados y miniaturas no equivalen a verificación.
- La fuente API-Football ofrece imágenes identificativas gratuitas, pero no garantiza derechos de terceros (https://www.api-football.com/terms). Por defecto no se usan en el sitio sin aprobación expresa de identidad y reutilización. La excepción de retratos identificativos de referencia, optativa, se documenta a continuación y no equivale a una licencia de terceros. No se incluye integración automática con TheSportsDB ni generador de retratos ficticios.

#### Importación de fotos verificadas

Seleccionar candidatos en la galería y descargar el borrador prellenado (o copiar `approval-template.json` y dejar solo los jugadores que se incorporarán). Guardarlo como `approved.json` en la carpeta privada y rellenar los campos. `image` admite ruta local (relativa al manifiesto o absoluta) o URL HTTPS directa de Commons/API-Football; otras fuentes se suministran como archivos locales. `source` es la página pública de origen, `author` la atribución pública exigida, `license` una de CC BY/CC BY-SA 2.0, 3.0 o 4.0, CC0 1.0 o `Permiso de reutilización`. `rightsEvidence` documenta la autorización/licencia revisada y se mantiene local. Confirmar `identityConfirmed` y `reuseConfirmed` únicamente después de la revisión; `year` es opcional (null si no se conoce). No incluir datos personales del colaborador en los campos públicos.

- Vista previa (no descarga, no escribe): `node scripts/player-portraits.mjs approve --manifest "$HOME/Downloads/datos-cruzados-retratos/approved.json"`.
- Verificar disponibilidad de Pillow: `python -c "import PIL; print(PIL.__version__)"`. La instalación no es automática y no es necesaria para el inventario. Si falta, instalar solo con autorización.
- Aplicar a la copia local: agregar `--apply` a la vista previa. Descarga exclusivamente las URLs aprobadas admitidas, convierte con Pillow a WebP (máx. 480 × 600), elimina metadatos de imagen y rechaza formatos inválidos. No sobrescribe retratos existentes. Las nuevas imágenes y sus créditos se guardan en `public/players/` y `public/player-portraits-managed.mjs`. Revisar el diff, ejecutar pruebas y hacer commit/deploy de forma separada. La galería privada, el manifiesto y la prueba de derechos **no se suben**.
- El registro se combina con las fotos existentes y las fichas/listas/rankings que usan el catálogo compartido. Las alineaciones históricas de ambos equipos todavía requieren la integración de la V9.9.


#### Retratos identificativos de API-Football (opción expresa)

Modo independiente de las fotografías con licencia: el manifiesto debe declarar `providerReference: true`, `referenceAccepted: true`, `identityConfirmed: true`, `reuseConfirmed: false`, ID del proveedor, fecha de nacimiento contrastada y URL exacta del retrato. El comando requiere además `--allow-provider-reference`. No se inventan autor, fecha, licencia ni evidencia de autorización; los créditos indican API-Football como distribuidor y **derechos de terceros no verificados**, con enlace a sus condiciones. El uso identificativo fue elegido expresamente para estos retratos. La decisión no acredita permisos de terceros. No se modifican las fotos con licencia ni los datos deportivos y editoriales. En caso de una reclamación, retirar la imagen correspondiente.

Ejemplo de vista previa: `node scripts/player-portraits.mjs approve --manifest "$HOME/Downloads/dc-portraits-provider-reference.json" --allow-provider-reference`. Solo con `--apply` se descargan y convierten las fotos. Para utilizar el entorno virtual local, establecer `PYTHON="$HOME/Downloads/datos-cruzados-retratos/.venv/Scripts/python.exe"`. El manifiesto debe permanecer fuera del repositorio.

Commons: los errores de saturación se muestran con su código e información; una respuesta vacía normal se registra como cero candidatos y permite avanzar.


### V9.9.1 · Alineaciones históricas y eventos por jugador
- Las 34 fichas detalladas del archivo 2024 mantienen ambos onces: 62 cuadrículas tácticas válidas, y listados para los seis onces de Copa Chile sin cuadrícula verificable. Los dorsales son los del encuentro, no los de 2027.
- Se reutilizan retratos locales con identificadores API revisados, incluso si se trata del equipo rival o si la foto es de otra temporada; nunca se asignan por semejanza del nombre. Se incorporan los cuatro IDs contrastados el 30-12-2026; si no existe foto o la carga falla se usa la silueta. Los créditos conservan autor, fuente, licencia o la condición de referencia del proveedor con derechos no verificados.
- Los indicadores G/A/AG/TA/TR y cambios de entrada/salida se derivan de los eventos de cada equipo e ID de jugador. Los autogoles se atribuyen al actor del equipo contrario al beneficiado; las asistencias se registran solo cuando el evento de gol normal identifica al asistente. Los eventos idénticos se agrupan en los marcadores únicamente; la cronología mantiene el registro original. No se inventan ceros ni se toman los indicadores como totales individuales oficiales. Los cambios muestran el minuto (incluido descuento informado).
- Canchas lado a lado en escritorio y apiladas en espacio reducido, con retrato, dorsal superpuesto y nombre. Las comparativas gráficas y el rendimiento individual ampliado quedan para V9.9.2 y V9.9.3; no se añaden peticiones API ni se cambian estados editoriales.


### V9.9.1.1 · Canchas simétricas y retratos UC 2024
- Los onces con cuadrícula válida comparten las alturas de encabezados y canchas mediante CSS Grid/subgrid, incluso si tienen distinto número de líneas. En móvil se apilan con pistas de igual altura; la lista sin cuadrícula permanece independiente. Compatible con navegadores modernos con subgrid.
- El catálogo de retratos históricos usa los 35 IDs del archivo de alineaciones UC 2024 (incluye convocados). Reutiliza primero las fotos locales verificadas, sin modificar el registro del plantel actual. Los nuevos archivos quedan en `public/players/historical-2024/` y su registro independiente `public/historical-portraits-2024.mjs`.
- `node scripts/historical-portraits.mjs scan` genera una galería local en Descargas, `datos-cruzados-retratos-2024/index.html`. Los candidatos se muestran desde URLs de retratos API-Football por ID exacto, sin llamadas autenticadas a la API de datos. Seleccionar únicamente fotos visualmente verificadas, no siluetas; exportar el JSON.
- `node scripts/historical-portraits.mjs approve --manifest RUTA_JSON` muestra la vista previa. Añadir `--apply --allow-provider-reference` y usar Python con Pillow (variable `PYTHON`) para descargar y convertir los retratos aprobados. No sobrescribe imágenes existentes; no altera estadísticas ni plantillas. Año de captura y derechos de terceros no verificados: revisar condiciones del proveedor antes de publicar.

### V9.9.1.2 · Iconos de eventos en alineaciones
- Sobre cada retrato táctico, a la derecha del dorsal: un balón blanco por gol, un balón rojo por autogol y un botín azul por asistencia documentada. Los iconos son locales y de diseño propio.
- Bajo el nombre: tarjetas amarillas/rojas sin abreviaturas y flechas de salida/entrada con minuto y descuento cuando existen. Las listas y la leyenda reutilizan los mismos símbolos; cada símbolo conserva una descripción accesible con el minuto. Los eventos idénticos siguen deduplicados para la presentación; los datos y la cronología no cambian.

### V9.9.1.3 · Retratos de rivales 2024
- Los 34 encuentros detallados identifican 395 jugadores rivales únicos de 17 clubes (401 registros jugador-club; seis jugadores aparecen en dos clubes). Los IDs, titularidades y convocatorias proceden de las alineaciones archivadas, no de planteles actuales. Se reutiliza el registro de fotografías UC/2027 y el mismo archivo WebP para cada ID, incluso cuando aparece con diferentes equipos.
- `node scripts/historical-portraits.mjs scan --scope rivals` prepara la galería privada `~/Downloads/datos-cruzados-retratos-rivales-2024/index.html`. Tiene selector de club, cobertura por club y filtro de titulares; carga candidatos solo del club seleccionado y mantiene las selecciones al cambiar de club. No solicita datos autenticados a la API. Seleccionar únicamente retratos reales visualmente revisados.
- Exportar `rivales-2024-portraits-approved.json` y usar `node scripts/historical-portraits.mjs approve --scope rivals --manifest RUTA_JSON` para previsualizar. Añadir `--apply --allow-provider-reference` con Python/Pillow para incorporar las fotos. Revisar y aprobar preferentemente un club por vez (o lotes de aproximadamente 20–30) y volver a escanear tras cada importación para actualizar cobertura. Si falla alguna descarga, no se publican las imágenes del lote. No se sobrescribe el registro ni las fotos existentes al instalar la actualización.
- Las nuevas fotos quedan en el registro histórico común y aparecen automáticamente en ambos equipos en las fichas de 2024. No se modifica la temporada 2027. Los derechos y el año de las imágenes de referencia del proveedor siguen sin verificarse; revisar las condiciones antes de publicar.


### V9.9.1.3a · Reutilización UC 2026 e importación reanudable
- El catálogo público de fotos usa el registro histórico como último recurso mediante IDs API previamente vinculados (`linked`). Las fotos propias o gestionadas del plantel conservan prioridad; no se copian archivos ni se usan coincidencias de nombre. Se aprovechan también retratos UC 2024 de jugadores del archivo UC 2026.
- Para manifiestos grandes, añadir `--resume --batch-size 25` a la aprobación. Se valida toda la selección antes de escribir; cada lote se publica localmente como unidad independiente, conserva los anteriores y puede reanudarse omitiendo fotos locales existentes. No modifica un archivo de foto ya presente. Si falla una descarga, se debe corregir o reintentar el lote; el comando no crea commits ni realiza despliegues.

### V9.9.2 · Comparación gráfica por encuentro
- La ficha histórica muestra una comparación local/visitante con escudos, azul UC y gris rival, inmediatamente bajo las alineaciones. Mantiene los valores explícitos además de las barras, agrupados en posesión y circulación, ataque, defensa y disciplina.
- Se recuperan del ZIP de respuestas originales 2024 los campos de remates fuera del arco, bloqueados, dentro/fuera del área, precisión de pases, tarjetas y xG; no se consultó nuevamente la API. Se conservan todos los datos previos, incluidos hashes, alineaciones y estadísticas individuales.
- Hay 31/34 encuentros con bloque colectivo, 31/34 con precisión de pases de ambos clubes, 8/34 con xG, 30/34 con amarillas y 10/34 con rojas de ambos equipos. No se convierte un valor nulo en cero, ni se infieren tarjetas a partir de registros incompletos.
- Conteos y xG: barras relativas al mayor valor de la pareja; porcentajes: cada barra se interpreta en la escala 0 a 100%. Si falta un lado, se muestran los valores disponibles sin barra comparativa. Los tres partidos sin bloque colectivo conservan el aviso. No se modifica la referencia de los promedios acumulados ni el modelo predictivo.

### V9.9.3 · Rendimiento individual en fichas históricas
- Se recuperan de las 34 respuestas originales de 2024 los bloques individuales de ambos equipos (31 encuentros con bloque, tres de Copa Chile sin bloque). La ficha permite elegir equipo y categoría: resumen, ataque, pases y duelos, defensa, disciplina y portería; incluye retratos y dorsales de partido, titularidad/ingreso y nota del proveedor cuando existe.
- Se añaden pases precisos, bloqueos, duelos, regates, faltas y datos de penales, sin inferir recuperaciones no informadas. Precisión de pases y porcentaje de duelos ganados se calculan a partir de conteos explícitos con denominador positivo. En este archivo `passes.accuracy` es un conteo de pases precisos, no un porcentaje; la suma de ambos conteos coincide con los totales colectivos en 59 de 62 bloques de equipo (las discrepancias se conservan).
- Cobertura de minutos: 482/528 participaciones UC y 471/520 rivales. Nota API: 475/528 UC y 460/520 rivales. Los goles y asistencias mostrados proceden de los eventos registrados, las tarjetas del bloque individual; las notas no son valoraciones propias. Los nulos se muestran como —, incluidos partidos sin bloque de estadísticas. No se modifican los totales acumulados existentes.
- Se conserva el alias ya validado de Gillier. El registro del rival Rodrigo Sandoval (278166, encuentro 1161375) y el ID 0 de UC permanecen separados, sin atribuirse automáticamente a otros IDs de alineación. Se mantienen los hashes originales y todos los campos anteriores. Sin nuevas consultas API ni modificación de retratos, editorial o datos oficiales.

### V10.0 · Descarga histórica local de API-Football (preparación)
Herramienta de administración independiente del sitio: **no importa todavía los nuevos años a la interfaz, no escribe D1, no modifica los datos oficiales ni ejecuta llamadas desde Cloudflare o GitHub Actions**. Usa Python 3.12 estándar, Node para comparar imágenes locales, y no requiere instalar paquetes.

**Alcance predeterminado:** temporadas 2025, 2026, 2024, 2023, 2022 (en ese orden); partidos de UC (ID 2994), resultados de toda Primera División (265), tabla, equipos, metadatos de competiciones chilenas, páginas completas de estadísticas de jugadores UC por competición y detalles de encuentros finalizados (FT/AET/PEN). Descubre competiciones domésticas a partir de la respuesta chilena y mantiene los IDs conocidos 265/267/11/13. Competiciones no reconocidas (por ejemplo, amistosos y el registro anómalo de Copa Paraguay 2023) se enumeran para revisión, sin descargarlas como oficiales. Añadir IDs contrastados mediante `--extra-competition ID` solo cuando corresponda. `--league-wide` amplía a detalles de todos los partidos finalizados y estadísticas paginadas de todos los jugadores de Primera División. `--profiles` obtiene perfiles por ID de jugadores con evidencia UC; son referencias actuales del proveedor, no atributos históricos. Se puede indicar cualquier grupo de temporadas explícito mediante `--seasons 2025 2026`, sujeto a cobertura. No se reconstruyen periodos ni competiciones que la API no informa.

**Caché:** `~/Downloads/datos-cruzados-api-cache/raw/`, fuera del repo (también se admite `--root RUTA` antes del subcomando). Cada JSON conserva exactamente los bytes validados y está indexado por endpoint/parámetros canónicos. El importador `seed` lee archivos, carpetas o ZIP sin extraerlos: evita duplicados, rechaza respuestas con errores y conserva la primera respuesta válida si hay conflicto. No copia tokens. Una respuesta válida de lista vacía se conserva como referencia vacía; un detalle por ID sin registros o sin los bloques esperados no se considera descargado. La caché existente nunca se sobrescribe automáticamente ni se usa para afirmar cobertura oficial. Un listado parcial no permite determinar el total de partidos o páginas faltantes. Las respuestas representan un punto de captura: no usar esta caché como sistema de actualización permanente de la temporada viva.

Comandos (Git Bash):
- Reusar datos descargados anteriormente: `python scripts/api_football_backfill.py seed "$HOME/Downloads/datos-cruzados-cache-inicial.zip"` (si se dispone del ZIP inicial). En el equipo que conserva la carpeta original se puede ejecutar también `python scripts/api_football_backfill.py seed "$HOME/Downloads/datos-cruzados-api"` para incorporar 2023, 2024 y otros datos locales.
- Plan sin red ni escrituras: `python scripts/api_football_backfill.py plan --seasons 2025 2026 2024 2023 2022 --profiles`. Las pendientes conocidas son una cota inferior, porque faltan páginas y fixtures aún por descubrir.
- Informe sin red: `python scripts/api_football_backfill.py report --seasons 2025 2026 2024 2023 2022 --profiles`. Genera `report.json` con SHA-256 de respuestas, cobertura de páginas de jugadores (conteo de páginas y filas), detalles, presencia de bloques por ambos equipos y candidatas de medios por ID. Las respuestas vacías o incompletas no son confirmaciones de ausencia real. Se exige conciliación de identidad, competición, temporada y marcadores finales entre listados y detalles; si discrepan, detener y revisar.
- Inventario de imágenes (sin descarga): `node scripts/api-football-media-inventory.mjs "$HOME/Downloads/datos-cruzados-api-cache/report.json"`. Genera `media-inventory.json` comparando únicamente IDs locales revisados y archivos realmente existentes (retratos, escudos, logos de competiciones conocidos). Los demás son candidatos, no imágenes verificadas ni licencias concedidas; no se reutilizan por parecido de nombre. No se descargan ni publican imágenes automáticamente; no se sobrescriben fotografías del repositorio.
- **Solo después de contratar o confirmar el plan y tener la clave disponible en la variable de entorno `API_FOOTBALL_KEY`:** prueba controlada `python scripts/api_football_backfill.py fetch --seasons 2025 --profiles --max-requests 10 --interval 2 --daily-reserve 150`. No imprimir ni almacenar la clave. No usar este ejemplo con reserva 150 en el plan gratuito de 100 consultas/día.
- Una vez revisada la prueba, ampliar de forma explícita: `python scripts/api_football_backfill.py fetch --seasons 2025 2026 2024 2023 2022 --profiles --max-requests 500 --interval 2 --daily-reserve 150`. Repetir exactamente el mismo comando para reanudar; las consultas ya válidas no consumen nuevas peticiones. Para todo el campeonato, añadir `--league-wide` a plan, fetch y report. No hay pago ni activación desde el script.

**Controles de consumo:** presupuesto explícito de intentos en cada ejecución (máximo 7500), intervalo predeterminado 7 s y mínimo 1 s, adaptación al límite de minuto informado y reserva diaria configurable sobre la cuota que informa el servidor. Se detiene al acercarse a la reserva o al límite por minuto, al faltar cabeceras de cuota o al aparecer HTTP 429/otro error de transporte o error API; no hay reintentos automáticos. Una ejecución puede necesitar una primera consulta para conocer la cuota real; evitar ejecuciones paralelas incluso en otros equipos (la cuota pertenece a la cuenta). El código de salida 2 indica pausa reanudable, 1 requiere revisión. Los archivos válidos previos permanecen. El bloqueo local impide dos escritores en la misma caché; si un apagado forzado deja `.backfill.lock`, verificar que no existe otro proceso antes de retirarlo. Consultar https://www.api-football.com/documentation-v3, https://www.api-football.com/pricing y https://www.api-football.com/coverage para límites y cobertura vigentes. La cuota no garantiza datos ni imágenes para cada jugador/fecha.

Siguiente subfase de V10.0: validar la descarga real y construir el importador multitemporada separado de los datos oficiales actuales. La integración en producción se hará después de contrastar las respuestas. Pruebas unitarias sin red con respuestas ficticias y prueba de semilla con los archivos reales 2024 disponibles.

### V10.0 · Ajuste de ficha histórica: estadio
- Se recuperan ID, nombre y ciudad del recinto registrado en la respuesta original de cada ficha UC 2024 (34/34 partidos, 17 recintos distintos). Se contrastó con los listados 2024 del mismo proveedor, sin discrepancias. No se usa el estadio actual del equipo ni se presupone la localía. El encabezado de la ficha muestra el estadio y la ciudad; si faltan, indica que el recinto no fue informado. Datos de referencia API-Football, todavía no contrastados íntegramente con actas oficiales. Sin nuevas peticiones y sin cambios de los campos anteriores ni de los hashes.

### V10.0.1 · Rankings del proveedor y perfiles ampliados
- El respaldo completo 2018–2026 entregado para desarrollo contiene 2.900 respuestas del informe con hashes verificados, 2.309 fichas detalladas, 2.309 bloques de alineaciones de ambos equipos, 2.246 bloques colectivos y 2.229 individuales. De los 2.260 registros listados de Primera División, 2.211 tienen estado FT, 46 CANC (2019), y uno de cada estado INT, AWD y WO (2026). Los estados especiales y cancelados se conservan como registros de calendario, no como partidos disputados de forma automática. El futuro importador deberá contrastar las resoluciones oficiales cuando corresponda.
- Opción `--rankings`: añade cuatro consultas por temporada de Primera División (265), `players/topscorers`, `players/topassists`, `players/topyellowcards`, `players/topredcards`. La documentación del proveedor los define como rankings de hasta 20 jugadores, no rankings completos u oficiales de ANFP. Se guardan los JSON íntegros, con orden, campos e identificadores originales, comprobando que contienen estadísticas de la competición/temporada consultadas. No se incorporan todavía a la web ni sustituyen las cifras históricas existentes.
- El plan sin red para nueve temporadas, con la caché completa anterior, identificó exactamente 36 nuevas consultas. Ejemplo: `python scripts/api_football_backfill.py plan --seasons 2026 2025 2024 2023 2022 2021 2020 2019 2018 --league-wide --profiles --rankings`.
- Descarga reanudable de rankings: `python scripts/api_football_backfill.py fetch --seasons 2026 2025 2024 2023 2022 2021 2020 2019 2018 --league-wide --profiles --rankings --max-requests 50 --interval 2 --daily-reserve 150`. Comparte caché y límites con la herramienta V10.0. Usar solo con la suscripción/cuota confirmadas. Sin llamadas reales realizadas en las pruebas de desarrollo.
- Opción explícita `--all-profiles`: incluye perfiles actuales de todos los IDs positivos encontrados en los listados y detalles seleccionados, también rivales, no solo UC. No añade nuevas consultas para perfiles ya guardados; una consulta por nuevo ID. Generar `plan` con esta opción antes de ejecutar `fetch` porque puede implicar miles de peticiones. Los datos biográficos actuales no equivalen a planteles históricos; las identidades discrepantes permanecen separadas. No se descargan imágenes ni se modifican fotografías, frontend, Worker o D1.

### V10.0.2 · Caché privada de referencias visuales
- Primero regenerar el inventario usando el repositorio local real: `node scripts/api-football-media-inventory.mjs "$HOME/Downloads/datos-cruzados-api-cache/report.json"`. Se reconocen ocho escudos adicionales por ID exacto y los logos existentes de Supercopa y Copa de la Liga. No se modifican las imágenes ni los registros públicos.
- `python scripts/api_football_media.py plan` no usa red. Para una prueba controlada: `python scripts/api_football_media.py fetch --kind teams --max-requests 10 --interval 2`. Luego `python scripts/api_football_media.py fetch --kind players --uc-only --max-requests 100 --interval 2`. Sin clave; lotes de hasta 500, intervalo mínimo 2 s, una petición por candidato, sin redirecciones ni reintentos automáticos. La documentación del proveedor señala que las imágenes no consumen cuota diaria de datos, pero sí tienen límites propios. Consultar https://www.api-football.com/documentation_v3 y https://www.api-football.com/terms.
- Guarda candidatos PNG originales en `~/Downloads/datos-cruzados-api-cache/media/{players,teams,leagues}/`, no en Git. Valida estructura PNG, CRC, tamaño y dimensiones (no identidad visual ni decodificación completa); conserva archivos existentes, pausa ante errores de transporte/429, y registra 404/410 para no repetirlos salvo `--retry-missing`. `report` genera manifest con SHA-256 y galería local con aviso de hashes repetidos. No hay aprobación automática ni licencia implícita. Revisar derechos, identidad, calidad y posibles siluetas antes de publicar. No se añaden imágenes descargadas al frontend ni D1.

### V10.0.2.1 · Formato real de imágenes y tolerancia a errores aislados
- El CDN entregó el escudo 1177 como `image/png` y URL .png, pero su firma real era JPEG/JFIF. Se identifica el formato por los bytes, no por la extensión remota; se validan PNG (estructura y CRC) o JPEG (marcadores, dimensiones, escaneos y EOI), conservando el original con extensión .png o .jpg. No se requiere Pillow ni se convierte la imagen. La galería y manifest usan el nombre real. No es una verificación completa de decodificación.
- Una imagen inválida o de formato no admitido deja un registro `.invalid.json` sin guardar el contenido y se continúa; tres inválidas consecutivas pausan el lote. `--retry-invalid` habilita revisar esos IDs en otra ejecución. Las respuestas no-imagen por cabecera, los errores de transporte, los límites HTTP y los archivos previamente guardados que resulten inválidos siguen deteniendo el proceso; no se sobrescribe la caché. Los candidatos previos PNG permanecen reutilizables.

### V10.1 · Importador histórico multitemporada (fase local)
- `scripts/import_historical_archive.py` procesa el ZIP definitivo de 2018–2026 directamente, sin extraer ni ejecutar su contenido, sin API, sin dependencias nuevas y sin modificar el frontend, el repositorio ni D1. Valida CRC, SHA-256 de las 5.606 respuestas, identidad de sus consultas, paginación y reproducción exacta del plan/inventario. Dos listados antiguos de 2024 no incluidos en el informe quedan fuera del importador; no se pierden del respaldo.
- Ejecutar desde Git Bash: `python -X utf8 scripts/import_historical_archive.py build "$HOME/Downloads/datos-cruzados-api-2018-2026-final.zip"`. Escribe una carpeta nueva `~/Downloads/datos-cruzados-api-cache/historical-v1/`; no sobrescribe una exportación previa. Puede elegirse otro destino fuera del repo con `--output RUTA`. `audit ZIP` comprueba y resume sin escribir; `verify RUTA` comprueba la lista exacta de archivos, tamaños y hashes del resultado.
- En el respaldo real se exportan 2.359 registros de calendario del alcance seleccionado (2.309 disputados FT/AET/PEN con ficha, 50 con estados no contabilizados como jugados automáticamente), 6.413 combinaciones jugador/equipo/competición/temporada, 2.862 perfiles en 32 bloques por ID módulo 32, y los rankings del proveedor en el orden de respuesta. Ninguna variante de estadísticas repetida se suma: se registran fuentes por consulta, se preservan variantes discrepantes y se mantienen separadas las observaciones fuera de alcance. Los IDs 0/null de partido no se enlazan a perfiles por nombre.
- Se conservan tablas tal como las informa el proveedor y, separadamente, una conciliación PJ/PG/PE/PP/GF/GC con los partidos finalizados de liga. El respaldo tiene 28 filas de tabla que requieren revisión (16 en 2018: tabla de corte muy temprano; no se presenta como clasificación final; otras por revisar en 2019, 2020, 2022, 2023 y 2026). No se infieren resoluciones, sanciones ni puntos. Se mantienen los estados especiales y las competiciones excluidas sin elevarlos a datos oficiales. Los perfiles son la referencia capturada, no nacionalidad/edad contemporánea a cada partido.
- El archivo separado `catalog.json` mantiene IDs, nombres y evidencia de temporadas. El manifiesto visual contiene 781 candidatos de retratos con hash repetido (grupos de 775 y 6); se marcan `repeated-review` y no se consideran fotos aprobadas. Las imágenes reales no se incluyeron en el ZIP definitivo; no se publican ni se reemplazan retratos existentes. La identidad visual y los derechos siguen pendientes.
- Formato de integración: `index.json`, `catalog.json`, `sources.json`, `seasons/YYYY.json`, `seasons/YYYY-players.json`, `details/YYYY/ID.json`, `profiles/NN.json` y `manifest.json`. Los registros conservan datos seleccionados explícitamente, orden de eventos, posiciones y valores nulos, y referencias a consultas. Las estadísticas de pases de temporada y de encuentro conservan el valor del proveedor y no se mezclan. La carga bajo demanda y publicación se desarrollarán en V10.2; no copiar esta exportación a producción todavía.

### V10.2 · Explorador histórico 2018–2026 (referencia API-Football)

La sección Histórico incorpora un explorador independiente del archivo normalizado
V10.1, sin reemplazar los historiales previos ni los modelos de análisis. Se carga
solo al pulsar «Explorar temporadas 2018–2026» en V10.2 (desde V10.3.2, al abrir Histórico). El índice y catálogo permiten
seleccionar una temporada; el resultado, las estadísticas de jugadores, las fichas
de partido y los perfiles consultan exclusivamente archivos JSON locales bajo
demanda. No se hacen consultas API-Football desde este explorador.

Preparación local, después de construir y verificar el archivo V10.1:

```bash
python -X utf8 scripts/stage_historical_archive.py "$HOME/Downloads/datos-cruzados-api-cache/historical-v1"
python -m http.server 8000 --bind 127.0.0.1 --directory public
```

Abrir http://127.0.0.1:8000/#historico (el servidor local no implementa D1; el
sitio puede usar el snapshot local). El comando de preparación verifica el
manifest, copia exclusivamente rutas normalizadas autorizadas, vuelve a
verificar los hashes y no sobrescribe un destino existente. No publica datos
ni realiza consultas externas. El conjunto estático generado es
`public/historical-data/`; el ZIP bruto y la caché se mantienen fuera del repo.
Revisar permisos de redistribución del proveedor antes de subir los datos a
producción. Mantener el archivo de evidencia privado respaldado fuera de Git.

El nuevo explorador permite filtrar por temporada, equipo y competición, revisar
resultados, estadios, tablas de referencia, rankings del proveedor y estadísticas
por jugador/equipo/competición. Las fichas reutilizan la presentación anterior
de dos canchas, eventos, estadísticas colectivas e individuales. Un ID ambiguo
no se une por nombre; no se trasladan estadísticas de IDs no asociados. Los
retratos ya revisados se reutilizan por ID exacto; no se publican candidatos de
imágenes de la caché. La ausencia de información se indica explícitamente.
Los perfiles son los capturados, no datos biográficos reconstruidos para el año
elegido. Las tablas parciales (2018) o con discrepancias no son tablas oficiales
de cierre. Los valores del proveedor no se combinan entre variantes en conflicto.

Validaciones: `node --test tests/*.test.mjs` y
`python -m unittest discover -s tests -p 'test_*.py'`.

### V10.3.2 · Histórico unificado y navegación por temporadas

- Sustituye la disposición acumulada de 2026, archivo ampliado, referencia 2024 e historiales aislados por un espacio de consulta único. Al abrir Histórico se carga el índice, catálogo y temporada más reciente; la UC es el equipo inicial. Selector común de temporada, equipo y competición cuando corresponde, y seis vistas: Resumen, Partidos, Clasificación, Plantel, Estadísticas y Enfrentamientos.
- Resumen con balance V/E/D, goles, clasificación de referencia (con estado de conciliación) y últimos cuatro encuentros finalizados. Partidos paginados, con estadio, resultado y acceso a la ficha existente; se mantienen los eventos, alineaciones y fotografías disponibles. Plantel por jugador/equipo sin duplicación por competición, búsqueda y acceso al perfil. Estadísticas conserva las filas por competición y los rankings del proveedor, sin sumar variantes.
- Enfrentamientos consulta por defecto las temporadas disponibles 2018–2026; también permite acotar a la temporada seleccionada, equipo, rival y competición. Carga de los demás años solo cuando se abre esta vista. Deduplica por ID de fixture y excluye discrepancias de identidad/resultado; si un año no carga, indica cobertura incompleta. Los balances usan solo FT/AET/PEN disputados con goles válidos; los penales se muestran por separado y no cambian el balance. Localía según fixture, no necesariamente estadio propio. El historial no representa toda la historia del club.
- Los enlaces anteriores a enfrentamientos conducen a la vista unificada. Se conserva la fuente oficial de 2026, la referencia 2024 y el historial anterior de liga en «Registros oficiales y de referencia anteriores», plegado por defecto. No se mezclan datos oficiales con datos de referencia ni se altera el archivo original, el Worker, D1 o la cuota API.
- Diseño adaptable: filtros etiquetados, pestañas visibles en móvil, tarjetas y tablas paginadas. Se mantienen carga diferida de perfiles, detalles de partido y estadísticas de temporada, y caché en memoria.

#### Hoja de ruta histórica

- [x] V10.3.2: navegación unificada, resumen, resultados, clasificación, plantel, estadísticas y enfrentamientos multitemporada.
- [x] V10.3.3: perfil histórico del jugador por temporadas y equipos, con evolución de partidos, minutos, goles y asistencias; distinguir datos faltantes.
- [x] V10.3.4: resumen comparativo de temporadas y campeonatos, rachas y rendimiento local/visitante, condicionado a la cobertura real del proveedor.
- [x] V10.3.5: mejorar las posiciones tácticas de referencia que aún presentan discrepancias y completar cruces con fuentes oficiales cuando existan.
- [x] V10.4: récords del archivo, rankings de jugadores reconstruidos por partido, goleadas, rachas, rivales y rendimiento por entrenador, estadio y competición.
- [x] V10.5: buscador histórico por jugadores y encuentros, filtros cruzados y acceso a fichas y nóminas.
- [x] V10.6: comparador avanzado de jugadores, temporadas, equipos y competiciones, indicadores por posición y tasas por 90 minutos con control de cobertura.
- [x] V10.7: directorio, perfiles históricos y comparador de entrenadores.
- [x] V10.7.1: completar retratos de entrenadores UC (9 de 9).
- [x] V10.7.2: ficha de entrenador simplificada y nacionalidades con bandera.
- [x] V10.8: integrar fixture 2027 de Primera División y actualizar Inicio, Competición y próximas fechas.
- [ ] V11.0: rediseño visual transversal y simplificación de textos, sin modificar el diseño de las canchas.
- [ ] V11.1: revisión de consistencia visual y experiencia móvil de todas las fichas, filtros y módulos históricos.

#### Prioridades de producto 2027 · hoja de ruta

**V10.8 — Liga de Primera 2027.** Integrar el calendario de todos los equipos, con escudos, localía, fechas, jornada y fuente oficial en el registro interno. La captura entregada por Felipe el 1 de enero contiene las jornadas 1–8 de la primera rueda; comprobar la programación completa antes de incorporarla. Las fechas de jornada no son horarios confirmados de cada partido; no inventar horas, estadios, resultados ni el orden de la segunda rueda. Separar las competiciones, reutilizar los IDs de clubes y conservar el historial. Actualizar el próximo partido, calendario UC, resultados/tabla 2027 y filtros de competición conforme avance el torneo; evitar duplicados al sincronizar.

**V11.0 — Identidad visual Datos Cruzados.** Inspirarse en la referencia móvil entregada por Felipe, no copiar una aplicación ajena: fondo claro, tarjetas más compactas, tipografía de lectura rápida, jerarquía visual clara, escudos y retratos como protagonistas, gráficos de evolución, resultados con color V/E/D, próximos encuentros y plantel en Inicio. Mantener el azul institucional, el rojo como acento y la marca Datos Cruzados. Crear componentes coherentes para escritorio y móvil, navegación compacta y las fichas de partido, jugador y entrenador. Priorizar Inicio y Competición; continuar con Plantilla, Histórico/Estadísticas, Mercado, Análisis y Noticias.

**Canchas (diseño protegido).** Conservar el césped, los retratos circulares, dorsales, nombres, balones por gol/autogol, símbolo de asistencia, tarjetas y flechas/minutos de sustitución. Mantener las dos canchas de la ficha comparativa y las correcciones tácticas ya implementadas; solo adaptar espaciados o escala si es necesario en pantallas pequeñas.

**Simplificación de información.** Retirar explicaciones repetidas, metodologías extensas, etiquetas de proveedores y enlaces de procedencia de la vista principal. Centralizar criterios y fuentes en registros internos y, cuando sea útil, en un detalle secundario discreto; mantener créditos necesarios de imágenes en una vista de información. Presentar los datos disponibles directamente, con estados compactos solo cuando son necesarios para no confundir ausencia de información, cifras parciales, estimaciones tácticas, resultados programados y datos confirmados. No modificar cifras ni ocultar contradicciones en el proceso de rediseño. Mantener la trazabilidad para correcciones futuras.

**V11.1 — Validación transversal.** Comprobar navegación y estados responsive en móvil/escritorio, legibilidad de tablas y comparadores, accesibilidad, carga bajo demanda, ausencia de regresiones en los datos y tests existentes; mantener infraestructura Cloudflare y flujos de despliegue.

Validar localmente con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`. No es necesario volver a importar datos o imágenes.


### V10.3.3 · Trayectoria histórica individual

- El nombre de un jugador abre una ficha histórica desde Plantel, Estadísticas (incluidos rankings) y las alineaciones, suplentes y rendimiento individual de las fichas de partido del archivo 2018–2026. Se conserva la ficha de partido al cerrar el perfil. Los jugadores de identidad desconocida no se enlazan por nombre.
- Identidad por ID exacto de API-Football. Se reutiliza el retrato disponible y la ficha biográfica capturada (no datos reconstruidos para temporadas antiguas). El acumulado de Universidad Católica se presenta separado del filtro por equipo y competición, con evolución por año y detalle de partidos, titularidades, minutos, goles, asistencias y tarjetas.
- Las temporadas son las del proveedor; una competición puede haberse disputado fuera del año que identifica su temporada. La trayectoria representa únicamente el archivo de Primera División de Chile y otras competiciones seleccionadas de la UC, no toda la carrera profesional ni cifras oficiales. Una temporada sin registro no implica que el jugador no haya participado.
- Se carga bajo demanda el perfil y las temporadas del catálogo con evidencia del ID (más la temporada de la ficha abierta, si procede; sin evidencia de catálogo, se consultan las nueve). Las solicitudes reutilizan la caché existente. Si un archivo no carga, se muestran los registros disponibles y se permite reintentar; no se presenta el acumulado como completo.
- Una fila por ID de jugador, año, equipo y competición. Observaciones repetidas no se suman; variantes contradictorias se excluyen. Solo se agregan conteos enteros no negativos conocidos. Los nulos son desconocidos: `≥` identifica valores parciales y `—` ausencia de dato. No se fusionan estadísticas por partido, datos oficiales, otras fuentes ni calificaciones del proveedor.
- No requiere nuevas descargas ni consultas a API-Football, ni modifica el archivo de datos, retratos, base de datos o workflows. Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


#### V10.3.3.1 · Controles de coherencia antes de sumar trayectoria

El contraste de los 6.413 registros por jugador/equipo/competición/temporada con el calendario del mismo archivo detectó 27 registros que no deben sumarse (partidos o goles superiores al total registrado del equipo, o ausencia de partidos para ese equipo y competición). Ejemplo: API-Football devuelve 26 PJ de Fernando Zampedri en Copa Chile 2023 y 2024, pero el archivo solo registra cinco y tres partidos finalizados de la UC, respectivamente. Se conservan intactos los JSON originales; las filas se muestran en revisión y no aportan métricas al acumulado ni a los rankings locales de estadísticas por jugador.

- Se verifican los totales contra el número de fixtures FT/AET/PEN disputados, deduplicados por ID, y los goles del equipo cuando todos los marcadores están disponibles. Una variante contradictoria, un calendario ausente, una identidad sin respaldo en los encuentros o titularidades mayores a PJ no se convierten en cero. La compatibilidad con el calendario no constituye validación oficial.
- Un equipo con partidos de una competición pero sin bloque de estadísticas de temporada queda señalado como brecha de cobertura. Los totales y gráficos del filtro se marcan parciales; no se presume participación cero de los jugadores. Se reutiliza la caché de archivos locales, sin nuevas peticiones al proveedor.
- El resumen revisado de Zampedri para 2024 muestra al menos 27 partidos y 18 goles según las filas compatibles; las cifras de Copa Chile quedan excluidas hasta contar con una revisión específica. Este procedimiento no reemplaza ni mezcla los totales de temporada con la reconstrucción por encuentro.


### V10.3.4 · Comparación histórica de temporadas

- Nueva pestaña «Comparar temporadas» dentro de Histórico, centrada en Universidad Católica. Consulta los nueve archivos de temporada bajo demanda y reutiliza su caché, sin descargar estadísticas individuales ni detalles de partido. Permite comparar dos años, cambiar la métrica del gráfico y seleccionar fase regular de Primera División (por defecto), todas las competiciones registradas o una competición disponible.
- Balance V/E/D, GF/GC, diferencia, porcentajes y goles por partido; localía y máximos de victorias, invicto y derrotas consecutivas según los resultados registrados por fecha de juego. Los partidos cancelados no cuentan; resultados pendientes interrumpen las rachas; los identificadores contradictorios se excluyen. Un empate resuelto por penales se mantiene como empate para el balance. Sin partidos con marcador final, los indicadores aplicables quedan sin dato.
- La fase regular incluye solo rondas `Regular Season - N`; el registro de liga con ronda Final en 2026 no entra en ese filtro. La comparación de todas las competiciones sí incluye ese registro de referencia y advierte la diferencia. Posición y puntos del proveedor solo se muestran si la tabla está conciliada y sus PJ/PG/PE/PP/GF/GC coinciden con la fase regular registrada. En 2018 la tabla es parcial y en otros años existen diferencias; no se usan como clasificación final.
- Palmarés institucional independiente de los resultados y tablas del proveedor: campeonatos nacionales 2018, 2019, 2020 y 2021; Supercopas 2019, 2020 y 2021, según [Informe de Gestión 2022 de Cruzados, pág. 52](https://cruzados.cl/wp-content/uploads/2023/05/Informe-de-Gestion-2022-Cruzados.pdf#page=52). No implica un palmarés completo después de 2022.
- La cobertura por temporada, los resultados sin marcador, las competiciones excluidas y los partidos en conflicto se indican explícitamente. Sin cambios a JSON históricos, imágenes, API, D1 o workflows.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.3.5 · Posiciones tácticas históricas y contraste de alineaciones (2018–2026)

- La cuadrícula de 2018–2022 puede invertir laterales y colocar defensas o volantes en otras líneas incluso si sus dimensiones coinciden con la formación. Salvo contraste documental específico, se calcula una asignación orientativa de los once titulares a la formación informada, sin confiar en dichas coordenadas. La cuadrícula compatible de 2023–2026 permanece como referencia del proveedor, no verificada independientemente. Nunca se modifican las alineaciones brutas, eventos o métricas.
- Se agregan 17 alineaciones por equipo y partido contrastadas con crónicas y reportes, incluyendo siete sin formación informada originalmente. Ejemplos: final de liga 2018 ante Temuco, Supercopa 2019, Supercopas 2020/2021/2022, Everton 2021 y duelos de 2022. Se exige coincidencia exacta de los once IDs y del equipo/fixture. Las fuentes de texto orientan las líneas, no garantizan el orden lateral; si el esquema difiere del proveedor o falta, se identifica que proviene de la fuente citada. Se conservan las tres correcciones gráficas y dos contrastes de líneas anteriores.
- Se incorporan roles específicos de UC 2018–2022 (lateral, central, mediocentro, volante ofensivo, extremo, centrodelantero) como afinidades, no posiciones verificadas para cada encuentro. Para estimaciones se consideran los roles del propio partido, los de la temporada, el perfil y observaciones repetidas. Cuando no existen zonas de la temporada, se pueden reutilizar al menos cinco observaciones de cuadrículas compatibles desde 2023, dentro de dos años y exclusivamente del mismo club e ID; su peso es bajo. Los roles específicos documentados no se trasladan automáticamente a otros equipos ni años.
- Si no hay esquema fiable pero los once jugadores poseen roles generales y un único arquero, se muestra una agrupación esquemática por roles, sin afirmar bandas ni formación. Si no se puede resolver la identidad o la cobertura, queda la lista sin distribución táctica. Los retratos, dorsales, indicadores de eventos y perfiles históricos permanecen intactos.
- Auditoría local de las 4.618 alineaciones del archivo: 3 contrastadas gráficamente, 19 con líneas contrastadas, 1.879 cuadrículas modernas compatibles, 2.533 estimaciones sin crónica, 155 agrupaciones y 29 sin cuadrícula. Se pasó de 190 sin cuadrícula a 29; una agrupación no implica que se haya recuperado la táctica real. Los resultados pueden reproducirse con `node scripts/audit-historical-lineups.mjs`.
- El parche incluye los nueve archivos de referencia regenerados con `node scripts/build-historical-position-reference.mjs`. No requiere API-Football, cambios en D1, imágenes nuevas ni importar nuevamente el archivo histórico. La información se carga únicamente al abrir la ficha que la requiere.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.4 · Récords y análisis histórico de Universidad Católica

- Nueva pestaña «Récords» con filtros independientes por edición y competición (fase regular de Primera División por defecto). Tres vistas: Equipo (balance, rachas, goleadas con acceso a las fichas, rivales por porcentaje de victorias y competición), Jugadores (ranking por goles, asistencias o participaciones observadas, fotos y perfiles enlazados, comparación de dos jugadores) y Entrenadores y estadios (balance V/E/D, GF/GC y porcentaje de victorias).
- Índice derivado de solo los fixtures UC y sus fichas normalizadas: 376 encuentros listados, 369 con marcador final válido, 130 IDs de jugadores con participación observada; 369 fichas coincidentes y onces con once IDs válidos, 368 cronologías de goles conciliadas, 369 DT identificados y 362 partidos con estadio identificable. No se presupone cobertura total de la historia del club.
- Goles por eventos deduplicados y reconciliados con ambos marcadores; no incluyen tandas ni autogoles como goles propios del jugador. En el archivo completo se identifican 566 goles de UC por ID, 16 autogoles rivales a favor y cuatro goles sin atribución (586 GF). Las asistencias requieren gol normal e ID coincidente; las participaciones se acreditan por el XI, sustituciones, minutos positivos o eventos con el ID exacto del plantel del partido. No se presentan ceros como ausencia confirmada, ni se mezclan con los acumulados de estadísticas de temporada.
- Rachas dentro de una edición, ordenadas por fecha; partidos cancelados omitidos, resultados pendientes interrumpen secuencias. Los partidos contradictorios se excluyen y, si existen, no se publica una racha. Los penales no alteran V/E/D. Las goleadas se ordenan por diferencia de goles, con empate resuelto por fecha.
- Entrenadores por ID informado por API-Football; pueden existir IDs distintos para la misma persona, sin fusión automática. Estadios por ID o, si falta ID, nombre y ciudad normalizados con coincidencia no ambigua. No se validan las asignaciones contra fuentes externas. Rivalidad conforme a la muestra del filtro; mínimo configurable y tabla completa accesible.
- Regenerar el índice local con `node scripts/build-historical-records.mjs` tras actualizar el archivo histórico. No consume cuota API, no modifica datos base, imágenes, Worker, D1 ni workflows. Se carga bajo demanda un único JSON compacto (aprox. 354 kB sin compresión) y se comparte caché; los filtros secundarios no vuelven a descargarlo.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.5 · Buscador histórico

- Nueva pestaña «Buscar» dentro de Histórico, con dos vistas independientes (jugadores y partidos), preselección UC y posibilidad de consultar todos los equipos disponibles. Conserva texto, filtros, página y modo al volver desde las demás pestañas. Pagina los resultados y reutiliza retratos, escudos y los modales de perfil y partido.
- Jugadores: nombre completo del perfil capturado y alias del catálogo/alineaciones por ID exacto; búsqueda insensible a tildes y variantes de puntuación, por nombres o apellidos. Las coincidencias exactas tienen prioridad. Filtros por temporada, club y competición exigen una misma afiliación: filas estadísticas o nómina del partido, no afiliaciones inferidas por homonimia o nacionalidad. Los registros de catálogo sin equipo solo entran en búsquedas sin filtro de equipo/competición. «Ver partidos en nómina» enlaza los encuentros donde ese ID aparece en el XI o banco del equipo filtrado; **no representa partidos efectivamente jugados**.
- Partidos: búsquedas por nombres de equipos, alias, fecha local chilena (DD-MM-AAAA o AAAA-MM-DD, con guiones o barras), marcador local–visita (ej. 3-1), estadio, competición y fase. Los nombres completos de clubes se resuelven como entidades del fixture, evitando coincidencias accidentales con Copa Chile o nombres de otros equipos. Filtros de temporada, equipo, rival, competición, localía, resultado y disponibilidad de ficha. V/E/D se determina por marcador válido, no por tanda de penales. Sin marcador final válido o ficha, se muestra explícitamente; no se crean detalles inexistentes.
- El índice de referencia contiene 2.862 jugadores, 2.359 partidos, 2.309 fichas compatibles con el fixture y 2.308 partidos con al menos una nómina de IDs utilizable. No se infieren participaciones o posiciones ni se fusionan jugadores por nombre; IDs duplicados en nóminas o presentes en ambos equipos se excluyen de las asociaciones del encuentro. La cobertura de 2018–2026 no representa la totalidad de carreras ni de todas las competiciones.
- Regeneración reproducible: `node scripts/build-historical-search.mjs`. El archivo derivado `public/historical-search/index.json` pesa aproximadamente 1,96 MB sin compresión, se carga una vez bajo demanda al abrir Buscar y no consulta API-Football. Los filtros operan localmente. No se modifican el archivo base, fotos, D1, Worker ni workflows.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.6 · Comparador avanzado de jugadores

- Nueva pestaña «Comparar jugadores» en Histórico. Dos selectores independientes con búsqueda por nombre/apellido y alias, retrato, acceso a perfil, filtros de temporada/equipo/competición, opción de usar el mismo jugador en ambos lados e intercambiar A/B. Por defecto: Fernando Zampedri, Primera División UC 2026 frente a 2025 (27 y 16 goles informados en las filas del proveedor).
- Comparación de cifras aditivas y tasas por 90 minutos con diferencia A − B, KPIs de partidos/minutos/goles/asistencias y gráfico de evolución por todas las temporadas del archivo bajo los filtros de equipo/competición elegidos. Se indica la temporada de cada selección; si ambos lados corresponden al mismo jugador y ámbito se muestra una sola serie.
- Grupos de indicadores: general, ataque, distribución/mediocampo, defensa y portería. La selección automática utiliza la posición registrada en los bloques de temporada si ambos lados tienen un único rol coincidente; se puede elegir otro grupo. No se infiere habilidad ni una posición principal histórica a partir del perfil actual. Las estadísticas de portería solo son aplicables a filas con posición de arquero; no se promedian ratings ni porcentajes de pase del proveedor.
- Índice local: 2.862 identidades, 6.413 filas de estadísticas de temporada, 165 excluidas por contradicciones o incompatibilidades (incluye controles del calendario y cero PJ con minutos/acciones en cancha, o minutos superiores a 120 por PJ); 1.615 bloques sin estadísticas pese a evidencia de nómina/listado y 644 posibles brechas de competición del equipo. Las últimas no prueban que el jugador participara. Se conservan filas únicas por ID/año/equipo/competición, sin sumar variantes contradictorias. Componentes superiores a sus totales (remates al arco, duelos ganados y regates exitosos) se excluyen de las métricas afectadas.
- `≥` = total parcial de cifras conocidas; `—` = dato no disponible. Un cero solo procede de un conteo informado. Para una tasa, el numerador y los minutos deben estar disponibles en todos los bloques del filtro, sin conflictos ni brechas, y con al menos 90 minutos; no se calcula si hay acciones positivas con cero minutos. Menos de 900 minutos informados se advierte como muestra baja. No se presentan diferencias de totales o tasas incompletas ni se mezclan con los datos reconstruidos por partido de Récords. «Compatible» alude al archivo disponible, no certifica los datos ni la carrera completa.
- Regenerar tras actualizar el archivo: `node scripts/build-historical-search.mjs && node scripts/build-historical-player-comparison.mjs`. El índice derivado de comparación pesa aproximadamente 4,5 MB sin compresión y se carga solo al abrir la nueva vista; filtros y gráficas operan localmente. Sin consultas adicionales a API-Football ni cambios en los datos base, retratos, D1, Worker o workflows.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.7 · Entrenadores históricos — fase 1: recopilación

- Herramienta local `scripts/api_football_coaches.py`: identifica entrenadores por ID exacto en fichas históricas compatibles con resultados finales de 2018–2026 (Primera División y competiciones UC incluidas). Descartamos fixtures contradictorios y asignaciones simultáneas del mismo ID a ambos equipos, sin fusionar identidades por nombre. No certifica que el entrenador informado dirigiera efectivamente cada encuentro.
- En el archivo de partida: 170 IDs (10 con partidos de UC), 4.584 de 4.618 asignaciones equipo/partido con identificación, incluidas 369 de 369 de UC.
- API-Football documenta `coachs?id=ID` para perfil y trayectoria, y `https://media.api-sports.io/football/coachs/ID.png` para el retrato. Los perfiles se guardan dentro de `raw/coachs/` en la misma caché externa, los retratos dentro de `media/coachs/`. Los datos se conservan por ID, sin sobrescribir respuestas previas; un perfil vacío no equivale a error. Las imágenes se validan por firma, estructura y tamaño con las utilidades existentes, no se publican aquí.
- `python -X utf8 scripts/api_football_coaches.py plan` no consume cuota. `fetch --scope uc --max-requests 10 --interval 2 --daily-reserve 150` permite comprobar primero la UC; repetir con `--scope all --max-requests 200` completa los pendientes, sin repetir perfiles. Requiere `API_FOOTBALL_KEY` en el entorno, no en Git. Se mantiene la pausa por errores de red, cuota o respuesta inválida.
- `python -X utf8 scripts/api_football_coaches.py photos --scope all --max-requests 200 --interval 2` descarga candidatos por ID (sin enviar la clave al CDN). `report` genera `coaches-report.json` y `media/coaches.html` sin tocar el inventario de jugadores y escudos. Para transportar solo este lote de datos, crear el ZIP con rutas relativas a la raíz de la caché (no usar `python -m zipfile -c` con dos carpetas llamadas coachs, pues elimina los directorios superiores). Desde la raíz de la caché: `python -X utf8 -c "from pathlib import Path; from zipfile import ZipFile,ZIP_DEFLATED; r=Path.cwd(); files=[p for d in ('raw/coachs','media/coachs') for p in (r/d).rglob('*') if p.is_file()]+[r/'coaches-report.json']; z=ZipFile(r.parent/'datos-cruzados-entrenadores-transfer.zip','w',ZIP_DEFLATED); [z.write(p,p.relative_to(r).as_posix()) for p in files]; z.close()"`.
- Siguiente fase: integrar fichas biográficas, trayectoria informada, resultados por temporada/club/competición, sistemas informados, comparador y accesos a partidos desde Histórico. No hay cambios aún en la interfaz, archivo histórico base, Worker, D1 ni workflows.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.


### V10.7 · Entrenadores históricos — integración

- Nueva pestaña «Entrenadores» del Histórico: directorio con búsqueda de nombre y alias (sin tildes), filtros de edición, equipo y competición (incluida fase regular), orden y paginación, retratos locales y fichas. Perfil accesible también desde el nombre del DT de la cancha en la ficha histórica y desde Récords. Compara dos técnicos en un mismo ámbito, con V/E/D, GF/GC, tasas, vallas invictas y sistemas informados; se advierte muestra baja.
- Perfil: datos biográficos, trayectoria del proveedor (incluso fuera del archivo chileno), balance por temporada, club, competición y localía, sistemas informados con cobertura y lista paginada de partidos enlazados. El perfil abre con los filtros del contexto y permite ampliarlos. Una fecha de fin ausente no significa cargo vigente. Los registros de trayectoria con fechas distintas permanecen visibles; no se certifican períodos ni se presume cobertura completa.
- 170 IDs de origen, 168 identidades de DT, 9 con partidos de UC. Se unifican únicamente dos pares explícitos: Daniel Garnero (647 y 25821: nombre completo y trayectoria UC) y José Luis Sierra (1167 y 23569: coincidencia biográfica exacta). No se fusionan otras homonimias; se mantienen los IDs de origen en las asignaciones y períodos. Récords conserva su agrupación original por ID, con enlaces al perfil conciliado; sus cifras no se suman automáticamente ahí.
- Cobertura: 2.309 encuentros con marcador final, 4.584 de 4.618 asignaciones equipo/partido identificadas (369/369 de UC), 4.436 sistemas informados válidos. Las tácticas son el esquema declarado por API-Football, no ubicaciones verificadas. Los datos de DT pueden contener errores; no estimamos períodos ni corregimos partidos por fechas aproximadas. Los empates por penales cuentan como empates. Rendimiento = (3V + E) / (3PJ) × 100; no equivale a una clasificación de liga.
- De 170 fotos descargadas, 141 eran dos marcadores genéricos repetidos y una era un gráfico sin retrato. Se incorporan 28 fotos válidas de referencia por ID (3 de la UC); para los demás se usa el avatar neutro existente. Los retratos no necesariamente corresponden a la etapa en el cargo, y la fuente no certifica derechos de terceros.
- Regeneración offline con `python -X utf8 scripts/build_historical_coaches.py RUTA/ZIP` (el ZIP debe conservar rutas `raw/coachs/`, `media/coachs/` y `coaches-report.json`). Valida identidad, respuestas, firma, hashes y tamaños y excluye los duplicados; solo escribe el índice derivado y retratos admitidos; no publica el ZIP bruto. El índice de aprox. 1,1 MB se carga bajo demanda. Sin nuevas consultas API-Football ni cambios al archivo base, Worker, D1 o workflows.

Validar con `node --test tests/*.test.mjs` y `python -m unittest discover -s tests -p 'test_*.py'`.

### V10.7.1 · Retratos de entrenadores UC

- Se completan los seis retratos que faltaban en el directorio UC: Gustavo Quinteros, Daniel Garnero, Ariel Holan, Nicolás Núñez, Cristian Paulucci y Rodrigo Valenzuela. Los nueve DT identificados de UC tienen ahora una fotografía local de referencia (34 retratos en las 168 identidades del archivo).
- Las seis imágenes nuevas proceden de Wikimedia Commons bajo las licencias indicadas en las fichas originales. Se conservan por ID canónico, con autor, fecha informada, enlace a la fuente y licencia en el perfil. La foto de Nicolás Núñez corresponde a su etapa de jugador (2007), la de Garnero a 2012; no se presentan como fotografías de su paso por la banca cruzada.
- Los PNG son copias de referencia; para Quinteros y Valenzuela se utiliza una versión reducida de Commons. El encuadre circular se realiza exclusivamente en pantalla. Los retratos admitidos de API-Football mantienen prioridad y los demás DT conservan el avatar neutro. Créditos y licencias en `public/historical-coaches/reference/README.md` y `public/historical-coach-portraits.mjs`.
- Las referencias están separadas del índice generado para preservarlas al regenerar el archivo. No cambian los 28 retratos admitidos desde la API, las identidades, los datos históricos ni el cálculo de métricas; no requiere nuevas consultas, migraciones ni cambios de infraestructura.

### V10.7.2 · Nacionalidades y ficha de entrenador simplificada

- Nacionalidad en español con 13 banderas nacionales PNG locales, cubriendo todos los valores conocidos del archivo actual. La nacionalidad no se infiere del nacimiento; cuando falta, se conserva como desconocida.
- Encabezado compacto sin menciones a API, IDs ni textos de procedencia; trayectoria y tablas sin columnas técnicas. Se mantienen las métricas, filtros, retratos y fechas, sin modificar los registros originales. Los créditos/licencias de retratos externos se conservan en un apartado plegado al pie.
- Las banderas son imágenes de dominio público de Flagcdn, servidas localmente. No requiere consultas externas, nueva cuota API ni cambios en D1.

### V10.8 · Fixture Liga de Primera 2027

- Calendario íntegro publicado por Campeonato Chileno, consultado el 1 de enero de 2027: 30 jornadas, 240 cruces, 16 equipos, 30 partidos de UC (15 de local y 15 de visita). Fuente: https://www.campeonatochileno.cl/competition/liga-de-primera-2027/ (consulta 01-01-2027). Se incorpora el fin de semana de cada jornada, no el día/hora individual ni el estadio; 00:00 en la publicación no es un horario confirmado.
- Los 30 encuentros UC integran el calendario vigente junto con Supercopa y Sudamericana. El calendario de todos los equipos se mantiene en una colección separada que referencia el mismo ID de cada partido de UC; no altera los resultados ni las métricas del club. La clasificación 2027 sigue pendiente de publicación.
- En Competición: selector de jornada (inicialmente la próxima), equipo y todas las fechas, con escudos, localía y resaltado de UC. Próximos encuentros UC con seis tarjetas iniciales y resto desplegable. Los registros retienen la fuente y las fechas; no hay cambios de diseño en las canchas ni de infraestructura.
- Se reutilizan los escudos existentes y se añade San Luis (Wikimedia Commons, CC BY-SA 4.0; créditos en public/crests/README.md y el detalle plegado del fixture).
