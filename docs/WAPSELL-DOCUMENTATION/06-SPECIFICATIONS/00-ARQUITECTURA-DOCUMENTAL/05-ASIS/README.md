# AS-IS y evidencia

Consolida el estado real de los repositorios y sistemas desplegados, diferenciando repositorios y ambientes.

Toda afirmación debe indicar fuente, ruta/símbolo, prueba o consulta de datos, fecha de verificación y nivel de evidencia: `VERIFIED BY CODE`, `PRESENT IN TESTS`, `DATA OBSERVED`, `DEMO ONLY` o `NOT VERIFIED`.

No extrapolar hallazgos de un repositorio al otro.

## Auditoría disponible

- [AS-IS técnico — inventario de implementación por dominios](ASIS-TECHNICAL-INVENTORY.md): auditoría estática de `main`, con commit, rutas fuente, modelos Prisma, módulos NestJS, endpoints identificados, brechas y límites de verificación.

El documento no afirma despliegue ni ejecución de pruebas; esos estados requieren evidencia independiente.
