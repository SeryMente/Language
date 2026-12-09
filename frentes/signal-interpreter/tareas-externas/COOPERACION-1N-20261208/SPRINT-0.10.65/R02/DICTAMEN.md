# Dictamen R02 — mismo sprint indivisible .65
Se preserva R01 en commit b293e1098733d23ab87dd95e36e1272811c7746b. Adenda literal del operador en frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R02/ADENDA-MANDATO.txt. Se preservan 11 IDs, A/B/C y evidencia previa; se amplían 4 unidades necesarias R12-R15 y se precisan interfaces/dependencias R05/R08/R11; 15 requisitos. INT69-R02 sigue vigente según Barril leído C410482283E25DCC53B1FA133965C446C30CCE69D67FD38C8AA8D6336A0A9309, revisión e1e412bf519c694ddd4fc4f15318b065d279c8159932636feda912e621690463, validador a0f8e1127195ff0b7eca915035421ac261891b06b7fd5ffd7815d7e2064cf1d6 cotejado. INT67/68/70/71/72 sin cambio; IPZ suficiente según autoridad vigente; conservar F, alcance y fuentes de R01. OVL-04 acredita OVE representación visual/interacción/posición/rendimiento, TRA reconocimiento y presentación acordada, OBS evidencia, AC respuesta/continuidad, EST métricas y General arquitectura/versión. TRN-08/10/11 preservan tres roles, activación explícita, no interferencia y fallo cerrado. Cotejo código .64: popup.js botón openTranscript envía OPEN_SIGNAL_LIVE_WINDOW; background contiene legacy disabled; content contiene overlays de ingresos/colocación; manifest carga módulos OPI. No se demuestra que las dos modalidades estén operativas ni condición histórica exacta de Whisper. El mandato es criterio de aceptación, no suposición de funcionamiento existente.
### V01
ACREDITADA en diseño: literal R02 preservado; revisión general, dos modalidades, arrastre, ocho zonas resize, maximizar/minimizar, cierre/restauración, responsabilidades. Restricciones anteriores intactas.
### V02
ACREDITADA en diseño: R01 11 requisitos conservados; adenda revisión overlays -> R12/R05; ventana móvil, resize y menú -> R13; maximizar/minimizar y cierre de pestaña -> R14; continuidad y datos reales -> R15/R08; integración -> R11/I02. Correspondencia inversa con mandato y OVL/TRN pertinentes. Nada accesorio ni otro sprint.
### V03
ACREDITADA: R12 inventario/regresión visual, R13 interacción local, R14 transferencia entre superficies, R15 continuidad de sesión/texto. Cada unidad responde a criterio necesario distinto; no introducir persistencia ni features extra.
### V04
ACREDITADA en diseño: R12-R15 más R05/R06/R08/R11 e I02 cubren experiencia y continuidad de transcripción, tanto casos normales como fallo/fin. Criterios previos de diagnóstico/audio/custodia intactos.
### V05
ACREDITADA: unidades verificables de comportamiento, shell local, transferencia, contrato/datos; ocho zonas son casos de una unidad, no requisitos separados.
### V06
ACREDITADA: IDs 01-15 únicos, roles claros; R08 disponibilidad cadena, R15 continuidad de datos, R13 shell local, R14 transición, R12 revisión integral y R05 evidencia OBS, sin duplicación.
### V07
NO_ACREDITADA formalmente: subsiste adscripción horizonte/NI y enlace OBS pendiente de R01; no inventar horizonte o cerrar NI anterior. Coherencia funcional OVL-04 y TRN-10/11 acreditada en diseño. Acción independiente de preparación permitida; no activar acciones dependientes.
### V08
ACREDITADA para trazabilidad documental: fuentes, revisiones, literal, criterio, propietario y evidencia/causas; R01 inmutable, R02 registrado; corte INT72 null. No simular enlace actual/acuses.
### V09
ACREDITADA en diseño: casos observables: arrastre, cada lado y esquina, límites, geometría previa, única pestaña, retorno confirmado, cierre/restauración, fallos y carreras, texto de una sesión sin duplicación, matriz de overlay/menu. Metadatos técnicos y no contenido en OBS.
### V10
ACREDITADA en diseño: Chrome API/gesto explícito y shell autorizados por mandato, dependencia de contrato TRA y revisión de rutas compartidas. Viabilidad técnica aún por probar, sin permisos nuevos ni compromiso de captura real. Fallos no interfieren en llamada.
### V11
NO_ACREDITADA formalmente: se conserva mismo ID y único NI completo con los 15 IDs, prioridades no sub-sprints; horizonte formal y vínculo OBS no acreditados como en R01; NI OBS-SAT anterior preservado.
### V12
ACREDITADA en diseño: contrato TRA->OVE de sesión/datos y OBS->OVE de salud; OBS registra estados minimizados; AC no-regresión, General coordinación R11, I01-I03, una entrega/candado y pruebas acumulativas. Acuses reales aún pendientes.
## Corte
A=0, B=0, C=15; avance N/D: sin catálogo formalmente validado y corte de ejecución INT72. No medición por cantidad de pruebas. 10/12 invariantes de diseño, dos pendientes no compensables; no declarar validación completa. La .64 no se cambia. Encargos autosuficientes en frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R02/ENCARGOS.md; envío por #13 es disponibilidad, no recepción ni activación automática. Decisiones técnicas sin mandato específico: preservar última geometría válida, estado cerrado restaurable en cierre manual de pestaña, confirmación antes de ocultar/cerrar vista anterior, una sesión lógica de datos, tratamiento de error/teardown fail-closed; derivadas de las dos modalidades y no interferencia, sujetas a validación de titulares. No acceso a datos de llamada ni pruebas MIC.