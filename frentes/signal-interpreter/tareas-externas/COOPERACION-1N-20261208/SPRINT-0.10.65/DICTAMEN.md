# Dictamen de diseño del sprint 0.10.65 — R01

Estado: PREPARADO / NO_VALIDADO formalmente. Se destila el mandato directo sin alterar la .64 instalada. INT-69-R02 (contrato 9d8cb9679c633300e300d958858c0abc5d5602e80868c2a4b5406ca055071c70; validador a0f8e1127195ff0b7eca915035421ac261891b06b7fd5ffd7815d7e2064cf1d6) sustituye R01. INT-67, INT-68, INT-70, INT-71, INT-72 adquiridas del Barril; R02 autoridad e224626eaad42e3837432092112144441728a6fe5a0eb50e16e3ca57dc71ad87. IPZ fuente 0530749d219294e8a674fd52e68ea5ac95f95af65289bed9a66042a85df01084; Integridad declaró suficiente sin cambio. F OBS 20261204-094757 ACTIVE_EXTERNAL, literal hash f95268840d7c8c2c300264fc70374f14d40ad1cf1f0a71873b8bab6fee6ee46c. Barril leído 0d5c8e51441c70ce47e4a289eb0fb330087af36343d81d2ee531bea1816df421; CDD y OCP OBS coinciden. URL activa antigua en Barril, URL nueva previamente entregada 6b199eec-3008-83e8-8358-055f6022a985; cotejo CLI actual sin coincidencia tras cierre de pestañas. Retoma R4 condicionada, sin autoeditar ajustes ni declarar refresco completo. DG OBS: determinar la afectación de la saturación sobre la contestación automática; NI OBS: integrar mediciones nativas y etapas navegador en un experimento bajo presión, EN_CURSO_NO_VALIDADO. No se cancela ni sustituye. La orientación de cooperación expresa es producir entregas acumulativas sin regresiones; no consta adscripción formal del horizonte común en el Barril consultado. No se impone DG nueva. El encargo de configuración sí es expreso.

## Cotejo semántico (alcance del diseño, no ejecución)
### V01
ACREDITADA en diseño: literal íntegro R01-R11; precedencia audio/no interferencia, no regresión, cobertura, coste; no transferencia F ni soluciones ajenas por OBS.
### V02
ACREDITADA en diseño: mandato audio entrecortado y cierre de procesos -> R01-R04/R07/R09; toda ventana y overlays -> R05/R06; visibilidad Whisper -> R08; capacidad permanente/custodia -> R10; actualización acumulativa/no regresiones -> R11. Viceversa, cada requisito deriva de esos extremos y OBS-04-13; no crear otro frente o monitor. El audio reportado es un hecho testimonial, no etiología.
### V03
ACREDITADA: R01 evita perder evidencia histórica; R02-R04 separan fuentes y factores; R05-R06 evitan colisiones y falsas señales; R07 proporciona contrafactual; R08 cubre ausencia Whisper; R09 mide al observador; R10 preserva evidencia; R11 entrega sin regresión. Sin funciones adicionales.
### V04
ACREDITADA en diseño: conjunción de requisitos e I01-I03 cubre diagnóstico, indicador y cadena TRA, con límites explícitos y criterios de no liberación ante riesgos propios. No promete conocer lo técnicamente inaccesible; no atribuye causa sin evidencia.
### V05
ACREDITADA: unidades de aceptación distintas: recuperación incidente, equipo, navegador/componentes, medios/red, geometría, interfaz, experimento, cadena TRA, overhead, expediente, entrega; no contar tests como requisitos.
### V06
ACREDITADA: IDs R01-R11 únicos; R03 mide trabajo de componentes, R09 compara coste incremental del observador; R05 evidencia geométrica, R06 implementación OVE; R08 titular TRA; R11 integración única.
### V07
NO_ACREDITADA formalmente: vinculación de horizonte/NI común y URL vigente por conciliar; la propuesta preserva DG/NI OBS-SAT y titularidades, no ejecuta acciones dependientes ni se autoaprueba. Contrato R02 y A/B/C/INT72 compatibles. Reconciliar la adscripción sin inventar horizonte o cerrar NI anterior.
### V08
ACREDITADA para trazabilidad documental: literal, fuentes y revisiones exactas, titulares, evidencia requerida y motivos C recuperables; falta corte INT72 de ejecución, declarado null. No equivale a enlace conversacional acreditado.
### V09
ACREDITADA en diseño: criterios falsables por fuente, pruebas de geometría, comparación controlada con márgenes y repeticiones preinscritos antes de ensayo, pérdidas/frescura/latencia, estado de cadena, exactitud SHA/rollback. No atribuir medidas por fuente ausente ni fingir umbrales aprobados; presupuestos cuantitativos se preinscribirán con baseline bajo el criterio de no degradación material.
### V10
ACREDITADA en diseño: dependencias/alternativas y límites explícitos: APIs disponibles, CI-LAB/GitHub, fuentes de equipo, Drive y relay autorizados, estado call-free, acuses y grants. Ninguna prueba MIC o llamada provocada. Viabilidad productiva aún no demostrada.
### V11
NO_ACREDITADA formalmente: único sprint propuesto con catálogo completo y NI único, sin subsprints ni horizonte nuevo por inferencia. Cooperación tiene objetivo expreso; no se acreditó identificador DG/horizonte canónico único de este nuevo sprint, ni cierre del NI anterior de OBS. Preparación independiente permitida; resolver adscripción y validar sin burocracia rutinaria.
### V12
ACREDITADA en diseño: interfaz de estado OBS->OVE, telemetría de etapas TRA->OBS, R11 integra cuatro titulares y estado único; I01-I03 establecen resultado conjunto y gates. Los acuses ajenos quedan pendientes; no afirmar integrabilidad ejecutada.
## Medición y siguiente paso
11 requisitos C; A=0 B=0. Sin catálogo formalmente validado ni corte comparable, avance N/D; no inferir porcentaje por plan, por C o por número de pruebas. Siguiente: reconciliar adscripción y vínculo sin cambiar F, adquirir acuses de los titulares sobre R01; preservar evidencia metadata-only de llamada natural y verificar causa efectiva de ausencia TRA, recuperar señales autorizadas, preinscribir matriz y presupuestos, ejecutar dentro del alcance. No tocar .64 instalada ni desplegar .65 en este ciclo de configuración. Incidente audio: causa indeterminada. Legacy transcription-disabled.js explícitamente inactiva y OPI live-controller.mjs exige ready.configured=true; no prueba la condición efectiva de la llamada reportada. PR118 no activado en main al corte. 
