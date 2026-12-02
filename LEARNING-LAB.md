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

## 7. Criterio de aceptación del piloto

El piloto no se declara listo hasta comprobar en entorno desplegado:
1. Login real de walter, cambio obligatorio de credencial y sesión persistente segura.
2. Onboarding que guarde y recupere objetivos/criterios desde Google Drive.
3. Registro separado de Sesión 1 y Sesión 2.
4. Carga real de audio a Drive privado, descarga de vuelta y cotejo SHA-256.
5. Transcripción real por Groq para un audio autorizado; respuesta y tiempos conservados.
6. Revisión de hablantes antes de calcular indicadores individuales.
7. Análisis basado en criterios seleccionados, con evidencia verificable y JSON validado.
8. Métricas deterministas con denominadores/unidades y curva que no inventa valores.
9. Reporte que distingue dato, cálculo, interpretación del modelo y revisión humana.
10. Prueba responsive real en iPhone, Android y Windows, más prueba de errores y estados vacíos.

## 8. Estado del ciclo

### Ciclo 0 · Descubrimiento y scaffolding inicial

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

**Verificado en el equipo RDC PC10RCIF4EI4, perfil MantenimientoRCI:**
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


## 15. Plan de entregas incrementales · Ciclo documental 1

**Regla de construcción:** entregar cortes verticales pequeños, utilizables y verificables. Cada corte debe recorrer UI → API → persistencia → lectura de vuelta cuando corresponda. No construir primero toda la infraestructura ni presentar pantallas vacías como funcionalidad terminada. No fabricar alumnos, audios, transcripciones, análisis, métricas, consentimientos ni resultados.

### Orden de entregas

| Corte | Resultado visible | Alcance funcional mínimo | Condición para declararlo entregado |
|---|---|---|---|
| E0 · Recorrido seguro | Navegación y estados reales del producto | Acceso protegido, resumen, Onboarding, Sesiones, Análisis y Progreso; estados vacíos/configuración pendientes claros | Build y smoke test; no se presenta como servicio operativo ni muestra datos ficticios |
| E1 · Expediente del estudiante | Perfil y criterios que sobreviven al cierre y reapertura | Login del operador, cambio obligatorio de clave, alta/edición del perfil, idioma, propósito, objetivos, intereses, criterios y prioridades | Persistencia privada verificada; guardar, salir, entrar y leer exactamente el mismo expediente |
| E2 · Sesiones originales | Sesión 1 y Sesión 2 registradas sin alterar los originales | Metadatos de actividad/fecha/comparabilidad, consentimiento válido, carga privada, descarga de vuelta y SHA-256 | Cada original existe en Drive privado y el hash de lectura de vuelta coincide; errores y límites se muestran |
| E3 · Transcripción revisable | Segmentos reales con marcas de tiempo | Envío autorizado a Whisper, transcripción, lengua detectada y revisión manual estudiante/docente/desconocido | Audio real autorizado; transcripción persistida; segmentos y atribución revisados; desconocidos excluidos del análisis individual |
| E4 · Diagnóstico sustentado | Hallazgos que el docente puede auditar | Criterios del alumno, citas exactas vinculadas a segmentos, corrección sugerida, explicación y estado de incertidumbre | Ningún hallazgo sin evidencia literal; revisión humana; indicadores solo cuando su definición y denominador estén validados |
| E5 · Lección focalizada | Plan de próxima clase accionable | Prioridades elegidas, objetivo de aprendizaje, práctica, actividad y criterio de éxito por objetivo | Docente revisa/edita y acepta el plan; el aprendiz puede confirmar prioridades. No se genera como decisión automática |
| E6 · Evolución | Comparación longitudinal defendible | Informes por sesión y comparación de dos o más muestras comparables | Dos mediciones aprobadas con tarea, criterio, unidad y denominador compatibles; sin interpolación ni puntos inventados |

### Prioridad para obtener valor visible pronto

