# AGENTS.md · Language

## Entrada y alcance

Lee el [OCP de Language](OCP.md), su [CDD](CORPUS-DIRECTRICES.md) y el prompt del rol. Para una tarea de ABDF o Learning Lab, abre [ABDF](frentes/abdf/AGENTS.md). Para Signal Interpreter, abre [Signal Interpreter](frentes/signal-interpreter/AGENTS.md). La raíz coordina trabajo común. Un encargo en uno de los frentes conserva su propio alcance. Lee explícitamente el AGENTS.md del frente si tu sesión empezó en otra carpeta o tu herramienta no descubre instrucciones anidadas.

## Directorio de trabajo

- Para documentación de OCP, usa la copia del workspace que identifique `WORKSPACE-ID.json`. Consulta `metodologia/00-LEER-PRIMERO.md`, `DIRECTORIO-WORKSPACE.json`, `BARRIL-OPERATIVO.json` y `FRENTES-CODEX.json` dentro de esa raíz. Conserva la ruta del expediente.
- Para un encargo Git, identifica el checkout autorizado. Ejecuta `git rev-parse --show-toplevel`, `git remote get-url origin`, `git rev-parse HEAD` y `git status --short` allí. Coteja remoto, base y alcance con el registro y el encargo. Usa un checkout aislado por frente y protege las modificaciones de otras sesiones. Un cambio de alcance coordinado enumera frente por frente las rutas autorizadas y la revisión humana aplicable.
- Registra por separado la raíz de OCP, la carpeta del frente y el checkout Git. Si una base o destino discrepa de la fuente autorizada, registra el dato y mantén en lectura las rutas afectadas.

## CI-Lab

Desde Windows, resuelve `$workspaceRoot` como raíz verificada de Ser y Mente y `$checkout` como checkout de Language. Para un cambio documental usa el perfil del Barril y el validador del candidato, con el checkout limpio en el commit que vas a entregar.

~~~powershell
$lab = Join-Path $workspaceRoot 'metodologia/frentes/ci-lab/CI-LAB-1.0/Invoke-CI-Lab.ps1'
pwsh -NoProfile -File $lab -Perfil barril-metodologia -Raiz $workspaceRoot
node (Join-Path $checkout 'ocp/verificar-frentes.mjs') $checkout
~~~

Comprueba el código de salida de cada comando. Conserva el ID y la huella del recibo junto con el SHA de Git y la salida del validador. El recibo del Barril cubre las rutas y huellas registradas en el workspace. El validador vincula el resultado documental al checkout. Para cambios de producto resuelve el perfil y el repositorio de producto autorizados. Registra como pendiente la comprobación cuyo perfil, consentimiento o ejecutor falte.

En el workspace, `metodologia/gobierno/OPERACION-DE-FRENTES-Y-CI-LAB.md` describe los estados y el PR. `metodologia/INTEGRAR-FRENTE.ps1` tramita cambios documentales de un solo frente inscrito, con chat identificado y rama propia. Un cambio que cruza la raíz o varios frentes requiere revisión coordinada. El PR documenta base, head, alcance y evidencia. La autorización de integración o despliegue se acredita por separado.

## Traspaso y retorno

Usa [Traspaso de Tareas](ocp/TRASPASO-DE-TAREAS.md) para preparar el prompt, conservar instrucciones literales y revisar lo devuelto. Devuelve un bloque copiable con unidad, revisión, trabajo efectivamente realizado, evidencia, pendientes y siguiente paso. Interprete decide la aceptación.
