# AGENTS.md · Signal Interpreter · Observabilidad

## Entrada y alcance
Lee [OCP](OCP.md), [CDD](CORPUS-DIRECTRICES.md) y el prompt del rol. Consulta el [AGENTS del frente madre](../../AGENTS.md) y el de Language. Identifica el workspace mediante WORKSPACE-ID.json. No asumas autoridad sobre otros frentes.

## Directorio de trabajo
Organización: SeryMente/Language, frentes/signal-interpreter/frentes/observabilidad. Producto: SeryMente/signal-interpreter. Verifica checkout, remoto, revisión y estado. Usa rama/worktree aislado; no alteres la extensión operativa ni llamadas por el mero alta.

## CI-Lab
Resuelve el runtime común mediante el registro y la autorización vigentes. Local primero; GitHub Actions solo ante fallo de infraestructura permitido, con el mismo SHA y criterios. Corrige los FAIL de producto. Distingue validación documental de producto; guarda recibo, perfil, SHA y resultado.

## Traspaso y retorno
Aplica el [protocolo común](../../../../../metodologia/gobierno/TRASPASO-A-MODELOS-EXTERNOS.md). Guarda expedientes por encargo en [tareas-externas](tareas-externas/LEEME.md). Codex revisa y el operador acepta.