1. **Primero E0 + E1.** Es la primera entrega que permite mostrar un flujo real de alta del estudiante y criterios personalizados, sin depender aún de la IA. El valor visible es un expediente persistente y recuperable, no una gráfica prematura.
2. **Después E2.** Es la primera evidencia de actividad real del alumno y prepara la materia prima para el análisis. La carga no empieza hasta que consentimiento y almacenamiento estén comprobados.
3. **Después E3 + E4.** Solo cuando las credenciales y los permisos externos funcionan. Mostrar segmentos y hallazgos auditables antes que puntuaciones agregadas.
4. **Después E5.** Convertir hallazgos validados en una lección que responda a prioridades decididas por el aprendiz.
5. **Al final E6.** El reporte longitudinal no es requisito para la primera demostración; depende de muestras suficientes y comparables.

### Entregable objetivo para la reunión del 2 de diciembre de 2026

- Presentar el propósito y el flujo completo de producto: expediente → sesiones → revisión → hallazgos → plan de lección → evolución.
- Mostrar E0 y, si el entorno real lo permite, E1 con un expediente autorizado y persistido. Si no hay secretos/Drive listos, mostrar únicamente el recorrido de interfaz y declarar de forma visible qué conexión falta; no guardar un expediente de cliente en almacenamiento local improvisado ni simular persistencia.
- No prometer E2–E6 como funciones operativas hasta pasar sus pruebas. Se pueden explicar como siguientes cortes, identificados como pendientes.
- No usar datos de Walter ni grabaciones previas en la reunión sin confirmar identidad, finalidad y consentimiento correspondientes. El objetivo lingüístico español descrito en ABDF no se debe mezclar automáticamente con el producto Learning Lab orientado al inglés.

**Salida de este ciclo:** el orden de construcción queda decidido por valor visible y dependencias reales; E1 es el primer objetivo funcional, E2 el siguiente y no se invierte esfuerzo prematuro en gráficas.

## 16. Gates de calidad, privacidad y aceptación · Ciclo documental 2

Esta sección convierte las reglas anteriores en condiciones de paso. El cumplimiento se acredita con pruebas reales y lectura de vuelta; tener código, variables configuradas o una respuesta HTTP 200 no basta por sí solo.

### Gates por entrega

| Gate | Antes de... | Comprobación exigida | Bloqueo actual |
|---|---|---|---|
| G0 · Integridad del build | Mostrar E0 como versión ejecutable | `npm ci`, lint, build, arranque de producción y smoke test; registrar commit exacto y entorno | Build/lint previos fueron ejecutados en otro perfil y equipo. No equivalen a validación actual en PC-14 |
| G1 · Acceso | Crear o abrir expedientes | Secretos de servidor presentes; login real; cookie segura; cambio obligatorio de contraseña temporal probado; logout y expiración | Secretos de autenticación no configurados en el entorno de despliegue; la cuenta `walter` no se declara creada |
| G2 · Consentimiento y custodia | Guardar perfil o tratar datos personales | Finalidad/aviso informado; consentimientos separados y explícitos; revocación efectiva; carpeta Drive privada comprobada; prueba real de escritura, lectura y borrado | OAuth y carpeta de Drive no verificados; consentimiento del participante no acreditado |
| G3 · Originales | Subir audios | MIME/tamaño permitidos; metadatos de sesión; original sin mutación; SHA-256 calculado tras lectura de vuelta y cotejado; acceso no público | No hay audios autorizados cargados |
| G4 · Transcripción | Enviar audio a Whisper | Comprobar consentimiento vigente inmediatamente antes de cada envío; recalcular SHA-256 y compararlo con el original registrado; conservar modelo, idioma, segmentos y marcas de tiempo; manejar fallo sin sobrescribir original | El endpoint actual de transcripción no revalida por sí mismo el consentimiento y no coteja de nuevo el SHA antes de enviar |
| G5 · Diagnóstico | Mostrar hallazgos o métricas | Cada hallazgo cita segmento y texto literal; criterio versionado; docente revisa; denominador explícito y verificable independiente de la selección de hallazgos del LLM | **Bloqueado:** el código deriva `opportunities` de hallazgos `correct/error`; no equivale a todas las oportunidades lingüísticas. Además, hoy todas las categorías reciben una tasa genérica, aunque sus unidades declaradas difieren |
| G6 · Lección | Recomendar trabajo didáctico | Docente puede editar/aceptar; cada actividad se vincula a una prioridad elegida, objetivo observable y medida de éxito; conservar quién aprobó y cuándo | El modelo devuelve recomendaciones, pero no existe aún una entidad/flujo completo de plan de lección editable y aprobado |
| G7 · Evolución | Presentar progreso | Dos o más análisis aprobados; mismas definiciones/versiones de criterios, unidad, denominador y grupo comparable; condiciones descritas; no interpolar | Bloqueado hasta resolver G5 y registrar criterios/versiones comparables |
| G8 · Acceso cliente / release | Compartir una URL o habilitar uso externo | Target Preview/Production, protección, dominio, variables y commit comprobados; prueba end-to-end con datos autorizados; reversión posible | El deployment registrado está protegido y sin secretos funcionales; no se declara producto disponible |

