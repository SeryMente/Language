# CDD · Transcripción

Contrato documental v0.1.0; identidad local:signal-interpreter/transcripcion. Fuente: [entrada literal](fuentes/entrada-20261204.txt). Herencia: aplicar SIG-01–08 cuando correspondan y las normas de Metodología/IPZ/OCP/Integridad con su procedencia y alcance; no se activa contrato candidato.

### TRN-01 — Propósito y no interferencia
- Estado: vigente. Tipo: obligación. Ámbito: reconocimiento bilingüe y sus interfaces.
- Aplica: diseño, desarrollo, prueba y operación autorizados.
- Conducta: maximizar precisión y minimizar latencia sin interferir en llamada; ante fallo desactivar o degradar solo transcripción, no audio ni llamada.
- Si falta requisito: suspender la operación dependiente, continuar lectura o prueba sintética.
- Verificación: corpus bilingüe, latencia extremo a extremo, comparación A/B y pruebas de aislamiento; criterios cuantitativos pendientes de evidencia.
- Fuente: Interprete, [literal](fuentes/entrada-20261204.txt) «garantizar una transcripción bilingüe simultánea de las llamadas de interpretación, con máxima precisión, mínima latencia y absoluta no interferencia con la operación.»

### TRN-02 — Confidencialidad y fronteras
- Estado: vigente. Tipo: obligación. Ámbito: datos y relación con frentes.
- Aplica: captura, procesamiento, diagnóstico, almacenamiento, presentación y entrega.
- Conducta: no usar llamadas reales sin autorización específica; no persistir ni compartir audio/texto identificable sin base y controles; pruebas sintéticas o desidentificadas autorizadas; métricas agregadas y señales saneadas; coordinar interfaces sin modificar otras unidades. Proteger credenciales y no registrar secretos.
- Si falta requisito: bloquear solo captura, persistencia o transferencia afectada.
- Verificación: inventario de flujos/retención, revisión de logs y permisos, prueba de fuga con datos sintéticos, contrato de interfaz.
- Fuente: Interprete, [literal](fuentes/entrada-20261204.txt) «Preserva la confidencialidad y delimita tu responsabilidad frente a los demás frentes.»

### TRN-03 — F y continuidad
- Estado: mandato temporal vigente. Tipo: autorización contextual. Ámbito: este frente.
- Aplica: sesión externa adjudicada.
- Conducta: custodiar estado y avanzar dentro de alcance; no transferir otros frentes, titularidad ni grants. O/T no reemplazan F. Usar identidad conversacional única cotejada según INT-63.
- Si falta requisito: mantener F y bloquear solo lo dependiente.
- Verificación: OCP, Barril, evidencia de identidad y autorización.
- Fuente: Interprete, [literal](fuentes/entrada-20261204.txt) «Abre Traspaso Externo con responsabilidad temporal completa (F).»

### TRN-04 — Alta y persistencia
- Estado: obligación del encargo. Ámbito: documentación y sincronización.
- Aplica: alta y cambios autorizados.
- Conducta: materializar OCP/CDD/SAM/roles, inscribir en registros aprobados, verificar local/remoto, usar infraestructura y clon existentes, conservar cambios ajenos y aplicar la vía de ejecución vigente TRN-05.
- Si falta requisito: delta y recibo, sin fingir publicación.
- Verificación: hashes, lectura de registros, base y pruebas; publicación condicionada a autorización técnica.
- Fuente: Interprete, [literal](fuentes/entrada-20261204.txt) «Verifica persistencia local y remota. No dupliques infraestructura ni clones.»

Las especificaciones de métricas, modos de fallo y fronteras del OCP son concreciones operativas iniciales del mandato, no aprobación de proveedor, umbral o cambio productivo.

