# LEARNING LAB · Documento central de proyecto

> Este es el único documento de contexto y continuidad del proyecto. Actualizarlo al cierre de cada ciclo. El código, las pruebas y los archivos de configuración viven en la aplicación; no crear manuales, roadmaps, bitácoras o documentos paralelos. Este proyecto mantiene su propio ciclo de desarrollo y no adopta el esquema OCP/IPZ.

## 1. Objetivo

Construir una aplicación web progresiva (PWA), mobile-first y responsive para operar un servicio de enseñanza individual de inglés basado en evidencia. Debe funcionar en iPhone, Android y Windows desde navegador; la instalación como PWA es complementaria.

El flujo operativo es: alta/onboarding del estudiante → definición de objetivos y criterios personalizados → carga de audios originales de sesiones → transcripción → revisión de hablantes y texto → análisis basado en criterios → métricas reproducibles → comparación longitudinal → reporte individual y planificación de la siguiente lección.

El producto debe diferenciar siempre:
- dato observado y su procedencia;
- cálculo determinista a partir de datos verificados;
- interpretación o hipótesis del modelo;
- juicio/revisión del docente;
- información ausente o no verificable.

No hay datos, resultados, transcripciones, gráficos ni despliegues simulados. Una interfaz debe mostrar claramente los estados pendientes y los fallos reales.

## 2. Caso piloto y cuenta inicial

- Estudiante piloto / perfil inicial: **Walter**.
- Nombre de usuario inicial previsto: **walter** (normalizado a minúsculas).
- Rol previsto de esa cuenta: propietario/operador inicial para administrar el expediente piloto; separar el rol del perfil de estudiante en el modelo de datos.
- Credencial inicial dictada por el operador: contraseña temporal de baja entropía ya expuesta en el chat. No reutilizarla como contraseña permanente. Solo admitirla como bootstrap temporal con hash seguro y cambio obligatorio antes de acceder a expedientes. No incluirla en Git, logs, historial de comandos, respuestas ni archivos .env versionados. Si no puede forzarse cambio antes del uso, bloquear el acceso público.
- No crear otra contraseña ni inventar correo. La cuenta se habilitará solo cuando el secreto de servidor exista y la ruta de cambio obligatorio esté probada.
- Se prevé incorporar **Sesión 1** y **Sesión 2** como registros separados, conservando sus originales sin alteración. Los audios no están aún adjuntos ni inspeccionados en este ciclo.
- Idioma objetivo del servicio: inglés. Idioma nativo, nivel, objetivos y preferencias se preguntan durante el onboarding; no se infieren del nombre del estudiante ni de otro proyecto.

## 3. Onboarding y criterios individualizados

La ficha debe permitir recoger:
- nombre visible, idioma nativo, idioma objetivo, nivel autoestimado (claramente etiquetado como autoestimación);
- propósito de las conversaciones: trabajo, viajes, vida diaria, fluidez social, estudio, narración u objetivo libre;
- situaciones reales en las que desea desenvolverse y temas de conversación de interés;
- objetivos observables, horizonte temporal y prioridad elegida por el estudiante;
- competencias que quiere trabajar y criterios personalizados con pesos editables;
- preferencia de retroalimentación y consentimiento explícito para grabación, transcripción y envío de audio a Groq.

Cada criterio guarda: identificador, definición operacional, ejemplos, peso/prioridad, unidad de análisis, numerador, denominador y condiciones de comparabilidad. El peso sirve para priorizar el reporte y el plan; no altera los conteos ni convierte indicadores heterogéneos en una verdad matemática única.

Taxonomía inicial propuesta (editable, no definitiva): fluidez, vocabulario y precisión léxica, control gramatical, comprensión/adecuación de respuesta, cohesión y organización del discurso, interacción y cumplimiento del objetivo comunicativo. Pronunciación/inteligibilidad requiere evaluación de audio y validación humana; no se inferirá desde el texto de Whisper.

## 4. Medición y política de evidencia

- Whisper transcribe; no realiza por sí solo diarización fiable. La transcripción no asigna automáticamente cada intervención al estudiante. Antes de calcular métricas individuales, las intervenciones deben estar atribuidas a hablante y revisadas por el docente. Lo no atribuido permanece como unknown y se excluye de métricas del estudiante.
- Conteos brutos no son comparables entre audios de distinta duración, tarea o número de oportunidades.
- Para cada categoría, el sistema conserva numerador, denominador y unidad (p. ej. errores / oportunidades observadas; palabras / minutos efectivos del estudiante; formas correctas / oportunidades verbales). No usar “errores por 100 palabras” como sustituto de oportunidades gramaticales.
- Una tasa solo se muestra cuando numerador, denominador y procedencia existen. Denominador cero → N/A, nunca 0%.
- La evolución se compara entre tareas y condiciones razonablemente equivalentes. La curva no interpolará, no completará sesiones ausentes y no declarará progreso con muestras no comparables.
- El LLM propone anotaciones y explicaciones con evidencia textual/temporal; la lógica de servidor calcula los indicadores a partir de anotaciones revisadas. Las puntuaciones subjetivas deben tener rúbrica, descriptor y revisor.
- Cada hallazgo debe apuntar a fragmentos/segmentos y conservar la versión del criterio, el modelo y la transcripción que lo originaron.
- Mostrar intervalos/limitaciones y nivel de cobertura. No inferir MCER, competencia general o déficits permanentes desde una conversación breve.

## 5. Arquitectura elegida

- Aplicación: Next.js App Router + TypeScript + Tailwind, PWA.
- Ejecución: Vercel, proyecto independiente dentro del equipo del operador; no modificar KHORA ni otros proyectos.
- Repositorio: SeryMente/Language, directorio apps/learning-lab/; desarrollo en rama feat/learning-lab-pilot.
- Documento único: LEARNING-LAB.md en la raíz.
- Transcripción: Groq Speech-to-Text, modelo preferido whisper-large-v3, respuesta verbose_json con segmentos/tiempos. El límite de carga se comprobará contra la cuenta real; hasta verificar tier, usar límite conservador de 25 MB y error explícito. No fingir chunking.
- Análisis: Groq Chat Completions con openai/gpt-oss-120b y response_format=json_schema estricto cuando esté disponible. Validar de nuevo la salida en servidor y conservar fallos.
- Persistencia primaria solicitada: carpeta privada del Google Drive del operador, mediante OAuth; audios originales, transcripciones, metadatos, criterios, análisis y reportes. Nunca permisos anyone/públicos.
- Secretos: solo variables sensibles del entorno de servidor/deployment; nunca NEXT_PUBLIC_*, Git, logs o documento central.
- La integración Google Drive de ChatGPT está deshabilitada por administración en el entorno actual. En el equipo RDC no se encontró Google Drive para escritorio ni rclone; se requiere autorización OAuth de Drive por una vía CLI. Hasta obtener token/cuenta/carpeta y probar escritura + lectura, Drive queda NO CONECTADO y no se declara persistencia operativa.
- No hay todavía base de datos remota ni almacenamiento Blob provisionados. No crear recursos de pago sin que el precio y la autorización estén claros.

## 6. Seguridad, privacidad y custodia

- Cuenta/contraseñas: hash con scrypt o algoritmo equivalente; comparación resistente a timing; cookie HttpOnly, Secure en producción, SameSite; caducidad y cierre de sesión. Cambio obligatorio de la contraseña temporal antes de acceder al expediente.
- No guardar credenciales de estudiantes ni la llave Groq en documentos, commits, .env.example con valores reales, consola o historial.
- Consentimiento obligatorio previo a grabación, almacenamiento y análisis externo. Registrar fecha, versión del aviso, propósito y aceptación; no subir/analizar si falta.
- Los audios originales se conservan sin modificación y con SHA-256, tamaño, MIME, duración, fecha, sesión y fuente. Las derivaciones se guardan separadas y vinculadas al original.
- El envío a Groq es una transferencia a un tercero: mostrar aviso y requerir acción explícita. Verificar además retención/configuración disponible de Groq antes de procesar audios identificables.
- Acceso mínimo. El estudiante ve su perfil e informes; el operador administra sesiones, criterios y revisión.
- Borrado y revocación deben ser explícitos; no crear enlaces públicos para transferir audio.

## 7. Criterio de aceptación

Los diez puntos siguientes describen el objetivo ampliado del producto, no el bloqueo de la primera entrega. El **MVP vigente y su aceptación mínima están definidos en la sección 15**: un docente, un expediente, un audio real, evidencia revisada y la siguiente lección. Dos sesiones, métricas longitudinales, curva y validación física en todos los dispositivos son posteriores; no deben retrasar el primer recorrido funcional.

## 8. Estado del ciclo

### Ciclo 0 · Descubrimiento y scaffolding inicial · registro histórico

> Este bloque conserva las instrucciones y observaciones del ciclo de descubrimiento original. Los equipos, perfiles, conexiones y estados operativos que aparecen abajo son históricos; no autorizan su uso actual ni sustituyen las restricciones de PC-14 / perfil PC 13 establecidas en las secciones 14 y 18.

**Acordado**
- Nombre de trabajo: Learning Lab (provisional).
- Repositorio privado: SeryMente/Language.
- Rama de desarrollo: feat/learning-lab-pilot.
- Cuenta inicial prevista: walter; credencial temporal solo con rotación obligatoria.
- Persistencia deseada: Google Drive privado.
- Proveedor AI: Groq; Whisper para transcripción y modelo de lenguaje para análisis estructurado.

**Verificado**
- Se inspeccionaron los repositorios de la organización y se localizó SeryMente/Language.
- Se verificó acceso GitHub CLI como 1interprete1 en el perfil Windows MantenimientoRCI.
- Checkout clonado en C:\Users\MantenimientoRCI\source\repos\Language.
- HEAD de main al clonar: 5ba0272b125f4f583a8a294065bb7304d0b675db.
- Rama local creada: feat/learning-lab-pilot.
- Máquina RDC: PC10RCIF4EI4, Windows x64, Node 24.0.0, npm disponible.
- Vercel CLI 62.0.0 autenticado como victorhugotorresmendez-8991.
- Vercel reporta equipo Hobby con proyecto Git enlazado existente khora-web → SeryMente/khora; no modificarlo.
- No se encontró proyecto Vercel enlazado a SeryMente/Language.
- Google Drive para escritorio, carpeta sincronizada y rclone no encontrados en el perfil examinado. Integración de ChatGPT Google Drive deshabilitada por administración.

**Pendiente / NO VERIFICADO**
- Finalización del scaffolding Next.js y compilación inicial.
- OAuth/Drive API, carpeta privada, prueba de upload/download + SHA.
- Proyecto Vercel independiente y deployment accesible.
- Configuración de Groq API key; aún no solicitada ni leída del portapapeles.
- Cuenta walter y política de rotación; no creada.
- Audios de Sesión 1 y Sesión 2; todavía no cargados ni inspeccionados.
- Prueba funcional de transcripción/análisis con audio real.
- Consentimiento del estudiante y reglas de tratamiento de datos identificables.

**Incidentes/límites**
- Hay dos conexiones RDC al mismo equipo físico con perfiles distintos (fila4 y MantenimientoRCI). Se usa MantenimientoRCI porque tiene GitHub CLI y Vercel CLI autenticados.
- La conexión RDC Primary muestra uso mensual al 82%; mantener las operaciones agrupadas y de bajo volumen.
- No usar OneDrive como sustituto silencioso de Google Drive.
- No publicar en producción ni afirmar disponibilidad hasta verificar build, variables, persistencia y prueba end-to-end.

## 9. Registro de ciclos

- Ciclo 0: documento creado; clonado y rama verificados; scaffold iniciado. Continuar actualizando esta sección y las secciones afectadas en este mismo archivo, sin crear bitácoras paralelas.

## 10. Secuencia anterior · histórica

La secuencia inicial de scaffolding y despliegue quedó supersedida por el plan incremental de la sección 15. Se conserva aquí como registro de intención; no es la cola vigente de trabajo. El estado de infraestructura y secretos se rige por las secciones 12–14 y por la matriz de bloqueos de la sección 16.

## 11. Ciclo 1 · Primera versión funcional del producto

**Materializado en apps/learning-lab/:**
- Next.js App Router 16.4.6, React 19, TypeScript, Tailwind 4, Zod y Lucide.
- PWA responsive: navegación móvil, tableta y escritorio; manifiesto, icono y service worker. El service worker excluye /api/ y nunca cachea respuestas de expedientes.
- Login de operador walter, hashing scrypt, cookie HttpOnly, firma HMAC y pantalla de cambio obligatorio de contraseña. La cuenta no se considera creada hasta configurar los secretos de servidor y verificarla.
- Onboarding para idioma, nivel autoestimado, propósito, objetivos, intereses, criterios personalizados, prioridad y consentimiento.
- Carga separada de Sesión 1 y Sesión 2 mediante bloques de 4 MiB. El navegador no recibe la URL sensible de la sesión reanudable de Drive: utiliza un token firmado por el servidor.
- Persistencia diseñada sobre Google Drive privado: carpeta Learning Lab con subcarpetas data, audio y reports; registro central JSON, archivos de audio originales separados y SHA-256 calculado tras descargar de vuelta el original.
- Groq Whisper whisper-large-v3 con salida verbose JSON y segmentos; análisis openai/gpt-oss-120b con JSON Schema estricto; validación del texto/segmento citado en servidor.
- Revisión manual de hablantes (estudiante/docente/desconocido) y revisión humana de hallazgos. **Corrección tras inspección de código:** el cálculo actual cuenta como «oportunidades» los hallazgos del LLM con estado `correct` o `error`; no cuenta todas las oportunidades lingüísticas presentes en el audio. Por tanto, la tasa resultante no es una frecuencia válida ni debe mostrarse como métrica de desempeño hasta rediseñar y validar el denominador. La curva queda condicionada a ese rediseño.
- Reporte imprimible mediante el diálogo de impresión del navegador.

**Verificado históricamente en el equipo RDC PC10RCIF4EI4, perfil MantenimientoRCI (no repetir ni usar ese equipo):**
- npm run build: salida de producción completada; código de salida 0. 16 rutas de aplicación/API se generaron o compilaron correctamente; /api/setup/status es dinámica.
- npm run lint: código de salida 0.
- Smoke test del servidor de producción local, mediante curl.exe --noproxy "*":
  - GET / → HTTP 200.
  - GET /api/setup/status → HTTP 200 con authConfigured=false, driveConfigured=false, groqConfigured=false, maxAudioBytes=26214400.
  - GET /api/auth/me sin sesión → HTTP 401.
- git diff --check: sin errores de whitespace antes del staging.
- apps/learning-lab/README.md generado por create-next-app eliminado; no se creó documentación paralela.
- .env.local queda ignorado por Git. .env.example contiene solo nombres de variables sin valores reales y se incluirá explícitamente pese a la regla global de ignore.

**Pendiente / NO VERIFICADO:**
- OAuth real de Google Drive, carpeta privada, prueba upload/download/read-back y permisos. La integración Google Drive de ChatGPT sigue deshabilitada por administración; tampoco hay Drive para escritorio ni rclone instalados.
- Proyecto Vercel independiente, variables de entorno, build remoto y deployment público o protegido.
- Hash scrypt inicial de walter, APP_SESSION_SECRET y política de rotación cargados como secretos de servidor.
- GROQ_API_KEY leída una sola vez del portapapeles, cifrada localmente con DPAPI y autenticada correctamente contra Groq; todavía no se ha configurado en Vercel.
- Ningún audio real ha sido recibido, cargado o enviado a Groq. No existe transcripción ni métrica real del piloto todavía.
- Consentimiento del estudiante, alcance de uso de audio, ubicación, conservación y tratamiento por Groq deben quedar aceptados antes del procesamiento.
- Pruebas reales en Safari/iPhone, Chrome/Android y Windows; el build responsive no equivale a pruebas físicas de esos dispositivos.

**Decisiones y límites del diseño actual:**
- El almacenamiento JSON único de Drive es adecuado para un piloto de un operador; no es una base de datos multiusuario/concurrencia ni tiene control transaccional de escrituras simultáneas.
- MAX_AUDIO_UPLOAD_BYTES y GROQ_MAX_AUDIO_BYTES parten de 25 MiB hasta que la cuenta Groq real permita verificar otro límite. El servidor rechaza archivos mayores; no simula chunking de Whisper.
- Pronunciación, acento e inteligibilidad no se puntúan a partir del texto de Whisper.
- El modelo propone hallazgos; el motor valida la cita; el docente revisa y aprueba. La curva solo recoge análisis aprobados y dos puntos del mismo grupo de comparabilidad.
- Ningún original, transcripción, perfil o secreto se añadirá a Git.

**Siguiente secuencia:**
1. Publicar esta rama de desarrollo y crear un proyecto Vercel independiente con rootDirectory=apps/learning-lab, sin tocar khora-web.
2. Configurar APP_SESSION_SECRET, AUTH_USERNAME=walter, el hash scrypt derivado de la contraseña temporal y AUTH_FORCE_PASSWORD_CHANGE=1 como variables sensibles; nunca guardar la contraseña en Git.
3. Resolver la autorización OAuth de Google Drive por CLI, cargar los secretos de refresh token y ejecutar el test de escritura/lectura/borrado.
4. La API key Groq ya quedó guardada en el almacén local DPAPI; no volver a pedirla. Antes de un deployment, evaluar su transferencia al secreto Vercel mediante un canal autorizado, sin imprimirla ni versionarla.
5. Desplegar preview, verificar login/Drive/Groq y probar con los dos audios autorizados. No declarar piloto listo antes de esa prueba end-to-end.

## 12. Política económica de despliegues y estado Vercel

**Instrucción operativa del usuario:**
- Priorizar el costo mínimo compatible con las restricciones del plan Vercel Hobby.
- El desarrollo, lint, build y pruebas se hacen localmente por CLI/RDC.
- Crear deployments solo cuando exista valor operativo concreto: comprobar una integración externa, validar una versión lista para uso real o habilitar acceso controlado desde otro dispositivo.
- Agrupar cambios y evitar deployments por commits rutinarios.
- No crear servicios de pago ni escalar de plan sin autorización expresa y justificación de costo/beneficio.
- No generar deployments de la aplicación solo para reflejar cambios en LEARNING-LAB.md.
- Antes de cada deployment, verificar el target (Preview/Production), el proyecto enlazado, la protección y la necesidad real. Si el target no se puede demostrar antes de ejecutar, detenerse.

**Estado real comprobado el 01-12-2026:**
- Proyecto Vercel creado por CLI: learning-lab, ID prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5, equipo Hobby victorhugotorresmendez-8991s-projects.
- Checkout de trabajo enlazado al proyecto en apps/learning-lab/.vercel/project.json (archivo local, ignorado por Git).
- Framework fijado a Next.js; Node.js fijado a 24.x.
- Deployment generado desde el commit b689d9f y marcado por Vercel como target=production, estado Ready, URL https://learning-660fd9ekx-victorhugotorresmendez-8991s-projects.vercel.app, alias https://learning-lab-taupe.vercel.app.
- Incidencia: aunque el CLI fue invocado con --target preview, la inspección posterior devolvió target=production y alias de Production. No repetir el supuesto de que --target preview funcionó. La causa exacta no se ha determinado.
- Deployment Protection está activada con Vercel Authentication; no es acceso público anónimo. vercel curl obtuvo token de bypass de Deployment Protection y verificó la portada/login; GET /api/setup/status respondió 200 y confirmó authConfigured=false, driveConfigured=false, groqConfigured=false.
- No se crearon variables de entorno: los intentos de gestión de secretos fueron bloqueados por los controles de seguridad de la herramienta. No reintentar sorteando ese bloqueo ni colocar secretos en el repositorio.
- El deployment sirve únicamente la pantalla de acceso sin cuenta habilitada y no procesa datos. La aplicación todavía no está operativa para estudiantes.
- No se creó integración Git automática con Vercel; el deployment inicial fue desde el checkout local. No prometer despliegue continuo.

**Acción de contención:**
- No crear otro deployment, no promover alias ni quitar Deployment Protection.
- No conectar servicios de pago ni activar funcionalidades adicionales.
- Antes de cualquier futuro deployment, confirmar target por CLI con lectura de vuelta. Si Vercel vuelve a convertir Preview en Production, detener la operación.
- Resolver los secretos y la conexión privada de Drive/Groq mediante el flujo autorizado del proyecto; luego evaluar si un único deployment de prueba justifica el consumo del plan Hobby.

## 13. Credencial Groq persistida localmente

**Operación realizada y verificada el 01-12-2026 en PC10RCIF4EI4, perfil Windows MantenimientoRCI:**
- La API key se leyó una sola vez del portapapeles; nunca se mostró en la salida, en archivos del repositorio ni en el historial de la documentación.
- Se almacenó cifrada mediante DPAPI, vinculada al perfil Windows actual, en %LOCALAPPDATA%\SeryMente\LearningLab\groq-api-key.dpapi.
- Se verificó el read-back: descifrado local y comparación exacta con el valor leído originalmente.
- Se creó %LOCALAPPDATA%\SeryMente\LearningLab\Start-Learning-Lab.ps1. El lanzador descifra la clave en memoria, la expone al proceso como GROQ_API_KEY durante el comando solicitado (dev, start o build) y la retira del entorno al terminar.
- El portapapeles se vació después de guardar y verificar la credencial.
- Prueba de autenticación real: GET https://api.groq.com/openai/v1/models devolvió catálogo autenticado y confirmó whisper-large-v3 disponible. La clave no se imprimió.
- La credencial cifrada y el lanzador están fuera del repositorio. No se incorporó .env.local, texto plano, clave, hash ni secreto a Git.

**Alcance y límites:**
- La persistencia DPAPI funciona bajo el mismo perfil Windows de esta PC; no equivale a una copia portable ni sobrevive a la pérdida/reinstalación del perfil o del equipo.
- La clave todavía no está configurada en Vercel. No se intentó volver a ingresarla ni se creó otro deployment. La futura transferencia desde el almacén local solo se realizará mediante un canal autorizado y sin revelar el valor.
- La autenticación de Groq no sustituye la prueba de transcripción con un audio real. Sesión 1 y Sesión 2 siguen pendientes.
- Para iniciar el entorno local con la credencial persistida: & "$env:LOCALAPPDATA\SeryMente\LearningLab\Start-Learning-Lab.ps1".

## 14. Punto de reanudación histórico · PC10/MantenimientoRCI · supersedido

**Sincronización comprobada el 01-12-2026:**
- Rama: feat/learning-lab-pilot.
- Commit de partida: 434fa783819d0b45cf9fe81d67fc5645930e1201.
- git fetch origin confirmó que HEAD local y origin/feat/learning-lab-pilot eran idénticos; working tree limpio, sin archivos sin seguimiento ni cambios staged.
- .env.local y apps/learning-lab/.vercel/project.json existen localmente y están ignorados por Git. No se subirán.
- El almacén DPAPI y Start-Learning-Lab.ps1 viven fuera del repositorio y no se subirán.

**Reanudar en otra ubicación:**
- Si se traslada físicamente esta misma PC y se usa el mismo perfil Windows MantenimientoRCI, la clave Groq local DPAPI y el lanzador permanecen disponibles.
- Para otra computadora, clonar la rama privada con acceso GitHub autorizado e instalar Node.js 24:

    git clone --branch feat/learning-lab-pilot --single-branch https://github.com/SeryMente/Language.git
    Set-Location .\Language\apps\learning-lab
    npm ci
    npm run dev

- En otra computadora no se puede descifrar la clave DPAPI de este perfil. No copiar el archivo cifrado a Git ni asumir que es portable. La integración Groq requiere que la clave se configure en un almacén seguro autorizado de ese entorno o en Vercel; esto sigue pendiente.
- Este punto de reanudación no representa que Google Drive, Vercel, el usuario walter ni el piloto de audios estén ya habilitados.



## 15. MVP único · objetivo y alcance mínimo

**Objetivo:** entregar lo antes posible una herramienta privada que permita al docente entender, con evidencia de una sesión real, qué debe trabajar el alumno y preparar la siguiente lección. No construir una plataforma educativa general.

### Recorrido que debe funcionar de principio a fin

