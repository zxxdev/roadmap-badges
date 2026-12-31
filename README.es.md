# Roadmap Badges

[English](README.md) · **Español**

Una GitHub Action que **calcula** cuánto ha avanzado un proyecto, a partir de un catálogo de lo que
se propone hacer y de los resultados de sus propios tests, y publica el resultado como insignias,
un mapa de avance y un histórico.

[![CI](https://github.com/zxxdev/roadmap-badges/actions/workflows/ci.yml/badge.svg)](https://github.com/zxxdev/roadmap-badges/actions/workflows/ci.yml)
[![Progress](https://zxxdev.github.io/roadmap-badges/badge.svg)](https://zxxdev.github.io/roadmap-badges/)
[![Items done in the 7 days up to the last push](https://zxxdev.github.io/roadmap-badges/history-badge.svg)](https://zxxdev.github.io/roadmap-badges/history.html)
[![Latest release](https://img.shields.io/github/v/release/zxxdev/roadmap-badges)](https://github.com/zxxdev/roadmap-badges/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

```yaml
- uses: zxxdev/roadmap-badges@v1
  if: ${{ !cancelled() }}
  with:
    reports: reports/*.xml
```

Versión 1: lee el catálogo, escrito a mano o sacado de una especificación OpenAPI, los informes
JUnit y los ficheros de métricas, decide qué elementos están hechos, informa de cada área en el
resumen del trabajo (_job summary_) y escribe una insignia por área, un mapa de avance, un informe
HTML y, si se le pide, un histórico con una gráfica y una insignia de 7 días. Lo que cambió en cada
versión está en el [changelog](CHANGELOG.md).

Este repositorio se mide a sí mismo con la action. En cada push a `main`, la CI la ejecuta sobre el
catálogo de este repositorio y el informe de sus propios tests, y publica el resultado en GitHub
Pages: las insignias de arriba, este mapa, el
[informe completo](https://zxxdev.github.io/roadmap-badges/), que lista cada elemento, por qué
todavía no está hecho y los tests que lo prueban, y el
[histórico](https://zxxdev.github.io/roadmap-badges/history.html), con un punto por push.

<a href="https://zxxdev.github.io/roadmap-badges/"><img src="https://zxxdev.github.io/roadmap-badges/progress.svg" alt="Mapa de avance de este repositorio, publicado por la CI: una fila por área y un cuadrado por elemento, coloreado según su resultado."></a>

<a href="https://zxxdev.github.io/roadmap-badges/history.html"><img src="https://zxxdev.github.io/roadmap-badges/history.svg" alt="Histórico de avance de este repositorio, publicado por la CI: elementos hechos y elementos del catálogo en cada push a main."></a>

<p>
  <img src="docs/images/badges/progress-0.svg" alt="Insignia: avance 0 %, roja">
  <img src="docs/images/badges/progress-50.svg" alt="Insignia: avance 50 %, naranja">
  <img src="docs/images/badges/progress-80.svg" alt="Insignia: avance 80 %, amarilla">
  <img src="docs/images/badges/progress-100.svg" alt="Insignia: avance 100 %, verde">
  <img src="docs/images/badges/progress-no-items.svg" alt="Insignia: avance, sin elementos, gris">
</p>

<sub>Los colores por defecto, dibujados por el propio código de la action a partir de valores de
ejemplo fijos (un test de instantánea mantiene estos ficheros al día con el código). No son el
avance de este repositorio.</sub>

## Índice

- [Por qué existe](#por-qué-existe)
- [Qué hace](#qué-hace)
- [En qué se diferencia de otras actions](#en-qué-se-diferencia-de-otras-actions)
- [Uso](#uso)
- [Workflows para herramientas de test habituales](docs/examples.md) (en inglés)
- [El catálogo: progress.yml](#el-catálogo-progressyml)
- [Enlazar tests con elementos](#enlazar-tests-con-elementos)
- [Métricas de ficheros JSON](#métricas-de-ficheros-json)
- [Áreas a partir de una especificación OpenAPI](#áreas-a-partir-de-una-especificación-openapi)
- [Cómo funciona](#cómo-funciona)
- [Decisiones](#decisiones)
- [Calidad](#calidad)
- [Desarrollo](#desarrollo)
- [Seguridad](#seguridad)
- [Límites y hoja de ruta](#límites-y-hoja-de-ruta)
- [Licencia](#licencia)

La documentación enlazada desde aquí (ejemplos, ADR, changelog y guías) está en inglés.

## Por qué existe

Un README que dice «80 % hecho» suele querer decir que alguien ha escrito un 80. Esta action hace
que la cifra se pueda comprobar: el proyecto apunta lo que se propone hacer en un fichero
`progress.yml`, cada elemento se enlaza con los tests que lo prueban, y el porcentaje es lo que la
CI puede verificar de verdad. Los tests que faltan o se saltan cuentan como no hechos, los
elementos descartados siguen a la vista con su motivo, y el histórico enseña cuándo creció la
lista.

## Qué hace

- Lee `progress.yml`: los elementos que un proyecto se propone hacer, agrupados en áreas. Un área
  puede sacar sus elementos de una **especificación OpenAPI**, uno por operación, de modo que el
  catálogo de una API crece con la API.
- Decide cada elemento a partir de pruebas: informes de test en **JUnit XML** (los escriben Vitest,
  Playwright, pytest, Maven Surefire, Pester y la mayoría de herramientas), un **número en un
  fichero JSON** con un objetivo (cobertura, una puntuación, una precisión) o una marca **manual**
  `done`, que se usa lo menos posible. Un elemento probado con tests solo está hecho cuando sus
  tests existen y pasan todos; una métrica, solo cuando su número está ahí y cumple el objetivo.
- Informa del avance de cada área en el resumen del trabajo, con el motivo de cada elemento que no
  está hecho.
- Dibuja una **insignia SVG** por área y otra para todo el catálogo, coloreadas según umbrales que
  puedes cambiar, con un contraste legible y el significado en palabras para los lectores de
  pantalla.
- Dibuja un **mapa de avance** (`progress.svg`): una fila por área y un cuadrado por elemento,
  coloreado según su resultado, legible en páginas claras y oscuras.
- Escribe un **informe HTML** (`progress.html`): cada elemento con su resultado, el motivo cuando
  no está hecho y sus tests, cada uno enlazado a su fichero del repositorio.
- Guarda un **histórico** (`history.json`): un punto por push a la rama por defecto, con los
  elementos hechos en cada área. Lo dibuja como una gráfica (`history.svg`) y una página
  (`history.html`) que dice qué elementos cambiaron en cada punto, y una **insignia de 7 días** con
  cuántos elementos más hay hechos que una semana antes.

La action escribe ficheros; tu workflow decide adónde van. Este repositorio los publica en GitHub
Pages (mira [Publicar en GitHub Pages](#publicar-en-github-pages)).

## En qué se diferencia de otras actions

Antes de escribirla, estas eran las actions existentes más parecidas (comprobado en noviembre de
2026):

| Action                                                                                                                                                                                                                                                  | Qué hace                                                                                             | Diferencia                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [gaelgirodon/ci-badges-action](https://github.com/gaelgirodon/ci-badges-action)                                                                                                                                                                         | Insignias con el número de tests y la cobertura a partir de informes JUnit, Cobertura, JaCoCo y LCOV | Cuenta tests; no tiene catálogo de funciones, ni porcentaje de avance, ni histórico |
| [markpatterson27/points-bar](https://github.com/markpatterson27/points-bar)                                                                                                                                                                             | Dibuja una barra de puntos en SVG a partir de un valor como `25/50`                                  | Dibuja el número que le das; no lo calcula                                          |
| [mikepenz/action-junit-report](https://github.com/mikepenz/action-junit-report), [dorny/test-reporter](https://github.com/dorny/test-reporter), [EnricoMi/publish-unit-test-result-action](https://github.com/EnricoMi/publish-unit-test-result-action) | Convierten informes de test en _check runs_, anotaciones y resúmenes                                 | Informan de los resultados de los tests; no los asocian a funciones                 |
| Insignias dinámicas de [shields.io](https://shields.io/)                                                                                                                                                                                                | Dibujan una insignia a partir de un valor de un fichero JSON o de un _endpoint_                      | Dibujan cualquier número; lo tiene que calcular otra cosa                           |

Ninguna convierte una lista declarada de funciones, más las pruebas de los tests, en una cifra de
avance. Ese cálculo, y mantenerlo honesto, es lo que añade esta action.

## Uso

Añade un `progress.yml` al repositorio ([El catálogo](#el-catálogo-progressyml)) y ejecuta la
action después de tus tests, con los informes JUnit que escriben:

```yaml
- uses: actions/checkout@v7
- run: npx vitest run --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
- uses: zxxdev/roadmap-badges@v1
  id: progress
  if: ${{ !cancelled() }} # also when some tests failed: they count as not done
  with:
    reports: reports/*.xml
- run: echo "${{ steps.progress.outputs.done }} of ${{ steps.progress.outputs.items }} items done"
- uses: actions/upload-artifact@v7 # the badges, the map and the report
  with:
    name: report
    path: ${{ steps.progress.outputs.output }}
```

[Workflows para herramientas de test habituales](docs/examples.md) (en inglés) tiene un workflow
completo para Vitest, Playwright, pytest, Maven Surefire y Pester, con lo que cada herramienta
escribe en su informe. `@v1` sigue la última versión 1.x; para ejecutar exactamente una versión,
fija su SHA de commit ([Pinning the version](docs/examples.md#pinning-the-version)).

| Entrada   | Por defecto      | Descripción                                                                                                                                                                                                             |
| --------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog` | `progress.yml`   | Ruta del catálogo, relativa a la raíz del repositorio. El paso falla si no existe o está mal.                                                                                                                           |
| `reports` | (ninguno)        | Informes JUnit XML: patrones _glob_, uno por línea. Cada uno debe coincidir con al menos un fichero. Hace falta cuando el catálogo tiene elementos probados con tests.                                                  |
| `strict`  | `false`          | Con `true`, una etiqueta en el nombre de un test que no coincide con ningún elemento hace fallar el paso en lugar de avisar.                                                                                            |
| `output`  | `roadmap-badges` | Carpeta para las insignias, el mapa y el informe, dentro del repositorio; se crea si hace falta. No toca otros ficheros que haya en ella; las rutas absolutas y `..` se rechazan.                                       |
| `history` | (ninguno)        | El `history.json` que escribió una ejecución anterior. Si se indica, la action añade el punto de esta ejecución (solo en un push a la rama por defecto) y escribe los ficheros del histórico ([Histórico](#histórico)). |

| Salida             | Descripción                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `areas`            | Número de áreas del catálogo.                                                                           |
| `items`            | Número de elementos que cuentan para el total (los descartados no).                                     |
| `dropped`          | Número de elementos descartados.                                                                        |
| `done`             | Número de elementos hechos.                                                                             |
| `percent`          | Porcentaje hecho, redondeado hacia abajo para que 100 signifique todo. Vacío si no hay nada que contar. |
| `output`           | La carpeta donde se escribieron las insignias, el mapa y el informe.                                    |
| `history-points`   | Puntos del histórico después de esta ejecución. Solo con la entrada `history`.                          |
| `history-recorded` | `true` si esta ejecución añadió o sustituyó un punto; `false` en caso contrario.                        |

### Insignias

Cada ejecución escribe en la carpeta `output` un `badge.svg` para todo el catálogo (con el texto
«progress») y un `badge-<area id>.svg` por área (con el título del área). El mensaje es el
porcentaje, o «no items» en gris para un área que todavía no tiene nada que contar. Cada insignia
dice su significado en palabras, para los lectores de pantalla y como texto emergente; por ejemplo,
«API: 75% (3 of 4 items done)».

El color sale de unos umbrales: cada porcentaje toma el color del último umbral que alcanza. Estos
son los de por defecto; un catálogo puede poner los suyos en `badges.thresholds`:

```yaml
badges:
  thresholds: # lowest first; the first one must be 0
    - { from: 0, color: "#cf222e" } # red below 50
    - { from: 50, color: "#bc4c00" } # orange below 80
    - { from: 80, color: "#9a6700" } # yellow below 100
    - { from: 100, color: "#1a7f37" } # green when everything is done
```

Los colores son `#rgb` o `#rrggbb`, entre comillas, porque en YAML `#` empieza un comentario. Todos
los de por defecto tienen un contraste de al menos 4,5:1 con su texto blanco (WCAG AA). Con
cualquier color, el texto es blanco o casi negro, el que se lea mejor sobre él.

El paso falla, nombrando el fichero, cuando un patrón no coincide con nada (un 0 % silencioso por
una ruta mal escrita sería peor), cuando un informe está vacío, roto o no es JUnit, o cuando el
catálogo tiene elementos probados con tests y no se ha dado ningún informe.

El resumen del trabajo tiene una tabla de áreas y lista cada elemento no hecho con su motivo. Este
es el resumen de los informes de ejemplo de [tests/fixtures/junit](tests/fixtures/junit), escritos
por Vitest, Pester, pytest, Playwright y Maven Surefire, que la CI comprueba en cada cambio:

> **junit-examples**: 11 of 25 items done (44%). Catalog `tests/fixtures/junit/catalog.yml`, 5
> JUnit reports with 25 tests.
>
> | Area           | Done | Items | Progress | Dropped |
> | -------------- | ---: | ----: | -------: | ------: |
> | Vitest         |    2 |     5 |      40% |       0 |
> | Pester         |    2 |     4 |      50% |       0 |
> | pytest         |    2 |     6 |      33% |       1 |
> | Playwright     |    2 |     5 |      40% |       0 |
> | Maven Surefire |    3 |     5 |      60% |       0 |

Debajo de la tabla, una lista plegada da los 14 elementos no hechos con sus motivos; por ejemplo:

> | Item                                        | Area       | Why                                                    |
> | ------------------------------------------- | ---------- | ------------------------------------------------------ |
> | `vitest.list` List users                    | Vitest     | failed: "users &gt; lists users in pages @vitest.list" |
> | `playwright.history` Show the order history | Playwright | no test is tagged @playwright.history                  |
> | `pytest.removed` A test that was deleted    | pytest     | not in any report: "test_removed"                      |

Termina con las etiquetas que no coinciden con ningún elemento y el número de tests que solo
pasaron tras un reintento.

### Mapa de avance e informe

Junto a las insignias, cada ejecución escribe `progress.svg`, un mapa de todo el catálogo, y
`progress.html`, un informe con el detalle. Este es el mapa de los mismos informes de ejemplo:

<img src="docs/images/progress-map.svg" alt="Mapa de avance de los informes de ejemplo: Vitest 2 de 5 hechos, Pester 2 de 4, pytest 2 de 6 con un elemento descartado, Playwright 2 de 5, Maven Surefire 3 de 5; los elementos fallidos son cuadrados rojos con un aspa.">

<sub>Dibujado por la action a partir de los informes de ejemplo de
[tests/fixtures/junit](tests/fixtures/junit); un test de instantánea mantiene este fichero al día
con el código.</sub>

- **El mapa** tiene una fila por área y un cuadrado por elemento: verde cuando está hecho, rojo con
  un aspa cuando ha fallado un test (el aspa lo distingue sin depender del color), solo el contorno
  cuando todavía no está hecho y tachado cuando se ha descartado. Dibuja su propio fondo, porque
  una imagen en un README sigue el tema claro u oscuro del sistema, no el de GitHub. Su título dice
  el resultado en palabras para los lectores de pantalla, y su descripción lista lo que no está
  hecho en cada área.
- **El informe** es una sola página, sin scripts y sin cargar nada de fuera. De cada elemento da su
  resultado y sus tests. Los fallos se ven siempre; cuando un elemento tiene más de cinco tests,
  los que pasan quedan plegados bajo un resumen como «27 tests: 27 passed». Un test enlaza a su
  fichero en el repositorio, en el commit de la ejecución, cuando su `classname` es la ruta de un
  fichero que existe (Vitest y Pester escriben la ruta del fichero; pytest escribe el nombre de un
  módulo, así que sus tests salen sin enlace). Las etiquetas que no coinciden con ningún elemento
  se listan al final.

### Histórico

Con la entrada `history`, la action lee el `history.json` que escribió una ejecución anterior,
añade el punto de esta y escribe, junto a las insignias
([ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)):

- **`history.json`**: los puntos en orden cronológico, uno por línea. Cada uno dice cuándo se
  registró (UTC), para qué commit y qué elementos estaban hechos en cada área, de modo que dos
  puntos se pueden comparar elemento a elemento.
- **`history.svg`**: una gráfica con dos líneas, elementos hechos y elementos del catálogo, para
  que un catálogo que crece no parezca trabajo perdido. Cada línea mantiene su valor hasta el
  siguiente punto, el tiempo está a escala y la leyenda da los últimos valores.
- **`history.html`**: la gráfica, una tabla de áreas con su cambio en los últimos 7 días y una
  tabla de puntos que dice qué elementos pasaron a estar hechos, o dejaron de estarlo, en cada uno.
- **`history-badge.svg`**: elementos hechos ahora menos elementos hechos en el punto más reciente
  que tenga al menos 7 días más.

Esta es la gráfica de un histórico de ejemplo con cuatro puntos
([tests/fixtures/history](tests/fixtures/history)), y la insignia en sus cuatro formas: una subida,
una bajada, un histórico de menos de 7 días y un único punto:

<img src="docs/images/history-chart.svg" alt="Gráfica de histórico de ejemplo: los elementos hechos pasan de 3 a 6 entre el 16 y el 27 de noviembre, y los elementos del catálogo de 12 a 15.">

<p>
  <img src="docs/images/badges/history-gain.svg" alt="Insignia: 7 días hasta el 2026-11-30, +3 hechos, verde">
  <img src="docs/images/badges/history-loss.svg" alt="Insignia: 7 días hasta el 2026-11-30, -1 hecho, roja">
  <img src="docs/images/badges/history-since.svg" alt="Insignia: desde el 2026-11-28, +2 hechos, verde">
  <img src="docs/images/badges/history-none.svg" alt="Insignia: cambio en 7 días, 1 punto hasta ahora, gris">
</p>

<sub>Dibujados por el propio código de la action a partir de históricos de ejemplo fijos; los tests
de instantánea mantienen estos ficheros al día con el código.</sub>

Las reglas:

- **Solo un push a la rama por defecto añade un punto.** Un pull request, una ejecución programada
  o un push a otra rama dibujan el histórico sin cambiarlo, así que un pull request enseña el
  histórico tal como está en `main`.
- **Un punto por commit.** Volver a ejecutar un workflow sobre el mismo commit sustituye las cifras
  de ese commit y conserva su hora.
- **Un histórico que no se puede leer nunca se sobrescribe.** JSON roto, un fichero que no cumple
  el esquema, puntos desordenados, dos puntos para un mismo commit o un fichero de una versión más
  nueva de la action: el paso falla antes de escribir nada. Si no hay ningún fichero, empieza un
  histórico nuevo, con un aviso por si la ruta está mal.
- **La insignia de 7 días cuenta elementos, no el porcentaje**, así que añadir elementos al
  catálogo no la pone en rojo. Una bajada se muestra como un número negativo. Los 7 días terminan
  en el punto más nuevo, el último push, y el texto lo dice («7 days to 2026-11-30»): la insignia
  solo se redibuja con un push, así que un proyecto parado no sigue enseñando una semana antigua
  como si fuera esta. Cuando el histórico tiene menos de 7 días, la insignia compara con su primer
  punto y dice «since» ese día; con un solo punto dice «1 point so far».

La action no descarga ni sube nada: el workflow le da el `history.json` anterior y publica el
nuevo. Con la rama `gh-pages`, descárgalo antes de la action:

```yaml
- name: Fetch the published history
  run: |
    set -euo pipefail
    mkdir -p previous
    # 2 means there is no gh-pages branch yet. Any other failure (no network,
    # a GitHub error) must stop the job: treated as "no branch", it would start
    # a new history and the publish step would replace the old one.
    status=0
    git ls-remote --exit-code --heads origin gh-pages > /dev/null || status=$?
    case "$status" in
      0) git fetch -q --depth=1 origin gh-pages
         # Only if the file exists: an empty file would be an unreadable history.
         if [ -n "$(git ls-tree --name-only FETCH_HEAD history.json)" ]; then
           git show FETCH_HEAD:history.json > previous/history.json
         fi ;;
      2) echo "No gh-pages branch yet: a new history starts." ;;
      *) exit "$status" ;;
    esac
- uses: zxxdev/roadmap-badges@v1
  with:
    reports: reports/*.xml
    history: previous/history.json
```

Antes de publicar, comprueba que el nuevo `history.json` tiene al menos tantos puntos como el que
descargaste, como hace el trabajo de publicación de este repositorio: es la última protección
contra la pérdida del histórico. El workflow de este repositorio hace lo mismo con más
comprobaciones (abajo). Si un sitio se publica solo desde un artefacto, sin rama, descarga el
`history.json` del sitio publicado; se sirve con una caché de diez minutos, así que dos
ejecuciones muy seguidas pueden partir del mismo fichero.

### Publicar en GitHub Pages

La action solo escribe ficheros, así que no necesita permisos. Para publicarlos, la CI de este
repositorio lee el histórico antes de ejecutar la action y tiene otros dos trabajos que solo se
ejecutan en los push a `main`, después de que pasen las comprobaciones
([ADR 0006](docs/adr/0006-publish-the-report-from-a-gh-pages-branch.md),
[ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)):

1. **checks** (solo lectura): descarga `history.json` de `gh-pages` con git, que no tiene caché,
   apunta qué commit de la rama ha leído y ejecuta la action con él.
2. **publish** (`contents: write`): descarga los ficheros que escribió la action y los confirma en
   la rama `gh-pages` con git sin más, que conserva un registro de cada publicación; después los
   sube para Pages. No ejecuta nada del repositorio ni de sus dependencias. Antes de hacer push,
   se detiene si `gh-pages` se ha movido desde que se leyó el histórico, o si el histórico nuevo
   tiene menos puntos que la rama. Nunca fuerza el push.
3. **deploy** (`pages: write`, `id-token: write`): los despliega con `actions/deploy-pages`. Un
   push hecho con el token del workflow no lanza por sí solo una compilación de Pages.

Las ejecuciones en `main` nunca se cancelan y van de una en una, así que dos ejecuciones no pueden
leer y escribir el histórico a la vez. El workflow completo está en
[.github/workflows/ci.yml](.github/workflows/ci.yml). En los ajustes del repositorio, Pages toma
su origen de «GitHub Actions». El sitio tiene las insignias en `<site>/badge.svg`,
`<site>/badge-<area id>.svg` y `<site>/history-badge.svg`, el mapa, el informe, que es además la
portada, y el histórico.

## El catálogo: progress.yml

El catálogo lista lo que el proyecto se propone hacer, en áreas. Cada elemento dice cómo se
prueba:

```yaml
# yaml-language-server: $schema=https://raw.githubusercontent.com/zxxdev/roadmap-badges/main/schema/progress.schema.json
project: my-service
areas:
  - id: api
    title: API
    items:
      - id: api.get-user
        title: Get a user by id
        evidence: junit # done when the tests tagged @api.get-user pass
      - id: api.export
        title: Export users to CSV
        evidence: junit
        tests: # for tests that cannot carry the tag in their name
          - name: exports every user
            classname: tests/export.test.ts
        dropped: Replaced by the reports area # leaves the total, stays visible
  - id: quality
    title: Quality
    items:
      - id: quality.line-coverage
        title: Tests run at least 80 % of the lines
        evidence: metric # done when the number in the file meets the target
        file: coverage/coverage-summary.json
        field: total.lines.pct
        min: 80
  - id: docs
    title: Documentation
    items:
      - id: docs.runbook
        title: Runbook reviewed by the on-call team
        evidence: manual # only for what no test can check
        done: false
```

| Campo                      | Regla                                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `project`                  | El nombre del proyecto. Obligatorio.                                                                                                                                     |
| `areas[].id`, `items[].id` | Letras minúsculas y cifras unidas con `.` o `-`. Los id de área son únicos; los de elemento son únicos en todo el fichero.                                               |
| `areas[].items`            | Los elementos del área. Un área necesita `items`, `openapi` o los dos.                                                                                                   |
| `areas[].openapi`          | Opcional: una especificación OpenAPI dentro del repositorio; cada operación se convierte en un elemento ([OpenAPI](#áreas-a-partir-de-una-especificación-openapi)).      |
| `title`                    | Obligatorio, no vacío.                                                                                                                                                   |
| `evidence`                 | `junit` (probado con tests), `metric` (un número y su objetivo) o `manual` (lo decide `done`). Obligatorio: no hay valor por defecto.                                    |
| `tests`                    | Opcional, solo en elementos `junit`: tests elegidos por `name` y, si hace falta, `classname`.                                                                            |
| `file`, `field`            | Obligatorios en los elementos `metric`, y solo en ellos: el fichero JSON, dentro del repositorio, y las claves hasta el número ([Métricas](#métricas-de-ficheros-json)). |
| `min`, `max`               | Solo en elementos `metric`, al menos uno de los dos: el valor mínimo y máximo que cuentan como hecho, ambos incluidos.                                                   |
| `done`                     | Obligatorio en los elementos `manual`, y solo en ellos: `true` o `false`.                                                                                                |
| `dropped`                  | Opcional: por qué se descartó el elemento. Sale del total pero sigue en el fichero y en el informe.                                                                      |
| `badges.thresholds`        | Opcional: colores de las insignias, como `from` (un porcentaje entero, el primero 0, después crecientes) y `color` ([Insignias](#insignias)).                            |

Los campos desconocidos son errores, así que un campo mal escrito no se puede ignorar en silencio.
Cuando el catálogo no es válido, el paso falla y lista todos los problemas a la vez, con su línea,
columna y campo, en el log y en el resumen del trabajo. En un pull request aparecen además como
anotaciones sobre sus líneas (GitHub muestra hasta 10 por paso):

```text
Error: tests/fixtures/catalogs/invalid.yml:10:19 areas[0].items[0].evidence: must be "junit", "metric" or "manual", not "junti"
Error: tests/fixtures/catalogs/invalid.yml:11:13 areas[0].items[1].id: must be lowercase letters and digits, joined by single "." or "-" (for example "api.get-user")
Error: tests/fixtures/catalogs/invalid.yml:14:9 areas[0].items[2].title: missing required field
Error: tests/fixtures/catalogs/invalid.yml:16:15 areas[0].items[2].done: must be true or false, not "yes"
Error: roadmap-badges: the catalog at tests/fixtures/catalogs/invalid.yml has 4 problems.
```

Esa es la salida de [tests/fixtures/catalogs/invalid.yml](tests/fixtures/catalogs/invalid.yml), un
ejemplo sobre el que la CI ejecuta la action en cada cambio. El fichero se lee como YAML 1.2, así
que `yes` es texto, no `true`.

**Ayuda del editor.** [`schema/progress.schema.json`](schema/progress.schema.json) es un JSON
Schema generado a partir de las mismas reglas que aplica la action. Con la primera línea del
ejemplo de arriba, VS Code (con la extensión de YAML) y los IDE de JetBrains autocompletan campos
y señalan errores mientras escribes. La action sigue teniendo la última palabra: el JSON Schema no
puede comprobar que los id sean únicos.

Este repositorio se mide con su propio [progress.yml](progress.yml): la CI ejecuta la action sobre
él con el informe de Vitest de sus propios tests y el resumen de cobertura que escribe Vitest.

## Enlazar tests con elementos

Un elemento con `evidence: junit` está **hecho solo cuando tiene al menos un test enlazado y todos
sus tests enlazados pasan**. Si no, no está hecho, con el motivo más grave: un test falló o acabó
en error, un test nombrado en `tests` no está en ningún informe, un test se saltó o no hay ningún
test enlazado. Borrar, saltar o escribir mal un test solo puede bajar la cifra
([ADR 0003](docs/adr/0003-an-item-is-done-only-when-its-tests-pass.md)).

Hay dos formas de enlazar un test con un elemento, y un elemento puede usar las dos:

- **Una etiqueta en el nombre del test**: `@` seguido del id del elemento, como
  `it("returns 404 for an unknown user @api.get-user")`. El id se compara entero, así que un test
  etiquetado `@api.get-all` no se enlaza con `api.get`. Una etiqueta que no coincide con ningún
  elemento suele ser una errata: es un aviso, o un error con `strict: true`.
- **Un selector en el catálogo** (`tests:`), con el `name` del test exactamente como aparece en el
  informe y, si dos tests lo comparten, su `classname`. Para tests que no se pueden renombrar.

Cuando el mismo test aparece más de una vez (dos informes, o un reintento), un fallo en cualquier
ejecución cuenta; si no, un aprobado cuenta por encima de un salto, así que un test solo para
Windows que se salta en Linux y pasa en Windows prueba su elemento. Los porcentajes se redondean
hacia abajo, así que 100 % significa que todo está hecho, y un área sin nada que contar no tiene
porcentaje.

Cada herramienta escribe JUnit a su manera. Lo que conviene saber de las habituales, sacado de los
[informes de ejemplo](tests/fixtures/junit) que [generate.sh](tests/fixtures/junit/generate.sh)
escribe con las herramientas reales:

| Herramienta    | Cómo obtener JUnit XML                                                                       | Nombre del test en el informe                                                                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest         | `--reporter=junit --outputFile.junit=reports/junit.xml`                                      | `describe > test`, así que vale una etiqueta en cualquier parte del título del test                                                                                                                                                                |
| Pester         | `TestResult.Enabled = $true` y `TestResult.OutputFormat = 'JUnitXml'` (por defecto es NUnit) | `Describe.It`: pon la etiqueta en el texto del `It`. Al final de un `Describe` se juntaría con el punto que va antes del nombre del test y pasaría a formar parte del id                                                                           |
| pytest         | `--junitxml=reports/pytest.xml`                                                              | el nombre de la función, que no admite `@`: usa un selector, o el id de un solo `parametrize`, como `ids=["@api.get"]`. Los id de varios `parametrize` apilados se unen con `-`, que pasaría a formar parte del id                                 |
| Playwright     | `--reporter=junit` con `PLAYWRIGHT_JUNIT_OUTPUT_NAME=reports/playwright.xml`                 | `describe › test`: pon la etiqueta en el título. Una etiqueta dada como opción (`{ tag: "@api.get" }`) no se escribe en el informe. Un test que pasó en un reintento figura como aprobado, sin marca                                               |
| Maven Surefire | `mvn test` escribe `target/surefire-reports/TEST-*.xml`                                      | por defecto, el nombre del método; con `usePhrasedTestCaseMethodName`, el `@DisplayName`, que puede llevar la etiqueta ([cómo](docs/examples.md#maven-surefire-junit-5)). Un test que pasó al repetirlo se lee como aprobado e inestable (_flaky_) |

En [Workflows para herramientas de test habituales](docs/examples.md) hay un workflow completo
para cada una.

## Métricas de ficheros JSON

Algunos objetivos son números: la cobertura de líneas, una medida de rendimiento, la precisión de
un modelo. Un elemento con `evidence: metric` lee un número de un fichero JSON que escribe tu
compilación, y está **hecho cuando el número cumple su objetivo**
([ADR 0008](docs/adr/0008-judge-metric-items-by-a-number-and-a-target.md)):

- `file`: el fichero JSON, relativo a la raíz del repositorio, con `/` entre carpetas. No puede
  salir del repositorio: las rutas absolutas, las letras de unidad, `\` y `..` son errores del
  catálogo.
- `field`: las claves hasta el número, unidas con puntos, como `total.lines.pct`. Un número entero
  elige una entrada de una lista (`runs.0.accuracy`). Solo se siguen las claves que tiene el propio
  fichero.
- `min`, `max`: el objetivo, al menos uno de los dos. Los dos extremos están incluidos: con
  `min: 80`, exactamente 80 está hecho.

Lo que da cada caso:

| Caso                                                          | Resultado                                                                                 |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| El número cumple el objetivo                                  | Hecho                                                                                     |
| El número no llega                                            | «Target missed», como `75 is below the minimum of 80`                                     |
| No hay número en el campo (falta la clave, es texto o `null`) | «No value», con un aviso: suele ser una errata en el campo                                |
| El fichero no existe o no es JSON válido                      | El paso falla antes de escribir nada, como un patrón de informes que no coincide con nada |

Para la cobertura, Vitest y Jest (Istanbul) escriben `coverage/coverage-summary.json` con el
_reporter_ `json-summary`; su `total` contiene `lines`, `statements`, `functions` y `branches`,
cada uno con un `pct`. Con Vitest:

```yaml
- run: >-
    npx vitest run --coverage.enabled --coverage.reporter=json-summary
    --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
- uses: zxxdev/roadmap-badges@v1
  if: ${{ !cancelled() }}
  with:
    reports: reports/*.xml
```

El informe muestra el valor de cada métrica, su objetivo y de dónde se leyó. Este repositorio usa
una para comprobar su propia cobertura de líneas, y la CI ejecuta la action sobre
[ficheros de métricas de ejemplo](tests/fixtures/metrics) con el resultado calculado a mano.

## Áreas a partir de una especificación OpenAPI

La especificación de una API ya lista lo que se propone hacer. Un área con `openapi` toma de ella
**un elemento por operación**, de modo que una operación añadida a la especificación aparece como
un elemento que no está hecho hasta que un test lo pruebe
([ADR 0009](docs/adr/0009-make-items-from-the-operations-of-an-openapi-specification.md)):

```yaml
areas:
  - id: pets
    title: Pets API
    openapi: openapi.yaml # YAML or JSON: OpenAPI 3.0, 3.1, 3.2 or Swagger 2.0
    items: # optional
      - id: pets.delete-pet # the id of an operation: this item takes its place
        title: Delete a pet
        evidence: junit
        dropped: Not offered in the first version
```

El elemento de cada operación se prueba con tests, enlazados por etiqueta como cualquier otro:

| Operación en la especificación         | Id del elemento        | Título                                        |
| -------------------------------------- | ---------------------- | --------------------------------------------- |
| `GET /pets`, `operationId: listPets`   | `pets.list-pets`       | `GET /pets: List all pets` (con un _summary_) |
| `POST /pets`, `operationId: createPet` | `pets.create-pet`      | `POST /pets`                                  |
| `GET /pets/{petId}`, sin `operationId` | `pets.get-pets-pet-id` | `GET /pets/{petId}`                           |

Así, un test llamado `lists pets @pets.list-pets` prueba el primero. El id es el id del área, un
punto y el `operationId` en palabras en minúsculas; sin `operationId`, el método y la ruta. Un
elemento escrito a mano en la misma área con el id de una operación ocupa su lugar, en la misma
posición: así se descarta una operación, se decide a mano o se enlaza con tests por su nombre. Los
demás elementos del área van después de las operaciones.

El paso falla antes de escribir nada, con el fichero, la línea y la columna, cuando de otro modo
la cuenta podría estar mal sin que nadie lo notara: la especificación no existe, no se puede leer
o no es OpenAPI; dos operaciones tendrían el mismo id (pon un `operationId` a una); un id tendría
más de 64 caracteres o lo usa otra área; un método está escrito en mayúsculas, que OpenAPI no lee
como método, o se usa `query` antes de OpenAPI 3.2; o un _path item_ tiene un `$ref` a otro
fichero. Un `$ref` a un _path item_ del mismo fichero, como `#/components/pathItems/pet`, sí se
sigue. Una especificación sin operaciones es un aviso.

Renombrar un `operationId` renombra su elemento: las etiquetas de los tests también tienen que
cambiar, y la antigua aparece como una que no coincide con ningún elemento. El informe dice de qué
especificación sale cada área y enlaza a ella. La CI ejecuta la action sobre
[dos especificaciones de ejemplo](tests/fixtures/openapi), una en YAML y otra en JSON, con el
resultado calculado a mano.

## Cómo funciona

```mermaid
flowchart LR
  A[progress.yml] --> R[roadmap-badges]
  O[especificación OpenAPI] --> R
  B[informes JUnit XML] --> R
  C[ficheros JSON de métricas] --> R
  R --> S[resumen del trabajo]
  R --> D[insignias SVG]
  R --> P[mapa de avance e informe]
  H0[history.json anterior] --> R
  R --> H[histórico, gráfica, página e insignia de 7 días]
  P --> W[GitHub Pages, desde el workflow]
  H --> W
  W -. siguiente ejecución .-> H0
```

El bucle punteado es el workflow, no la action. El código está en estas partes:

- `src/catalog/`: las reglas del catálogo, escritas una sola vez con [zod](https://zod.dev/)
  (`schema.ts`), y el lector (`parse.ts`), que interpreta el YAML con
  [`yaml`](https://eemeli.org/yaml/). zod dice qué campo está mal; el documento YAML, que guarda la
  posición de cada nodo, dice en qué línea y columna. `openapi.ts` lee las operaciones de una
  especificación OpenAPI con el mismo lector y añade a su área un elemento por cada una.
- `src/evidence/junit.ts`: convierte el JUnit XML de cualquier herramienta en una lista plana de
  casos de test. Recorre todo el árbol (las _suites_ pueden estar anidadas), cuenta los elementos
  `<testcase>` en vez de fiarse de los totales que escriben algunas herramientas, e interpreta con
  [sax](https://github.com/isaacs/sax-js) en modo estricto
  ([ADR 0004](docs/adr/0004-read-junit-reports-with-sax.md)).
- `src/evidence/metric.ts`: busca el número en el campo de una métrica dentro de un JSON ya leído
  y lo compara con el objetivo, con funciones puras; `main.ts` lee e interpreta cada fichero una
  sola vez.
- `src/evidence/evaluate.ts`: enlaza tests con elementos y decide cuáles están hechos. Es una
  función pura del catálogo, los casos de test y los ficheros de métricas leídos, sin ficheros ni
  reloj, así que en esta regla está la mayoría de los tests.
- `src/badges/`: dibuja las insignias como texto SVG, sin librería de dibujo
  ([ADR 0005](docs/adr/0005-draw-badges-by-hand-with-font-metrics.md)). Cada caja es tan ancha como
  su texto, medido con los anchos de avance de DejaVu Sans, que `scripts/font-widths.ts` lee del
  fichero de la fuente y deja en `font.ts`; el texto se escapa, y su color, blanco o casi negro, se
  elige por el contraste WCAG.
- `src/report/`: el mapa de avance (`map.ts`), dibujado como las insignias, y el informe HTML
  (`html.ts`). Todo texto que va en ellos se limpia y se escapa, y los enlaces a GitHub solo se
  construyen con partes comprobadas (`links.ts`): las variables que pone GitHub y rutas de ficheros
  de test que sean relativas, sin `..` y que existan en el repositorio.
- `src/history/`: las reglas del fichero de histórico y su lector estricto, con migraciones entre
  versiones (`schema.ts`); el registro de un punto, la decisión de qué ejecuciones registran uno y
  el cambio en 7 días (`record.ts`), todo funciones puras que reciben la hora como parámetro; y la
  gráfica, la página y la insignia (`chart.ts`, `page.ts`, `badge.ts`), dibujadas y escapadas como
  el informe.
- `src/main.ts`: los pasos de una ejecución, que hablan con el _runner_ solo a través de una
  pequeña interfaz `Runner`, así que los tests pasan una falsa. El _runner_ es además el único
  reloj.
- `src/index.ts`: conecta esa interfaz con el _runner_ real mediante
  [`@actions/core`](https://github.com/actions/toolkit/tree/main/packages/core).

Rollup los empaqueta, con sus dependencias, en `dist/index.js`, que es lo que ejecuta GitHub.

## Decisiones

Los registros de decisiones (ADR) están en inglés.

- [0001](docs/adr/0001-bundle-the-action-with-rollup.md): TypeScript 6.0 empaquetado con Rollup en
  un `dist/index.js` que se guarda en el repositorio, sobre Node 24, y la CI comprueba que el
  paquete coincide con el código fuente.
- [0002](docs/adr/0002-validate-the-catalog-with-zod-and-yaml.md): las reglas del catálogo en zod,
  las posiciones de `yaml` y un JSON Schema generado; pruebas explícitas, id únicos, los campos
  desconocidos son errores, y un catálogo ausente o no válido hace fallar el paso.
- [0003](docs/adr/0003-an-item-is-done-only-when-its-tests-pass.md): un elemento está hecho solo
  cuando sus tests enlazados existen y pasan; un test ausente, saltado o fallido significa no
  hecho.
- [0004](docs/adr/0004-read-junit-reports-with-sax.md): los informes JUnit se interpretan con sax
  en modo estricto, que nunca expande las entidades de un DOCTYPE ni carga entidades externas.
- [0005](docs/adr/0005-draw-badges-by-hand-with-font-metrics.md): las insignias se dibujan a mano
  en SVG, con medidas leídas de un fichero de fuente, texto escapado, títulos accesibles y colores
  elegidos por contraste.
- [0006](docs/adr/0006-publish-the-report-from-a-gh-pages-branch.md): el informe publicado se
  guarda en una rama `gh-pages`, como registro, y se despliega con las actions de Pages, con dos
  trabajos que solo tienen los permisos que cada uno necesita.
- [0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md): el histórico es un fichero
  JSON en la rama de Pages; la action lo calcula y el workflow lo publica; solo los push a la rama
  por defecto añaden puntos, y un fichero que no se puede leer nunca se sobrescribe.
- [0008](docs/adr/0008-judge-metric-items-by-a-number-and-a-target.md): los elementos de métrica
  leen un número por claves con puntos, con un objetivo que incluye los extremos; sin número no
  está hecho, y un fichero ausente o roto hace fallar el paso.
- [0009](docs/adr/0009-make-items-from-the-operations-of-an-openapi-specification.md): un área
  puede tomar un elemento por operación de una especificación OpenAPI, leída con el mismo lector
  de YAML; un elemento escrito a mano con el mismo id ocupa su lugar, y todo lo que podría cambiar
  la cuenta en silencio, como dos id iguales o un `$ref` a otro fichero, hace fallar el paso.

## Calidad

En cada pull request y push a `main`, la CI:

- comprueba el formato (Prettier), pasa el linter con reglas que usan los tipos
  (typescript-eslint) y comprueba los tipos;
- ejecuta los tests unitarios (Vitest) con cobertura de líneas, incluido uno que falla si
  `schema/progress.schema.json` ya no coincide con las reglas del código, y tests de instantánea
  que comparan cada insignia con un fichero guardado (las insignias de ejemplo y el mapa de esta
  página son esos ficheros), y el informe de los informes de ejemplo y de textos hostiles;
- vuelve a generar `dist/index.js` y `dist/licenses.txt` y falla si difieren de los guardados;
- ejecuta la propia action desde la copia del repositorio: sobre su catálogo con el informe de sus
  tests y su resumen de cobertura, en modo estricto; sobre los informes de ejemplo de Vitest,
  Pester, pytest, Playwright y Maven Surefire, los ficheros de métricas de ejemplo y las
  especificaciones OpenAPI de ejemplo, comprobando los resultados calculados a mano; y sobre un
  catálogo no válido, uno que no existe, un patrón sin informes, un fichero de métricas ausente,
  una especificación OpenAPI ausente y una etiqueta mal escrita en modo estricto, comprobando que
  cada uno falla y que los ejemplos obtienen una insignia por área más la general, el mapa, el
  informe y el histórico; sobre un histórico de ejemplo, comprobando que solo un push a `main`
  añade un punto; y sobre un histórico roto, comprobando que el paso falla y no escribe nada;
- sube lo que la action ha escrito para este repositorio como el artefacto `report` de la
  ejecución y, en `main`, lo publica en GitHub Pages;
- audita las dependencias, y CodeQL analiza el código y los workflows.

En cada versión, cada semana y a mano, el workflow
[Published action](.github/workflows/published.yml) ejecuta `zxxdev/roadmap-badges@v1` como lo
haría otro repositorio, con lo que GitHub sirve bajo la etiqueta, y comprueba su resultado sobre
los informes de ejemplo.

Las insignias, el mapa y el histórico de arriba son los de este repositorio, dibujados por la
action en esa ejecución de la CI y publicados en GitHub Pages; nadie escribe la cifra. Solo cambian
cuando un push a `main` pasa la CI.

Las reglas del histórico se prueban como funciones puras con un reloj fijo: dos ejecuciones sobre
commits distintos dan dos puntos en orden, el mismo commit da uno, un pull request no añade
ninguno, un fichero roto o más nuevo falla sin escribirse, y la insignia de 7 días cubre un
histórico joven, un único punto, una bajada y un catálogo que crece.

## Desarrollo

Requisitos: Node.js 24 o posterior y pnpm 12.

```sh
pnpm install --frozen-lockfile
pnpm all      # format check, lint, type check, tests and bundle
```

```text
action.yml                    entradas, salidas y el fichero que ejecuta GitHub
progress.yml                  el catálogo de este repositorio
src/catalog/                  reglas del catálogo (zod), lector (yaml) y operaciones de OpenAPI
src/evidence/                 lector de JUnit (sax) y la regla que decide qué está hecho
src/badges/                   insignias SVG: texto, colores, dibujo; font.ts se genera
src/report/                   mapa de avance, informe HTML, enlaces y textos de cada resultado
src/history/                  fichero de histórico (esquema, migraciones), puntos, gráfica, página, insignia
src/main.ts, src/index.ts     la ejecución y su conexión con el runner
scripts/font-widths.ts        lee los anchos de glifo de una fuente TrueType a src/badges/font.ts
tests/                        tests de Vitest
tests/__snapshots__/          salida esperada de los casos límite y del informe de ejemplo
tests/fixtures/junit/         informes de ejemplo de herramientas reales, sus fuentes y generate.sh
tests/fixtures/history/       un histórico de ejemplo, uno roto y uno de una versión más nueva
tests/fixtures/openapi/       especificaciones OpenAPI de ejemplo, su catálogo y un informe JUnit
docs/images/                  SVG esperado de los ejemplos del README (ficheros de instantánea)
schema/progress.schema.json   JSON Schema generado (guardado en el repo, no editar)
dist/index.js                 paquete generado (guardado en el repo, no editar)
dist/licenses.txt             licencias de los paquetes incluidos (se genera con el paquete)
docs/adr/                     registros de decisiones
docs/examples.md              un workflow completo para cada herramienta de test habitual
CHANGELOG.md                  qué cambió en cada versión
```

Los informes de ejemplo se regeneran con `tests/fixtures/junit/generate.sh`, de una herramienta o
de todas: para esos informes necesita PowerShell 7 con Pester, Python 3 con pytest y Java 21 o
posterior con Maven; la CI usa los ficheros guardados. Cómo se publica una versión está en
[CONTRIBUTING.md](CONTRIBUTING.md#releasing).

Después de cambiar `src/catalog/schema.ts` o la forma de dibujar las insignias, el mapa o el
informe, ejecuta `pnpm test -u` para regenerar el JSON Schema y las instantáneas, y mira los
ficheros cambiados antes de hacer commit: una instantánea aceptada sin mirar no prueba nada.
`pnpm font-widths` regenera la tabla de anchos; necesita DejaVu Sans instalada
(`fonts-dejavu-core` en Debian y Ubuntu).

Más en [CONTRIBUTING.md](CONTRIBUTING.md).

## Seguridad

La action se ejecuta dentro de los workflows de otras personas, así que no pide permisos propios y
tiene cuatro dependencias en ejecución: `@actions/core`, `zod`, `yaml` y `sax`, las tres últimas
sin dependencias propias. Sus licencias están en `dist/licenses.txt`, junto al paquete. Las
dependencias esperan 7 días desde su publicación antes de que pnpm las instale, los scripts de
instalación están bloqueados y las actions de terceros en los workflows de este repositorio van
fijadas por SHA de commit.

El catálogo se lee solo como datos: las etiquetas YAML no pueden ejecutar código, las claves
repetidas se rechazan y la expansión de alias está limitada, para que un fichero pequeño no pueda
dispararse en memoria. Los informes de test son XML no fiable: las entidades declaradas en un
DOCTYPE nunca se expanden («billion laughs») y las entidades externas nunca se cargan (XXE); las
dos se rechazan con un error, y hay tests que lo comprueban. El texto del catálogo y de los
nombres de los tests se escapa antes de ir al resumen del trabajo. En las insignias, el texto del
catálogo se pone en una sola línea, se le quitan los caracteres que XML prohíbe y los caracteres
invisibles de formato (como el que dibuja el texto al revés), se corta a 40 caracteres y se
escapa, y los colores deben ser `#rgb` o `#rrggbb`, así que un catálogo no puede añadir marcado ni
scripts a un SVG; los tests interpretan la salida de títulos hostiles para comprobarlo. El mapa se
dibuja igual. El informe HTML limpia y escapa todo texto del catálogo y de los informes, y su
Content Security Policy no permite scripts, fuentes ni peticiones a otros sitios, así que ni un
error al escapar podría ejecutar código en el navegador de quien lo lee. Sus enlaces solo se
construyen con valores que pone GitHub y que coinciden con lo que GitHub pondría, y con rutas de
ficheros de test que sean relativas, sin `..` y que existan en el repositorio; cada parte de una
ruta se codifica para URL.

Los ficheros de métricas solo se leen en las rutas que permiten las reglas del catálogo:
relativas, dentro del repositorio y sin `..`. Se interpretan con `JSON.parse`, un fichero de más
de 50 MB se rechaza sin interpretarlo, y el campo solo sigue las claves propias del fichero, nunca
las heredadas como `constructor`.

Las especificaciones OpenAPI se leen igual: la ruta del catálogo debe ser relativa y sin `..`, y
el fichero se interpreta como datos, con la expansión de alias limitada; un fichero de más de 20
millones de caracteres se rechaza antes de interpretarlo. La action solo sigue un `$ref` a un
_path item_ del mismo fichero, nunca a otro fichero ni a una URL, así que no hace peticiones. Como
en los ficheros de métricas, la ruta no se resuelve más allá: un enlace simbólico guardado en el
repositorio se sigue. Los resúmenes de la especificación se escapan como cualquier otro título.

El fichero de histórico se lee como datos con `JSON.parse` y se comprueba contra su esquema; un
fichero de más de 50 MB se rechaza sin leerlo. La página y la gráfica del histórico se construyen
como el informe: todo texto del catálogo se limpia y se escapa, la página tiene la misma Content
Security Policy, y los enlaces a commits solo usan id que el esquema ha comprobado que son
hexadecimales.

En el workflow de este repositorio, solo el trabajo de publicación puede escribir en el
repositorio, y no ejecuta nada del repositorio ni de sus dependencias; su token no puede hacer
push a `main`, que exige un pull request. Nunca fuerza el push a `gh-pages`. Para avisar de una
vulnerabilidad, mira [SECURITY.md](SECURITY.md).

## Límites y hoja de ruta

Hoy calcula el avance, lo muestra en el resumen del trabajo y escribe las insignias, el mapa y el
informe en una carpeta; publicarlos es cosa del workflow, como hace este repositorio. Límites
conocidos:

- Los informes se leen como UTF-8. Los informes de ejemplo cubren Vitest, Pester, pytest,
  Playwright y Maven Surefire; otras herramientas que escriban JUnit XML deberían funcionar, pero
  no hay ningún informe suyo probado.
- Playwright no marca un test que pasó en un reintento, así que cuenta como un aprobado normal.
  Surefire sí, y el resumen cuenta esos tests, pero un aprobado inestable sigue probando su
  elemento.
- Un test que pasa sin comprobar nada sigue probando su elemento. Ninguna regla basada en
  resultados de tests puede verlo; el catálogo y los tests están en el repositorio para que
  cualquiera los lea.
- Las etiquetas van en minúsculas, como los id. Una etiqueta escrita con mayúsculas (`@Api.get`)
  no se lee como etiqueta, así que `strict` no la detecta; su elemento aparece sin tests.
- El ancho de las insignias se mide para letras latinas (hasta U+017F). Otros caracteres, como los
  CJK o los emojis, cuentan como un _em_ cada uno, así que su caja es más ancha de lo necesario.
- La action no borra insignias antiguas: cuando se quita o renombra un área, su fichero de insignia
  se queda en la carpeta `output` hasta que alguien lo borre. (El trabajo de publicación de este
  repositorio sustituye el sitio entero cada vez, así que sus insignias antiguas sí desaparecen.)
- El informe enlaza al fichero de un test, no a la línea: los informes JUnit no dicen dónde está un
  test. Los tests cuyo `classname` no es una ruta de fichero, como los nombres de módulo de pytest,
  no llevan enlace. El fichero se busca desde el directorio de trabajo del paso, que debería ser la
  raíz del repositorio; un fichero que existe allí pero no está en el repositorio (generado por la
  compilación) recibe un enlace que no lleva a ninguna parte.
- El informe muestra el mapa con `<img src="progress.svg">`, y su Content Security Policy solo
  permite imágenes del mismo sitio. Abierto desde un artefacto descargado (`file://`), algunos
  navegadores bloquean el mapa; las tablas de debajo dicen lo mismo. La página del histórico hace
  lo mismo con su gráfica.
- Los puntos solo se registran en los push a la rama por defecto; no hay ninguna entrada para
  registrar otra rama. Todavía nada recorta el histórico: avisa por encima de 10 000 puntos.
- Con tres push a `main` muy seguidos, el grupo de concurrencia cancela la ejecución del medio, que
  no registra ningún punto
  ([ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)). Si después se vuelve
  a ejecutar, su punto queda con la hora de la repetición.
- El histórico reconoce los elementos por su id. Renombrar el id de un elemento parece que uno deja
  de estar hecho y otro empieza a estarlo.
- El campo de una métrica no puede llegar a una clave que contenga un punto, como las entradas por
  fichero de un resumen de cobertura; la entrada `total` sí funciona. La action compara el número
  con su objetivo, no cómo se midió: el fichero y el paso que lo escribe están en el repositorio
  para leerlos.
- Un área de OpenAPI solo lee `paths`: los `webhooks`, los _callbacks_ y los
  `additionalOperations` de OpenAPI 3.2 no dan elementos. Una especificación repartida en varios
  ficheros hay que juntarla antes en uno. La action no valida el resto de la especificación; eso lo
  hace un linter.

Previsto, en orden:

1. ~~El catálogo: esquema de `progress.yml`, errores claros con línea y campo, un JSON Schema para
   editores.~~ Hecho.
2. ~~Pruebas: informes JUnit XML y el enlace entre elementos y tests.~~ Hecho.
3. ~~Insignias: SVG con texto accesible.~~ Hecho.
4. ~~Mapa de avance e informe HTML, publicados en GitHub Pages con las insignias.~~ Hecho.
5. ~~Histórico en la rama de Pages, con una gráfica y una insignia de 7 días.~~ Hecho.
6. ~~Elementos de métrica: un número de un fichero JSON y su objetivo.~~ Hecho.
7. ~~Un área del catálogo construida a partir de una especificación OpenAPI.~~ Hecho.
8. ~~Versión 1.0: ejemplos de Playwright y Maven Surefire, un workflow para cada herramienta
   habitual y la publicación.~~ Hecho.
9. Un comentario en cada pull request con cómo cambia cada porcentaje, y una opción para hacer
   fallar la CI cuando un porcentaje baja sin que haya crecido el catálogo.

## Licencia

[MIT](LICENSE)