### TRN-05 — Ejecución exclusivamente en GitHub nube
- Estado: vigente por mandato expreso de Interprete, 2026-12-04. Tipo: obligación operativa particular de Transcripción.
- Aplica: desarrollo, pruebas, certificación documental y publicación de este frente, mientras no se revoque.
- Conducta: usar exclusivamente GitHub y GitHub Actions en nube; no invocar CI-LAB local, su runtime ni solicitar su inscripción como requisito de ejecución. Reutilizar el workflow existente de GitHub cuando sea suficiente. Preservar verificación, permisos efectivos, scope, evidencia por SHA, revisión y protecciones del repositorio; no simular equivalencia ni conceder nuevos grants. No extender esta excepción a otros frentes ni inferir autorización de merge, despliegue o datos reales.
- Si falta requisito: bloquear solo la acción dependiente y registrar el saldo; no regresar automáticamente a CI-LAB.
- Verificación: rama y commit aislados, relectura remota, controles aplicables de GitHub, evidencia y estado de revisión.
- Fuente: Interprete, [literal](fuentes/20261204-github-nube.txt) «No usaras CI LAB, solo github nube».

### TRN-06 — Actualización del OCP y prioridad Whisper
- Estado: vigente. Tipo: obligación operativa permanente de continuidad documental; mandato P0 de habilitación Whisper hasta aceptación o cambio explícito.
- Aplica: cada ciclo de Transcripción, en F y tareas delimitadas.
- Conducta: leer identidad, revisión, CDD, SAM y estado vivo antes de trabajar; mantener OCP al día con hechos, decisiones, literales, evidencia, prioridad, bloqueantes y siguiente acción. Persistir y releer cualquier delta material del OCP/CDD/SAM en el mismo ciclo; no refrescar timestamps sin cambio real. Priorizar Whisper bilingüe simultáneo sin degradar interpretación, privacidad ni controles de otros frentes. Usar exclusivamente GitHub nube (TRN-05).
- Si falta requisito: ejecutar acciones independientes y conservar saldo exacto; no simular activación ni cierre. No inferir autorización de tratamiento clínico o merge de producto.
- Verificación: revisión y hashes, vínculos con expediente, cotejo remoto, estado de pruebas y criterios de cierre.
- Fuente: Interprete, [literal](fuentes/20261204-whisper-prioridad.txt) «necesito ya habiltiar la transcripcion via whisper que tienes sobre ello? siempre manten bien actualziado tu ocp, este frente es improtante».

### TRN-07 - Equivalencia inicial del motor ASR de MSI y diseño previo
- Estado: vigente, corregida por mandato posterior del 05/12/2026. Tipo: obligación de arquitectura y secuencia inicial de TRN-WHISPER-01.
- Conducta: tomar el motor o comportamiento de transcripción de Khora como referencia inicial para MSI, con igualdad funcional de los motores en la primera implementación. Proyectos independientes: sin dependencia, servicio interproyecto, contrato conjunto, sesiones, custodia, secretos ni evolución sincronizada obligatoria. Pueden divergir posteriormente; decisión futura no adoptada. Inventario y diseño antes de implementar. Eliminar benchmarking del alcance activo; conservar pruebas funcionales proporcionales y controles obligatorios. Preservar TRN-01/02/05/06; no inferir captura, fusión ni despliegue.
- Verificación: inventario de componentes y revisiones, paridad inicial de parámetros y comportamiento, ausencia de dependencias Khora, pruebas de funcionamiento, privacidad y no interferencia; distinguir diseño, candidato y activación.
- Fuentes: [mandato inicial](fuentes/20261205-servicio-comun-khora.txt), [corrección prevalente](fuentes/20261205-trn07-correccion-independencia.txt), [diseño vigente](tareas-externas/TRN-WHISPER-01/DISENO-SERVICIO-COMUN.md).

### TRN-08 - Transcripción OPI de tres participantes
- Estado: vigente; requisito de primera implementación.
- Conducta: distinguir LEP, Cliente e Intérprete como roles de una conversación cronológica, independientemente de idioma y fuentes físicas. No atribuir LEP/Cliente sin evidencia; usar estado de identificación pendiente y preservar texto. Si audio remoto mezclado, resolver identificación de hablantes y asignación verificable; no interferir con llamada ni introducir persistencia por inferencia. Mantener TRN-01/02/05/06/07.
- Verificación: tres roles, atribución verificable, corrección de incertidumbres, orden y preservación de turnos, pruebas funcionales sintéticas y no interferencia. No certificar tres roles por dos fuentes o mera detección de idioma.
- Fuente: Interprete, [literal](fuentes/20261205-trn08-tres-participantes-opi.txt); [diseño](tareas-externas/TRN-WHISPER-01/DISENO-SERVICIO-COMUN.md).