### Hallazgos de revisión del código que condicionan el backlog

**P0 — Corregir antes de mostrar tasas:**
- En `src/lib/groq.ts`, `buildAnalysis()` calcula oportunidades a partir de los hallazgos devueltos por el modelo con estado `correct` o `error`. El modelo puede seleccionar ejemplos, pero su lista no es un inventario exhaustivo de oportunidades. Mostrar `errors / opportunities` como porcentaje de desempeño produciría una precisión no respaldada.
- Las unidades específicas guardadas en cada criterio no gobiernan el cálculo actual: se aplica la misma fórmula genérica a fluidez, vocabulario, gramática y cohesión. Diseñar un catálogo explícito de métricas compatibles con cada criterio, con reglas de inclusión/exclusión, numerador, denominador y método. Mientras no exista, presentar hallazgos cualitativos auditables y etiquetar las tasas como no disponibles.
- Antes de cada llamada a Groq, revalidar en servidor que el consentimiento de procesamiento externo sigue vigente. La verificación en el momento de la carga no sustituye la comprobación al momento del envío.
- Antes de cada transcripción, recalcular el SHA-256 del archivo descargado desde Drive y cotejarlo con el valor registrado en la sesión. Un mismatch detiene el envío.

**P1 — Resolver antes de longitudinalidad o ampliar el piloto:**
- Versionar o congelar el snapshot de criterios por sesión/análisis. Un cambio posterior del criterio no debe reescribir retrospectivamente el significado de resultados anteriores.
- Mantener el almacén JSON de Drive solo bajo uso secuencial de un operador. No ejecutar escrituras concurrentes ni presentar soporte multiusuario/transaccional. Antes de concurrencia, migrar a almacenamiento con control de transacciones/condición de escritura y recuperación.
- Verificar permisos efectivos de la carpeta Drive y que no existan enlaces públicos; la presencia de credenciales OAuth solo acredita configuración, no privacidad.
- Definir qué ocurre ante revocación de consentimiento, borrado del original, fallo parcial, repetición de cargas y retención. El original no se sobrescribe.
- Las métricas de palabras/minuto deben distinguir tiempo de habla del estudiante, solapamientos, pausas y turnos excluidos; no asumir que sumar duraciones de segmentos equivale siempre a tiempo activo.

### Ambigüedades que no se deben resolver por inferencia

- **Idioma/caso:** el OCP ABDF conserva el caso exploratorio de narración en español; Learning Lab está especificado como servicio individual de inglés. No se presume que ese caso histórico sea el mismo uso ni que sus grabaciones sean apropiadas para demostrar la aplicación. Confirmar idioma objetivo y tarea con el cliente en su onboarding.
- **Cuenta vs. aprendiz:** `walter` es la cuenta prevista de operador/propietario; el perfil de estudiante es un registro separado. No asumir que el titular de la cuenta sea el aprendiz ni crear su perfil con datos precargados sin confirmación.
- **Datos de demostración:** no se habilita un modo que invente expedientes o análisis. Para enseñar el flujo sin consentimiento, usar estados vacíos y explicar los pasos; no simular un expediente persistido.
- **Alcance piloto:** el JSON de Drive es provisional para un operador. No venderlo como arquitectura multiusuario, escalable o resistente a escrituras simultáneas.