1. **Alumno:** el docente crea un expediente con nombre, idioma objetivo, propósito, objetivos e intereses. El formulario no precarga criterios ni fija cuántos deben existir. Se registran únicamente los criterios que el alumno y el operador acuerden.
2. **Sesión:** el docente registra una actividad y carga un audio original autorizado. Se guarda en Drive privado y se comprueba integridad mediante SHA-256.
3. **Transcripción:** Whisper genera texto y segmentos con tiempo. El docente atribuye cada segmento a alumno, docente o desconocido.
4. **Observaciones:** la IA propone descripciones vinculadas a citas literales y segmentos, sin etiquetas diagnósticas. El docente revisa y edita la observación para este caso.
5. **Lección siguiente:** el sistema prepara un borrador editable usando el esquema técnico existente. Su estructura no es una plantilla didáctica ratificada; el docente/operador ajusta el contenido y confirma únicamente el caso.
6. **Entrega:** informe imprimible con objetivos, evidencia, observaciones citadas y borrador revisado de la próxima lección.

**Resultado mínimo demostrable:** un solo expediente, una sesión real, transcripción revisada, hallazgos con evidencia y una lección siguiente aprobada. Una segunda sesión sirve después para comprobar recurrencia; no bloquea la primera entrega.

### Qué significa “frecuencia” en el MVP

**La frecuencia forma parte del propósito original de ABDF y es requisito del MVP; no se elimina ni se posterga como función opcional.** No se sustituye por recuentos simples. La implementación de su cálculo queda pendiente hasta que el operador precise/ratifique el evento, unidad, oportunidades/denominador y condiciones de comparabilidad. El sistema conserva observaciones, criterio asociado y segmentos fuente para alimentar ese cálculo. No inventar fórmulas, categorías, umbrales ni tasas.

### Fuera del MVP

No implementar ahora: multiusuario o roles complejos; portal/autoservicio del alumno; gestión de grupos o cursos; catálogo universal de criterios; motor genérico de métricas; puntuación MCER; diarización automática; puntuación de pronunciación desde texto; curvas/gráficas de progreso; analítica administrativa; notificaciones; calendario; pagos; integraciones adicionales; base de datos multiwriter; automatizaciones o scraping.

La aplicación sigue siendo privada y operada por un docente. Se mantiene Google Drive privado como almacenamiento previsto y Groq como proveedor ya elegido; no se añaden proveedores ni servicios nuevos.

### Reglas de consentimiento simples

- El perfil solo se guarda si existe consentimiento para almacenar esos datos en el espacio privado acordado.
- La autorización para grabar se registra antes de grabar o incorporar el audio.
- La autorización para enviar audio a Groq se solicita y verifica inmediatamente antes del envío; puede ser distinta de las dos anteriores y puede revocarse.
- La ausencia de un permiso bloquea únicamente la acción que requiere ese permiso. Guardar/editar un perfil no debe exigir anticipadamente autorización para enviar audio a un tercero.
- Nunca reutilizar el consentimiento de otro proyecto, otra sesión o un propósito distinto.

### Criterio de aceptación del MVP

El MVP se considera terminado solo cuando, en entorno privado y con autorización real:
- el docente inicia sesión y cambia la credencial temporal;
- crea, guarda, cierra sesión y recupera el mismo expediente;
- carga un audio autorizado en Drive privado y la lectura de vuelta conserva el mismo SHA-256;
- el servidor vuelve a comprobar el permiso de procesamiento y el SHA antes de enviar el audio a Groq;
- obtiene una transcripción real, revisa hablantes y ve hallazgos vinculados a segmentos y citas exactas;
- puede corregir/aceptar hallazgos y generar/editar/aprobar la próxima lección;
- imprime el informe y no aparecen cifras o hechos sin fuente.

No se requiere curva longitudinal, dos sesiones ni despliegue público para aceptar el primer MVP.

## 16. Orden mínimo de implementación

Trabajar en esta secuencia, sin convertirla en fases documentales separadas:

1. **Arranque reproducible:** en PC-14/perfil PC 13, autenticar GitHub, materializar únicamente `feat/learning-lab-pilot`, instalar desde lockfile y ejecutar lint/build. Corregir cualquier fallo antes de añadir funciones.
2. **Confiabilidad y permisos:** retirar de UI/API las tasas engañosas; separar consentimiento de almacenamiento, grabación y procesamiento externo; comprobar consentimiento vigente y SHA del original inmediatamente antes de transcribir.
3. **Persistencia del expediente:** configurar login/rotación y Google Drive privado; probar crear → guardar → salir → recuperar. Esta tarea puede solaparse con la anterior solo si no compromete las pruebas.
4. **Recorrido de una sesión:** carga de un original → Whisper → revisión manual de hablantes → hallazgos con citas verificables → aprobación docente.
5. **Resultado didáctico:** propuesta de la próxima lección editable, ligada a los objetivos y hallazgos aceptados; impresión de informe.
6. **Cierre:** lint/build y recorrido E2E con un audio autorizado; revisar diff, excluir secretos, commit/push y lectura de vuelta. Desplegar solo si hace falta para que el cliente lo use y el target/privacidad puedan verificarse.

No construir una tarea de una etapa futura cuando una dependencia de la etapa actual está rota. En caso de bloqueo externo, terminar lo independiente y mostrar el estado real; nunca simular integración.

## 17. Preparación del cliente · miércoles 2 de diciembre de 2026

La reunión sirve primero para validar el problema y los objetivos; no es una certificación del producto.

**Recorrido breve:** (1) qué quiere lograr el alumno y en qué situaciones; (2) cómo se acuerdan sus criterios; (3) cómo se analiza una sesión con evidencia; (4) cómo eso se convierte en la siguiente lección. Preguntar/confirmar el idioma objetivo y el propósito con el cliente; el caso histórico de ABDF sobre narración en español no se transfiere automáticamente al producto de inglés.

- Si el MVP real está operativo, mostrar un expediente autorizado y el recorrido con evidencia real.
- Si aún faltan secretos, Drive, Groq o consentimientos, mostrar el flujo y explicar el bloqueo concreto. No afirmar que existe persistencia, análisis o audio funcional.
- No mostrar porcentajes ni curvas. No usar grabaciones de Walter u otros participantes sin consentimiento válido para esta finalidad.
- La promesa de producto es concreta: **convertir una conversación real en evidencia revisada y esa evidencia en la siguiente lección**. Todo lo demás es posterior.



## 18. Estado de construcción y reanudación · 2026-12-01

- **Equipo autorizado:** PC-14, perfil Windows `PC 13`; cuenta GitHub `1interprete1`. Clon efímero en `C:\\Users\\PC 13\\source\\repos\\Language`; GitHub es la persistencia.
- **Rama:** `feat/learning-lab-pilot`, HEAD remoto `a9ddb9343c43c8868a829535a5bf14e95880d160`. Los cambios funcionales de este corte quedaron enviados. No se hizo merge ni deployment.
- **Comprobación técnica más reciente:** `npm run lint`, `npm run build` y `git diff --check` terminaron con código 0 antes del último push; el último push dejó el working tree limpio.
- **Controles conservados:** consentimiento externo revalidado antes de transcripción/análisis; SHA-256 del audio cotejado antes de Whisper; permisos separados por finalidad.
- **Control del operador sobre el método:** el formulario no precarga criterios ni impone escala de prioridad. Groq propone observaciones con referencia a segmento/cita y no etiqueta automáticamente error/correcto/incierto. No calcula palabras/minuto, fortalezas, tasas ni curvas. No se añadió una taxonomía.
- **Revisión del caso:** el docente puede editar la explicación y alternativa de la observación y editar el borrador de la próxima lección. El endpoint valida índices/citas/criterios, guarda quién y cuándo revisó y conserva el borrador original de IA separado de lo revisado. Esto solo registra el caso; no aprueba una regla general del método. El formato técnico del borrador sigue siendo provisional.
- **Estado de frecuencia:** sigue siendo parte obligatoria del propósito original y del MVP. No se simula ni sustituye por recuentos. Falta que el operador especifique/ratifique la definición operativa de evento, unidad, oportunidades/denominador y comparabilidad para implementarla con fidelidad.
- **Pendiente para recorrido real:** secretos de autenticación, OAuth/Drive y Groq no están configurados ni probados en esta instancia. No se ha procesado audio real ni completado E2E. No declarar el MVP operativo.
- **Siguiente avance:** cerrar primero configuración/autenticación de entorno cuando los secretos estén disponibles; probar alta/recuperación del expediente y después un audio autorizado. En paralelo, capturar la definición de frecuencia del operador y codificarla literalmente, sin diseñar el método por cuenta propia.


## 19. Autoridad pedagógica, trazabilidad y aprobación del operador

### Instrucción del operador · literal

> No quiero que integres cosas sin mi autorización porque es un método pedagógico didáctico y tengo que asumir responsabilidad de él. No te lo puedo delegar.

Aclaración posterior del operador · literal:

> O sea, a grandes rasgos sí te lo voy a delegar, pero necesito estar, necesito tomar responsabilidad de lo que se va a hacer.

### Interpretación operativa obligatoria

El operador delega la ejecución y el avance general del proyecto, pero conserva la autoridad y responsabilidad sobre el método pedagógico/didáctico. El asistente puede investigar, implementar infraestructura y código, preparar borradores, probar, documentar y recomendar; no puede convertir criterio pedagógico propio o generado por IA en una regla del método sin autorización expresa del operador.

**Requieren instrucción literal previa o aprobación explícita antes de integrarse como método, defaults activos, lógica de decisión o salida normativa:**
- taxonomías y categorías de observación;
- definiciones de criterios, prioridades, pesos y unidades;
- qué cuenta como error, acierto, oportunidad, frecuencia, recurrencia o mejora;
- denominadores, fórmulas, umbrales, escalas o puntuaciones;
- criterios de selección, orden y progresión didáctica;
- estructura, campos obligatorios y secuencia de una lección;
- reglas de interpretación de IA y de clasificación de hallazgos;
- cualquier texto de prompt, automatismo o regla que imponga una decisión pedagógica.

**Permitido sin aprobación metodológica adicional:** cambios puramente técnicos que preserven las decisiones expresas (seguridad, permisos, integridad, persistencia, navegación, accesibilidad, build, validación de entrada, trazas y manejo de errores). Si un cambio técnico obliga a elegir una regla pedagógica, separar la parte técnica y dejar la elección como propuesta pendiente.

### Trazabilidad mínima por propuesta

Cada decisión que pueda afectar el método debe acompañarse de:
1. instrucción del operador citada verbatim o identificación clara de que no existe instrucción fuente;
2. comportamiento propuesto y ubicación exacta en el producto;
3. supuestos o decisiones nuevas, separados de la instrucción literal;
4. estado: **propuesto**, **pendiente de aprobación**, **aprobado por el operador**, **implementado**, **verificado** o **rechazado**.

No etiquetar una propuesta como aprobada porque el operador haya delegado la ejecución general. La aprobación de una propuesta debe referirse a su contenido concreto.

### Estado de los elementos pedagógicos existentes

- El propósito original de ABDF citado en el objeto canónico sí está aprobado en sus términos literales.
- La aplicación debe recoger el idioma, propósito, objetivos e intereses del alumno y admitir criterios personalizados; esto no ratifica por sí mismo una taxonomía universal.
- Los cinco criterios de ejemplo (fluidez, vocabulario, gramática, cohesión e interacción) que estuvieron precargados en una versión anterior se retiraron del formulario. El alta empieza sin criterios; alumno/docente registra únicamente los que acuerden. No hay escala numérica predefinida: prioridad y unidad son campos de texto definidos por ellos.
- Las etiquetas diagnósticas `error`, `correct` y `uncertain` se retiraron del contrato de salida actual de Groq; el modelo propone observaciones descriptivas citadas, sin clasificarlas. La estructura técnica de la propuesta de lección (`title/description/criterionIds/successMeasure`) sigue siendo provisional, editable y no equivale a una plantilla didáctica ratificada; la medida de éxito no es obligatoria.
- Toda salida de Groq es un borrador de IA. La confirmación del docente guarda la versión corregida para ese caso y registra usuario/fecha; no ratifica reglas generales del método. El sistema conserva el borrador original de IA (`originalDraft`) separado de la versión revisada.

### Flujo de revisión que se está preparando

La interfaz de revisión permite inspeccionar la cita y el segmento, editar la alternativa y la explicación descriptiva, editar la propuesta de próxima lección y confirmar la revisión de ese caso. No presenta etiquetas diagnósticas automáticas ni introduce categorías de descarte. La confirmación no ratifica ninguna regla general. El cambio local en curso permanece sin commit/push hasta completar sus verificaciones.



### Instrucción de trazabilidad · literal

> todo debe ser trazable a mis instrucciones verbatim.

Se aplica a toda decisión y función con impacto en el método: conservar la instrucción fuente literal, no atribuir al operador inferencias del asistente, y separar propuesta de aprobación. La trazabilidad documental no sustituye la autorización de contenido.

## 20. Instrucciones del operador y trazabilidad de resultados — 2026-12-02

### 20.1 Fuente primaria y conservación literal

Fuente de conversación recuperada por RDC: C:\Users\fila4\Downloads\ChatGPT-ABDF (1)-20261202-0934.md (1.281 líneas; conversación exportada ABDF (1), actualizada el 2026-12-02 a las 09:32:34 y exportada a las 09:34:46). El archivo fuente se leyó; no se modificó. El brief técnico que sigue se transcribe literalmente del mensaje del operador de esta mañana. El mismo bloque aparece duplicado en el mensaje/exportado; se conserva aquí una instancia literal para evitar duplicar el registro, sin alterar el original.

#### Instrucción del operador — literal

<pre>
Ok, ve construyendo la web app y súbela mediante localhost, aunque vamos a utilizar los filtros de interacción continua de GitHub para que la calidad sea buena. Sin embargo, trata de establecer un balance. No sé utilizar GitHub muy bien, pero debido a la urgencia y mi noción de que trabajar en local sin integración continua obviamente produce resultados espontáneos versus el tiempo que demora aplicar los filtros de calidad. Trata de encontrar un balance entre ambas cosas para que podamos terminar a tiempo. Ve construyendo la web app con las features que me acabas de demostrar. Acuérdate que tiene que ser responsiva para iPhone y Android. Y en lo que tú trabajas eso, yo trabajo en otro hilo que instanciaré con un prompt que me vas a dar ahora mismo para trabajar la parte del criterio del análisis. Tú mientras encárgate de arreglar que pueda subir las sesiones, ve resolviendo la integración con Whisper mediante Groq para el análisis del desempeño, o mejor dicho para la transcripción. Debe ser una transcripción fiel, tanto en inglés como en español. Ve revisando algún criterio de corrección post transcripción para aumentar la calidad y asegurarnos de que sea perfecta. El flujo, establécelo. Te lo voy a delegar a ti por la premura. Asegúrate de que sea un flujo, bueno, pues consistente, íntegro, que incluya, bueno, a ver si lo podemos idear ahorita rápidamente. El estudiante tiene dos sesiones. Entonces subimos sesión 1, sesión 2. Y hay un conjunto de criterios que el estudiante elige para determinar qué es lo que a él le interesa aprender. Esos criterios van a ser fijados y esto forma parte de lo que yo voy a trabajar en el otro hilo. Así que considéralo para el prompt. Estos criterios van a ser colgados, por así decirlo, en la plataforma y van a servir de criterio director para el análisis y el roadmap, o mejor dicho los objetivos concretos que el estudiante va a tener. Recuerda que es un método basado en los datos, aprendizaje basado en datos y frecuencia. Enraiza tanto el contenido de las lecciones como los objetivos concretos a alcanzar de manera pura en los datos, es decir, basado en los datos, basado en los datos, basado en los datos. Entonces debe de venir alguna sección donde podamos colgar los objetivos del estudiante. Ahora, lo que yo te decía que me anotaras en el prompt es que de alguna manera estos criterios han de ser estandarizados y refinados para que se puedan utilizar funcionalmente. Son el criterio de verdad original para todo lo que se va a hacer, pero de alguna manera tienen que ser revisados para determinar su validez y la capacidad que tienen de ser útiles en tanto que criterios de verdad para todo lo que viene después, como ya dije. Entonces, eso por un lado. Ahora te voy a compartir de una vez los criterios que este cliente o estudiante en particular eligió. Había pensado en no hacerlo y más bien trabajarlo con el otro hilo. Pero debido a la urgencia con la que tenemos que resolver te los voy a dar para que por lo menos la versión preliminar de la plataforma esté lista independientemente de que, por ejemplo, el criterio que voy a utilizar no esté todavía perfecto, como debe y necesita estar, por lo menos a partir de la siguiente sesión. Entonces te voy a compartir de una vez el hilo de correo electrónico que he tenido con esa persona. Léelo cuidadosamente e identifica esos criterios que el estudiante fijó. Asimismo, identifica algunas tareas que habían quedado acordadas para llevar a cabo el día en la sesión de hoy. Bueno, el flujo de momento nada más me parece, lo voy a delegar en ti. Nada más que incluya la revisión docente, es decir un candado que me obligue de alguna manera a observar los resultados del análisis basado en el algoritmo más el uso de los criterios específicos al estudiante. Se realiza la transcripción, se analiza el desempeño y se me presenta el reporte. El reporte tiene que estar orientado a los objetivos concretos que se desprenden de los criterios que el estudiante eligió para su desarrollo. Entonces yo reviso el reporte y lo marco como leído o revisado. Hago anotaciones que me permita hacer anotaciones y por lo pronto es todo. El informe imprimible también hay que llevarlo a cabo. Y en cuanto a la estética, que sea una estética sobria, neutral, minimalista, de buen gusto. Date unos diez ciclos de autocrítica para la cuestión estética, iterando, observando lo que hiciste y criticándolo con una actitud de mejora continua hasta que lo hayas terminado. Date cinco ciclos de esta naturaleza y otros cinco ciclos de autocrítica y mejora continua para todo lo que estoy delegando en ti. También te voy a pasar de una vez las transcripciones que tengo del desempeño del estudiante\
\
Las tienes en downloads accede via rdc aqui en fila4\
mantenimientorci queda disponible para usar con elevacion para fila4
</pre>

#### Instrucciones complementarias del mismo encargo — literal

<pre>
Listo, entonces en lo que yo trabajo con el otro hilo, ¿qué más vas a necesitar? ¿Necesitas la llave de Groq? Porque si es así, recolectala de una vez

ChatGPT-ABDF (1)-20261202-0934.md
Lee,esta en fila4,  downloads, via rdc.
Retomac ontexto cuidadosamente,  repite la ultima salida del modelo.  Hubo interrupcion del proceso de recoleccionde la llave groq del portapapeles.

Tengo poco tiempo resuelve de extremoa extremo .

Primero de la covneracion documenta mis instrucciones verbatim d esta mañana, y traza los resultados a esas instrucciones. Pero apurate,  es urgente.
</pre>

### 20.2 Hechos contextuales confirmados, no convertidos en criterios

- El correo de Walter contiene su deseo general de hablar español con más fluidez; esto es un objetivo general expresado, no una definición operacional completa.
- Walter mencionó Biblia, cocinar y deportes como intereses conversacionales. No son criterios de evaluación por sí solos.
- El correo confirma que para la sesión del 2026-12-02 se habían preparado Juan 4:1–27 y el análisis de las grabaciones anteriores.
- Los dos archivos de audio están en Descargas de fila4: Walter and Victor session 2.1 y Walter and Victor session 2.2. Se identificaron previamente como contenedores M4A sin extensión convencional. Su ubicación no equivale a consentimiento verificado para transferencia externa.
- La definición, validez y normalización de criterios quedó encomendada al hilo paralelo del operador. No se inventa ni aprueba aquí una taxonomía o fórmula de frecuencia.

### 20.3 Matriz de trazabilidad: instrucción → resultado → evidencia → estado

| ID | Instrucción literal / requisito | Resultado relacionado | Evidencia disponible en este ciclo | Estado real |
|---|---|---|---|---|
| I-01 | “ve construyendo la web app” | Se trabajó sobre apps/learning-lab en feat/learning-lab-pilot; sin cambios de código en este ciclo de documentación. | Checkout en f8e23ed; lint y build ejecutados. | Base existente; no se afirma nuevo desarrollo funcional en este turno. |
| I-02 | “súbela mediante localhost” | Servidor Next.js local iniciado y probado. | http://127.0.0.1:3000 respondió HTTP 200; /api/setup/status respondió HTTP 200. | VERIFICADO en PC10RCIF4EI4. |
| I-03 | “utilizar los filtros de interacción continua de GitHub… balance” | Se priorizaron comprobaciones locales rápidas de lint/build; no se esperó ni se simuló un ciclo de CI. | npm run lint y npm run build terminaron con código 0. No se consultó estado de GitHub Actions en este ciclo. | VALIDACIÓN LOCAL VERIFICADA; CI REMOTA PENDIENTE. |
| I-04 | “responsiva para iPhone y Android” | La rama contiene CSS responsive y layout adaptable según la implementación previa. | Build compiló; no se realizó prueba física ni viewport automatizada en iPhone/Android en este ciclo. | IMPLEMENTACIÓN EXISTENTE; VALIDACIÓN EN DISPOSITIVOS PENDIENTE. |
| I-05 | “subir las sesiones… El estudiante tiene dos sesiones… sesión 1, sesión 2” | Los dos audios de Walter siguen localizados; la aplicación incluye rutas de carga por partes y finalización. | Archivos en C:\Users\fila4\Downloads; build incluye /api/sessions/upload-init, /upload-part y /complete. | RUTAS COMPILADAS; CARGA REAL E2E PENDIENTE. |
| I-06 | “integración con Whisper mediante Groq… transcripción” | Se capturó la llave desde el portapapeles en el perfil autorizado y se configuró en .env.local. | Resultado remoto: longitud 56; lectura de vuelta coincidente; temporal eliminado; GET https://api.groq.com/openai/v1/models devolvió HTTP 200 autenticado. Nunca se imprimió el secreto. | CREDENCIAL CONFIGURADA Y AUTENTICADA. |
| I-07 | “transcripción fiel, tanto en inglés como en español” | La ruta de transcripción está presente en el build; la autenticación general de Groq ya funciona. | Build incluye /api/sessions/[sessionId]/transcribe; no se ha enviado aún el audio de Walter a Whisper en este ciclo. | INTEGRACIÓN REAL CON WHISPER Y FIDELIDAD BILINGÜE PENDIENTES DE PRUEBA. |
| I-08 | “criterio de corrección post transcripción” | El flujo de la aplicación incluye revisión de hablantes/segmentos; se mantiene la necesidad de conservar original y correcciones separadas. | Build incluye /api/sessions/[sessionId]/speakers; no se hizo una corrección cotejada contra audio real en este ciclo. | RUTA COMPILADA; CONTROL DE CALIDAD REAL PENDIENTE. |
| I-09 | “conjunto de criterios que el estudiante elige” y “estandarizados y refinados” | El brief y el prompt del hilo paralelo separan criterios originales, normalización propuesta y aprobación metodológica. | Correo leído; no hay lista inequívoca completa de criterios formales confirmada en ese correo. | OBJETIVO GENERAL IDENTIFICADO; CRITERIOS FORMALES Y VALIDACIÓN PENDIENTES DEL HILO PARALELO. |
| I-10 | “basado en los datos… y frecuencia” | No se introdujo fórmula ni taxonomía nueva. | La autenticación/build no prueban cálculo de frecuencia; definición de evento, oportunidades, unidad y comparabilidad sigue pendiente de decisión metodológica. | PRINCIPIO PRESERVADO; IMPLEMENTACIÓN DE FRECUENCIA PENDIENTE DE DEFINICIÓN APROBADA. |
| I-11 | “objetivos concretos” del estudiante | El sistema contiene un expediente/onboarding y análisis ligado a criterios; los objetivos confirmados se deben mantener separados de inferencias. | Ruta /api/students y /api/sessions/[sessionId]/analyze incluidas en build. No se ejecutó análisis de Walter. | RUTAS COMPILADAS; RECORRIDO REAL PENDIENTE. |
| I-12 | “candado” de “revisión docente” y “Hago anotaciones” | La app incluye endpoint de revisión y vista de reporte en el build. | /api/sessions/[sessionId]/review y /api/reports/[studentId] compiladas; no se envió informe real ni se guardaron notas de Walter en esta verificación. | RUTAS COMPILADAS; APROBACIÓN/NOTAS E2E PENDIENTES. |
| I-13 | “informe imprimible” | La interfaz/reportes está incluida en la implementación existente. | Build correcto; no se generó ni imprimió un informe con datos reales en este ciclo. | IMPLEMENTACIÓN AÚN NO VALIDADA CON UN CASO REAL. |
| I-14 | “estética sobria, neutral, minimalista” y “diez ciclos… cinco ciclos… otros cinco ciclos” | No se atribuyen ciclos ceremoniales que no se ejecutaron. | La compilación no prueba calidad estética; no se documentan 15 ciclos de autocrítica como realizados. | REVISIÓN ITERATIVA EXPLÍCITA PENDIENTE. |