### TRN-09 - Suficiencia y alcance minimo de TRN-WHISPER-01
- Estado: vigente para la primera implementacion. Retirar todo accesorio; reutilizar motor, captura, dialogo e interfaz existentes y conservar los tres roles OPI. No ampliar el alcance por inferencia. Excluir almacenamiento, benchmarking, coordinacion permanente con Khora y nueva infraestructura innecesaria. Mantener pruebas funcionales y seguridad, privacidad, Scope Lock y no interferencia.
- Fuente: Interprete, [literal](fuentes/20261205-trn09-alcance-minimo.txt); [diseno](tareas-externas/TRN-WHISPER-01/DISENO-SERVICIO-COMUN.md).

### TRN-10 - Primera entrega ratificada: máxima calidad sin bloating
- Estado: vigente para TRN-WHISPER-01 por aprobación expresa 06/12/2026. Se ratifican atribución por pistas/metadatos o diarización con confirmación necesaria, conversación cronológica con tres roles en UI existente y activación explícita con cierre automático. Congelar alcance TRN-09, endurecer fidelidad, integridad, latencia funcional, aislamiento y privacidad. No benchmarking ni funcionalidades accesorias. Aplicar matriz funcional del diseño; respetar TRN-01/02/05/06/07/08/09. No inferir autorización de captura real, merge o despliegue.
- Fuente: Interprete, [literal](fuentes/20261206-trn10-ratificacion-calidad.txt); [diseño y aceptación](tareas-externas/TRN-WHISPER-01/DISENO-SERVICIO-COMUN.md).

### Adenda TRN-02 — Credencial canónica de Signal Interpreter (07/12/2026)
- Estado: vigente por mandato expreso, sin nueva autorización de captura. La nueva credencial dedicada Groq es la canónica para procesamiento RPC del frente; la anterior queda deprecada, sin presumir revocación. Custodiarla fuera del repositorio, conversación y extensión; `MSI_GROQ_API_KEY` es el identificador técnico del secreto de CI. No reutilizar claves ajenas ni transferir contenido real sin autoridad, ZDR y cuota acreditados. La prueba de acceso al modelo no sustituye aceptación ASR.
- Fuente: Interprete, [literal](fuentes/20261207-groq-canonica.txt) «Entonces esa clave va a quedar deprecada y te voy a dar una nueva para que ya sea la llave canónica para procesamiento vía RPC.»

### Adenda TRN-06 — Aprobación exacta de ensayo Groq (07/12/2026; rectificada R32)
- Estado: vigente para TRN-WHISPER-01. Sustituye la interpretación de exclusividad registrada en R30/R31; preserva sus hechos y literal histórico. Interprete no reserva la gestión exclusiva de `MSI_TRA_GROQ_APPROVED_SHA`. El asistente puede actualizarla dentro de los ensayos sintéticos autorizados de este encargo cuando tenga permisos efectivos, sin intervención manual recurrente.
- Conducta: conservar el control de SHA exacto. Cotejar HEAD, alcance autorizado, CI ordinaria y credencial canónica; comprobar que la prueba correspondiente no se ha consumido. Usar únicamente el mecanismo autorizado de escritura/relectura y el job existente; no actualizar por rutina cada turno ni repetir automáticamente un ensayo ya consumido. No inferir aprobación independiente, autoridad de gasto, captura clínica, otros SHA fuera de alcance, nuevos grants, cambios en protecciones, despliegue o merge. No pedir confirmaciones duplicadas; intervención humana sólo cuando falte capacidad/autoridad efectiva o cambie materialmente el encargo.
- Si falta requisito: bloquear sólo el ensayo dependiente; conservar candidato y continuar tareas independientes. No evadir el candado ni fingir modificación.
- Verificación: literal de delegación, SHA exacto, lectura posterior de la variable, evidencia de intento y consumo único, sin nuevos permisos ni cambios de alcance.
- Fuentes: [literal R30 histórico](fuentes/20261207-aprobacion-r30-groq.txt), [rectificación prevalente R32](fuentes/20261207-rectificacion-delegacion-sha.txt).