### Regla de decisión

Un gate fallido no detiene el desarrollo de cortes anteriores que no dependan de él. Sí impide declarar terminado el corte dependiente, procesar datos reales o enseñar resultados no sustentados. Cada fallo se comunica como bloqueo específico, no se oculta tras una pantalla verde o un indicador genérico.

**Salida de este ciclo:** la demostración prioriza el flujo y los hallazgos auditables; las tasas, la curva y cualquier afirmación de progreso permanecen fuera hasta cerrar G5/G7.

## 17. Preparación del cliente y siguiente sesión de construcción · Ciclo documental 3

### Reunión con el cliente · miércoles 2 de diciembre de 2026

**Objetivo de la reunión:** validar el problema, el idioma objetivo, las situaciones de uso y las prioridades del aprendiz; acordar qué evidencia puede recopilarse y cómo se utilizaría. La reunión no debe confundirse con una aceptación de producto terminado.

**Recorrido propuesto (10–15 minutos):**
1. **Resultado buscado (2 min):** el estudiante identifica qué quiere poder hacer en el idioma y en qué situaciones reales.
2. **Expediente y criterios (3 min):** explicar cómo se registran objetivos, intereses y criterios personalizados; el estudiante decide qué se prioriza.
3. **Sesiones y evidencia (3 min):** explicar cómo se conservan los originales, se transcribe y se revisan hablantes/segmentos. No subir audio en la reunión salvo consentimiento explícito y entorno privado comprobado.
4. **Hallazgos y plan (3 min):** mostrar el principio de trazabilidad: observación → segmento → criterio → revisión docente → actividad. No presentar hallazgos o porcentajes inventados.
5. **Cierre (2–4 min):** validar idioma, objetivo, consentimiento, disponibilidad de grabaciones, expectativas de tratamiento y siguiente sesión.

**Modo según preparación real:**
- **Ruta A — E1 ya pasa G1/G2:** mostrar el expediente persistido, salir/entrar y comprobar lectura de vuelta. Usar únicamente datos que el cliente autorizó para esa finalidad.
- **Ruta B — E1 no pasa G1/G2:** presentar el flujo como diseño/prototipo en preparación y recorrer los estados pendientes de manera explícita. No abrir una cuenta sin secretos, no afirmar conexión a Drive y no fingir un expediente guardado.
- En ambas rutas, E2–E6 son hoja de ruta, no prestaciones disponibles, hasta completar sus gates. No mostrar porcentajes ni curvas hasta cerrar G5/G7.

### Sesión efímera de construcción · 50 minutos · PC-14 / perfil PC 13

**Estado observado al preparar este bloque:** la conexión activa confirmó el perfil `PC-14\\PC 13`. Se reinstalaron Git 2.56.1 y GitHub CLI 2.106.0; el perfil efímero no conservaba una sesión autenticada de GitHub. Se inició una nueva autorización de dispositivo y el CLI informó que copió el código al portapapeles de PC-14. La autorización sigue pendiente de completarse; no se ha clonado el repo ni se han cambiado archivos de código.

La sesión local queda autorizada solo en PC-14 bajo el perfil Windows `PC 13`, y únicamente cuando aporte más valor que trabajar directamente en GitHub. No usar PC10, fila4 ni otros dispositivos. Se permite un clon efímero si es necesario para build/pruebas; no es persistencia. El repositorio GitHub sigue siendo la fuente de verdad.