### 20.4 Estado técnico del ciclo — 2026-12-02

- Equipo/identidad de configuración: PC10RCIF4EI4, CENTRAL\MantenimientoRCI.
- Repositorio: SeryMente/Language; rama feat/learning-lab-pilot.
- HEAD: f8e23edaa1e9e5a9b5ad2748e429b2abdf7c9502.
- La configuración local contiene exactamente una entrada GROQ_API_KEY; no se copia el valor a este documento, a Git, a logs ni a la conversación.
- Validación Groq: HTTP 200 en endpoint de modelos.
- npm run lint: código 0.
- npm run build: código 0; Next.js 16.4.6 compiló TypeScript, generó 15 páginas estáticas y las rutas API del MVP.
- Servidor dev iniciado; página raíz y endpoint setup devuelven HTTP 200.
- No se realizaron commits ni push para este registro en el momento de esta anotación. El árbol tenía un log local de servidor sin seguimiento; no se incorpora al repositorio.
- No se han subido ni transcrito los audios reales de Walter, ni se ha emitido un análisis, ni se ha producido un informe con datos reales. La autorización del operador para usar Groq no sustituye el consentimiento del estudiante que exige la aplicación antes de transferencia externa.
- No se declara finalización E2E, fidelidad perfecta, prueba física móvil ni estado verde de CI.

### 20.5 Siguiente recorrido E2E y bloqueos concretos

1. Completar el onboarding del estudiante con objetivos/criterios confirmados por el hilo paralelo; mantener formulaciones originales y propuestas separadas.
2. Verificar en la interfaz los consentimientos requeridos antes de cualquier transferencia de audio a Groq.
3. Cargar Sesión 1 y Sesión 2, conservar originales y hashes, y comprobar lectura de vuelta.
4. Transcribir con Whisper sin forzar un único idioma; conservar alternancia inglés/español y marcas temporales.
5. Revisar audio y transcripción, atribuir hablantes y corregir segmentos sin sobrescribir el original.
6. Analizar únicamente contra criterios activos y datos observables; no inventar fórmula de frecuencia mientras siga sin definición aprobada.
7. Exigir revisión docente, permitir anotaciones y guardar quién/cuándo revisó.
8. Verificar informe imprimible y, después, pruebas responsive de viewport/dispositivo.
9. Ejecutar CI remota o registrar explícitamente su ausencia antes de promover cambios.

La aplicación no debe presentar el caso como completado hasta que estos pasos se hayan ejecutado y sus resultados se hayan leído de vuelta.

### 20.6 Fe de actualización

Esta sección registra literalmente el brief y vincula cada requisito con evidencia observada, distinguiendo compilación, autenticación, disponibilidad local y flujo real aún no probado. La presente anotación se considera persistida únicamente después de completar git diff --check, lectura de vuelta, commit y push de esta rama. No modifica el propósito de ABDF ni aprueba decisiones pedagógicas.

### 20.7 Corrección tras inspección de rutas, UI y configuración runtime — 2026-12-02

Esta inspección posterior precisa el alcance del estado anterior; sustituye cualquier lectura implícita de “rutas compiladas” como “flujo funcional E2E”:

- GET /api/setup/status respondió HTTP 200 con authConfigured=false, driveConfigured=false, groqConfigured=true y maxAudioBytes=26214400.
- .env.local contiene las entradas VERCEL_OIDC_TOKEN y GROQ_API_KEY. No se encontraron entradas de autenticación ni credenciales OAuth de Google Drive. Los valores no se copian a este documento.
- src/lib/storage.ts usa Google Drive como almacenamiento de datos y audio; no contiene fallback de almacenamiento local. El botón de guardado de perfil indica “Guardar perfil en Drive” y el selector de audio se deshabilita cuando driveConfigured es false. Por tanto, localhost responde, pero el usuario todavía no puede completar onboarding/carga desde la interfaz en la configuración actual.
- El login responde 503 cuando getCredential() no encuentra los secretos del propietario; authConfigured=false confirma que este entorno no está listo para acceso autenticado.
- La ruta de transcripción comprueba consentimiento de grabación, almacenamiento y procesamiento externo, así como acceptedAt. No hay evidencia en el store actual de consentimiento del estudiante; no se ejecutó ni se debe forzar la transferencia de sus audios a Groq.
- El código de transcripción utiliza whisper-large-v3, verbose_json y granularidad por segmento. El campo GROQ_TRANSCRIPTION_LANGUAGE es opcional; no existe tal entrada en .env.local, por lo que esta instancia no impone el idioma inglés. Esto es configuración apta para autodetección, no garantía de fidelidad perfecta.
- El tipo Analysis y la interfaz inspeccionados no contienen un campo independiente teacherNotes. La revisión actual permite editar hallazgos y borradores de lección y marcar reviewed; no satisface todavía la anotación libre solicitada por el operador.
- GitHub CLI autenticado consultó gh run list para feat/learning-lab-pilot y devolvió una lista vacía. No se ha confirmado un resultado de CI remota para el commit documental.
- La comprobación HTTP previa de localhost sigue siendo válida: la raíz y /api/setup/status respondieron HTTP 200. Esto prueba disponibilidad de la interfaz, no que la aplicación esté lista para operar un expediente real.

Resultado actualizado: Groq autenticado y servidor local activo; build/lint aprobados. E2E permanece BLOQUEADO por configuración ausente de autenticación y Drive, y por consentimiento externo no acreditado. Además, anotaciones docentes libres y prueba real de Whisper/transcripción bilingüe quedan pendientes de implementación/verificación. No enviar audio ni crear consentimientos ficticios para cerrar artificialmente el flujo.

#### Persistencia de esta trazabilidad

- Registro literal y matriz inicial: commit 8e259e6543cda9b3f0d1a6e9b847c7815aa28c75.
- Esta corrección agrega el estado real descubierto después de aquella lectura de vuelta.


## 21. Plan de implementación Learning Lab + ABDF V1 — instrucción maestra del operador · 2026-12-02

### 21.1 Fuente, alcance y regla de ejecución

La instrucción maestra de Learning Lab + ABDF V1, recibida el 2026-12-02, establece el alcance funcional que rige este ciclo y las siguientes iteraciones. Este plan convierte sus 18 apartados en requisitos verificables y en una secuencia de implementación sobre el producto existente. No autoriza reconstruir el proyecto desde cero, eliminar capacidades existentes, inventar datos, introducir proveedores innecesarios ni publicar en producción sin autorización específica.

**Decisiones de ciclo confirmadas por el operador:**
- Trabajar sobre el repositorio existente `SeryMente/Language`, rama `feat/learning-lab-pilot`, aplicación `apps/learning-lab/`.
- Actualizar este documento central; no crear un roadmap ni una bitácora paralelos.
- Trabajar directamente sobre GitHub y mantener los cambios trazables mediante commits.
- Preparar y publicar una versión preliminar en Vercel Preview. No desplegar a Production. La instrucción posterior «No subas a Vercel aún» fue sustituida por la instrucción posterior y explícita «Trabaja ya directamente en GitHub y súbelo a Vercel; dame el enlace a la versión preliminar».
- La cuenta de acceso docente corresponde al operador, correo confirmado `the.willfreeman@gmail.com`, con la misma credencial temporal que ya fue configurada para el login del operador y cambio forzoso al primer ingreso. No guardar ni repetir la contraseña en este documento ni en Git.
- Estudiante piloto: Walter. El operador es el docente. Una cuenta compartida de propietario no equivale todavía a dos identidades/perfiles independientes ni a un sistema multiusuario.
- No subir audios, transcripciones, credenciales ni datos privados del estudiante al repositorio.

### 21.2 Requisitos trazables de producto

| ID | Requisito de la instrucción maestra | Resultado funcional exigido | Criterio de aceptación |
|---|---|---|---|
| M-01 | Reconocer arquitectura antes de modificar | Mantener Next.js App Router, TypeScript, Tailwind, servicios de Groq, seguridad y almacenamiento existentes. | Inventario real de rutas, modelos, secretos, Git y Vercel registrado; los cambios conservan funcionalidades previas. |
| M-02 | Criterios prominentes de Walter | Cuatro dimensiones visibles en el inicio del expediente: fluidez oral en español; narración; vocabulario; conjugación, especialmente pasado. Futuro como prioridad secundaria. | Cada criterio muestra formulación, fuente/fecha, estado de confirmación, prioridad, definición operacional editable, indicadores, hallazgos y objetivos asociados. |
| M-03 | Procedencia y confirmación | Distinguir el deseo de fluidez expresado directamente por Walter de los acuerdos documentados por Victor para narración, vocabulario y conjugación. | La UI no atribuye al estudiante citas del docente; el estudiante puede confirmar, corregir o solicitar cambios. |
| M-04 | Historial de criterios | Propuestas y versiones con estados Borrador, Propuesto, En revisión docente, En deliberación, Acordado, Rechazado y Sustituido. | Aceptar/rechazar una propuesta crea una nueva versión y no sobrescribe el origen ni criterios usados en reportes anteriores. |
| M-05 | Objetivos medibles | Separar objetivo general de objetivos de desempeño con tarea, conducta, contexto, evidencia, comparabilidad y condición de logro acordada. | Ningún umbral se inventa; objetivos con campos incompletos aparecen como borrador, no como acuerdo. |
| M-06 | Motor ABDF V1 | Flujo reutilizable configurable por criterios: validar fuentes, atribuir hablantes, extraer evidencia, identificar oportunidades, priorizar, proponer estrategias y generar un reporte. | Toda observación conserva sesión, segmento, tiempo, hablante y versión de criterio; desconocido no cuenta como producción del estudiante. |
| M-07 | Relación entre criterios | Tratar narración como capacidad central; fluidez, vocabulario y tiempos pasados como dimensiones que contribuyen al desempeño narrativo. | El reporte explica relaciones entre dimensiones y no fabrica cuatro asignaturas inconexas. |
| M-08 | Medición válida | Diferenciar ocurrencias, oportunidades elegibles, recurrencia y persistencia. | No calcular tasas sin denominador; N/A para denominador cero. Pausas acústicas y velocidad requieren audio y hablante fiable; no se derivan solo del texto. |
| M-09 | Groq y regeneración | Reutilizar la llave existente, solo en servidor; permitir nuevos análisis cuando cambie audio, transcripción, criterios o versión del algoritmo. | Cada intento guarda modelo, versión del algoritmo, criterios y transcripciones de entrada, resultado/error y estado de revisión; el fallo no se presenta como éxito. Sin cuotas internas artificiales. |
| M-10 | Procesamiento de transcripciones extensas | Procesamiento por bloques con offsets y contexto preservados. | Todos los bloques quedan cubiertos y asociados a rangos temporales; no se descarta texto en silencio. |
| M-11 | Estrategias y práctica | Estrategias con hallazgo, objetivo, ejercicio, pasos, materiales, evidencia y método de comparación. | La IA propone; docente y estudiante deliberan. Estados Propuesta → Revisión docente → Deliberación → Acordada → En práctica → Evaluada. |
| M-12 | Ciclo de progreso | Hallazgo → estrategia → ejercicio → nueva grabación/producción → análisis → comprobación. | El progreso se establece por evidencia comparable revisada, no por número de ejercicios realizados. |
| M-13 | Expediente y sesiones | Perfil, criterios, objetivos, audios, transcripciones originales/corregidas, reportes, hallazgos, estrategias, prácticas, anotaciones e historial. | Admite Sesión 1, Sesión 2 y futuras sesiones sin cambiar el esquema; conserva originales y SHA-256. |
| M-14 | Audio y lector de transcripción | Reproductor con play/pause, duración y seek; segmentos temporizados, hablante y salto al tiempo correspondiente. | Original de Whisper, corrección validada e interpretación IA permanecen separadas. Sincronización visual se implementa cuando los timestamps lo permitan. |
| M-15 | Docente y estudiante | Perfiles y experiencias diferenciadas, control de acceso por relación docente-estudiante y datos personales mínimos. | Docente solo accede a asignados; un estudiante nunca puede leer recursos de otro. Email se cambia mediante verificación/autenticación existente. |
| M-16 | Inbox/chat | Conversaciones privadas entre participantes, mensajes, tiempo, no leídos e historial. | Tiempo real si el stack ya lo ofrece; de lo contrario, alternativa mínima documentada, sin proveedor de pago innecesario. |
| M-17 | Experiencia | Diseño sobrio, neutral, minimalista, responsive; criterios y objetivos visibles primero. | Inicio docente y estudiante priorizan tareas pendientes y el ciclo de aprendizaje, no tarjetas estadísticas decorativas. |
| M-18 | Seguridad, despliegue y pruebas | Validación de archivo/MIME/tamaño, autorización por rol, secreto Groq seguro, storage privado, build y aceptación E2E. | No publicar secretos, audio ni transcripciones en Git/logs; pruebas registran PASS/FAIL/BLOCKED y no simulan funciones ausentes. |

### 21.3 Criterios específicos del piloto Walter

Se precargan como líneas de trabajo con procedencia y estado explícitos, no como diagnósticos ni como umbrales ya ratificados:

1. **Fluidez oral en español** — objetivo general que Walter expresó directamente; formulación de origen conservada: «Y si tengo mucho ganas para hablar más fluidamente en español.» Estado: expresado por el estudiante; definición operacional pendiente de acuerdo.
2. **Narración de historias en español** — acuerdo documentado por Victor, no cita directa de Walter: contar historias con mayor fluidez y efectividad. Capacidad central propuesta para el piloto; confirmar con el estudiante.
3. **Ampliación de vocabulario** — interés atribuido a Walter por la documentación/correo del docente; confirmar formulación y ejemplos.
4. **Conjugación verbal, especialmente tiempos pasados** — interés atribuido/documentado por el docente; confirmar alcance y unidades de observación.
5. **Tiempos futuros** — interés de prioridad secundaria; no elevarlo por encima de los cuatro criterios principales sin acuerdo.

Intereses temáticos (Biblia, cocinar y deportes) son contextos para conversar, no criterios de evaluación por sí solos. El ejemplo de narrar Juan 4:1–27 sin leer se mantiene como objetivo de desempeño candidato, que debe adaptarse y acordarse tras revisar las grabaciones.

### 21.4 Archivos de audio identificados en Descargas de FILA4 — inventario del ciclo

El operador confirmó la correspondencia:
- Sesión 1: `Alameda Miguel Hidalgo.m4a`.
- Sesión 2: `Walter and Victor session 2.1` seguido de `Walter and Victor session 2.2`.

Evidencia técnica local observada:
- `Alameda Miguel Hidalgo.m4a`: 7,837,559 bytes; cabecera ISO BMFF/MP4; SHA-256 `7D066E9504F6544FB2318CF9D43AB223C91CFD94F4A9BC9E960581B72023C97E`.
- Fragmento 2.1 sin extensión: 7,286,219 bytes; cabecera ISO BMFF/MP4; SHA-256 `BEA7BD9CA1F9192C21990F116F283F79FFD7CB883A19AEF173C0BAFF3D02399F`.
- Fragmento 2.2 sin extensión: 3,578,771 bytes; cabecera ISO BMFF/MP4; SHA-256 `8B0E32B94A4440734A8FC88AD05F8C272863ED65510E4F034AEDA442A2447233`.
- También existen dos MP3 preparados en Descargas: `Walter-and-Victor-session-2_1.mp3` (16,345,467 bytes, aproximadamente 37:18.912) y `Walter-and-Victor-session-2.mp3` (8,045,631 bytes, aproximadamente 18:17.928). Ambos se inspeccionaron por frames MPEG Layer III, 16 kHz.
- Derivado local creado: `Walter-Victor-session-2-combined.mp3`, concatenado en orden 2.1 → 2.2; 24,390,819 bytes; duración calculada 3,336.840 s (55:36.840); frames de salida = suma de frames de ambas fuentes; SHA-256 `80194c2587ba5103aea5e9f0f88652b8965e413c71776b4bfc483822fed3e82d`.
- El ensamblado es por concatenación de tramas MP3 compatibles (MPEG-2 Layer III, 16 kHz); no hubo recodificación. Los originales quedaron intactos. El derivado no se subió a GitHub ni a Vercel.
- La equivalencia acústica exacta entre los MP3 preparados y los M4A originales no se ha verificado mediante reproducción ni decodificación comparativa. La sesión 1 no se ha transcodificado. No usar nombres/tamaños como sustituto de consentimiento del estudiante ni de validación de contenido.

### 21.5 Secuencia de implementación dentro del producto existente

**P0 — versión preliminar operable y verificable**
1. Mantener el acceso docente del operador con correo `the.willfreeman@gmail.com`, hash scrypt, cookie HttpOnly/HMAC, secreto aleatorio y rotación obligatoria al primer ingreso.
2. Mantener la entrada de audio manual para dos sesiones y futuras sesiones; mostrar estado real de carga, tamaño, MIME, SHA-256 y estado de persistencia.
3. Reparar el conflicto de alcance actual: la UI simplificada de `src/app/page.tsx` solo conserva los `File` en memoria, mientras los endpoints antiguos de subida dependen de Drive, que no está conectado.
4. Reutilizar `src/lib/groq.ts`, rutas de transcripción/análisis existentes y validadores de dominio antes de crear endpoints nuevos.
5. Mostrar criterios Walter prominentemente, con procedencia/confirmación; habilitar propuestas y conservar versiones antes de tratar criterios como activos.
6. Implementar o conectar el lector de segmentos con tiempo/hablante y el gate de revisión docente con anotaciones persistentes.
7. Generar reporte versionado y estrategias como propuestas; exigir revisión docente.
8. Probar build, lint, login, audio upload, transcripción, análisis y reporte con fallos declarados. El consentimiento del estudiante debe estar comprobado antes de cualquier transferencia a Groq.

**P1 — colaboración docente-estudiante**
1. Identidades separadas docente/estudiante y relación asignada; RBAC y aislamiento por estudiante.
2. Confirmación/propuesta/historial de criterios y objetivos, con estados de deliberación.
3. Estrategias acordadas, práctica nueva, evidencia longitudinal y comprobación comparable.
4. Perfiles mínimos y cambio seguro de email.
5. Inbox/chat privado, no leídos y mecanismo de actualización en tiempo real o polling documentado.

**P2 — robustez y escala metodológica**
1. Procesamiento extenso por chunks con offsets y trazabilidad total.
2. Rúbricas y reglas de frecuencia generales aprobadas, sin hardcodear a Walter.
3. Versionado del algoritmo, transcripción, criterios y reporte.
4. Validación de Safari/iPhone, Chrome/Android y escritorio.
5. Revisión de accesibilidad, seguridad, retención y mecanismos de borrado/revocación.

### 21.6 Estado técnico observado al iniciar este ciclo — no inferir aceptación E2E

- Rama local: `feat/learning-lab-pilot`; base remota documentada hasta el commit `1798444cd198ac73e5418336f53a6bd21ecc6d21`.
- Cambios locales sin commit observados: `apps/learning-lab/src/app/api/auth/change-password/route.ts`, `apps/learning-lab/src/app/api/auth/login/route.ts`, `apps/learning-lab/src/app/api/setup/status/route.ts`, `apps/learning-lab/src/app/page.tsx`, `apps/learning-lab/src/lib/security.ts`.
- La versión local de auth fue probada: `GET /api/setup/status` devolvió `authConfigured=true`, `localOnly=true`, `groqConfigured=true`, `driveConfigured=false`; login de `walter` devolvió HTTP 200, sesión cookie emitida y `forcePasswordChange=true`. El correo `the.willfreeman@gmail.com` quedó asignado como alias de la misma cuenta propietaria/operador; no existe aún cuenta separada `teacher` y `student`.
- El hash scrypt en `.env.local` requiere escapar signos dólar en el archivo para la expansión dotenv de Next.js. La lectura de vuelta se verificó y el login respondió correctamente después del reinicio.
- La nueva UI está en modo temporal sin persistencia de expediente. Seleccionar un archivo no equivale a subirlo. Drive permanece desconectado; endpoints previos de `upload-init`/ `upload-part` dependen de ese servicio.
- La llave Groq existente permanece en `.env.local`; se preservó sin imprimir ni volver a solicitarla.
- Lint/build habían terminado correctamente antes de este plan, pero las últimas modificaciones y el estado final de este documento deben volver a validarse antes del push y del deployment.
- Vercel CLI 62.0.0 está autenticada en la cuenta/equipo Hobby `victorhugotorresmendez-8991s-projects`. El proyecto existente `learning-lab` tiene ID `prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5`, Node 24.x y root directory reportado como `.`; hay un deployment Production anterior Ready, URL `https://learning-660fd9ekx-victorhugotorresmendez-8991s-projects.vercel.app`. No crear otro proyecto ni tocar proyectos KHORA.
- La API Vercel de creación/proyecto falló por permisos 403 y el listado API MCP no encontró el proyecto; el CLI sí lo inspecciona. Resolver la vinculación mediante el CLI autenticado, verificar root y destino Preview, y nunca asumir que `--target preview` resultó en Preview sin inspeccionar el deployment.
- No se ha configurado todavía almacenamiento persistente de audio remoto compatible con Preview. No introducir un Blob store ni recurso facturable sin comprobar autorización/costo; no desplegar una UI que aparente guardar audios si solo los mantiene en RAM.
- No se ha subido ningún audio a GitHub/Vercel ni se ha procesado con Groq. Consentimiento externo aún no verificado.

### 21.7 Pruebas de aceptación y definición de «listo»

El ciclo P0 solo puede declararse operativo cuando se verifiquen, con read-back, los escenarios aplicables de:
1. Login por correo/usuario docente y cambio forzoso de contraseña.
2. Expediente Walter y cuatro criterios prominentes con sus fuentes.
3. Propuesta de cambio y versionado/historial.
4. Carga real de sesión 1 y derivado consolidado de sesión 2; los originales conservan SHA; la persistencia se lee de vuelta.
5. Audio reproducible y transcripción completa segmentada; saltos temporales funcionan o se marca limitación real.
6. Hablantes estudiante/docente/desconocido; solo intervenciones confirmadas del estudiante entran a conteos.
7. Consentimiento válido antes de upload externo o análisis Groq; no se inventa aceptación.
8. Análisis reproducible por versión, evidencia verificable, limitaciones y oportunidades no observadas diferenciadas.
9. Reporte vinculado a criterios y revisable; anotaciones docentes guardadas.
10. Estrategia derivada de hallazgos, decisión docente/estudiante y nueva producción para comparar.
11. Lint/build y pruebas locales; preview inspeccionada con target=preview y URL verificada.
12. Datos y secretos excluidos de Git; ningún despliegue Production salvo autorización separada.

El éxito de un build no es éxito E2E. Un preview preliminar puede publicarse con advertencias explícitas sobre datos, persistencia y funciones no probadas; no debe anunciarse como plataforma ABDF V1 completa.

### 21.8 Registro del ciclo y salida esperada

- Documentar commits, hashes de blobs/read-back, pruebas y estados reales en este mismo archivo.
- Subir código y documento a `feat/learning-lab-pilot`; no mezclar con `main` salvo PR aprobada.
- La versión preliminar autorizada es Vercel Preview solamente. Registrar commit desplegado, target, estado, URL y limitaciones. Producción permanece intacta.
- Si storage/consentimiento/roles separados/inbox no quedan listos, declararlos BLOCKED o PENDING; no simularlos.


### 21.9 Resultado comprobado de la versión preliminar · 2026-12-02