### TRN-11 — Compuerta de cierre: integridad bilateral del audio y plataforma no invasiva (07/12/2026)
- Estado: vigente por mandato expreso de Interprete; P0 bloqueante de liberación. Concreta TRN-01/02/08/09/10 y prevalece sobre cualquier diseño de captura incompatible. No amplía F, permisos, gasto, tratamiento o acceso; no autoriza pruebas en llamadas laborales, nueva infraestructura, ni cambios en otros frentes.
- Conducta: la interpretación y su entregable tienen precedencia absoluta. Si no se acredita una vía no invasiva, no habilitar transcripción; conservar la llamada y el comportamiento de la plataforma. Se permite avanzar en tareas independientes, sintéticas y autorizadas (TRN-05/06, IF01 y Frugalidad). No confundir un candidato empaquetado con seguridad productiva.
- Fuente: Interprete, [literal y autorización](fuentes/20261207-no-interferencia-audio.txt) «no se debe de afectar la calidad de audio en ninguna de las dos instancias para poder llevar a cabo todo el procedimiento de transcripción.»

| ID | Requerimiento | Conducta | Evidencia mínima de cierre |
|---|---|---|---|
| NI-01 | Audio entrante íntegro | Conservar ruta, calidad e inteligibilidad de la reproducción original que recibe el intérprete. No interceptar, silenciar, reinyectar ni sustituir el audio original; ningún corte, distorsión, eco, pérdida de muestras o latencia atribuible a TRA. | Comparar recepción efectiva con TRA desactivada/activada en entorno autorizado controlado; señales sintéticas idénticas, controles equivalentes y observación de continuidad, nivel, calidad, latencia y pérdidas. No basta probar el WAV de Whisper. |
| NI-02 | Audio saliente íntegro | Conservar lo que recibe Cliente/LEP: pista saliente, calidad, inteligibilidad, nivel, tiempos y comportamiento de mute originales. No reemplazar, remuestrear, mezclar, comprimir ni alterar la pista entregada. | Medir en extremo remoto controlado con TRA OFF/ON; verificar además que ni datos ni sonidos propios de TRA llegan al canal saliente. Preservar pruebas MIC oficiales; no probar en llamadas de trabajo. |
| NI-03 | Plataforma no invasiva | Prohibir modificación o sustitución de WebRTC, sender/receiver/tracks, código o protocolos de plataforma, hooks o monkey-patching invasivos, elusión de permisos, automatizaciones no autorizadas, manipulación de códecs/SDP/dispositivos y rutas que requieran reconstruir la reproducción original. Utilizar sólo interfaces permitidas, no invasivas y con identidad/autoridad verificables; si no existen, mantener TRA deshabilitada. | Auditoría estática y prueba de runtime de cambios y permisos; inventario de rutas críticas, identidad de fuente y controles; cero alteraciones invasivas. Una API oficial no acredita por sí sola no interferencia. |
| NI-04 | ASR fuera de la ruta crítica | Consumir únicamente copia autorizada y aislada; PCM, downmix, remuestreo, prefijo 350 ms, cola, red y respuesta del proveedor operan sólo sobre copia ASR. Audio original nunca depende de ASR, red del relay, respuesta, cola ni liberación de recursos de TRA. | Verificar grafo y dependencias; comparación determinista de señal original donde sea observable, y bloqueo artificial del proveedor sin cambio de la llamada. |
| NI-05 | MIC y reproducción preservados | Preservar dispositivos, permisos, códecs, ganancia, frecuencia, silenciamiento, cancelación de eco, autocontestador y comportamiento de reproducción/llamada existentes. No tomar control exclusivo del dispositivo ni abrir captura competidora que afecte operación; no detener pistas originales al limpiar. | Pruebas de inicio/parada/revocación, cambios de estado MIC, fin de llamada y teardown; sólo recursos propios son liberados, sin alterar las protecciones ni el comportamiento previo. |
| NI-06 | Aislamiento de recursos | Prioridad absoluta de audio y llamada sobre consumo CPU/memoria/red de TRA; colas y reintentos acotados, sin bloquear hilo crítico; ante presión, descartar o detener únicamente TRA, informar estado parcial; no trasladar backpressure al audio. | Prueba funcional con carga y colas saturadas, red degradada, 429 y timeout; comparar ambos extremos, verificar límites y limpieza. No generar infraestructura ni benchmarking accesorio. |
| NI-07 | Fallo cerrado y reversibilidad | Ante pérdida de identidad/autoridad, riesgo de interferencia, error, saturación, revocación o final de sesión, cesar captura/transferencia de TRA, purgar sus recursos y texto según política; mantener llamada y MIC originales. Activación explícita, posibilidad de desactivar TRA sin reiniciar/navegar/cerrar llamada; no reactivar por inferencia. | Inyectar fallos, permisos revocados, desconexión y parada manual en fixture; llamada sigue operativa, no quedan procesos ni capturas propios activos ni audio clínico persistido. |
| NI-08 | Evidencia de antirregresión bilateral | La no interferencia es compuerta de liberación independiente, no se presume por tests sintéticos de ASR o integridad de paquete. Acreditar NI-01–07 en SHA final, con referencia previa, método reproducible, entorno y métricas de ambos extremos, regresiones oficiales y aceptación del operador. Ninguna degradación atribuible; si diferencia no puede resolverse dentro de la precisión y variación basal del método, queda NO ACREDITADO. | Prueba funcional A/B OFF/ON en entorno no productivo autorizado, inicio, operación, parada y fallo. Definir método/resolución y condiciones antes de ejecutar, no inventar tolerancias. Bloquear liberación ante FAIL, SKIP o evidencia insuficiente; no ensayo invasivo ni exposición de llamadas clínicas. |

