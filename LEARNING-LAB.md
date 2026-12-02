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

1. **Alumno:** el docente crea un expediente con nombre, idioma objetivo, propósito, objetivos e intereses. Los criterios iniciales son pocos y editables; no se construye todavía un catálogo universal.
2. **Sesión:** el docente registra una actividad y carga un audio original autorizado. Se guarda en Drive privado y se comprueba integridad mediante SHA-256.
3. **Transcripción:** Whisper genera texto y segmentos con tiempo. El docente atribuye cada segmento a alumno, docente o desconocido.
4. **Diagnóstico:** la IA propone observaciones concretas vinculadas a citas literales y segmentos. El docente revisa, corrige, descarta o acepta cada hallazgo.
5. **Lección siguiente:** el sistema convierte solo los hallazgos aceptados y los objetivos del alumno en una propuesta de lección editable: objetivo, práctica/actividad y criterio observable de éxito. El docente aprueba.
6. **Entrega:** informe breve imprimible con objetivos, evidencia, fortalezas, áreas observadas y próxima lección.

**Resultado mínimo demostrable:** un solo expediente, una sesión real, transcripción revisada, hallazgos con evidencia y una lección siguiente aprobada. Una segunda sesión sirve después para comprobar recurrencia; no bloquea la primera entrega.

### Qué significa “frecuencia” en el MVP

- La unidad inicial que puede mostrarse es el **conteo de hallazgos aceptados por categoría dentro de la muestra revisada**, acompañado por los fragmentos que lo sustentan.
- Ese conteo describe la muestra; no es una tasa general de dominio, no demuestra recurrencia estable y no permite comparar alumnos.
- No mostrar porcentajes, tasas de error, puntuaciones globales ni curva longitudinal hasta definir y validar el denominador específico de cada criterio. El denominador no se puede derivar de la lista selectiva de hallazgos que propuso el modelo.
- La segunda sesión comparable permite explorar recurrencia, pero no se declara progreso automáticamente.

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


## 18. Sesión de construcción · PC-14 / perfil PC 13 · 2026-12-01

**Entorno autorizado y autenticación**
- Equipo: PC-14; perfil Windows verificado: `PC-14\\PC 13`. No se utilizó PC10, fila4 ni otra conexión.
- Git 2.56.1 y GitHub CLI 2.106.0 instalados en la sesión efímera.
- `gh auth status` confirmó la cuenta `1interprete1`; Git remoto leyó las ramas y el clon utilizó `gh auth git-credential` como helper de una sola orden.
- Clon efímero de `feat/learning-lab-pilot` en `C:\\Users\\PC 13\\source\\repos\\Language`. No se considera persistencia: GitHub es la fuente.

**Baseline y corrección aplicada**
- HEAD de partida: `b58a4407ce92b1dde1f269c331d002b71cd75461`; working tree limpio al inicio.
- `npm ci`: completado; 359 paquetes instalados, auditoría reportó cero vulnerabilidades. Se observó aviso de versión deprecated para ESLint 9.39.5; no bloqueó el build.
- Se verificó `npm run lint`, `npm run build` y `git diff --check` después de los cambios; los tres terminaron con código 0.
- Se corrigió el guardado del expediente: ahora exige consentimiento de almacenamiento, no anticipa consentimiento de grabación ni de procesamiento externo.
- La carga de audio exige consentimiento de grabación y almacenamiento. El envío a Whisper vuelve a comprobar consentimiento externo, descarga el original y coteja SHA-256 antes de enviarlo.
- El endpoint de análisis vuelve a comprobar el consentimiento externo antes de enviar la transcripción a Groq.
- Se eliminó el cálculo de tasas cuyo denominador se derivaba de los hallazgos seleccionados por el LLM. La interfaz muestra conteos de hallazgos propuestos por categoría en la muestra, con fragmentos fuente; no presenta porcentajes ni curva.
- Se retiró el valor inicial precargado `Walter/English`; el docente debe recoger el nombre e idioma objetivo del cliente en el onboarding.
- Las propuestas de próxima lección se muestran en análisis e informe. La aprobación actual es del análisis completo; la edición individual del plan aún no está implementada.

**Persistencia y límites**
- Commit creado y push realizado: `27789e877dc929932dba642dc6dd548f08b09eab`, mensaje `fix(learning-lab): enforce consent and evidence-safe session analysis`.
- El checkout reportó working tree limpio después del push. La rama remota debe mantener este mismo HEAD; comprobar lectura de vuelta en GitHub.
- No se configuraron secretos de autenticación, Google Drive ni Groq. No se ejecutó prueba real de Drive, transcripción, análisis con audio ni flujo end-to-end.
- No se creó deployment, PR ni merge. No declarar el MVP operativo ni disponible para el cliente.
- Google Drive, Groq y el consentimiento del participante siguen siendo dependencias reales. La clave Groq citada en el registro histórico pertenece a otro perfil y no es portable.

**Siguiente acción mínima**
1. Resolver acceso a secretos y OAuth de Drive sin copiarlos a Git ni reutilizar almacenes de otro perfil.
2. Ejecutar una prueba real de guardar/recuperar expediente en Drive.
3. Con consentimiento válido, probar una única sesión: carga → SHA → Whisper → revisión de hablantes → hallazgos → próxima lección.
4. Corregir únicamente los fallos que impidan ese recorrido; luego decidir si hace falta un deployment protegido para el cliente.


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
