# Integración continua del frente ABDF

ABDF ocupa `frentes/abdf` en Language. Las decisiones del método conservan su [objeto canónico](OBJETO-CANONICO.md) y su [control de responsabilidad](CONTROL-RESPONSABILIDAD.json).

## Cambios documentales

Cada cambio se prepara en una rama `ocp/abdf/<cambio>` sobre la revisión observada de `main`. El recibo de CI-LAB debe identificar base, commit y rutas verificadas. Un cambio compartido con otro PR queda apartado para coordinación. La aprobación de un comprobante documental solo cubre los documentos de esa revisión.

## Learning Lab

La [aplicación Learning Lab](https://github.com/SeryMente/Language/tree/feat/learning-lab-pilot/apps/learning-lab) vive en la rama `feat/learning-lab-pilot`. El [package.json observado](https://github.com/SeryMente/Language/blob/dd84b5b67d87c0befe3115d8a7db68e0cdd985bd/apps/learning-lab/package.json) declara lint y build. Para convertirlos en evidencia de producto, registrar el commit de la aplicación, la instalación fijada por el lockfile, el resultado de ambos comandos y el ejecutor que los produjo. La entrega didáctica con audio o datos de estudiantes requiere muestras autorizadas y evidencia propia.
