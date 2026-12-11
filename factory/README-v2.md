# Factory 2.0: base experimental

Esta fase añade una biblioteca Python independiente en `factory/v2`, los puntos
de entrada `factory/bin/doctor` y `factory/bin/plan`, configuración separada
`factory/config.v2.json` y pruebas con fixtures sintéticos. No instala paquetes
Python: usa la biblioteca estándar. Python 3, Git, GitHub CLI autenticado, Node,
npm, .NET, Claude Code, Codex y Git Bash son requisitos de diagnóstico; Docker
y Compose son opcionales en esta fase. El acceso a los repositorios y al Project
requiere una sesión GitHub con los permisos de lectura correspondientes.

## Configuración

`config.v2.json` define propietario y número del Project, repositorio canónico,
allowlist, ruta local y rama base por repositorio y etiqueta autorizada. Las rutas
relativas se resuelven desde la raíz de Rtres. Ajustar las rutas para cada equipo;
no incluir tokens. Doctor comprueba que `origin` corresponda al repositorio
configurado. En Windows, Git puede rechazar una copia por sus reglas de propiedad;
hay que resolverlo con la política local apropiada, sin desactivar controles.

## Uso en PowerShell

```powershell
python factory/bin/doctor
python factory/bin/doctor --json
python factory/bin/plan --project 8 --list-sprints
python factory/bin/plan --project 8 --list-sprints --json
python factory/bin/plan --project 8 --sprint current --dry-run
python factory/bin/plan --project 8 --sprint "Sprint 1" --verbose
python factory/bin/plan --project 8 --sprint current --blocked-only --json
python factory/bin/plan --project 8 --sprint current --eligible-only
python -B -m unittest discover -s factory/tests -v
```

Doctor devuelve 0 si no hay FAIL, 1 si hay FAIL y 2 ante argumentos inválidos.
Docker y Compose ausentes son WARN. SKIP significa que una comprobación depende
de otra que falló. No imprime stderr ni URL de remotes, que pueden contener
credenciales. Plan devuelve 0 cuando pudo producir el informe, aunque haya
issues bloqueadas; devuelve 1 si no puede producirlo y 2 ante argumentos
inválidos. `--dry-run` es explícito pero opcional: plan es siempre de lectura.
El sprint se selecciona por título, ID o `current`. Las fechas incluyen ambos
extremos. Si no hay sprint actual se informa el próximo, sin seleccionarlo;
si hay varios o la consulta falla se informa el error. El resumen cuenta solo
issues del Project; su distribución y horas de backlog incluyen todas ellas.
Los motivos agrupan únicamente las issues bloqueadas del sprint. Los filtros
limitan el detalle (también en JSON), sin alterar las métricas globales.
No se ejecuta `job queue`, ni se crean reservas, jobs, ramas, comentarios o PR.

## Límites de esta entrega

El mapa se consulta directamente del repositorio canónico a través de GitHub;
si falta acceso o falla la consulta, el plan falla cerrado. El sprint actual se
deriva exclusivamente de las fechas de iteraciones del campo Sprint; cero o
varias iteraciones activas impiden planificar. Las consultas de items, valores
de campos, campos del Project, etiquetas y dependencias usan cursores. Las
dependencias requieren acceso a `blockedBy` de GraphQL; ante error se bloquea.

Todavía no hay fuente implementada para demostrar la aprobación de WPM-051 ni
coordinación global de capacidad y reservas. Por ello **todas las issues quedan
bloqueadas**, incluso si WPM-051 está cerrado. Both también queda bloqueado.
No se puede utilizar este plan para autorizar ejecución. La prueba con mocks
no demuestra por sí sola compatibilidad del esquema o permisos reales. La estimación suma
los valores numéricos disponibles de todas las issues analizadas, no una
capacidad disponible ni un compromiso.

Roberto comunicó pruebas manuales satisfactorias contra GitHub Project 8: 52
issues, seis sprints, 13 issues dentro de Sprint 1 y 39 fuera, 143 horas de
backlog y 25 del sprint, cero elegibles y 13 bloqueadas en el sprint; también
identificó dependencias pendientes. Estas observaciones fueron comunicadas por
Roberto, no ejecutadas directamente por Codex en esta revisión. Las pruebas
unitarias de Codex usan fixtures y mocks y se ejecutan con `python -B`.

Quedan pendientes la verificación de aprobación humana de WPM-051, la
coordinación global de ejecutores, reservas atómicas de capacidad y soporte de
tareas Both. La consulta de dependencias por issue puede optimizarse en el
futuro mediante lotes, conservando paginación y bloqueo ante errores parciales.

El lector muestra la concurrencia de `factory/config.json` y recuentos locales
v1 de jobs activos, en espera y terminados, sin locks ni escrituras. Un snapshot
puede cambiar durante la lectura. Directorios incompletos, etapas desconocidas
o JSON inválido impiden verificarlo. La ausencia local no informa sobre otros
ejecutores: falta un registro compartido de ejecutores y reservas atómicas.

### Propuesta de aprobación WPM-051

Propuesta para implementación posterior: una revisión `APPROVED` de un PR en
el repositorio canónico, vinculada a WPM-051, que contenga un registro explícito
con versión del SPEC y SHA completo del commit aprobado. El verificador deberá
consultar el autor y fecha de la revisión en GitHub, comprobar que el aprobador
pertenece a una allowlist acordada, verificar el SHA exacto y el contenido del
SPEC, la vigencia de la revisión y cualquier revocación, y fallar cerrado ante
datos o permisos incompletos. El cierre de la issue no constituye aprobación.
La allowlist y reglas de revocación requieren decisión humana; este adaptador no
comprueba todavía el registro y **no puede declarar una aprobación verificable**.
Informa issue abierta como pendiente, cierre sin evidencia verificada como
cerrada sin aprobación válida, y fallo de consulta como no verificable. No se
crea ninguna aprobación ni se modifica la issue.

## Compatibilidad

Factory 1.0 conserva su configuración, ejecutables, skill, agentes, dashboard y
formato. El lector v2 de fixtures v1 no escribe, bloquea ni migra jobs. Los
jobs reales continúan siendo propiedad exclusiva de `factory/bin/job`; no se
han ejecutado ni reconciliado como parte del diagnóstico. No existe aún escritor
de jobs v2 ni adaptador de ejecución de proveedores.
