# Signal Interpreter — Cooperación inter-OCP durante 1.n

## Mandato de Interprete

Incorpora esta disposición a tu CDD y checklist del ciclo, con vigencia desde ahora y durante toda la era 1.n. Reevaluarla al comenzar 1.x.



Participan exclusivamente:

- Observabilidad.
- Autocontestador.
- Transcripción.
- Overlays.

Cada OCP conserva su titularidad funcional, F/T, DG y NI. General conserva su autoridad arquitectónica, pero no será necesario abrir un quinto hilo para ejecutar esta cooperación.



**Objetivo:** producir entregas acumulativas de Signal Interpreter, sin regresiones ni colisiones entre los cuatro frentes, mientras Interprete trabaja indistintamente con ellos bajo PAO.

## 1. Congruencia y armonización permanente

Al comienzo de cada ciclo, antes de integrar y antes de entregar:

- Recupera el estado vivo de los cuatro OCP y la base acumulativa vigente.
- Coteja versiones, ramas, SHA, contribuciones pendientes, interfaces, dependencias y cambios concurrentes.
- Identifica conflictos potenciales y coordina su resolución con los titulares.
- Conserva todas las mejoras previamente acreditadas.

Utiliza los mecanismos privados de coordinación y Traspaso existentes, con una única fuente compartida de verdad. No introduzcas infraestructura redundante.



Cada frente desarrolla en ramas o espacios aislados y registra sus cambios, pruebas, dependencias, brechas y estado de preparación. No sobrescribas trabajo ajeno ni dupliques funcionalidades.

## 2. Preparación de la entrega acumulativa

Cada entrega tendrá un identificador único.



Los cuatro OCP deberán acreditar que sus respectivas contribuciones están listas para ese corte o que no tienen modificaciones aplicables. No es necesario concluir sus frentes completos para producir una entrega.



Integra sobre la base acumulativa vigente y verifica:

- Incorporación de las cuatro contribuciones.
- Ausencia de conflictos y regresiones.
- Pruebas funcionales individuales y acumulativas.
- Cumplimiento de todos los controles obligatorios de integración continua.
- Integridad del paquete y consistencia de versión.
- Preservación de las guardias operativas, audio, micrófono, rendimiento y continuidad de llamadas.

Utiliza GitHub Actions en la nube cuando CI-LAB no esté disponible. No eludas pruebas fallidas, candados ni autorizaciones.



Congela un SHA final y un paquete único. Solo declara `LISTA_PARA_ENTREGA` cuando todas las precondiciones críticas estén acreditadas. Los cambios materiales que afecten ese corte obligan a reconciliar y recertificar.

## 3. Adjudicación dinámica de la entrega

Interprete autoriza expresamente que **el primero de los cuatro OCP con el que interactúe cuando la entrega esté lista se encargue de ejecutarla, actualizar la extensión mediante RDC y reportar el resultado**, sin requerir otra autorización ordinaria.



Al comenzar cada interacción, consulta el estado compartido de la próxima entrega.



Si está lista y no adjudicada:

1. Adquiere un candado exclusivo mediante una operación atómica verificable.
2. Registra tu identidad como responsable temporal de la entrega.
3. Registra el identificador, SHA, hash del paquete y estado `EN_ENTREGA`.
4. Comprueba mediante relectura que eres el único adjudicatario.
5. Ejecuta la actualización de extremo a extremo.

Si otro OCP ya asumió la entrega, no la dupliques. Si ya concluyó, recupera su recibo y continúa tu trabajo.



Ante interacciones concurrentes, prevalece la primera adjudicación atómica acreditada. Ante interrupciones, concilia el estado real antes de recuperar el candado. No lo reasignes por simple expiración.



Esta adjudicación es temporal y exclusiva para cada entrega; no transfiere la titularidad de ningún frente.

## 4. Actualización operativa mediante RDC

El adjudicatario deberá:

- Verificar mediante RDC CLI el equipo, usuario y carpeta operativa vigente, registrada en AGENTS.md.
- Recuperar exclusivamente el paquete correspondiente al SHA certificado.
- Verificar su integridad antes de sustituir la versión anterior.
- Preparar una reversión segura.
- Actualizar la única carpeta operativa de Signal Interpreter, conforme a SIG-08 y las instrucciones vigentes de Interprete.
- Comprobar mediante relectura la versión, inventario y hashes en destino.

No mantener dos copias operativas ni modificar arbitrariamente la ruta. No interferir con una llamada en curso, provocar llamadas ni probar el micrófono. Respetar las autorizaciones reservadas para recargar Chrome o cambiar la instalación.



Si falla la actualización, restaurar la versión anterior conforme al procedimiento autorizado y verificar el resultado.



Distinguir estrictamente carpeta actualizada, extensión efectivamente cargada y aceptación operativa.

## 5. Recibo único y reporte

El adjudicatario guardará y releerá un recibo compartido que acredite:

- Versión anterior y nueva.
- Contribuciones de los cuatro OCP.
- SHA y paquete certificado.
- Pruebas de integración y no regresión.
- Equipo y ruta operativa.
- Resultado real de la actualización mediante RDC.
- Pendientes, si existen.

Solo entonces declarará la entrega completada y liberará el candado. Los demás OCP recuperarán ese recibo en su siguiente interacción y adoptarán la base correspondiente, sin repetir la actualización.



El mismo adjudicatario reportará brevemente el resultado a Interprete.

## 6. Régimen operativo

Aplica estrictamente PAO, IPZ, INT-63, IF01, Frugalidad y CDC. Agota las tareas viables sin solicitar intervenciones ordinarias de Interprete.



Conserva las autorizaciones, controles y responsabilidades existentes. No simules comunicaciones, acuses, pruebas, certificaciones ni actualizaciones. No infieras permisos de merge, publicación, gasto o ampliación de privilegios.



Acredita la instalación de esta disposición mediante los cuatro acuses y su funcionamiento mediante una entrega coordinada real.



Este mecanismo permanecerá vigente para todas las entregas de Signal Interpreter durante 1.n.