Los ocho subrequisitos son compuertas conjunctivas; todos deben quedar PASS con evidencia en el SHA final. El estado inicial es PENDIENTE DE ACREDITACIÓN, no una certificación de implementación. No compensar un fallo de audio con mejora de ASR. La matriz no añade ocho P0 al inventario: desglosa el P0 existente de latencia/aislamiento y condiciona los de fuentes, integración y liberación. [Matriz de cierre integral](tareas-externas/TRN-WHISPER-01/ENCARGO.md).

### Adenda TRN-06 — Autonomía operativa y máximo avance verificable (07/12/2026)
- Estado: vigente hasta revocación, dentro de F/T, DG/NI, PAO, IF01/Frugalidad y TRN-01–11; no transfiere titularidad ni amplía permisos, gastos, tratamiento, alcance o liberación.
- Conducta: minimizar tiempo total de consecución e intervención recurrente. Ejecutar el plan vigente de extremo a extremo, resolver en paralelo las acciones independientes seguras, agrupar trabajo y verificaciones, reutilizar evidencia válida y corregir/revalidar antes de devolver control. No detenerse por noticias triviales, hitos intermedios, aprobaciones ya otorgadas o impedimentos que no afecten otras acciones. Priorizar reducción de brecha y no duración artificial, número de commits o requisitos accesorios.
- Retorno: únicamente al concluir, agotar capacidad efectiva del ciclo o enfrentar una precondición crítica/decisión material sin vía autorizada alternativa. Agotar primero acciones independientes disponibles; identificar motivo exacto, evidencia, saldo, siguiente paso y solicitudes indispensables. No eludir candados ni degradar audio; no prometer ejecución fuera de capacidad ni simular cierre. O/T no transfieren F.
- Verificación: registrar por ciclo base/HEAD, acciones, fallos/correcciones, resultados, saldo P0/P1 antes/después, motivo de retorno y siguiente acción; guardar/releer. Si hay dependencia material de otro titular, retorno autosuficiente OCP-44/INT-35.
- Fuente: Interprete, [literal íntegro](fuentes/20261207-autonomia-operativa.txt) «tienes que maximizar el trabajo útil y verificable por ciclo.»