- Código sincronizado en GitHub: rama `feat/learning-lab-pilot`, último commit de aplicación `65476fa0a442dff432f4cd0500929d5ef356d25d`; commit anterior de autenticación/UI `8023597aa7cf739808e64b1147f132d2abe1519e`; commit de este plan `8c31a9857f13c252f526304fc061619fd19426d0`.
- Árbol local verificado limpio tras ambos push. No se añadieron audios, archivos de entorno, secretos ni credenciales a Git.
- `npm run lint`: código de salida 0.
- `npm run build`: código de salida 0; 15 páginas estáticas generadas y rutas API compiladas. Persiste una advertencia Turbopack en `src/lib/security.ts`: acceso dinámico al filesystem provoca tracing del proyecto completo. No bloqueó build.
- Deployment preliminar creado por Vercel CLI desde `apps/learning-lab/`, comando con target explícito `preview`. URL: https://learning-bjmtn9801-victorhugotorresmendez-8991s-projects.vercel.app
- Inspección CLI de solo lectura verificó: deployment ID `dpl_BFHy6p521whmF7cmTtzGHKiGGdSJ`, target `preview`, estado `Ready`, build de 13 segundos. No se ejecutó `--prod`, no se reasignó el alias de producción y no se modificó el proyecto KHORA.
- Vercel informa Deployment Protection activa con Vercel Authentication. La API de integración Vercel no pudo resolver este proyecto/deployment (404), por lo que no se generó un enlace temporal de acceso compartible mediante esa integración. La URL directa requiere autenticación Vercel del equipo. No se desactivó la protección.
- Antes del deploy, `vercel env ls` devolvió `No Environment Variables found` para el proyecto. La copia local `apps/learning-lab/.env.local` sí conserva las variables de Groq y el login; no se debe asumir que se transfirieron a Vercel. El intento de provisionar secretos exclusivamente en Preview quedó pendiente de aprobación del panel de revisión RDC.
- Consecuencia: la URL preliminar está publicada y lista como deployment, pero el login de la aplicación no está verificado en Vercel y puede responder “cuenta no configurada”. La pantalla de cambio obligatorio de contraseña guarda actualmente el hash en archivo local; no hay persistencia remota duradera para credenciales en funciones serverless. No afirmar que el acceso docente o el flujo de cambio de contraseña ya funciona en Preview.
- Carga de audio: el deployment no incluye los audios privados ni el MP3 derivado. Las sesiones siguen sin carga persistente en Vercel. La UI actual permite seleccionar archivos en memoria de pestaña; las rutas anteriores de carga dependen de Google Drive desconectado.
- Vercel permanece en Preview. No se autorizó despliegue de producción.

## 22. Replanificación de onboarding y desarrollo incremental — 2026-12-06

### 22.1 Mandato y alcance

Instrucción del operador del 6 de diciembre: «que el jueves a las 10 de la mañana sea la última entrega para que podamos discutirla en la reunión de las 11»; «organiza la lista de requerimientos versus lo que ya se tiene, actualiza cualquier cosa que hayamos añadido de manera extraordinaria y vamos planeando una nueva secuencia de desarrollo que se yuxtaponga a la secuencia de correos de onboarding». Fecha límite: jueves 10 de diciembre de 2026, 10:00, hora de Querétaro (UTC-6). Reunión propuesta a las 11:00, no confirmada por el estudiante en este corte. No se altera el objetivo pedagógico. La secuencia revisada sustituye el plazo anterior de 24 horas, no el contenido comprometido en Discover / Understand / Evolve. LAN-103: ningún correo o reprogramación sin autorización expresa del operador. No reactivar envíos antiguos; el borrador de extensión de 24 horas queda desactualizado y retenido, sin envío. El correo de propuesta de reunión bilingüe consta enviado por el operador (Gmail 1a24c9c84f50e49a). Prácticas narrativas 1/3 y 3/3 enviadas; práctica 2/3 en borrador. Esta secuencia pedagógica es distinta de las tres experiencias de onboarding. Acceso personal enviado el 5 de diciembre a las 17:22 (Gmail 1a248847f7b19c6a); no consta confirmación de primer ingreso. Roadmap original español e inglés, Gmail 1a2436506d7947d2 y 1a243667491e2a79. Respuesta del estudiante: 5 de diciembre 17:17 (Gmail 1a24880e15d0ec43), trabaja durante la semana y propone jueves o viernes.

Identidad documental recuperada: ABDF `local:Language/default`, OCP v0.1.0, rama 5c7baf80a5b18c81c79ce16a47329dcaa164899c. Directorio central, SAM, CDD completo y vínculo vigente INT-63 no acreditados en PC-14 ni GitHub en este corte: retoma documental condicionada (R4); no se transfiere titularidad ni se sustituye corpus. Delta de planificación limitado, sin modificación de código, configuración, cuentas o producción. Se conserva el documento central y los identificadores M-01 a M-18. PC-14 / perfil PC 13 accesible vía RDC, DeepFreeze, sin CLI Vercel/git/gh ni copia de proyecto detectada; GitHub nube para construcción y validación. Fila4 no disponible; recuperar retorno Astra/Codex cuando vuelva a estar accesible (objetivo martes 8), sin asumirlo disponible automáticamente.

### 22.2 Base verificada y matriz de brechas

Base de trabajo Discover: d5dcc2c93cb34c1a1c1a730c0489f119cc192b11, PR #24, CI 47582277222: lint, TS, unitarias, branding/contraste, build, 18 grupos HTTP y navegador Secure Delivery aprobados con fixtures aisladas. No equivale a certificación productiva. Secure Delivery, PR #21, 4aedc51f58127b16470a9196686ea5ac76989ae2; rutas /entrega y /practica públicas HTTP 200; operador confirmó prueba de enlace de un solo uso. El logo público observado conserva azul #2449B4: marca marino nueva no desplegada. No consumir el enlace real del estudiante ni probar su contraseña. La versión productiva exacta y el acceso al proyecto Vercel learning-lab (ID histórico prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5) deben acreditarse antes de promover; no crear duplicados ni retroceder una versión activa. Mantener acceso, credenciales, enlace y datos vigentes.

| Requisito existente | Evidencia disponible | Brecha / aceptación |
|---|---|---|
| M-01 arquitectura | Next.js, GitHub, Drive/Groq existentes, CI aprobada | Acreditar revisión productiva, permisos y rutas sin añadir infraestructura. |
| M-02/03/04/05 objetivos y criterios | PilotGoalsPanel, /api/goals, criterios y propuestas/acuerdo/versiones | Confirmar expediente real autorizado, fuentes, campos y objetivo publicado; no inventar umbrales. |
| M-06/07/08 motor y medición | motor-d02, rúbricas, observaciones, corridas privadas, cálculo determinista y exclusiones | Reproducir/corregir los cinco defectos de Astra; evidencia atribuida, cobertura, comparabilidad, denominadores válidos, narración central. |
| M-09/10 Groq y bloques | Cliente Groq y rutas transcribe/analyze/review/speakers existentes | Acreditar consentimiento, servicio real, cobertura temporal total, hablantes, versiones y revisión; no declarar ruta igual a flujo operativo. |
| M-11/12 estrategias y progreso | D02 intervenciones, transferencia, seguimiento y referencia/variante en repositorio; UI docente privada | Validar flujo completo, nuevas producciones, aprobación docente y publicación selectiva al estudiante; no progreso ficticio. |
| M-13/14 expediente y audio | Captura/importación, escucha previa, muestras, historial y audio; ruta de transcripción | Cotejar originales autorizados, reproducción, integridad y lectura de vuelta de sesiones; sincronizar segmentos y atribución revisada. |
| M-15 roles | Login separado, vista docente de consulta LAN-99 / PR #9 | Confirmar aislamiento y flujo de cambio de contraseña sin tocar la cuenta real. |
| M-16 comunicación | Vocabulario/contexto y feedback por fragmento, panel exchange | Verificar si satisface el requisito original de inbox privado/no leídos; no afirmar chat general operativo. |
| M-17 experiencia | PR #18 marino, PR #24 integración validada | Publicar candidato exacto, probar móvil/escritorio, recuperar prototipos y 16 iconos finales; no confundir la marca anterior con retorno final de Astra. |
| M-18 seguridad y aceptación | CI, tests de rol y entrega segura | Smoke productivo y read-back con cuentas de prueba autorizadas; protección de originales, no datos ni secretos en Git. |

Adiciones extraordinarias (no expandir alcance): (a) Secure Delivery de un solo uso, V2, cifrado navegador, revocación, caducidad y limpieza acotada; mantener compatibilidad con enlace existente. (b) Recuperación de contraseña LAN-104/105, PR #23, 40d396d5d603dd75e5932cb0c9065de6c7c26003, CI 47540251399 (PostgreSQL aislado real, correo sintético, Chromium); NO activada en producción. Requiere proveedor y buzón autorizados, base dedicada sin costo, rol mínimo, identidad verificada, revisión de seguridad, staging, aceptación y reversión compatible. Mínimo ocho caracteres solicitado: excepción de seguridad respecto a recomendación de factor único; no rebajar contraseña activa sin revisión. (c) LAN-99 vista docente no impersonante; controles de estudiante deshabilitados. (d) D02 atomicidad, duración Opus, exportación privada/reproducción y ensayo referencia-variante ya construidos en ramas PR #10–14; mantener límites de publicación. (e) Branding coherente plataforma/correos: marino, blanco frío, gris azulado/grafito, sin café/mostaza, logotipo/iconos, tono sobrio, profesional, neutro, amigable; onboarding bilingüe salvo excepción expresa. (f) correo de recuperación es transaccional iniciado por titular, no secuencia de marketing, y no activa ningún correo pedagógico.

Retorno Astra/Terra 4 diciembre: informe de 31m52s, 21 archivos, +849 neto, 25 priorizados de 232 requisitos (38 históricos no sumar), cinco defectos. El corpus individual y ZIP original ABDF-ASTRA-20261204-RETOMA / RETORNO-ASTRA-TERRA-20261204 no recuperados; no inventar los 25 IDs ni afirmar cumplimiento. DF-01 doble conteo de producción, DF-02 pérdida de reapertura al segundo relapse, DF-03 exclusiones invisibles, DF-04 bloqueo de nueva intervención después de dos recaídas, DF-05 diagnóstico cambia al renombrar ID con orden igual. Construir pruebas de regresión en base actual, verificar fallo antes de corregir y PASS después. El retorno visual reporta 139 px menos desplazamiento del historial estudiante y 336 px de gráfica docente en prototipo 1440x900; son resultados de prototipo, no producción. Preservar reintento con misma consigna, vista docente no interactiva, silueta de marca, tipografía, iconos, accesibilidad y comparación antes/después.

### 22.3 Secuencia propuesta (hora local) — desarrollo, publicación y comunicación

| Corte | Trabajo y criterio de salida | Comunicación |
|---|---|---|
| Domingo 6, 18:00 | Discover: desbloquear acceso Vercel autorizado, verificar candidato contra producción, desplegar solo si no hay regresión, probar rutas y experiencia de primer acceso/objetivos/grabación/escucha/compartir. Si no se acredita despliegue, conservar producción. | No repetir el correo de contraseña. Actualización breve del calendario solo tras aprobación y con capacidades realmente disponibles. |
| Lunes 7, 18:00 | Understand, primera porción: expediente, originales autorizados, historial, vocabulario contextual, reproducción, feedback docente por evidencia. Validar transcripción/revisión con material autorizado si disponible. Escribir reproducciones de DF-01–05 y resolver deterministas sin esperar Codex. | Borrador experiencia 02: anuncia solo lo probado; si mapa/IA no están listos, describirlo explícitamente como parcial o retener correo. |
| Martes 8, 18:00 | Si Codex y los archivos vuelven, recuperar ZIP, 21 cambios, inventario 25/232 y activos finales; cotejar SHA, delta y CDD. Integrar únicamente mejoras superiores verificadas, evitar rehacer trabajo. Cerrar DF-01–05 y ruta pedagógica de Understand. | Publicación de Understand completa cuando esté habilitada; si se envió porción parcial, una continuación breve y autorizada, sin duplicación. |
| Miércoles 9, 18:00 | Evolve: diagnóstico revisado, frecuencia/recurrencia y prioridad, intervención, ejercicio nuevo, transferencia y reporte publicable; validar original a informe con evidencia real consentida, estado sin datos transparente. Validar regresión, rol, almacenamiento, móvil y escritorio. Congelar candidato final para no introducir regresiones la última mañana. | Preparar experiencia 03 y guía de reunión; no enviar aún. |
| Jueves 10, 09:00–10:00 | Smoke final, versión exacta, rutas y acceso preservados, revisión de evidencias y pendientes reales; última entrega 10:00 como plazo fijado, sin ocultar brechas. | Entrega final Evolve bilingüe a las 10:00 únicamente con aprobación expresa; reunión propuesta 11:00, pendiente de confirmación. |

Los horarios intermedios son propuesta operativa, no promesas externas. No se fusionan PR ni se despliega automáticamente por calendario. Criterio de publicación: funcionalidad en dominio de Walter + evidencia + privacidad/consentimiento + ausencia de regresión + capacidad de reversión compatible. Si un requisito no supera la compuerta, retenerlo o explicitar la limitación; no comprometer el acceso ni presentar datos sintéticos como reales. Prioridad P0: acceso y persistencia, cumplimiento de roadmap, cinco defectos, publicación de evidencia revisada. UX y calidad se trabajan transversalmente sin bloat. No implementar generalización multiusuario, nuevas pantallas o proveedores fuera de CDD. La recuperación puede evolucionar separadamente y no debe bloquear el resto del onboarding ni activarse sin sus precondiciones. Si el jueves faltan producciones nuevas, mostrar estado inicial y plan acordable, no inventar progreso.

### 22.4 Próximo paso y control

Iniciar por recuperar acceso autorizado de Vercel en PC-14, verificar revisión actual y continuidad de acceso del estudiante; en paralelo lógico, utilizar GitHub nube para reproducciones D02 y composición del expediente. Mantener la secuencia de correo como borradores sujetos a LAN-103. Reconciliar este delta con el CDD completo y retorno de Astra cuando disponibles; no sustituye directorio, SAM, autoridad o fuente original. No hay autorización para enviar el borrador de extensión antiguo ni programar nuevos correos. Este cambio es documental y no altera SHA certificado de PR #24.


### 22.5 Corte de cobertura de construcción tras ciclo intensivo 5 — 2026-12-06

