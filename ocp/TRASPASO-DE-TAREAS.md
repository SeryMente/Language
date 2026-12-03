# Traspaso de Tareas

Entrada operativa de Language · OCP v0.1.0.

El método del workspace está en `metodologia/gobierno/TRASPASO-A-MODELOS-EXTERNOS.md`. En el checkout, empieza por [AGENTS.md de Language](../AGENTS.md) y el OCP del frente. Identifica el workspace por su marcador y el checkout por Git. Un modelo externo puede recibir ambos puntos de entrada explícitamente como texto.

1. **Preparación.** Cuando Interprete pida el traspaso, registra unidad, objetivo, revisión, alcance autorizado, evidencias esperadas y criterios en `tareas-externas/<id>-<nombre>/ENCARGO.md`, dentro de la unidad documental. Por criterio vincula literal, fuente íntegra y SHA-256, y ficha CDD aplicable. Registra qué decisiones delegó Interprete.
2. **Salida.** Guarda el prompt copiable en `intentos/01/PROMPT.txt`. Indica la ruta de trabajo, remoto, base comprobada, rama aislada y CI-Lab si aplica. El texto enviado queda fijado por su huella y su evidencia de envío. Si falta acceso Windows, autorización o base comprobada, conserva el trabajo de lectura e identifica la operación pendiente.
3. **Entrega.** El constructor escribe `intentos/01/ENTREGA.md` con qué hizo, cómo, resultados, entregables reales y guardado. Para Git registra base, head, PR cuando proceda y resultado de CI-Lab con perfil, recibo y SHA probado. Guarda solo la evidencia autorizada en el expediente.
4. **Revisión.** Codex coteja el encargo literal, prompt, resultado y evidencia por criterio en `intentos/01/REVISION-CODEX.md`. Identifica cualquier comprobación que quede pendiente. Una corrección externa abre otro intento con su propia base. La aceptación de Interprete queda separada de la revisión técnica.

Para trabajo común autorizado, el expediente pertenece a la raíz. Para trabajo de ABDF o Signal Interpreter, pertenece al frente. Conserva originales y referencias verificables al exportar el expediente.
