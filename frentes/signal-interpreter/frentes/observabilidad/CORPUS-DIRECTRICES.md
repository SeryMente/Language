# CDD · Signal Interpreter · Observabilidad

**v0.1.0 · 2026-12-03** · Ámbito: homologación del frente. [Procedencia](fuentes/PROCEDENCIA.json).

### OBS-01 — Homologación de Observabilidad

- **Estado** · vigente
- **Tipo** · obligación
- **Ámbito** · Alta y continuidad de Observabilidad, ambos roles.
- **Aplica cuando** · Se prepara o retoma el frente.
- **Conducta** · Mantén OCP, CDD, Traspaso de Tareas y acceso al CI-LAB común; publica el candidato documental mediante controles vigentes.
- **Si falta un requisito** · Decláralo pendiente y no lo certifiques.
- **Verificación** · Identidad, archivos, registros, huellas, expediente y evidencia de CI.
- **Fuente** · Interprete, [literal en el frente](fuentes/entrada-20261203-chatgpt.txt) «Necesito que subas, que resuelvas los cuatro ámbitos para observabilidad»

### OBS-02 — CI local primero

- **Estado** · vigente
- **Tipo** · obligación
- **Ámbito** · CI de Observabilidad.
- **Aplica cuando** · Se verifica un candidato autorizado con perfil disponible.
- **Conducta** · Ejecuta local primero y nube autorizada ante fallo de infraestructura permitido, con mismo SHA y alcance. No eludas fallos de pruebas.
- **Si falta un requisito** · Declara el perfil o ejecutor bloqueado; no certifiques producto.
- **Verificación** · Recibo con instancia, perfil, SHA, resultado y motivo de contingencia cuando corresponda.
- **Fuente** · Interprete, [literal en el frente](fuentes/entrada-20261203-chatgpt.txt) «que se va a utilizar la instancia local primero y después la nube en caso de algún problema.»

## Caso de prueba
Un FAIL obliga a corregir; una indisponibilidad permite contingencia equivalente y autorizada.
