# AS-IS y evidencia

Consolida el estado real de los repositorios y sistemas desplegados, diferenciando repositorios y ambientes.

Toda afirmación debe indicar fuente, ruta/símbolo, prueba o consulta de datos, fecha de verificación y nivel de evidencia: `VERIFIED BY CODE`, `PRESENT IN TESTS`, `DATA OBSERVED`, `DEMO ONLY` o `NOT VERIFIED`.

No extrapolar hallazgos de un repositorio al otro.

## Reconciliación AS-IS ↔ TO-BE de ownership

- [Matriz de ownership por dominio](ASIS-DOMAIN-OWNERSHIP-CROSSWALK.md): entidades observadas en el AS-IS, owner candidato, consumidores, acoplamientos y decisiones pendientes para los 20 dominios normativos.
## Auditoría de aislamiento y autorización

- [Aislamiento multi-tenant y autorización — AS-IS](TENANT-ISOLATION-AND-AUTHORIZATION-AUDIT.md): resolución de BusinessContext, Prisma tenant scope, RLS, claves compuestas, guards, motor canónico, riesgos y decisiones pendientes.
