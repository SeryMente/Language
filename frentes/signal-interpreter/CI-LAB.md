# Integración continua del frente Signal Interpreter

Este frente de `SeryMente/Language` conserva la documentación y el contexto de coordinación. Los cambios documentales usan una rama `ocp/signal-interpreter/<cambio>` y un recibo de CI-LAB que identifica la base, el commit y las rutas comprobadas.

## Revisión de producto

El código operativo está en [SeryMente/signal-interpreter](https://github.com/SeryMente/signal-interpreter), con la extensión en [extension/](https://github.com/SeryMente/signal-interpreter/tree/eea19f6c2fd02b2fcb373c1cf86e43b0bd15a073/extension) y sus workflows en [GitHub Actions](https://github.com/SeryMente/signal-interpreter/actions). El [control de producto](https://github.com/SeryMente/signal-interpreter/blob/eea19f6c2fd02b2fcb373c1cf86e43b0bd15a073/docs/frentes/signal-interpreter/CONTROL-RESPONSABILIDAD.json) se coteja en ese repositorio.

La [regresión observada](https://github.com/SeryMente/signal-interpreter/actions/runs/46565911697) corresponde a `db2071c3c4d661ad15de063bc5fe053132d24411` y a las ramas configuradas para ese workflow. Su resultado acredita esa revisión. El [PR de producto 112](https://github.com/SeryMente/signal-interpreter/pull/112) tiene verificaciones propias, entre ellas [integridad de paquete](https://github.com/SeryMente/signal-interpreter/actions/runs/46957513744), que requieren su propia resolución. Para publicar cambios del producto, el perfil debe verificar el commit efectivo de ese repositorio con el criterio de producto que aplique.