Cotejo por requisitos originales §21.2, no porcentaje de terminación ni aceptación productiva. Base certificada del producto: a4a51e7755c932c8d4584c1cdcc6c6f3b676fda4, [PR #29 draft](https://github.com/SeryMente/Language/pull/29), [CI 47709193318 SUCCESS](https://github.com/SeryMente/Language/actions/runs/47709193318): 103 unitarias, 10 PostgreSQL aislado, 24 HTTP del flujo, 7 HTTP recuperación, 10 escritorio recuperación, Chromium Secure Delivery y workspace 390×844/1440×900. Evidencia exclusivamente sintética o infraestructura de prueba aislada. La extensión de aviso solo lectura d6422e2275eafecb60759c066f8bf97612deb754 sigue separada hasta certificar CI 47709615303. Referencia persistente de ejecución: frentes/abdf/OBJETO-CANONICO.md §22.12, candidato documental b97ab9e3236b67f6f33fa377e23f62c62d77e744. Las fuentes íntegras del CDD, SAM y 232 requisitos individuales, así como los activos Astra, permanecen pendientes; no confundir las 68 subáreas reconstruidas con matriz original.

| ID | Construcción comprobable en candidato | Brecha material de construcción, cotejo o aceptación |
|---|---|---|
| M-01 | Aplicación Next/TS existente; almacenamiento Drive y Groq reutilizados, pruebas y GitHub cloud. | Inventario y acceso al deployment efectivo; no se certifican permisos, configuración o infraestructura productiva. |
| M-02 | Marco inicial editable de cinco dimensiones, procedencia, prioridad, definición observable; historial y evaluación configurable. | El marco es propuesta genérica; recuperar fuente real por criterio, hacer prominentes objetivos efectivos y evidencia de cada uno, confirmar con Walter. No publicar prematuramente. |
| M-03 | Procedencia explícita, revisión/rechazo, contrapropuesta, deliberación y acuerdo. | Registrar cita y fecha reales de §21.3 con fuente y confirmación, no atribuir los criterios documentados por docente a una cita estudiantil. |
| M-04 | Propuestas, revisión, rechazo, acuerdo, versión publicada, historial, atomicidad de escritura y reintento. | Preparar anclas en proveedor autorizado; comprobar historial real y no volver a escritor legado. |
| M-05 | Campos tarea/conducta/contexto/evidencia/comparación/criterio, publicación exige acuerdo exacto. | Acordar definición operacional real; no sustituir por umbral arbitrario o fixture. |
| M-06 | Originales acreditados, hablante revisado, motor D02 v2 y DF-01–05, exclusiones, hallazgos privados con cita temporal y vínculo optativo a observación docente. | Cotejar exactitud lingüística y cobertura de evidencia real, completar evaluación real con consentimiento; no puntuación automática IA. |
| M-07 | Taxonomía siete áreas y relaciones por coobservación de intervalos elegibles. | Interpretar contribuciones al relato con evidencia y revisión docente; no confundir coobservación con causalidad; cotejar reporte y criterios específicos del piloto. |
| M-08 | Denominador elegible, N/A sin oportunidades, frecuencia/recurrencia, comparabilidad, retención/reapertura, exclusiones. | Medidas acústicas de pausa/velocidad no acreditadas ni deducibles del texto. Construcción específica pendiente si corresponde al requisito exacto; exige original y hablante fiable, definición/unidad y evidencia. |
| M-09 | Reserva de intentos, autorización por operación, resultado/error, modelo y procedencia de entradas, reintento confirmado y revisión. | Validar proveedor Groq real autorizado y límites/costos efectivos; no activar por defecto ni simular entrega. |
| M-10 | Partición determinista revisada con cotas, offsets y contexto previo no contabilizable; estado de cobertura. | Validar transcripción extensa real autorizada y revisar todos los bloques; documentar fallos/partes no cubiertas, no anunciar cobertura total por intentos. |
| M-11 | Plan con objetivo, fundamento, pasos, materiales, evidencia, comparación y medida de éxito; acuerdo/solicitud de ajuste, práctica e intervención realizada. | Cotejar ciclo con necesidad real y estados exactos del corpus, no presumir deliberación ni ejecución. |
| M-12 | Captura vinculada al acuerdo, recibo, observación posterior con identidad y comparabilidad; series longitudinales revisadas. | Nuevas producciones reales y evaluación válida; cadenas D02/pedagógica separadas, no afirmar transacción ACID entre ellas. |
| M-13 | Expediente, originales SHA, sesiones, notas privadas versionadas incluso sin objetivo, historial e informe. | Acreditar importación de los originales reales y privacidad/consentimiento, no sustituir por audio sintético. |
| M-14 | Audio original, seek temporal por segmento/hallazgo, hablante, Whisper original y corrección separada. | Aceptación de salto/sincronía visual y audio real, especialmente formatos/dispositivos; no fingir que reproducción de fixture certifica Safari o audio real. |
| M-15 | Roles separados, aislamiento HTTP multiestudiante, preview docente no impersonante, correo con verificación de ambos buzones y revocación en PostgreSQL aislado. | Mantener alcance de piloto y asignaciones vigentes; habilitación de migraciones, proveedor, cuentas y entrega real requiere autorización; no generalizar multiusuario. |
| M-16 | Inbox privado, mensajes, recibos de lectura, decisiones, historial, sondeo 30 s solo visible y cadena atómica compartida. | Prueba real de proveedor y anclas; controlar cotas explícitas sin pérdida de historial; no agregar proveedor de pago. |
| M-17 | Jerarquía de objetivos, evidencia, conversación y reporte, responsive Chromium y marino integrado. | Recuperar activos visuales exactos Astra, comprobar flujo real Safari/iPhone y Android/Chrome, accesibilidad y comparación antes/después. Aviso de escritura pausada aún candidato separado. |
| M-18 | CI exacta, build, roles, integridad SHA, validadores, almacenamiento privado, Secure Delivery y recuperación probados aisladamente. | Smoke real autorizado, permisos y secretos de alcance mínimo, consentimiento y read-back, política de retención/revocación, respaldo/rollback y proveedor real. No merge/despliegue sin mandato. |

**Orden de atención siguiente:** certificar extensión de disponibilidad de escritura; mantener PR #29 íntegramente aprobada como respaldo; abordar solo brechas construibles de M-07/M-08/M-14 con evidencia y criterio comprobado, sin duplicar motor; recuperar fuentes originales cuando accesibles; separar preparación técnica de activación real. Mantener plazo jueves 10 a las 10:00, LAN-103, ningún correo y ninguna intervención sobre producción/cuenta de Walter. Retoma R4 condicionada sin transferencia de titularidad.


### §22.6 — Delta certificado de cobertura · ciclo 6 (2026-12-06)

Conservar la matriz M-01–M-18 de §22.5. Actualización parcial por evidencia exacta; no porcentaje del corpus original de 232.

| Requisito | Cobertura nueva acreditada | Límite y pendiente |
|---|---|---|
| M-07 | Relaciones narración/otra dimensión basal coobservada, comparable y elegible; selección docente de ambos grupos, interpretación y límites, proyección privada segura al estudiante. | No causalidad ni diagnósticos automáticos. Falta prueba de formularios dedicados en navegador y validación pedagógica real. |
| M-08 | Medición manual opcional y versionada de palabras/minuto del turno y pausas internas sobre original, SHA/intervalo y atribución revisados; umbral declarado, sin duplicar motor. | No inferencia de pausa desde huecos Whisper; no velocidad articulatoria, nota, comparación de métodos heterogéneos ni datos reales inventados. |
| M-14 | Sincronía audio/segmento con límites semiabiertos, solapamientos, huecos, localizar manualmente, limpieza al cambiar fuente; prueba Chromium con WAV generado. | No certificación ASR, audio real, Safari/iPhone ni Android físico. |
| M-12 / M-18 | Candidato adicional de lectura coordinada de ambos diarios y cotejo previo del objetivo/acuerdo; unitarias, PG, build y HTTP superados. | CI integral 47714727626 intento 1 falló por timeout de Chromium; reintento pendiente. No promover sin PASS. No ACID entre diarios. |

Último SHA integral PASS de PR #29 draft: 0feaba46754660cb3186617a7703fb5b5d573ec2, [CI 47714523104](https://github.com/SeryMente/Language/actions/runs/47714523104). 106 unitarias, 10 PostgreSQL aislado, 26 HTTP, 7 HTTP recuperación, 10 navegador recuperación y escenarios Workspace/Secure Delivery. Revisiones previas 47709878185, 47714267440 y 47714390690 verificadas. Candidato separado 20d86e42cba71d61e4c566b7fcdc8ef2bdaf33ce, [CI 47714727626](https://github.com/SeryMente/Language/actions/runs/47714727626). Recuperar originales CDD/SAM, matriz 232 y Astra; retoma R4 condicionada, sin merge, producción, cambios de identidad, correo ni proveedores reales. Ver detalle de mandato, fuentes, decisiones y siguiente paso en OBJETO-CANONICO.md §22.13.


### §22.7 — Delta de cobertura · ciclo 7 (2026-12-06)

Mantener matriz §22.5 y delta §22.6. Sin porcentaje del corpus original ausente.

| Requisito | Nueva evidencia | Pendiente / límite |
|---|---|---|
| M-07/M-08 | Formularios docentes de relación narrativa y medición manual de fluidez, proyección estudiantil privada y responsive comprobadas en CI 47715283726 y 47716649381. | Audio/producción humana autorizada y validación pedagógica real. |
| M-12/M-18 | Consistencia de corte, historial inmutable, suspensión si evidencia vinculada cambia y republicación explícita; evidencia nueva no invalida un corte anterior. | No ACID entre diarios; ensayo real y precondiciones productivas. |
| M-14/M-17 | Paginación 24, borrador íntegro, localización off-page, protección y relectura de 65 segmentos sintéticos. CI 47716649381 PASS. | No certificación física ni ASR real; borrador no persiste al cerrar sesión. |
| M-09/M-10 | Candidato 784dc8c: versión de contrato/huella de entrada, legado, 203 segmentos válidos en tres bloques, rechazo de contexto y reintento explícito; 28 HTTP PASS. | CI 47716981570 FAIL búsqueda WAV Chromium; no promoción hasta PASS integral. |
| M-02/M-17 | Candidato e54e18e: vista docente de evidencia junto a objetivos y criterios acordados; no mezclar cohortes ni mostrar resultados obsoletos. | CI 47717171468 en ejecución al corte; no atribuir datos reales ni certificar aún. |

PR #29 draft, último SHA íntegro PASS 80d6fc6d1656af0c2097c4fa39c140d6fd7e26e5, [CI 47716649381](https://github.com/SeryMente/Language/actions/runs/47716649381): 108 unitarias, 10 PostgreSQL aislado, 27 HTTP y navegador íntegro. Retoma condicionada R4; LAN-103; no merge, despliegue, correo, cuenta real o proveedor real. Ver §22.14 del objeto documental propuesto.

**Adenda de cierre de comprobación (ciclo 7):** CI 47717171468, job 146296060585, SHA e54e18e5d5d70fea5a392b430f880af9efccf8a2: FAIL integral. 110/110 unitarias, 10/10 PostgreSQL, build y 28/28 HTTP PASS, incluidas las pruebas de 203 segmentos. Secure Delivery, Workspace básico y estado pedagógico pausado en Chromium PASS. Workspace falla antes de llegar a la comprobación específica de objetivos: `Timeout: settled actual WAV seek`; diagnóstico ready=1, network=1, seeking=true, paused=true, time=0.3, buffered=[[0,2]], error=null. Reproduce el bloqueo del candidato 784dc8c; causa no acreditada. No promocionar e54e18e ni 784dc8c. PR29 releída abierta/draft/no merge en 80d6fc6d1656af0c2097c4fa39c140d6fd7e26e5, 31 archivos y 17 commits. Retoma prioritaria: aislar la búsqueda de WAV real en Chromium, mantener aserción de reproducción efectiva, probar la cobertura de objetivos en navegador, ejecutar suite íntegra y promover solo PASS exacto. No confundir nuevo resultado parcial con revisión integrada.


### §22.8 — Delta de construcción y control de alcance · ciclos 9–10 (2026-12-06)

**Ciclo 9, cierre certificado:** PR #29 draft promovida por avance rápido desde 80d6fc6 a 7125b34 (4 commits, 0 divergencia), CI 47718001992 y confirmación en rama PR 47718902819 SUCCESS. Posteriormente avance rápido a [95af61505fb0b3ecb7034275b08e10eeb7c2f8f9](https://github.com/SeryMente/Language/commit/95af61505fb0b3ecb7034275b08e10eeb7c2f8f9), [CI 47719060612](https://github.com/SeryMente/Language/actions/runs/47719060612), job 146302142140, SUCCESS: 110 unitarias, 10 PostgreSQL, 28 HTTP, build y Chromium íntegro. M-11/M-12/M-17/M-18: revalidación del informe ya existente al volver al espacio, bloqueo de decisión mientras se consulta, actualización de la práctica al recuperar foco/visibilidad, sin nueva pantalla ni servicio. PASS_BROWSER_REPORT_REVALIDATION: retiro por docente sintético con página estudiantil abierta, desaparición del informe y de los controles de práctica/acuerdo al volver al foco. PR releída en 95af615, abierta/draft, 22 commits, sin merge ni despliegue. No se acredita un corte transaccional conjunto entre las consultas del navegador ni producción real.

**Regla explícita reiterada por Interprete:** «Oye, no hay bloating verdad? Nos basamos  en el CDD y lo planeado? Estas construyedno por tu cuenta?» Alcance: mejorar, simplificar y endurecer exclusivamente funciones ya requeridas; prohibidas funcionalidades por iniciativa del asistente, pantallas, servicios, infraestructura o cambios de metodología no trazables. Se recuperó nuevamente el informe del 4 de diciembre (Texto pegado(20261205-020210).txt, 17587 bytes) que preserva los mandatos de Astra de cero bloat, trazabilidad y minimalismo; no acredita los activos ni los 232 requisitos originales. En R4 solo se corrigen defectos de alcance demostrado por M-01–M-18 y la estructura literal de 68 subáreas, sin inventar directrices faltantes ni declarar completitud absoluta. IF01: continuar ordinario, sin Codex; validación GitHub cloud ante ausencia de CI-LAB local.

**Ciclo 10, candidato aislado:** [095827d537e129eed5d26bf5e3489c7c40159a45](https://github.com/SeryMente/Language/commit/095827d537e129eed5d26bf5e3489c7c40159a45) descendiente directo de 95af615. M-14/M-17/M-18: al fallar temporalmente la lectura D02, la implementación anterior desmontaba el editor y perdía sus borradores; ahora conserva el corte anterior explícitamente sin revalidar, bloquea escrituras/cálculo/publicación, oculta cobertura vigente y permite recuperar la consulta; 401/403 limpian el estado privado. No agrega persistencia, pantallas, rutas ni dependencias. Prueba Chromium ampliada: GET 503 inyectado solo en el navegador de fixture, conserva correcciones en dos páginas y deshabilita revisión hasta una relectura exitosa. [CI 47719512967](https://github.com/SeryMente/Language/actions/runs/47719512967) en ejecución al corte; no promover sin PASS exacto. Continúa R4: sin CDD íntegro, SAM, directorio vigente, corpus 232 ni activos completos Astra. No se toca producción, correo, cuenta de Walter ni adjudicación. DG: completar estrictamente lo planeado antes de jueves 10 a las 10:00. NI: certificar candidato, promover solo si integral PASS, cerrar brechas verificables de las funciones existentes. No reconstruir activos ausentes mediante conjeturas.


**Cierre de comprobación ciclo 10:** CI [47719512967](https://github.com/SeryMente/Language/actions/runs/47719512967), job 146303635184, SHA 095827d537e129eed5d26bf5e3489c7c40159a45: SUCCESS integral, 22 etapas exitosas; 110/110 unitarias, 10 PostgreSQL aislado, build, 28 HTTP, Chromium completo, recuperación HTTP y navegador. PASS_BROWSER_DRAFT_REVALIDATION acredita 503 sintético, conservación de borrador en memoria en dos páginas, escritura deshabilitada y reanudación tras lectura válida; prueba de 65 segmentos, sincronía WAV y retirada de informe conservadas. 401/403 tratados explícitamente en código; no prueba nueva dedicada de esas dos ramas. Candidato promovido por avance rápido de 95af615 a 095827d537e129eed5d26bf5e3489c7c40159a45 y releído en PR #29 draft, 23 commits. Pruebas DF-01–05 cotejadas también en CI 47719060612: deduplicación de intervalos y producciones, recaída reiterada, exclusiones visibles, nueva intervención tras recaída e igualdad de orden sin desempate artificial. No rutas, dependencias, pantallas ni ampliación funcional nuevas. Cero cambios productivos; no equivalencia con certificación real. Próximo paso: continuar exclusivamente con defectos trazables del plan; si no hay brecha de construcción suficientemente acreditada, recuperar CDD/232/activos Astra antes de ampliar. R4 condicionada y titularidad intacta.


### §22.9 — Delta de cobertura · comunicación y corte coordinado (2026-12-06)

**Mandato literal de continuidad:** «Continua agotando los requerimientos que tenemod sispoinibles.» Retoma O, R4, ID `local:Language/default` según evidencia de continuidad, sin cambio de titularidad. Base 095827d certificada. Se cotejó la matriz M-01–M-18 y su fuente de 9 áreas/68 subáreas (blob e022142fa138fc8f64abb089d96e1d09db2c0e17); no equipararlas a los 232 originales ni inferir cobertura no acreditada.

**M-16/M-17/M-18, cierre de construcción ciclo 11:** [91ac4c8f70ebbb3a93707147893bcbb0cae90b41](https://github.com/SeryMente/Language/commit/91ac4c8f70ebbb3a93707147893bcbb0cae90b41), [CI 47725483645](https://github.com/SeryMente/Language/actions/runs/47725483645), job 146322678367, 22 etapas SUCCESS, 110 unitarias, 10 PostgreSQL aislado, 28 HTTP y Chromium. PASS_BROWSER_PRIVATE_INBOX: dos roles, publicación cuyo comprobante se pierde después de escritura, reintento exacto sin duplicación, conteo de no leídos actualizado al recuperar foco con conversación cerrada, 503 explícito distinto de vacío, borrador preservado, acuse deliberado y respuesta releída. Consulta de mensajes separada del catálogo histórico para evitar recargar audio/metadatos al hacer polling; sin dependencias ni nuevas rutas o pantallas. PR29 abierta/draft promovida por avance rápido de 095827d a 91ac4c8 y rama releída. No producción ni cuentas reales.

**M-11/M-12/M-17/M-18, siguiente candidato:** [0acc113ac6f1cf6a48f7779375ee2b8fe7be132d](https://github.com/SeryMente/Language/commit/0acc113ac6f1cf6a48f7779375ee2b8fe7be132d), descendiente directo de 91ac4c8. El informe, acuerdo exacto y práctica disponible reutilizan un único corte coordinado D02/pedagogía existente, proyectado por la ruta previa /api/practice/report; el navegador elimina consultas redundantes, revalida al recuperar foco y conserva el último corte/borrador durante fallo transitorio sin autorizar decisiones ni nuevas grabaciones de plan sobre datos no confirmados. 401/403 retiran vista privada; preview mantiene modo consulta. Se reutilizó por avance rápido la rama de candidato feat/abdf-consistent-snapshot-20261206 desde 20d86e4, ancestro sin PR abierta, para no cancelar el CI del inbox. [CI 47725731950](https://github.com/SeryMente/Language/actions/runs/47725731950), job 146323457059, en ejecución al corte. No se afirma ACID entre diarios ni entre clientes. No promover hasta PASS integral y aserción nueva PASS_BROWSER_SHARED_REPORT_CUT. 

**Límite de agotamiento:** las 18 macroexigencias tienen implementación o control de aceptación identificable; no equivale a que cada criterio esté cerrado ni a porcentaje de 232. M-02/03/05 requieren fuentes y acuerdos reales; M-06/07/08/09/10/11/12/13/14 necesitan evidencia/consentimiento/proveedor y pruebas humanas autorizadas; M-15/16/18 requieren operación real y configuración de despliegue; M-17, activos Astra y comprobación física/accesibilidad completa. Mantener el alcance a defectos trazables de construcción, no fabricar datos, umbrales, assets o funciones. R4 condicionada: directorio central vigente, SAM, CDD íntegro, corpus 232 y activos finales ausentes; LAN-103 y restricciones de correo/producción intactas. DG completar estrictamente lo planeado; NI certificar candidato y agotar defectos demostrables de los requerimientos disponibles.


### §22.10 — Delta de cobertura y pendientes priorizados · ciclo 12 (2026-12-06)

**Mandato literal:** «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» Retoma O condicionada R4, `local:Language/default`, OCP v0.1.0 de rama 5c7baf80; autoridad y titularidad sin modificación. Cotejo del OCP blob b24c47dec5d0489c7f4f9c61381cc667d10f0472 y CDD parcial LAN-08 blob f0f414e1cb04823095791156320373c73c2c16dd. Barril main Metodología blob fd2f4856bdea92997385be3f00070535dd08a2f1 sin ID literal; ocp/frentes.json en main 404. Esto no demuestra ausencia global de inscripción; falta cotejo del directorio central aprobado y SAM. PC-4 y FILA4 fuera de línea; equipo activo 015RENTA01 sin copia de SeryMente ni archivos ABDF localizados en las ubicaciones inspeccionadas. No Codex ni Work, GitHub nube. Recontadas las 9 áreas/68 subáreas de estructura recuperada; no equivalen a los 232 requisitos originales.

**Cierre de ciclo 11:** 0acc113ac6f1cf6a48f7779375ee2b8fe7be132d, [CI 47725731950](https://github.com/SeryMente/Language/actions/runs/47725731950), 22/22 SUCCESS, 110 unitarias, 10 PostgreSQL aislado, 28 HTTP, PASS_BROWSER_SHARED_REPORT_CUT e inbox; rama PR29 promovida y relectura confirmada. CI de rama PR 47728642338 SUCCESS.

**M-02/M-03, recuperación de fuente primaria:** Gmail 1a14c02dce0a0b86 del 17 de octubre (declaración directa sobre hablar con mayor fluidez); Gmail 1a18edf5d2f7ce2e del 30 de octubre (resumen docente de objetivo narrativo, vocabulario, pasado y futuro de menor prioridad, no citas directas del estudiante); Gmail 1a2436506d7947d2 del 4 de diciembre (roadmap enviado, objetivo narrativo acordado referido por docente). Se cotejaron los mensajes originales, no solo citas de hilos. No se presume ratificación de definiciones, rúbricas, umbrales ni consentimiento de procesamiento externo. Acceso personal Gmail 1a248847f7b19c6a consta enviado, no acredita primer ingreso. Actualización de calendario 1a24883ec2050ee4 sigue borrador y desactualizada; búsqueda específica de programados con ABDF Language Lab sin resultados, no prueba global de inexistencia. LAN-103 preservada; no se enviaron, programaron ni modificaron mensajes ni expediente real.

**M-03/M-04/M-05/M-17/M-18:** [20cab00a8bbc06f4529a60e4064c55834b5ae486](https://github.com/SeryMente/Language/commit/20cab00a8bbc06f4529a60e4064c55834b5ae486), [CI 47728748941](https://github.com/SeryMente/Language/actions/runs/47728748941), job 146332983090, SUCCESS 22 etapas; PASS_BROWSER_GOAL_DELIBERATION: acuerdo estudiantil por formulario, publicación por docente sintético mientras queda abierta la página, 503 conserva borrador y bloquea escrituras, revalidación al recuperar foco, versión anterior bloqueada, rebase deliberado y relectura de nueva propuesta sin sustituir el objetivo vigente. La actualización de objetivo revalida el informe compartido. PR29 draft en 20cab00, 26 commits, leída. No nuevos módulos, rutas, dependencias ni pantallas.

**M-13/M-14/M-18, candidato de originales históricos:** [b1f1727651e39e08b828000e4829037ca72785d6](https://github.com/SeryMente/Language/commit/b1f1727651e39e08b828000e4829037ca72785d6), descendiente de 20cab00, rama feat/abdf-block-coverage-20261206 reutilizada por avance rápido desde 784dc8c sin PR abierta. Brecha: originales de sesión 2 documentados como dos ISO BMFF/M4A sin extensión, mientras el flujo histórico exigía para dos partes tres archivos MP3 y demostración exacta de frames. Decisión técnica: permitir registrar los dos originales en orden sin derivado no acreditado, selección por cabecera/MIME o nombre, conservar bytes/nombre/SHA, dos reproductores existentes, recibos independientes y prueba de duplicación/orden; mantener inalterada la exigencia de prueba exacta para el caso de derivado MP3. No recodifica ni afirma equivalencia M4A/MP3, no reemplaza originales. [CI 47729144805](https://github.com/SeryMente/Language/actions/runs/47729144805) en curso; no promover sin PASS exacto con PASS_BROWSER_NATIVE_HISTORY y resto de regresiones.

**Pendientes priorizados al corte (no crear nuevos IDs de requisitos):**
- P0 construcción: certificar/ajustar candidato histórico, promover solo con evidencia integral y relectura; agotar fallos de aceptación reproducibles dentro de M-01–M-18. En particular, registrar procedencia exacta de criterios recuperados por formulario autorizado, no hardcodear datos privados en código. No declarar lista exhaustiva de 232 ni 100% cerrado. La verificación física de formatos y dispositivos sigue pendiente.
- P0 activación: acreditar proyecto Vercel existente, revisión productiva, secretos/Drive privado y anclas de diarios, PostgreSQL y buzón real autorizados (recuperación y cambio de correo); proteger acceso actual y realizar rollback compatible, staging/smoke y aceptación previa a cualquier fusión o despliegue. No crear proyecto ni recurso facturable por iniciativa propia.
- P0 evidencia pedagógica: recuperar los archivos nativos de ambas sesiones, consentimiento de grabación/almacenamiento y procesamiento externo por separado, importación SHA/read-back, Whisper/Groq real, atribución y revisión humana de bloques, formular definiciones operacionales/objetivos con Walter, rúbrica, medición y publicación revisada. No inferir resultado real desde fixtures.
- P1 evolución: probar práctica acordada, nueva producción, transferencia, recurrencia/recaída/retención y comparación longitudinal real; no inventar progreso si no hay nueva evidencia. Verificar inbox/objetivos con proveedor real y primer ingreso sin consumir acceso del titular.
- P1/P2 UX y conformidad: recuperar 16 iconos/prototipos/activos finales de Astra, comparar composición y branding; Safari/iPhone, Chrome/Android físico, escritorio, accesibilidad y revisión de retención/revocación/borrado, seguridad, backups y recuperación con datos de prueba; no ejecutar borrado sin política y autorización.
- Dependencias documentales: CDD íntegro, SAM, directorio central vigente y retorno Astra/Terra 25/232 y resto de 207, fuentes y activos. La retoma R4 continúa condicionada. No sustituirlos por inferencias o crear funciones nuevas.
- Comunicación: último corte jueves 10 de diciembre a las 10:00 Querétaro, reunión de 11:00 propuesta no confirmada; Discover/Understand/Evolve conforme al contenido comprometido. Retener correos no aprobados y conservar LAN-103. No modificar cuenta/producción de Walter.
**DG:** completar requerimientos acreditados, sin bloat. **NI:** certificar M-13/M-14, luego resolver las precondiciones y brechas restantes según la matriz, separando construcción de aceptación/activación.


### §22.11 — Delta ciclo 13 · certificación y reconciliación de expediente (2026-12-06)

**Mandato literal:** «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» Retoma O condicionada R4, ID `local:Language/default`; DG completar lo planeado sin ampliación y NI cerrar importación y reconciliar evidencia de expediente. Sin transferencia de titularidad, activación de mecanismos ni reinauguración.

**M-13/M-14/M-18, certificación:** CI 47729144805 del candidato b1f1727 falló tras PASS de importación histórica, con TypeError Body is unusable al leer respuesta lingüística en arnés HTTP. Se corrigió solo el arnés para consumir una vez el cuerpo y preservar diagnóstico (no causa raíz adicional acreditada). [6d547e12744c5544f06bedadd3a1b05706adc905](https://github.com/SeryMente/Language/commit/6d547e12744c5544f06bedadd3a1b05706adc905), [CI 47729680023](https://github.com/SeryMente/Language/actions/runs/47729680023), job 146335935999, SUCCESS 22/22: 110 unitarias, 10 PostgreSQL aislado, 28 HTTP, Chromium PASS_BROWSER_NATIVE_HISTORY, PRIVATE_INBOX, GOAL_DELIBERATION y SHARED_REPORT_CUT. PR29 promovida por avance rápido de 20cab00 a 6d547e1, relectura de rama y PR verificadas, 28 commits, draft; no merge ni deploy. Pruebas sintéticas, no equivalen a prueba física o procesamiento real.

**M-02/M-03/M-04/M-13, reconciliación de datos reales exclusivamente lectura:** carpeta Drive ABDF Language Lab - privado localizada por montaje; se releen manifiestos de sesiones 1 y 2 y se cotejan checksums SHA-256 y tamaños reportados por proveedor para cuatro archivos (4/4 coincidencias, carpeta y archivos shared=false y permiso owner único). Sesión 1 M4A 7,837,559 bytes coincide con SHA nativo ya registrado en §21.3; sesión 2 conserva dos MP3 y un combinado, manifiesto proof exact-coded-mp3-frames, 92,688 frames. Es comprobación de metadatos y manifiestos, no recálculo local de bytes ni equivalencia de M4A a MP3. Los M4A nativos de sesión 2 identificados en §21.3 no aparecen en esta carpeta y no deben reemplazar ni duplicar la sesión inmutable existente: recuperar fuentes y diseñar reconciliación autorizada conservando identidad e historial, sin publicar falsa equivalencia. Ambos manifiestos registran autorización docente para grabación/almacenamiento y externalProcessing=false: no transferir al proveedor de ASR/LLM sin autorización separada. Dos registros de objetivo en Drive enlazan propuesta de dos objetivos y publicación anterior (acuerdo previo referido por docente, sin acuerdo digital de estudiante ni campos de procedencia estructurados). No volver a sembrar datos; revisar el objetivo vigente y completar procedencia por propuesta nueva. No se alteraron datos, permisos, correos ni cuenta real.

**M-03/M-04/M-05/M-17, candidato 29618a4568e41a07c6c510f6b453089918b4eb56:** [commit](https://github.com/SeryMente/Language/commit/29618a4568e41a07c6c510f6b453089918b4eb56), descendiente de 6d547e1. Reutiliza texto de publicación vigente en el formulario de propuesta existente, copia procedencia acreditada y deja faltantes sin afirmar, conserva base exacta, impide sobrescribir borrador iniciado, no traslada acuerdo previo y exige confirmación. Solo componente y prueba Chromium, sin nuevas pantallas/rutas/almacenamiento/dependencias. [CI 47732104177](https://github.com/SeryMente/Language/actions/runs/47732104177) en curso al corte; no promover sin PASS integral y PASS_BROWSER_GOAL_REVISION_BASE.

**Gobernanza y activación:** recuperación Drive de OCP histórico 2026-12-03 (ABDF — OCP.md, 299483 bytes), ID y versión coincidentes, F30-C01, adjudicación Codex de aquel corte, universo histórico 230 candidatos / 226 unidades candidatas; no sustituye fuente actual de 232, ni acredita vigencia de adjudicación/directorio/CDD. Cotejo de OCP remoto y LAN-08 confirmados. Directorio main y ramas 7d909e2/9361da7, sin ID literal en los archivos consultados; no acreditar ausencia global ni reinaugurar. Vercel ID documentado prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5 y deployment anterior consultados en equipo registrado: 404, listado por nombre/repositorio sin coincidencias. RDC 015RENTA01 online, CLI vercel no instalado; PC-4 offline, no instalar ni crear proyecto sin precondiciones. Se conserva LAN-103, no producción ni cambios en correo.

**Pendientes actualizados:** (1) certificar candidato de reutilización de objetivos y relectura PR; (2) reconciliar originales nativos de sesión 2 con manifestación histórica MP3 sin reemplazos ni duplicación y verificar reproducción real; (3) completar procedencia/operacionalización de dos objetivos vigentes mediante revisión autorizada, no recrearlos; (4) recuperar CDD íntegro, SAM, directorio aprobado, requisitos originales 232 y activos Astra/Terra; (5) contrastar branding/iconografía y UI contra activos definitivos; (6) recuperar acceso al proyecto Vercel existente, verificar entorno, anclas y persistencia/rollback, proveedor correo y recuperación reales sin tocar cuentas existentes; (7) acreditar consentimiento externo antes de transcribir y analizar ambas sesiones, revisar bloques y publicar informe; (8) acordar práctica y objetivos medibles, probar transferencias y seguimiento real; (9) validar dispositivos físicos, accesibilidad, seguridad, recuperación y despliegue final. No se asigna porcentaje sobre corpus no recuperado. Fecha de entrega documentada 2026-12-10 10:00 Querétaro. DG agotar alcance acreditado; NI certificar 29618a4 y resolver únicamente brechas verificables.


### §22.12 — Delta ciclo 14 · seguridad de sesión y recuperación F30-C01 (2026-12-06)

**Mandato literal:** «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» Retoma O, condicionada R4, ID exacto `local:Language/default`. DG agotar requisitos acreditados sin ampliaciones; NI certificar objetivos, seguridad de sesión y caché de PWA existentes, reconciliar fuentes. No Work/Codex, ni transferencia de titularidad, ni producción.

**M-03/M-04/M-05/M-17, cierre de ciclo 13:** [29618a4568e41a07c6c510f6b453089918b4eb56](https://github.com/SeryMente/Language/commit/29618a4568e41a07c6c510f6b453089918b4eb56), [CI 47732104177](https://github.com/SeryMente/Language/actions/runs/47732104177), job 146343610367, SUCCESS 22/22, 110 unitarias, 10 PostgreSQL, 28 HTTP y PASS_BROWSER_GOAL_REVISION_BASE. Avance rápido de 6d547e1 a 29618a4 en PR29; rama y PR releídas. CI de rama PR 47732766826 también SUCCESS 22/22.

**M-15/M-18, cierre de construcción ciclo 14:** [7e57fdc59abe399ad78c76dc7b1877addba07bd1](https://github.com/SeryMente/Language/commit/7e57fdc59abe399ad78c76dc7b1877addba07bd1), [CI 47732927940](https://github.com/SeryMente/Language/actions/runs/47732927940), job 146346219984, SUCCESS 22/22, 110 unitarias, 10 PostgreSQL aislado, 28 HTTP y PASS_BROWSER_SESSION_REVALIDATION. Al recuperar foco/visibilidad/página, la UI verifica identidad contra ruta de autenticación existente; ante 503 oculta e inhabilita expediente y preserva borrador en memoria, ante cambio de identidad o denegación limpia el estado y exige nuevo acceso. Chromium prueba fallo temporal, borrador restaurado, cambio real de cookie a segundo estudiante sintético, separación de su expediente y logout sin navegación inicial. No se afirma prevención de todas las carreras entre navegadores ni certificación de proveedor real. PR29 promovida por avance rápido de 29618a4 a 7e57fdc, releída, 30 commits, draft, no merge/deploy.

**Recuperación documental decisiva (lectura autorizada, sin restaurar ni sustituir):** [respaldo Drive Ser-y-Mente-carpetas.tar.gz](https://drive.google.com/file/d/13JRbfsBGj4VyvXAY-bhwkYgceALWPhnY/view), 70,465,429 bytes, SHA-256 f02fd6454b29d3815129f89ac2be245630391ee84a7a1b502d7a5e4518594a0e, 9,659 entradas listadas; solo se inspeccionaron miembros pertinentes, sin ejecutar scripts del respaldo. Dentro de `Ser y Mente/`:
- WORKSPACE-ID.json, SHA 3c6c1216726474a14c5ac18e1ca0ed3dbbfa5ea651377a62cf2d92163ac75fdb; workspace 01a2387e-ff2a-72d9-a2e9-6f6e40f32be5, contrato 0.1.0.
- metodologia/BARRIL-OPERATIVO.json, SHA 4b5830abb1115070ad85120c27fbac1411aa6b2e3610ca8130a9033553c84e0c, units[2], inscrito frente_inaugurado, local:Language/default, ruta ../Language/frentes/abdf/OCP.md, prioridad 1 y constructor externo registrado por operador el 3 de diciembre, ID nativo pendiente y autoridad de encargo puntual, sin grants.
- metodologia/DIRECTORIO-WORKSPACE.json, SHA 4d750191e8b205de09bc6720d2f5db00dca9b6a85ee07d06ca0e0d28ce15a974, repositories[10].local_ocp_fronts[0] coincide ID, INAUGURATED_FRONT, local_entry Language/frentes/abdf/OCP.md, github_target frentes/abdf. Evidencia histórica positiva de inscripción: no reinaugurar.
- Language/frentes/abdf/OCP.md, 299,483 bytes, SHA 014eba803afcb5bb907d03f1a7d5f034c7f24ce1e59ab619645d306b96c0f289, revisión histórica F30-C01. CORPUS-DIRECTRICES.md, 132,827 bytes, SHA 84854561f8563bd3cb72bc0843e7f2793c2672cb06f8eb4c1ae05d30a35ba1aa, LAN-01–88: 87 vigentes y una sustituida en ese corte. Barril referencia una huella CDD anterior e0c6b0ad6270cb40697ddb5c9f2494f0ca8629c04694ce3e3af062f84b078830, distinta incluso con conversión LF/CRLF. Recibo `fuentes/VERIFICACION-ENTRADA-CODEX-F30-C01.json`, SHA eb38dd2a58900d8647907a63669fcd046c0fbab97dccfd50b23cdc693e3168ea, PASS_AUTONOMOUS_DOCUMENTARY_PREPARATION del 3 diciembre hora local; verificación independiente de los 19 miembros del manifiesto: 19/19 SHA coinciden, incluidos OCP y CDD. No sustituir el CDD activo ni cambiar huella del Barril; la divergencia y los cambios posteriores deben reconciliarse con Integridad.
- `fuentes/F30-BASE-SEMANTICA.json`, 651,727 bytes, SHA ccc9ccf87fbb1021dc06e83a75e367e311769eb79c0de96f6d9dbbc76e36c3eb: 230 candidatos brutos, 226 unidades únicas, 131 N1, 8 N1_CONDICIONAL, 3 N1_MINIMO; 37 diseño, 31 proceso, 12 proceso condicional, 1 ejecución, 1 N2, 1 N3, 1 futuro. 142 candidatos históricos asociados a N1, no N definitivo, no las 232 exigencias posteriores de Astra. Recibo preserva 81 IDs funcionales, 55 bloques, 51 fuentes y 15 principios; tres brechas de fuente. LAN-33/79/84/86/87/88: no bloat, utilidad, reserva decisiones materiales, ejecutar solo diseño aprobado y evidencia A/B/C; sin N legítimo no declarar porcentaje ni C=0.
- metodologia/SAM.html, SHA 247cb5b84f525b0b4eaa3be427c481de9f32b1be1e861aa94425826c2d926585, título Sam · borrador de revisión en Codex, no contiene ID ABDF ni acredita SAM vigente. Se mantiene R4: ahora inscripción y CDD históricos acreditados, no vigencia del directorio/CDD, SAM ni vínculo actual INT-63.
- Raíz Drive listada completamente en 3 páginas sin aviso; se localizó `informe-walter-sesion-1-movil.html` (46,602 bytes), referencia histórica visual con indicadores, verbo/errores, áreas, relato y prioridades, sin mención explícita de SHA-256, audio original o revisión docente en el documento inspeccionado. No importar números como mediciones actuales, publicar ni copiar datos personales al repositorio. No se localizaron en esa raíz los dos M4A nativos ni ZIP Astra; sus posibles ubicaciones restantes siguen pendientes.

**Reconciliación de alcance:** no tratar todos los candidatos históricos como funcionalidades nuevas autorizadas. M-01–M-18 y 68 subáreas recuperadas guían el corte actual. F30 W01–W09 permite cotejar origen: W01 roles/PWA/seguridad (M15/17/18), W03 corpus, audio y ASR (M06/09/10/13/14), W04 objetivos y expediente (M02–05/13), W05 medición (M06–10), W06 intervención (M11/12), W07 informes (M07/08/17), W02 comunicación (M16), W08/W09 onboarding y entrega. Candidatos históricos cuya inclusión/implementación exacta no se acredita en la matriz vigente: vocabulario/pronunciación específicos, chat distinto del inbox, notificaciones por correo y dictado de mensajes, calendario/sincronización, observabilidad técnica voluntaria, perfil foto/teléfono, gráficas ricas e impresión. No asumir cancelación ni construir por cuenta propia: cotejar diseño final/Astra y aplicabilidad/autoridad primero. Conservar prioridad Walter y no reactivar calendario o decisiones reservadas de la revisión histórica.

**M-17/M-18, LAN-67/LAN-70 y R-SEGURIDAD-CUSTODIA históricos compatibles con PWA existente:** [9367ab913dd6529e4d590b823aa24140f41f58d7](https://github.com/SeryMente/Language/commit/9367ab913dd6529e4d590b823aa24140f41f58d7). Corrige búsqueda de caché global por caché propia versionada, evita almacenar respuestas privadas/no-store, rangos, redirecciones y peticiones con autorización/query; mantiene exclusión de APIs, originales y navegación privada; espera activación/limpieza y habilita registro en contexto seguro local para comprobar trabajador real. No añade offline de expediente, proveedor, rutas, pantallas ni dependencias. Tests de política de caché y prueba Chromium en loopback seguro. [CI 47733359465](https://github.com/SeryMente/Language/actions/runs/47733359465) en curso al corte; preservar PR29 7e57fdc hasta PASS exacto, incluida aserción PASS_BROWSER_PWA_PUBLIC_CACHE y regresiones.

**Pendientes priorizados:** P0 construcción certificar PWA candidato y agotar defectos reproducibles del alcance actual; P0 documental reconciliar 232/Astra y CDD/directorio actuales con F30 histórico ya recuperado, SAM/vínculo; P0 datos reconciliar originales nativos sesión 2 sin alterar manifiesto MP3, procedencia y operacionalización de dos objetivos existentes por propuesta autorizada; P0 activación acceso proyecto Vercel existente, anclas/recursos y correo reales, recuperación y rollback seguro; P0 consentimiento procesamiento externo y transcripción/análisis reales, revisión humana e informe; P1 estrategias/práctica/transferencia/longitudinal con nueva evidencia, activos finales y experiencia/branding, pruebas físicas/PWA Safari y Android, accesibilidad y seguridad reales; P0 entrega congelar y certificar revisión exacta, autorización de merge y despliegue. No porcentajes inventados ni cambios en Walter, correo, producción. Fecha de entrega documentada 2026-12-10 10:00 Querétaro. DG completar estrictamente lo planeado; NI cerrar CI PWA y reconciliar el diseño aprobado con las fuentes recuperadas.


**Cierre de comprobación ciclo 14:** [9367ab913dd6529e4d590b823aa24140f41f58d7](https://github.com/SeryMente/Language/commit/9367ab913dd6529e4d590b823aa24140f41f58d7), [CI 47733359465](https://github.com/SeryMente/Language/actions/runs/47733359465), job 146347612182, SUCCESS 22/22, 111/111 unitarias (incluye política PWA), 10/10 PostgreSQL aislado, 28/28 HTTP y PASS_BROWSER_PWA_PUBLIC_CACHE; PASS_BROWSER_SESSION_REVALIDATION y demás regresiones preservadas. El worker real se registró en contexto seguro loopback, los recursos privados/API no entraron en caché, unidad sintética confirmó exclusiones, respuestas y fallback de almacén propio. No acredita instalación iPhone/Android, HTTPS productivo ni ausencia de toda clase de persistencia del navegador. Avance rápido de 7e57fdc a 9367ab913dd6529e4d590b823aa24140f41f58d7, PR29 draft 31 commits, rama y PR releídas. Sin merge, deploy, correo, permisos ni datos reales modificados. El punto de construcción PWA queda certificado en entorno aislado; pendientes físicos, productivos y documentales permanecen. DG agotar alcance disponible sin bloat; NI reconciliar requisitos F30/Astra y disponibilidad de datos y recursos, ejecutar únicamente brechas verificables restantes; no fabricar cumplimiento del corpus de 232 ni nuevos módulos. Retoma R4 condicionada: CDD histórico e inscripción acreditados, vigencia y autoridad actual aún por reconciliar.


### §22.13 — Delta ciclo 15 · borradores, identidad y configuración (2026-12-06)

**Mandato literal:** «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» DG completar los requisitos acreditados sin ampliación; NI proteger borradores, originales e identidad en las funciones existentes, preparar configuración y certificar. Retoma O R4 condicionada, local:Language/default, titularidad intacta. Base PR29 draft 9367ab913dd6529e4d590b823aa24140f41f58d7 releída; CI de rama 47733665839 SUCCESS, no merge/deploy.

**Ciclo 15, M-04/05/13/14/15/18:** [e1fae6b4b1ac36c8201474b9dec6339b85c809c9](https://github.com/SeryMente/Language/commit/e1fae6b4b1ac36c8201474b9dec6339b85c809c9), descendiente de base certificada, rama feat/abdf-block-coverage-20261206. Los dos caminos docentes de copia de propuestas protegen borrador activo, con descarte local explícito; selección histórica inválida elimina solo la ranura afectada, no reutiliza silenciosamente un archivo previo; el recibo coteja ID, orden, SHA, MIME, tamaño, duración, nombre, título, fecha y consentimientos antes de limpiar originales. Una importación de práctica inválida conserva explícitamente la toma previa. El inicio de carga del cliente incorpora expectedStudentId cotejado por servidor (409 si difiere); se interrumpe la continuación al desmontar el componente y se conserva el binding existente de ticket para los bloques. Campo opcional para compatibilidad de clientes anteriores; no se afirma protección universal de todas las mutaciones de UI ante carreras ni prueba física. Pruebas específicas HTTP y Chromium agregadas. CI [47734624500](https://github.com/SeryMente/Language/actions/runs/47734624500), job 146351655419, al corte [{"id":146351655419,"status":"in_progress","conclusion":null,"passed":19,"active":[["Post Run actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683","in_progress",null]]}]; no promover sin SUCCESS exacto y comprobar aserciones PASS_BROWSER_PROPOSAL_DRAFT_PROTECTION, PASS_BROWSER_HISTORY_SELECTION, PASS_BROWSER_CAPTURE_IDENTITY, además de regresiones.

**M-01/M-18, configuración documentada:** [025ed53cb9f26688777a0d3d908c46e3ab2249a5](https://github.com/SeryMente/Language/commit/025ed53cb9f26688777a0d3d908c46e3ab2249a5), hijo directo de e1fae6b, exclusivamente apps/learning-lab/.env.example (blob b5b673395ff0e9bbcd97841dcc0ac40b320eb07c), relectura exacta. De 16 a 30 variables documentadas: nombres cotejados con código existente, conserva las 16 previas, añade 14 omitidas; secretos y anclas vacíos, correo/actualización de contacto/IA apagados, identidad docente sin nombre del estudiante, sin bootstrap/admin/fixtures en entorno de ejecución. No modifica valores reales, no activa migraciones, proveedor, infraestructura ni recursos. Commit preparado pero no publicado en rama al crear; integrar solo tras certificar padre y verificar alcance.

**M-17 y fuentes:** árbol del candidato contiene 26 activos gráficos locales ABDF y 12 iconos específicos; 8 rutas de activos cotejadas en manifiesto/layout/CSS/worker/página sin ausencia. No equiparar estos 12 iconos a los 16 reportados por Astra. Búsqueda en biblioteca y conversación por ABDF-ASTRA-20261204-RETOMA, RETORNO-ASTRA-TERRA-20261204 y 232 recupera informe operativo de 4 diciembre ya conocido y citas de conversación, no ZIP ni matriz original. No prueba ausencia global. CDD histórico F30 y registro de inscripción recuperados en ciclo 14; divergencia de huella y vigencia de SAM/directorio no resueltas. No reintroducir candidatos históricos fuera de diseño aprobado.

**Pendientes priorizados:** P0: (1) certificar candidato y plantilla, promover por avance rápido solo si prueba integral; (2) recuperar/reconciliar 232 de Astra, directivas actuales, SAM y directorio, sin porcentaje no acreditado; (3) acreditar acceso al proyecto Vercel existente y verificar configuración real, anclas, persistencia, migración/rollback y correo con cuentas de prueba, no tocar cuenta de Walter; (4) localizar los M4A nativos de sesión 2, preservar manifiesto MP3 previo y reconciliar procedencia/consentimiento; (5) consentimiento externo separado y transcripción/análisis con originales, revisión e informe; P1: completar procedencia y operacionalización de criterios/objetivos existentes, estrategias y ejercicios, transferencia y nueva evidencia longitudinal; recuperar 16 iconos y prototipos exactos, conformidad de diseño, accesibilidad y dispositivos físicos; P0 entrega: revisión final exacta, certificación real, autorización y despliegue. No nuevos servicios, rutas, módulos ni funciones ajenas al plan. Producción, correo y datos reales intactos.

**Certificación acumulada ciclo 15:** e1fae6b4b1ac36c8201474b9dec6339b85c809c9 [CI 47734624500](https://github.com/SeryMente/Language/actions/runs/47734624500) SUCCESS 22/22, 111 unitarias, 10 PostgreSQL, 28 HTTP, Chromium PASS_BROWSER_PROPOSAL_DRAFT_PROTECTION, PASS_BROWSER_HISTORY_SELECTION, PASS_BROWSER_CAPTURE_IDENTITY y regresiones anteriores; promovido y releído, CI de rama PR 47734980259 SUCCESS. Plantilla 025ed53cb9f26688777a0d3d908c46e3ab2249a5 [CI 47734988043](https://github.com/SeryMente/Language/actions/runs/47734988043) SUCCESS 22/22, mismo conjunto de pruebas; único archivo .env.example, promovida y releída en PR29 draft con 33 commits, sin valores productivos. El encabezado de PR se cotejó después de una lectura inicial todavía desactualizada.

**M-15/M-16/M-04/M-11/M-18, siguiente candidato de identidad pedagógica:** [1e8ed069b9117f33cbfd6d0a3f5b239616469593](https://github.com/SeryMente/Language/commit/1e8ed069b9117f33cbfd6d0a3f5b239616469593), padre 025ed53. Añade cotejo de actor esperado (rol y UUID del alumno) a lecturas y escrituras existentes de objetivos/intercambio, lectura de informe y decisión de plan del navegador. El servidor obtiene identidad mediante los controles existentes, rechaza 409 antes de leer/escribir si el actor esperado no coincide; el encabezado no concede acceso ni selecciona identidad. Opcional para compatibilidad de clientes antiguos; las vistas activas lo envían, las vistas docentes de consulta siguen no mutantes. Tres rutas existentes y componentes existentes, sin nuevas rutas, dependencias, pantallas ni servicios. Pruebas HTTP de lecturas y escrituras con identidad ajena y correcta, prueba Chromium de mensaje/propuesta de A con cookie B y expediente B intacto. No cubre universalmente todos los endpoints de la plataforma ni todas las carreras: catálogo de muestras/sesiones y cuenta/contacto conservan sus controles anteriores; revisar si existe defecto reproducible antes de modificar. [CI 47735346101](https://github.com/SeryMente/Language/actions/runs/47735346101), al corte [{"id":146353976479,"status":"in_progress","conclusion":null,"passed":5,"active":[["Install locked dependencies","in_progress",null]]}]. No promover sin PASS integral, prueba PASS_BROWSER_PEDAGOGY_ACTOR y relectura exacta. Base PR29 al corte 025ed53cb9f26688777a0d3d908c46e3ab2249a5, 33 commits, draft=true.

**Cotejo de directorio:** main de Metodología sigue en c5f28030d60698a30098d5cecc338a65df0140b7; gobernanza/BARRIL-OPERATIVO.json blob fd2f4856bdea92997385be3f00070535dd08a2f1 no contiene ID, ocp/frentes.json 404 en esa revisión. No invalida inscripción histórica positiva ni autoriza reinauguración. Repetida búsqueda acotada de export ChatGPT-ABDF-20261206-1739.md, ZIP Astra y corpus 232: se recuperan referencias e informe previo, no los originales exactos. Retoma R4 condicionada sin cambios. Se preservan 88 directrices históricas y 226 unidades candidatas, no se confunden con corpus definitivo.

**Norte siguiente:** certificar identidad pedagógica y agotar solo defectos demostrables; continuar por pendientes de recuperación de requisitos y activos, datos originales, consentimiento externo y acceso al despliegue existente. No reconstruir matriz de 232 a partir de conjeturas. No cambios en producción, correo, permisos ni datos reales. DG cero ampliación.


### §22.14 — Delta ciclo 16 · directorio R49 y catálogos seguros (2026-12-07)

**Mandato literal:** «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» Retoma O, R4 condicionada; ID exacto local:Language/default. DG completar requisitos acreditados sin ampliación; NI certificar identidad pedagógica, proteger catálogos y cambios de cuenta, recuperar localización central. Sin transferencia de titularidad, activación 1.n, Work/Codex ni producción.

**Certificación de identidad pedagógica:** [1e8ed069b9117f33cbfd6d0a3f5b239616469593](https://github.com/SeryMente/Language/commit/1e8ed069b9117f33cbfd6d0a3f5b239616469593), [CI 47735346101](https://github.com/SeryMente/Language/actions/runs/47735346101), job 146353976479, SUCCESS 22/22, 111/111 unitarias, 10/10 PostgreSQL, 28/28 HTTP y PASS_BROWSER_PEDAGOGY_ACTOR más regresiones específicas de borrador, originales y toma; promoción de 025ed53 a 1e8ed06 en PR29 por avance rápido, relectura de rama/PR, 34 commits draft. CI de rama PR [47853268719](https://github.com/SeryMente/Language/actions/runs/47853268719) SUCCESS 22/22. Sin merge/deploy.

**M-15/M-18/M-13, candidato de catálogos y cuenta:** [11de4bdef4371f1f987cb4a1b281288a68af1e10](https://github.com/SeryMente/Language/commit/11de4bdef4371f1f987cb4a1b281288a68af1e10). Se identificó por inspección de código que una pestaña de A con cookie vigente de B todavía podía leer catálogo de B y solicitar cambio de contraseña sin vincular la cuenta abierta. Se extiende el cotejo de actor de ciclo 15 a GET de muestras/historia, lectura de contacto, POST de cambio de contraseña estudiantil y confirmación/solicitud de contacto. La identidad del servidor sigue siendo autoridad; el encabezado esperado es opcional por compatibilidad, no concede permisos ni elige cuenta. GET muestras rechaza sesión dual ambigua; catálogos y cambio de contraseña de actor distinto 409; contacto 403 antes de entregar dirección o ejecutar solicitud. Nuevas aserciones HTTP de coincidencia/rechazo y Chromium PASS_BROWSER_CATALOG_ACTOR (esperada) para catálogos sin render de medios ajenos. No se afirma certificación física, correo real ni cobertura universal de todas las rutas. Candidato aislado, [CI 47853520565](https://github.com/SeryMente/Language/actions/runs/47853520565), job 146748201837, al corte [{"id":146748201837,"status":"completed","conclusion":"success","passed":22,"active":[]}]. Base de PR 1e8ed069b9117f33cbfd6d0a3f5b239616469593, commits 34, draft true. Promover únicamente con PASS integral y aserción específica, relectura exacta.

**Recuperación central R49-20261207:** main de SeryMente/metodologia pasó a [9dbc212c20e17345509dd0f4a38ed278cd19154e](https://github.com/SeryMente/metodologia/commit/9dbc212c20e17345509dd0f4a38ed278cd19154e). [DIRECTORIO-WORKSPACE.json](https://github.com/SeryMente/metodologia/blob/9dbc212c20e17345509dd0f4a38ed278cd19154e/DIRECTORIO-WORKSPACE.json), blob 09770d8ca499a2576c266686657f408f9b389209, VIGENTE_PARA_LOCALIZACION_Y_RECUPERACION, cobertura parcial; entrada frentes[13] ABDF, ID local:Language/default, madre_id=null (filiación pendiente), estado IDENTIDAD_DOCUMENTADA_COTEJO_PENDIENTE, R4_CONDICIONADA, v0.1.0, conversación null. Se verificaron los tres blobs registrados:
1. OCP.md, ref 24939d92a884f2851b2c02ccad853d6eb97f7ea8, blob b24c47dec5d0489c7f4f9c61381cc667d10f0472, identidad literal y propósito coincidentes.
2. CORPUS-DIRECTRICES.md, mismo ref, blob f0f414e1cb04823095791156320373c73c2c16dd, LAN-08 únicamente; manda consultar corpus completo. El respaldo histórico F30 de 88 directrices y 226 candidatos no equivale a las 232 exigencias definitivas ni acredita revisión actual.
3. OBJETO-CANONICO.md heredado, ref e57c4d5fd7c150d92eeee2d7dba95f8c39ee1ace (main Language), blob 556f351d0842f9b1fe52bc9492a22dd78b1ae175, coincide. Estado vivo de producto continúa en ramas de propuesta, no se reemplaza con original antiguo.
AGENTS.md de ABDF blob 06114f3a40ae908b539ed963abfdbe7f1e23bab2 leído; CONTROL-RESPONSABILIDAD.json blob 593ebd5e5c24d91fbb054f5419c2121b77725fe9 coincidente en ref y main, status assigned, generación 1, owner_thread null; no nueva F ni inferencia de ID conversacional. El root BARRIL-OPERATIVO.json blob 341010c61c999f02847762bc21a9a04461981e0b es puntero transitorio, no Barril íntegro; anterior gobernanza/BARRIL-OPERATIVO.json no vigente para inscripción. IPZ localizado como local:metodologia/ipz, OCP histórico y R4, contrato vivo no recuperado en main; no actualizar IPZ. Integridad es escritor central; devolver cotejo 3/3, no modificar directorio ni inventar filiación o vínculo. Se elimina bloqueo de localizador central, subsisten CDD pleno vigente, SAM, filiación, vínculo e IPZ/IF01 vigentes.

**Acceso y fuentes:** conector Vercel consultado en equipo registrado y ámbito por defecto: prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5 404, hostname de despliegue registrado 404, repositorio SeryMente/Language cero proyectos en lista filtrada; único equipo listado coincide con registrado. No acredita eliminación del proyecto; puede faltar acceso o localizador actualizado. No crear sustituto, no pedir secretos ni intentar eludir acceso. RDC Fila4/PC10 offline; no utilizar otros dispositivos sin autoridad específica. Búsqueda acotada por nombres exactos de dos M4A de sesión 2 sin coincidencia exacta; ubicaciones documentadas Descargas de Fila4, no prueba ausencia universal. Requisitos/activos Astra originales siguen sin recuperar; 60 ramas listadas, ninguna denominada Astra/Terra, no prueba ausencia del contenido.

**Pendientes priorizados:** P0 certificar 11de4bd y releer PR; recuperar corpus 232 y diseño aprobado, CDD/SAM/filiación/vínculo/IPZ; recuperar acceso al proyecto original Vercel y comprobar entorno, anclas, migración/rollback y persistencia; recuperar y reconciliar originales sesión 2 sin sustituir manifiesto histórico; acreditar consentimiento externo antes de transcribir, analizar y publicar informe revisado; P1 completar procedencia y operacionalización de objetivos existentes, estrategias y práctica, transferencia y nueva evidencia longitudinal; cotejar activos Astra, accesibilidad y dispositivos físicos; P0 validar correo real con cuenta de prueba, revisión exacta y entrega final. No porcentaje sobre universo no acreditado. Fecha de entrega documentada 2026-12-10 10:00 Querétaro. Cero rutas/pantallas/dependencias/servicios nuevos. No cambios de cuenta, permisos, datos reales, correo o producción.


**Cierre de comprobación ciclo 16 (2026-12-07):** [11de4bdef4371f1f987cb4a1b281288a68af1e10](https://github.com/SeryMente/Language/commit/11de4bdef4371f1f987cb4a1b281288a68af1e10) · [CI 47853520565](https://github.com/SeryMente/Language/actions/runs/47853520565), job 146748201837, SUCCESS 22/22, 111/111 unitarias, 10/10 PostgreSQL aislado, 28/28 HTTP. Evidencia explícita PASS_BROWSER_CATALOG_ACTOR, PASS_BROWSER_PEDAGOGY_ACTOR, PASS_BROWSER_CAPTURE_IDENTITY y PASS_BROWSER_SESSION_REVALIDATION. El control HTTP cubre también rechazo de cambio de contraseña con actor ajeno y lectura de contacto; no se ejecutaron correos, migraciones ni cambios de cuenta reales. Avance rápido de 1e8ed06 a 11de4bd, rama y PR29 releídas: 35 commits, draft, sin merge ni deploy. Permanece compatibilidad de encabezado opcional, no se declara ausencia universal de carreras. DG agotar alcance acreditado; NI recuperar fuentes Astra/activos y entorno real, resolver solo defectos de construcción demostrables. **Retorno a Integridad R49:** ID exacto local:Language/default, entrada cloud cotejada 3/3, no cambiar estado R4 ni madre_id/vínculo sin prueba; CDD remoto LAN-08 parcial, control de responsabilidad generación 1 intacto, estado operativo actual en esta rama de propuesta y PR29. No actualizar IPZ ni Barril. Pendiente de reconciliación central por Integridad, no se envió comunicación ni se mutó su directorio. No se acredita cierre global.


### §22.15 — Delta ciclo 17 · integridad de revisión y accesibilidad (2026-12-07)

**Mandato literal de retoma:** «Otro ciclo igual» y «Continua agotando los requerimientos que tenemod sispoinibles. ... Muestrame al final del turno, la lista de p0endients.» Retoma O, R4 condicionada, identidad literal local:Language/default. DG agotar los requisitos acreditados sin ampliar alcance; NI integridad de revisiones docentes, accesibilidad existente y reconciliacion de marca. No transferir titularidad, ni activar 1.n, ni usar Work/Codex. Se conserva LAN-103, ninguna mutacion de produccion o cuenta real.

**Base:** [11de4bdef4371f1f987cb4a1b281288a68af1e10](https://github.com/SeryMente/Language/commit/11de4bdef4371f1f987cb4a1b281288a68af1e10), PR29 draft 35 commits, CI de su propia rama [47854216190](https://github.com/SeryMente/Language/actions/runs/47854216190) SUCCESS 22/22. Directorio R49-20261207 releido, blob 09770d8ca499a2576c266686657f408f9b389209, entrada exacta y precondiciones condicionadas sin cambios.

**M-04/M-06/M-08/M-13/M-17/M-18, integridad de formularios docentes:** [ec9f3f09ded62cdd21eea06413d8ef8a4db1d119](https://github.com/SeryMente/Language/commit/ec9f3f09ded62cdd21eea06413d8ef8a4db1d119) y [6e4311e246f3a3ccae596a735569fcaff38451db](https://github.com/SeryMente/Language/commit/6e4311e246f3a3ccae596a735569fcaff38451db). Se impide importar o copiar otro borrador de rubrica mientras exista uno local; se exige descarte explicito, y se invalida confirmacion al cambiar campos o agregar/quitar criterio. Se invalidan confirmaciones de escucha y fluidez al cambiar original, intervalo u otros campos de evidencia; conserva restantes campos del borrador y no mantiene vinculo de hallazgo de otro original. Se exige nueva confirmacion de compartir tras editar formulario de informe. No se cambian kernel, taxonomia, datos, criterios acordados ni contratos de almacenamiento. Primer run 47855335458 cancelado al avanzar candidato (no se afirma PASS de esa revision aislada). Revision final [CI 47855412560](https://github.com/SeryMente/Language/actions/runs/47855412560), job 146755708295, SUCCESS 22/22, 111/111 unitarias, 10/10 PostgreSQL aislado, 28/28 HTTP, Chromium PASS_BROWSER_RUBRIC_DRAFT, PASS_BROWSER_OBSERVATION_REVIEW, PASS_BROWSER_PUBLICATION_REVIEW y PASS_BROWSER_REVIEWED_MEASUREMENT. Pruebas sobre audio sintetico, no medicion humana. Avance rapido dos commits de 11de4bd a 6e4311e, verificado en rama PR, 37 commits draft.

**M-17, identidad visual comprobada:** comparacion de arboles Git con PR18 [06edc5ad2b58d19dbdc48fab001dbbc1a9ececff](https://github.com/SeryMente/Language/commit/06edc5ad2b58d19dbdc48fab001dbbc1a9ececff) acredita los 26/26 blobs de apps/learning-lab/public/abdf identicos, sin ausentes ni cambios, incluidos 12 iconos especificos, logotipos y variantes PWA. PR18 explicita paleta aprobada #142B45, #0D1E33 y #203B5E. Manifiesto y CSS actuales conservan valores; pruebas de contraste, dimensiones y paleta previas vigentes. No afirmar que estos 12 iconos sean el paquete posterior de 16 de Astra ni que 26 activos equivalgan a sus 50 archivos. No fusionar PR18 divergente por duplicacion.

**M-14/M-17/M-18, candidato de accesibilidad:** [278dff693f39c3ed6f20fd416e9985e94c467428](https://github.com/SeryMente/Language/commit/278dff693f39c3ed6f20fd416e9985e94c467428), hijo directo de 6e4311e, tres archivos existentes. Nombres accesibles explicitos de reproductor de toma local, reproductor D02 de observacion e indicador de envio. Chromium verifica nombres mediante arbol real de accesibilidad CDP, no solo atributos. Relectura exacta del commit antes de mover candidato. [CI 47856192903](https://github.com/SeryMente/Language/actions/runs/47856192903) al corte [{"id":146757681495,"status":"completed","conclusion":"success","passed":22,"active":[]}]. No afirmar conformidad WCAG integral, lector de pantalla real ni prueba fisica; indicador etiquetado pero su nombre no tiene prueba dedicada de arbol durante envio. Promover solo con PASS integral y evidencia PASS_BROWSER_MEDIA_ACCESSIBLE_NAME mas regresiones D02.

**M-09/M-10/M-18, siguiente candidato construido y releido:** [9ee9a4a2e09c1eadd09c495403e4775baa2e0197](https://github.com/SeryMente/Language/commit/9ee9a4a2e09c1eadd09c495403e4775baa2e0197), hijo directo de 278dff6. Formulario de revision cualitativa existente conserva borrador en memoria ligado al resultado y base exactos, impide cambio de original/bloque con borrador activo, invalida confirmacion al cambiar nota/selecciones y protege frente a revision concurrente. Si cambia base conserva nota y conteo de selecciones, bloquea guardado y exige descarte explicito antes de mostrar la revision vigente. Sin nuevas rutas, dependencias, persistencia, pantallas ni procesamiento real. Fixture de navegador exige proyeccion sintetica exacta; prueba nueva previene cambio de fuente, verifica revisiones concurrentes y readback de ambas versiones. Commit preparado sin mover rama al corte, aun no certificado; mover solo tras PASS de padre. Prueba esperada PASS_BROWSER_ANALYSIS_DRAFT. No afirmar cobertura de cambio entre multiples bloques reales ni todos los casos de cambio de rubrica.

**Recuperacion de fuentes:** RDC lista Fila4/PC10 y PC4 offline, unico dispositivo online fuera de la autorizacion de ABDF; no se uso. Busqueda de nombres exactos adicionales de export General Codex, orden de construccion V1, diseno V1 y paquete constructor en biblioteca/conversacion no devuelve coincidencias exactas en primera pagina; no prueba ausencia global. Referencias historicas de conversaciones senalan ZIP original en escritorio de fila4 y retorno en expediente, solo pistas no cotejadas con bytes; se mantiene pendiente matriz original 232/25 y paquete visual de Astra. No restaurar ni reconstruir corpus por inferencia. Proyecto Vercel original conserva bloqueo del ciclo 16; no se creo infraestructura ni se uso equipo no autorizado.

**Pendientes:** (1) certificar accesibilidad y borrador de analisis, releer PR; (2) recuperar 232, diseno y paquete Astra, cotejar CDD pleno/SAM/filiacion/IPZ; (3) recuperar originales nativos de sesion 2 sin alterar manifiesto MP3; (4) completar procedencia y objetivos acordados; (5) restablecer acceso al proyecto Vercel original, entorno, anclas, persistencia y rollback; (6) correo real solo con prueba autorizada; (7) consentimiento separado para procesamiento externo; (8) transcripcion, analisis, revision e informe de evidencia real; (9) estrategias, ejercicios y transferencia longitudinal real; (10) accesibilidad completa y dispositivos fisicos, conformidad de activos definitivos; (11) certificar revision exacta, merge/despliegue cuando se acrediten puertas. Fecha de entrega documentada jueves 2026-12-10 10:00 Querétaro. Sin porcentaje sobre universo no recuperado. DG cero ampliacion; NI cerrar candidatos existentes, priorizar fuentes y entrega real, no construir por inercia.



**Cotejo complementario ciclo 17:** [278dff693f39c3ed6f20fd416e9985e94c467428](https://github.com/SeryMente/Language/commit/278dff693f39c3ed6f20fd416e9985e94c467428), [CI 47856192903](https://github.com/SeryMente/Language/actions/runs/47856192903), job 146757681495, SUCCESS 22/22, 111/111 unitarias, 10/10 PostgreSQL, 28/28 HTTP. PASS_BROWSER_MEDIA_ACCESSIBLE_NAME y comprobación de nombre del audio de observación en rama Chromium de medición, PASS_BROWSER_REVIEWED_MEASUREMENT, PASS_BROWSER_RUBRIC_DRAFT, PASS_BROWSER_OBSERVATION_REVIEW y PASS_BROWSER_PUBLICATION_REVIEW. Avance rápido certificado de 6e4311e a 278dff6, rama y PR29 releídas, 38 commits draft. No se declara conformidad WCAG completa ni prueba física; no se modifica producción.

**Candidato lingüístico publicado en rama de validación:** avance rápido de 278dff6 a 9ee9a4a2e09c1eadd09c495403e4775baa2e0197, tras verificar padre y diferencia de tres archivos. [CI 47856887026](https://github.com/SeryMente/Language/actions/runs/47856887026), job 146760153503, corte [{"id":146760153503,"status":"in_progress","conclusion":null,"passed":11,"active":[["Production build","in_progress",null]]}]. PR29 278dff693f39c3ed6f20fd416e9985e94c467428, 38 commits, draft=true. Conservar base certificada hasta PASS exacto y prueba PASS_BROWSER_ANALYSIS_DRAFT, regresiones D02, accesibilidad y HTTP. No promover por avances parciales.

**Consentimiento, lectura exclusivamente:** dos búsquedas acotadas en Gmail del piloto desde 2026-11-01, términos ABDF/Walter/Language Lab combinados con Groq/Whisper/procesamiento externo/third-party y consentimiento/recording permission/processing permission. Ambas devolvieron cero mensajes y sin paginación. No prueba ausencia universal de autorización, no sustituye los manifiestos con externalProcessing=false. Se mantiene la prohibición de enviar audios o transcripciones reales hasta consentimiento específico acreditado. Ningún correo enviado ni modificado.

**Estado de agotamiento:** las 18 macroexigencias tienen mecanismos implementados o criterios de aceptación identificados; no equivale a cobertura íntegra de las 232 ni aprobación real. Los defectos reproducibles identificados en este ciclo se trataron sin añadir funciones ajenas al plan; los bloqueos centrales son fuentes, consentimiento, acceso al despliegue y aceptación real. NI certificar candidato lingüístico y recuperar precondiciones; evitar ampliar el producto por inercia. Retoma R4 condicionada. DG agotar alcance acreditado.


### Ciclo 25 · corte consolidado de implementación y trazabilidad (2026-12-07)

Referencia de continuidad: [objeto ABDF](https://github.com/SeryMente/Language/blob/propuesta/abdf-persistencia-20261206/frentes/abdf/OBJETO-CANONICO.md) y [matriz histórica provisional](https://github.com/SeryMente/Language/blob/propuesta/abdf-persistencia-20261206/frentes/abdf/fuentes/COTEJO-F30-N1-20261207.json). Este corte actualiza el estado técnico de las 18 macroexigencias; no cambia su alcance ni sustituye el CDD, la matriz V1.2 o sus oráculos. Retoma O/R4, DG fidelidad al diseño aprobado, NI agotar requerimientos acreditados. Sin adjudicación nueva.

**Base certificada:** PR #29 draft avanzó de 53 a 54 commits, revisión [e5b68e02a9407322d5b48c279ebd08d744cd5f10](https://github.com/SeryMente/Language/commit/e5b68e02a9407322d5b48c279ebd08d744cd5f10), [CI 47937016937](https://github.com/SeryMente/Language/actions/runs/47937016937) SUCCESS 22/22, 111 unitarias, 10 PostgreSQL aisladas, 28 HTTP, 7 recuperación HTTP y 10 comprobaciones de recuperación UX. Los 95 marcadores documentados del corte anterior siguen presentes. M13/M14/M18: nueva confirmación de escucha y atribución obligatoria al editar comentario histórico; Chromium acredita revisión sobre M4A sintético, invalidaciones por comentario/hablante/intervalo y readback idéntico de original y devolución para ambos roles asignados. Sin nuevas pantallas, rutas ni dependencias.

**Candidato M18 adicional:** [7d272ae02385b1c7bc5288d928590182b276f504](https://github.com/SeryMente/Language/commit/7d272ae02385b1c7bc5288d928590182b276f504) conserva original y exige estructura RIFF/WAVE completa antes de publicación, incluso con SHA coherente del archivo truncado. Cotejo estático y fixtures nuevos para ausencia de datos, truncamiento, longitud inválida y metadatos con padding; conserva el error público genérico del upload y no restringe todos los WAV a PCM para análisis D02. CI [47938025855](https://github.com/SeryMente/Language/actions/runs/47938025855) aún no terminal al corte. No atribuir PASS ni integrar hasta certificación exacta; consultar estado actualizado en el objeto de continuidad.

**Trazabilidad:** matriz [3bf70365c95bbaa078ff9e92a8065d1ad1a5cd72](https://github.com/SeryMente/Language/commit/3bf70365c95bbaa078ff9e92a8065d1ad1a5cd72) indexa 81/81 IDs funcionales históricos, 93 ocurrencias con SHA256 de línea y 18 macroexigencias con localizadores en revisión 5e2c22c, blob ff79c43050b103ad2e877363f2ed3572f979703a. Clasificación analítica: 22 alineados al mecanismo, 40 adyacentes/no equivalentes, 9 propuestas históricas, 1 condicional, 9 sin macro explícita. No autoriza calendario, observaciones opt-in u otras extensiones por ausencia de macro. 142 N1 históricos: 54 E, 56 P, 32 U (88 residuales); 84 H separados. Sin cambio de clasificación ni porcentaje sobre 232/25 no recuperados. Mantener prioridades: fuentes V1.2 y activos originales, acceso al proyecto Vercel original y Neon con puertas de identidad/permiso/TLS/rollback, originales nativos de sesión 2, consentimiento externo y aceptación real de análisis/informe, dispositivos físicos. No modificación de cuenta, correo, datos, secretos, permisos, producción o gasto.

**Actualización terminal del candidato WAV:** CI [47938025855](https://github.com/SeryMente/Language/actions/runs/47938025855), job 147043834752, SUCCESS 22/22; 112 unitarias, 10 PostgreSQL aisladas, 29 HTTP y recuperación UX aprobadas. Los dos marcadores WAV nuevos y 99/99 referencias anteriores se comprobaron en log de SHA exacto. PR29 releída en [7d272ae02385b1c7bc5288d928590182b276f504](https://github.com/SeryMente/Language/commit/7d272ae02385b1c7bc5288d928590182b276f504), 56 commits, draft, sin merge. Reemplaza el estado pendiente indicado arriba. Matriz final [40c92b2f500a44d4518aa6518cbfa089d08214f5](https://github.com/SeryMente/Language/commit/40c92b2f500a44d4518aa6518cbfa089d08214f5), objeto [9d230dda8f4eaa9fb0d3657a4f12fc2896b46b8b](https://github.com/SeryMente/Language/commit/9d230dda8f4eaa9fb0d3657a4f12fc2896b46b8b), ambos releídos. 95→103 referencias de prueba (cuatro marcadores distintos nuevos); 54 E/56 P/32 U permanecen. Certificación aislada, no aceptación real o despliegue.


### Ciclo 26 · importación nativa del alumno, recibo acotado y compuertas individuales (2026-12-07)

DG fidelidad al diseño aprobado, cero bloat. NI agotar evidencia acreditada y reducir brecha documental. Mandato literal del operador: «Continua agotando los requerimientos que tenemod sispoinibles. Cubre el maximo terreno, con la mas alta calidad, sin detenerte o parar de trabajar hasta gastar el time out del turno. Siempre muestrame la reduccion de la brecha documental.» Se conserva la instrucción de minimizar retornos innecesarios; no se garantiza duración mínima ni timeout. Identidad local:Language/default, R49-20261207 (directorio blob 232874ea0f96bcbc441a13b8b99c30ec01d40edd), R4 condicionada, autoridad asignada generación 1 preservada, OCP b24c47dec5d0489c7f4f9c61381cc667d10f0472 y CDD f0f414e1cb04823095791156320373c73c2c16dd de recuperación, control 593ebd5e5c24d91fbb054f5419c2121b77725fe9. Sin autorización de producción, datos externos, correo, cambios de cuenta o costo.

**Resultado técnico:** [fa70f9a5d097f21836c56b37b6da49f463b7d9c1](https://github.com/SeryMente/Language/commit/fa70f9a5d097f21836c56b37b6da49f463b7d9c1) hijo directo de 7d272ae, cuatro archivos (+111/-17). Importación M4A/MP3 sin extensión mediante firmas de contenido; normaliza MIME de reproducción sin variar original, conserva toma anterior si sustituto no abre metadatos, no declara decodificación integral. Recibo de práctica verifica alumno, draft, MIME y campos de persistencia antes/después de commit y retry; readback con identidad de catálogo incorrecta denegado. Pruebas nuevas de aceptación sintética UI y servidor: PASS_BROWSER_NATIVE_STUDENT_IMPORT, PASS_BROWSER_PRACTICE_RECEIPT_SCOPE, «practice receipts and catalog reject mismatched provider identity or MIME». [CI 47940313251](https://github.com/SeryMente/Language/actions/runs/47940313251): job 147051792080 falló por Timeout: isolated Chromium en arranque de Secure Delivery antes de workspace; 113 unitarias, PG/build/29 HTTP aprobados. Reintento del mismo SHA job 147052948262 SUCCESS 22/22, 113/113 unitarias, 10 PG aisladas, 29 HTTP y UX, los 103/103 marcadores anteriores presentes. Fast-forward sin force y lease 7d272ae, PR29 releída draft 57 commits, head fa70f9a, no merge. [CI integración 47941400068](https://github.com/SeryMente/Language/actions/runs/47941400068) en curso al corte. No ampliar pantallas, rutas ni dependencias; no afirmar dispositivo físico, aceptación de originales reales ni operación productiva.

**Reducción de brecha documental:** matriz [956220d198efe2b3ed887a0d456cdee07dd90675](https://github.com/SeryMente/Language/commit/956220d198efe2b3ed887a0d456cdee07dd90675) blob c66609b4587844dbe4830fde62cd2546445152ac releída. 88/88 residuales con ID, paquete, estado histórico, compuerta primaria y próxima evidencia; 33 antes revisados en grupos, 55 nuevas disposiciones individuales, ninguna reclassificación. Compuertas primarias: 45 fuente, 23 real, 7 dispositivo, 4 visual, 3 condicional, 3 manual, 2 histórica, 1 release; no son mutuamente excluyentes en la realidad. Referencias probatorias 103→109 (+6 asociaciones, tres marcadores distintos). 142 N1 históricos 54 E/56 P/32 U; 84 H aparte. No calcular cumplimiento de 232/25 ausentes.

**Recuperación Astra/autoridad:** ZIP OCP-EXPEDIENTE-CONTINUIDAD-R11-20261206.zip, 756734 bytes, SHA256 feefc0105c76ed046856fd4f81b00c60b2bfde14429319a19c9eaf8ce5c9d57b, 69/69 miembros del manifiesto exactos. Fuente interna ChatGPT-INTEGRIDAD-20261206-0921.md SHA256 65c70683533255addb25ead8f544a415e152af6599ba02257f4ebed0d585af22, líneas 10169–10238: adenda original del operador del 4 dic, exclusivamente identidad/UX, azul marino mate, iconografía propia, sistema visual, claridad y verificación; informe de entrega histórica líneas 10465–10469. No es retorno final ni matriz V1.2. Se comprobaron 26 activos /abdf, 12 SVG propios, 16 componentes piloto sin referencia explícita a /abdf/iconos; no afirmar uso global ni 16 activos finales. RETORNO-IPZ-R08-20261206.md histórico, N17 no actualizado; acta histórica de reconciliación CDD líneas 11379–11455; recibo y cotejo final no localizados en main revisado. No publicar export privado ni archive. No sustituye contrato vivo/SAM/filiación vigente. Sin cambios de titularidad.

**Siguiente:** cotejar fuentes finales V1.2 y Astra (no reconstruir 232), CDD/SAM vivo, permiso Vercel original y anclas Drive, Neon dedicado NOLOGIN/TLS/identidad/cupo/rollback, originales nativos sesión 2, consentimiento externo y objetivos acordados, análisis e informe real, aceptación y entrega. Mientras esas precondiciones falten, corregir exclusivamente defectos reproducibles del alcance vigente y certificar en GitHub cloud. Horizonte 10 dic 10:00, no promesa de cumplimiento. Sin merge, despliegue ni gasto.


### Ciclo 27 · autorización histórica exacta, identidad visual y trazabilidad individual N1 (2026-12-07)

DG fidelidad al diseño aprobado, sin bloating. NI agotar construcción acreditada, evidencia de aceptación y brecha documental. Operador reitera literalmente: «Continua agotando los requerimientos que tenemod sispoinibles. Cubre el maximo terreno, con la mas alta calidad, sin detenerte o parar de trabajar hasta gastar el time out del turno. Siempre muestrame la reduccion de la brecha documental.» Se minimizan retornos innecesarios; no se garantiza duración mínima ni timeout. Retoma R4 condicionada local:Language/default, directorio R49-20261207 recuperado, control de responsabilidad generación 1 blob 593ebd5e5c24d91fbb054f5419c2121b77725fe9, no transferencia ni cambio de autoridad. Base de producto fa70f9a; CI integración [47941400068](https://github.com/SeryMente/Language/actions/runs/47941400068) job 147055559846 22/22 SUCCESS.

**M-13/M-14/M-18: autorización y recibo históricos.** [70b3cb797cee2823733b78aa2877e3baad1aba4e](https://github.com/SeryMente/Language/commit/70b3cb797cee2823733b78aa2877e3baad1aba4e) hijo de fa70f9a, cuatro archivos existentes. Reordena las dos confirmaciones existentes después de los archivos; invalida ambas al editar fecha/título/secuencia/referencia, cambiar original, modo/derivado o ante error del original vigente. No sustituye ni borra otras partes ante rechazo. Comprueba recibo antes/después de commit, ID, secuencia, slot, autorización, hash, MIME, tamaño, duración, unicidad y readback exacto de manifiesto. [CI 47942058458](https://github.com/SeryMente/Language/actions/runs/47942058458), job 147057835070, 22/22 SUCCESS, 114/114 unitarias, 10/10 PG aisladas, 29 HTTP y oráculos de Chromium. Nuevos «PASS_BROWSER_HISTORY_AUTHORIZATION_SCOPE» y «historical receipts reject altered scope and duration, preserve exact authorized retry»; 109/109 asociaciones previas verificadas en log de SHA exacto. Fast-forward con lease sin force a PR29, 58 commits draft; CI propia rama [47942614728](https://github.com/SeryMente/Language/actions/runs/47942614728) job 147059734738 SUCCESS 22/22. Sin originales reales ni producción.

**M-17: identidad visual recuperada, no nuevo diseño.** [5309b25](https://github.com/SeryMente/Language/commit/5309b25f9563f88732a2776284b8c6ecb52b22ad) sustituyó iconos genéricos de controles existentes por siete SVG propios existentes; CSS mask hereda color, aria-hidden, texto intacto. Corrigió avisos café/mostaza heredados por fondos mates y azul aprobado, contraste de texto 13.00:1 y 10.27:1. 26/26 activos exactos respecto a PR18 06edc5a y base 70b3cb7, 12 SVG específicos existentes, siete reutilizados (objetivo, grabar, muestras, mensajes, expediente, vocabulario, publicar); 49 archivos API/páginas/package cotejados intactos. No añadir pantallas, rutas, servicios, dependencias o activos. CI 47942635602 job 147059807669 FAIL en nombre accesible de encabezado; 115 unitarias, 10 PG, build y 29 HTTP habían pasado. Se añadió etiqueta AX exacta del encabezado visible y diagnóstico/normalización de espacios de prueba, sin relajar semántica. [5b4e5d099f0425bf05fd95ce7a89e537faff85a1](https://github.com/SeryMente/Language/commit/5b4e5d099f0425bf05fd95ce7a89e537faff85a1), [CI 47943127468](https://github.com/SeryMente/Language/actions/runs/47943127468), job 147061532294, 22/22 SUCCESS, 115/115 unitarias, 10 PG y 29 HTTP, PASS_BROWSER_BRAND_GLYPHS y «ABDF uses its existing own iconography without changing labels or warm neutral notices». Conserva 115/115 referencias previas de familias y 109/109 asociaciones de las filas E. Fast-forward sin force PR29 60 commits draft, sin merge. No acreditar paquete visual definitivo de Astra, 16 iconos finales, WCAG integral ni dispositivo físico.

**Reducción documental:** [matriz individualizada 41e6553](https://github.com/SeryMente/Language/commit/41e6553bc7f7ea928d3f955d88a700bda8e2b371) blob 75ae1e1369396f553dbf5334f7e8f78e34b58702 releída: 88 filas residuales previas + 54 filas E de mecanismo vinculado a prueba literal = 142/142 IDs históricos con disposición individual; brecha de trazabilidad individual 54→0. De las 54 E, 49 asociaciones específicas de mecanismo y cinco proxies explícitamente limitados; 109 asociaciones y 74 marcadores distintos verificados. No son oráculos literales completos V1.2. 54 E/56 P/32 U, 88 residuales y 84 H separados, sin reclasificación ni porcentaje de 232. Referencias de familias 109→115→120 (+11 asociaciones, cuatro marcadores nuevos distintos). Matriz de compuertas [5c8f3a2](https://github.com/SeryMente/Language/commit/5c8f3a2cdc2a1668b9c7dd59a3f1ece28c59c9a7), matriz certificada actual [08d0a3c80e8161fb4f4c2be3ddbb9cb907d8ab1d](https://github.com/SeryMente/Language/commit/08d0a3c80e8161fb4f4c2be3ddbb9cb907d8ab1d) blob d52c01eed27b6e2fd1d2480eb76f12ca37e42ec7, relectura exacta.

**Compuertas reales de autenticación, sin escribir Neon:** consulta de catálogo SELECT en proyecto existente abdf-auth crimson-dawn-47782778, branch br-withered-mountain-bb9tb4o0, db abdf_auth, PostgreSQL17, org org-noisy-voice-29274254 plan Free observado. Runtime abdf_runtime NOLOGIN, 8 columnas base credential, 0/7 columnas contacto, 0/7 permisos UPDATE contacto, CHECK contact_binding_v1 e índice único credential_contact_unique_v1 ausentes, instalación/credencial/presupuesto 0/0/0. No es activación ni certificación de costo total; 281s compute y 14139 bytes de transferencia al corte metadata. Migración y grants contacto blobs c8dd4940ae6db86d424dd52d04d5e59fa7950d7d y 35d69f8abb945321a474275e1f0871c7e8160bbc, release 9cbd54ff5cf0d53d809d73f469f713fc55bd6284; mantener ABDF_CONTACT_CHANGE_ENABLED=0, no elevar bloqueo opcional a bloqueo universal. auth-state blob 7f5f9f11dc67f41ddd0f983a5b4e7d4f3bba8bd9 usa to_jsonb(c) para columnas opcionales. Prueba adicional solo tests en [7346cd14adb257bc8beabf631eb9550f9ec540a3](https://github.com/SeryMente/Language/commit/7346cd14adb257bc8beabf631eb9550f9ec540a3), CI [47943671970](https://github.com/SeryMente/Language/actions/runs/47943671970) pendiente al corte; comprobar autenticación/recuperación/rotación base sin contacto y rechazo de escritura opcional, transacción sintética revertida y posterior migración normal de fixture. No cambiar DDL, grants, LOGIN, secreto, cuenta ni correo reales. No promover hasta CI exacta y conservación de todas las referencias.

**Recuperación y saldo:** relectura de inventario ZIP R11 y SHA exacto, sin V1.2 ni retorno final Astra en miembros inspeccionados; PC8 único online, Fila4/PC10 no disponibles; no usar otro equipo. Consulta acotada correo con asuntos ABDF/Learning Lab/Walter from the Library desde 6 dic: 0 coincidencias; no acredita ausencia global ni consentimiento. P0: originales V1.2/232/25 y retorno Astra, CDD/SAM/IPZ vigentes y reconciliación; acceso al Vercel original, anclas Drive y autorización/identidades/cuota/TLS/runtime/rollback para Neon; originales de sesión 2, objetivos realmente acordados, consentimiento externo y proveedor real; transcripción, revisión, medición, informe y entrega. P1 pruebas físicas/accesibilidad completa y seguimiento longitudinal según evidencia. Horizonte 10 dic 10:00; no promesa de cumplimiento. IF01 continuar ordinario con GitHub nube; no Work/Codex, merge, despliegue, gasto ni datos privados en Git.


**Adenda de certificación del ciclo 27 — corte terminal del candidato:** [7346cd14adb257bc8beabf631eb9550f9ec540a3](https://github.com/SeryMente/Language/commit/7346cd14adb257bc8beabf631eb9550f9ec540a3), hijo directo de 5b4e5d0, exclusivamente `tests/auth-state-postgres.test.mjs` y `tests/fixtures/auth-db-fixture.mjs` en apps/learning-lab; cero cambios de aplicación. [CI 47943671970](https://github.com/SeryMente/Language/actions/runs/47943671970), job 147063426555 SUCCESS 22/22, 115/115 unitarias, 11/11 PostgreSQL aisladas, 29/29 HTTP sintéticas y Chromium/recovery. Marcador exacto «base auth schema supports rotation and recovery before optional contact migration; change fails closed»; confirma mecanismo de autenticación base antes de migración opcional, rotación/recuperación, rechazo cerrado de cambio de contacto, rollback del ensayo y migración posterior normal. Las 120/120 asociaciones de familias previas y 109/109 individuales verificadas en log del SHA exacto. CI de integración de marca [47943648419](https://github.com/SeryMente/Language/actions/runs/47943648419) job 147063345202 SUCCESS 22/22. Fast-forward con lease sin force, [PR29](https://github.com/SeryMente/Language/pull/29) releída: 61 commits, head 7346cd1, draft, no merge. [CI de rama 47944184860](https://github.com/SeryMente/Language/actions/runs/47944184860) en curso al corte; no confundir con CI exacta ya aprobada.

**Matriz terminal:** [bc4d7ca63e25fbaaa859ed81f0208970dc6948f4](https://github.com/SeryMente/Language/commit/bc4d7ca63e25fbaaa859ed81f0208970dc6948f4), blob 81943f60d7a3bdbdff465abb1190f3e7a6c6e3f9, relectura íntegra exacta. Familias 109→123 (+14 asociaciones, cinco marcadores distintos nuevos en ciclo 27); 54 vínculos individuales añadidos, cobertura de trazabilidad 88→142/142, brecha 54→0; 54 E, 56 P, 32 U sin reclasificar (88 residuales), 84 H separados, universo V1.2 232/25 no recuperado. La ausencia de migración de contacto no es bloqueo universal de autenticación base; mantener bandera de contacto 0. La base productiva continúa sin bootstrap ni identidades, runtime NOLOGIN y TLS operativo no acreditado; no DDL, grants, secreto, cambio de cuenta, correo, producción, gasto ni aceptación de Walter. R4 condicionada y F generación 1 intactas. Próximo paso: cotejar resultado de CI de rama y ejecutar solo las precondiciones autorizadas de recuperación documental y liberación, originales/consentimiento/análisis real; no añadir funcionalidades por inercia.


## Ciclo 28 — reducción de brecha documental y comprobantes de intercambio (2026-12-07)

**Entrada y autoridad.** Retoma ordinaria R4 condicionada del ID registrado `local:Language/default`; directorio R49-20261207, blob 4b17911aafc8bf1029977957afbd37f154eeb804, cotejado para localización; OCP histórico blob b24c47dec5d0489c7f4f9c61381cc667d10f0472 en ref 24939d92a884f2851b2c02ccad853d6eb97f7ea8; CDD recuperado parcialmente (LAN-08, blob f0f414e1cb04823095791156320373c73c2c16dd). Control asignado generación 1, blob 593ebd5e5c24d91fbb054f5419c2121b77725fe9, sin transferencia. Pendientes IPZ, CDD/SAM/filiación plena; no canonizar alcance final por inferencia.

**Mandato literal de salida (Interprete, ciclo 28):** «Este es el reporte que mas me interesa y que necesito ciclo a ciclo.» y «Siempre muestrame la reduccion de la brecha documental.» Regla operativa registrada: presentar antes/después de trazabilidad por universo y denominador fijo, E/P/U y H separados, saldo de acreditación, referencias probatorias y marcadores distintos, enlace exacto de matriz releída, límites y siguiente paso. Maximizar trabajo útil verificable, no devolver control por resultados triviales; no garantizar duración mínima, timeout ni ejecución posterior. No asignar LAN nuevo sin CDD íntegro.

**Línea de base:** PR29 61 commits, 7346cd14adb257bc8beabf631eb9550f9ec540a3; CI propia rama [47944184860](https://github.com/SeryMente/Language/actions/runs/47944184860), job 147065191068, 22/22 SUCCESS. Matriz previa blob 81943f60d7a3bdbdff465abb1190f3e7a6c6e3f9, 54 E/56 P/32 U, 88 residuales; 142/142 N1 individualizados, 84 H aún sin disposición individual; 123 asociaciones de familias y 109 individuales E.

**Recuperación documental:** archivo original R11 SHA256 f02fd6454b29d3815129f89ac2be245630391ee84a7a1b502d7a5e4518594a0e, miembro F30-BASE-SEMANTICA.json SHA256 ccc9ccf87fbb1021dc06e83a75e367e311769eb79c0de96f6d9dbbc76e36c3eb, 651727 bytes; 226 unidades, 262 anclas en 44 fuentes verificadas previamente. Se relee el significado original y se añaden 84 H con localizador exacto, ID, fase, paquete, referencias de fuente, disposición y próxima evidencia: 37 diseño, 31 proceso, 12 proceso condicional, 1 N2, 1 N3, 1 futuro, 1 ejecución, 113 anclas. [12d3019](https://github.com/SeryMente/Language/commit/12d301994482a63bcc3ec763ca245bc7d22bf3cd), blob c07083120e9ff029725c1d0ad3044bba86a23f98, relectura exacta. Cotejo de transcripción de metadatos FNV-1a32 4f12429c y 3254 bytes igual a extracción original, no reemplaza SHA256. Trazabilidad del universo histórico 142/226→226/226, brecha 84→0; N1 permanece 142/142. H no se cuenta como alcance N1 ni implementación. V1.2 232/25 y retorno Astra final siguen no recuperados.

**Comprobantes de intercambio:** [731cb6d66679dc11d724d0bdd20f3137f7293b0f](https://github.com/SeryMente/Language/commit/731cb6d66679dc11d724d0bdd20f3137f7293b0f), hijo directo de 7346cd1, ocho archivos existentes. Compara rol/expediente esperado, identidad, fecha, requestId, muestra y contenido exacto de seis clases (palabra, devolución, devolución histórica con fuente, mensaje, lectura y decisión con predecesor). Lectura fija ámbito y escrituras de interfaz lo remiten; GET/POST rechazan ámbito distinto. UI conserva borrador y solicitud ante recibo alterado; reintento recupera un único registro. [CI 47949614272](https://github.com/SeryMente/Language/actions/runs/47949614272), job 147083967204 SUCCESS 22/22, 116/116 unitarias, 11/11 PG aisladas, 30/30 HTTP, Chromium. Marcadores: private exchange receipts require exact learner, payload, historical source and decision predecessor; exchange catalog and writes reject a different expected learner before mutation; PASS_BROWSER_EXCHANGE_RECEIPT_SCOPE; PASS_BROWSER_PLAN_RECEIPT_SCOPE. 123/123 referencias de familias y 109/109 individuales anteriores presentes en log de SHA exacto. Fast-forward con lease sin force a PR29, 62 commits; lectura inmediata desactualizada, segunda lectura confirmó SHA tanto en PR como referencia, no repetir escritura. [Matriz 1b3f7c1](https://github.com/SeryMente/Language/commit/1b3f7c1c36d8a5e7b4a17229054c8780e2230766).

**Evidencia parcial:** cotejo individual de los 56 P contra origen y pruebas. 43 mecanismos relacionados con 80 asociaciones exactas de marcadores, 42 vinculaciones individuales adicionales respecto al enlace previo de R-VOC-LISTA; 13 sin prueba CI individual seleccionada, sin inferir ausencia universal. Identifica límite por fila, familia fuente, compuerta y próxima evidencia. [80dc7a4](https://github.com/SeryMente/Language/commit/80dc7a4033bb3066c78917635224b4927f405f62), blob e3b96ecbeb9031855a6ebdad6b2545d5c852ea2c, relectura. No promoción por proxy. Cotejo de metadatos FNV-1a32 0ea94336, 1879 bytes, fuente exacta verificada.

**R-ESTR-RETROALIMENTACION:** fuente F30 E02P12, unidad 217; significado incluye utilidad/dificultad, sugerir ajuste, comentario docente, no inferir dominio por opinión. [f1d447222e89d508e7a85c062bb69c2aea73607e](https://github.com/SeryMente/Language/commit/f1d447222e89d508e7a85c062bb69c2aea73607e), hijo de 731cb6d, solo prueba de navegador, blob 31aabb371ca322bf569728f6d6c7c8e247c676d7. Formulario real de ajuste exige comentario, persiste utilidad/dificultad y sugerencia, docente recibe exactamente, devolución ligada a muestra y lectura por alumno, re-acuerdo con predecesor exacto. Compara observaciones, corridas, intervenciones y publicación antes/después; opinión no altera evidencia medida. [CI 47950666222](https://github.com/SeryMente/Language/actions/runs/47950666222), job 147087590570, 22/22 SUCCESS, 116/116 unitarias, 11/11 PG, 30/30 HTTP y PASS_BROWSER_LEARNER_PRACTICE_FEEDBACK. 135/135 familias, 118/118 asociaciones E, 80/80 parciales anteriores verificadas. Fast-forward sin force, [PR29](https://github.com/SeryMente/Language/pull/29) y rama releídas, 63 commits draft, head f1d4472, sin merge. Reclasificación P→E de mecanismo histórico solamente, no aceptación real. CI de rama [47951118370](https://github.com/SeryMente/Language/actions/runs/47951118370), job 147089161096, en curso al corte de esta adenda; CI exacta anterior ya aprobada.

**Balance documental y probatorio:** [matriz  ab1fd21](https://github.com/SeryMente/Language/commit/ab1fd21ef835f51d3691b0b27a5506445a7302d9), blob b8eb8a9e42026056412e461a4f390035c7e3006f, guardada y releída. 226/226 históricos con disposición individual, 142/142 N1; 54→55 E, 56→55 P, 32 U, 88→87 residuales (-1.14%). 123→138 asociaciones de familias (+15, cinco marcadores distintos nuevos); E individual 109→121 (+12), 50 mecanismos específicos/5 proxies limitados. Los P actuales conservan 42 filas con 78 asociaciones de mecanismos pertinentes, 13 sin selección CI; la fila promovida queda en transición histórica. No extrapolar a 232 ni declarar cierre E2E. No copiar literales privados ni originales a Git.

**Saldo y siguiente paso:** 87 N1 con compuerta primaria: 45 fuente, 22 real, 7 física, 4 visual, 3 condicional, 3 manual, 2 histórica, 1 liberación. Compuertas pueden coexistir. Recuperar V1.2/232/25, diseño/activos Astra, CDD/SAM/IPZ, proyecto Vercel original; conservar autorización de anclas Drive, Neon runtime NOLOGIN/identidades/consumo/TLS/rollback sin activación; recuperar originales de sesión 2, objetivos realmente acordados, consentimiento externo específico, análisis real revisado e informe. Sin alta de funcionalidades por inercia, sin merge/despliegue, modificación de secretos, correo, datos reales ni gasto. Horizonte 10 dic 10:00; no promesa. IF01 continuar ordinario con nube GitHub, no Work/Codex. 

**Adenda de cierre de integración C28:** [CI de rama 47951118370](https://github.com/SeryMente/Language/actions/runs/47951118370), job 147089161096, SUCCESS 22/22, SHA f1d447222e89d508e7a85c062bb69c2aea73607e. Log exacto verifica 138/138 referencias de familias, 121/121 individuales E y 78/78 parciales. PR29 releída 63 commits draft, sin merge. Control generación 1 blob 593ebd5e5c24d91fbb054f5419c2121b77725fe9 intacto. [Matriz terminal a846a66](https://github.com/SeryMente/Language/commit/a846a66668ba2c7bd91aa6ac5567427e27ee3bb2), blob dda446dc413a31fb83331a14c51d70b03584deeb, releída; 55 E/55 P/32 U, 87 residuales y 226/226 históricos individualizados. Cierre del corte de prueba, no del frente, V1.2 ni entrega real.

## C29 — 2026-12-08 — Recuperación de fuentes originales en Fila4

**Identidad y autoridad:** local:Language/default, operación ordinaria del candidato, sin transferencia F ni cambio del control generación 1. Fila4 (CENTRAL\\fila4), equipo PC10RCIF4EI4, perfil autorizado; workspace documental separado del clon Git. Directorio local anterior a R49: se conserva R4 condicionada hasta cotejo formal de registro/revisión/filiación y SAM/IPZ. No se sobrescribieron archivos locales ni ramas de otros frentes. IF01: continuar ordinario, no Codex/Work.

**Fuentes verificadas:** orden V1.2 SHA-256 4921555a01770fc19ea412b79345d61c4e2f5bbaeaf75fe481b41fca9ff0496e; paquete constructor 43/43, Astra manifiesto 100/100 y ZIP 101/101, marca UX 50/50 y 16 iconos, CDD local 106 encabezados. Huellas completas y localizadores en [matriz V1.2 C29](https://github.com/SeryMente/Language/commit/60527034f40e1ded8c6fe4c7d74f85c300bbc57b), blob bbd7c3cc64dc6498f415bad30f703611ea1d3e85, guardada y releída. El CDD no se da por íntegramente reconciliado por mero conteo de encabezados.

**Delta documental:** 0→232 IDs V1.2 recuperados y ubicados (148 N1 incluidas 8 condicionales, 3 mínimas y 1 posterior; 84 otras fases), 0→25 cola Astra, 45→0 carencias del criterio V1.2 en las 45 filas anteriormente bloqueadas por fuente. Las 45 siguen pendientes de aceptación. F30: 226/226 IDs corresponden; 218 formulaciones idénticas, 8 reformuladas, 6 nuevos IDs, 0 eliminados. De 50 filas sin LAN consignada en F31, cinco incorporan LAN vigente y siete tienen vínculo adicional explícito en Astra; quedan 38 sin vínculo LAN explícito, con anclaje literal S disponible. [Histórico preservado](https://github.com/SeryMente/Language/commit/6bb5f72fbdb1adcb3278f53651d93f282ffb5a37), blob 93326b2462c17466baf2caaed27105a7846f48cd; E/P/U 55/55/32, saldo 87/142, 138 asociaciones de familias, sin nuevas promociones ni pruebas del producto. Cola 25: 11 mecanismos directos aislados, 7 evidencia relacionada incompleta, 3 compuerta real, 1 liberación, 1 sin prueba pertinente, 2 documental; no equivale a A/B/C ni cierra alcance.

**Corpus y realidad:** 3/3 originales recuperados y sus SHA-256 coinciden con recibo histórico de lectura real (1 M4A de sesión 1 y 2 MP3 de sesión 2); las dos M4A preparadas de sesión 2 no son originales. El MP3 combinado local difiere del playback histórico: conservar, no sustituir. Dos archivos de transcripción localizados sin certificar atribución/segmentación/cobertura. Recibos históricos de acuerdo auténtico, publicación de objetivo, recuperación de docente y acceso de ambos roles localizados; no acreditan acceso o aceptación de la revisión actual. ffprobe no disponible en PATH, no se midieron duración ni calidad; no se envió audio/transcripción a GitHub ni proveedores externos. No se generó evaluación del estudiante.

**Liberación y alcance:** 11 enlaces .vercel locales coinciden con proyecto learning-lab original, prj_7JDzJTnYaAdSlhJ7j9JeDoYZiDj5, team_QBa5UlffJWznZ8ogFfKjaGQb. Conector GET 404 y deployments 403 incluso usando ID exacto; CLI no disponible en PATH. No crear duplicado ni cambiar configuración/secretos. Permanece compuerta Neon: proyecto abdf-auth original, NOLOGIN, sin bootstrap ni identidad productiva; contacto opcional no migrado y flag 0. LAN-97 excluye móviles y dispositivo personal del alumno; pruebas autorizadas de escritorio sustituyen la dependencia incorrecta de equipos móviles, no representan PASS. Marca Astra recuperada, no integrada al candidato por recuperación. LAN-103/104/105/106 mantienen consentimiento específico, comunicación y acceso real como condiciones.

**Base de producto sin cambios:** PR29 borrador, f1d447222e89d508e7a85c062bb69c2aea73607e, CI [47951118370](https://github.com/SeryMente/Language/actions/runs/47951118370) 22/22, pruebas sintéticas. Siguiente: fijar alcance de 25/148 y cotejar por criterio; integrar activos exactos en candidato aislado, pruebas de escritorio, revisión autorizada de corpus con atribución y objetivos, informe basado en evidencia; gestionar acceso efectivo al Vercel existente y precondiciones Neon antes de liberación. Sin merge, despliegue, modificación de secretos, mail, gasto ni promesa de entrega. DG/NI: ejecutar diseño sin bloat y reducir brechas hasta cierre inequívoco, conservar denominadores y reportar delta verificable.
