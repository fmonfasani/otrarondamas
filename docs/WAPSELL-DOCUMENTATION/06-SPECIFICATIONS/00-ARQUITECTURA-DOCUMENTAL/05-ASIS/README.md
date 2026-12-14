# AS-IS y evidencia

Consolida el estado real de los repositorios y sistemas desplegados, diferenciando repositorios y ambientes.

Toda afirmación debe indicar fuente, ruta/símbolo, prueba o consulta de datos, fecha de verificación y nivel de evidencia: `VERIFIED BY CODE`, `PRESENT IN TESTS`, `DATA OBSERVED`, `DEMO ONLY` o `NOT VERIFIED`.

No extrapolar hallazgos de un repositorio al otro.

## Reconciliación AS-IS ↔ TO-BE de ownership

- [Matriz de ownership por dominio](ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md): entidades observadas en el AS-IS, owner candidato, consumidores, acoplamientos y decisiones pendientes para los 20 dominios normativos.
## Documentos de esta sección

- [Inventario técnico AS-IS](ASIS-TECHNICAL-INVENTORY.md): evidencia estática de modelos, módulos, procesos y gaps del código inspeccionado.
- [Reconciliación AS-IS ↔ TO-BE de ownership](ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md): dominios, entidades, acoplamientos y decisiones abiertas.
- [Mapa end-to-end y límites transaccionales](END-TO-END-PROCESS-AND-TRANSACTION-BOUNDARIES.md): ciclos de abastecimiento y venta, transacciones locales, consistencia entre dominios, fallas y decisiones pendientes.
- [Matriz maestra de invariantes y reglas de negocio](MASTER-BUSINESS-INVARIANTS-MATRIX.md): reglas por proceso/dominio, owner, agregado, transacción, validación, test requerido y decisiones bloqueantes.

Los documentos de auditoría no implican aprobación de sus propuestas ni acreditan comportamiento productivo.
## Auditoría de aislamiento y autorización

- [Aislamiento multi-tenant y autorización — AS-IS](TENANT-ISOLATION-AND-AUTHORIZATION-AUDIT.md): resolución de BusinessContext, Prisma tenant scope, RLS, claves compuestas, guards, motor canónico, riesgos y decisiones pendientes.