**Secuencia de trabajo:**
- **Bloque A · 0–7 min:** confirmar en PC-14 perfil `PC 13`, autenticación GitHub, HEAD remoto de `feat/learning-lab-pilot` y estado limpio. Materializar solo esa rama si hace falta; no copiar secretos DPAPI de otro perfil ni asumir que son portables.
- **Bloque B · 7–15 min:** instalar dependencias con lockfile, ejecutar lint y build, registrar resultado y commit exacto. Si falla, detener nuevas funciones y reparar primero la causa reproducible.
- **Bloque C · 15–35 min:** primera corrección de confianza: retirar/suprimir tasas y porcentajes cuyo denominador no esté validado. Mantener visibles los hallazgos cualitativos con sus citas, sin llamarlos frecuencia. Si queda tiempo, atender la revalidación de consentimiento y SHA antes de Groq; no mezclar cambios sin pruebas.
- **Bloque D · 35–45 min:** probar rutas afectadas, estados vacíos y fallos; ejecutar lint/build nuevamente. No ejecutar pruebas de audio real sin consentimiento y credenciales vigentes.
- **Bloque E · 45–50 min:** revisar diff, excluir secretos y archivos locales, commit y push a `feat/learning-lab-pilot`; verificar HEAD remoto y lectura de vuelta de los archivos modificados. Actualizar este mismo documento con el resultado real.

Los intervalos son límites de organización, no promesas de duración ni autorización para omitir pruebas. Si una dependencia no está disponible, dejar constancia exacta y avanzar solo con una tarea independiente.

### Orden de implementación posterior

| Orden | Tarea | Resultado comprobable |
|---|---|---|
| I0 | Ejecutar baseline en PC-14 y corregir cualquier fallo de build/lint | Commit exacto con build y lint repetibles |
| I1 | Quitar tasas inválidas de UI/API y corregir semántica de métricas | La interfaz no presenta porcentajes engañosos; los hallazgos conservan evidencia |
| I2 | Revalidar consentimiento al momento de cada envío a Groq y cotejar SHA del original antes de transcribir | Audio no autorizado o alterado no sale hacia terceros |
| I3 | Cerrar E1: secretos, login/rotación, OAuth Drive y persistencia de expediente con read-back | Alta/edición real de perfil y criterios, cierre y recuperación |
| I4 | Cerrar E2: carga de originales y validación de integridad/permisos | Sesiones 1/2 almacenadas en carpeta privada con SHA coincidente |
| I5 | Cerrar E3: transcripción y revisión de hablantes | Segmentos reales con atribución humana |
| I6 | Diseñar denominadores por criterio, snapshot de criterios y pruebas metodológicas; después cerrar E4 | Indicadores reproducibles y auditables |
| I7 | Cerrar E5 y E6 | Plan de lección aprobado; evolución solo si comparable |

**Dependencias externas que no se deben ocultar:** Google Drive OAuth todavía no está conectado; los secretos de autenticación del proyecto no están configurados; Groq no está configurado en Vercel y la clave cifrada mencionada en la sección 13 pertenece al perfil PC10/MantenimientoRCI, no es portable a PC-14. No volver a solicitar la clave al usuario; buscar una vía autorizada de transferencia desde el almacén original solo si el equipo/perfil de origen vuelve a estar dentro del alcance, o dejar la integración bloqueada. No incluir secretos en Git ni sortear controles de seguridad de conectores.

### Definition of Done de cualquier corte

- Código en la rama prevista, diff revisado y sin secretos.
- Pruebas pertinentes ejecutadas y resultado ligado al commit.
- Comportamiento real comprobado; ningún test simulado se rotula como integración real.
- Documento actualizado en este mismo archivo y lectura de vuelta de GitHub verificada.
- Estado explícito: implementado, probado, pendiente, bloqueado o no verificado.
- No desplegar ni abrir al cliente hasta acreditar el gate correspondiente.

**Salida de este ciclo:** el cliente recibe una conversación honesta y enfocada; la siguiente sesión técnica tiene un primer objetivo acotado y verificable (retirar tasas inválidas), seguida por los gates de privacidad y, después, el primer corte funcional E1.
