# Documentación del repositorio

Este repositorio contiene dos planos relacionados que deben mantenerse separados:

1. **Otra Ronda Más:** ERP/POS operativo. Su comportamiento actual se verifica en código, esquema de datos, pruebas, workflows y evidencia de ejecución.
2. **Wapsell:** plataforma SaaS objetivo. Su definición funcional, arquitectura objetivo, procesos y transformación se documentan en [WAPSELL-DOCUMENTATION](./WAPSELL-DOCUMENTATION/README.md).

## Puntos de entrada

| Necesidad | Fuente |
|---|---|
| Producto Wapsell, gobierno y especificaciones | [Índice documental Wapsell](./WAPSELL-DOCUMENTATION/README.md) |
| Modelo operativo de ingeniería | [Operating Model](./WAPSELL-DOCUMENTATION/00-GOVERNANCE/07-OPERATING-MODEL.md) |
| Arquitectura objetivo y límites de módulos | [Target Architecture Map](./WAPSELL-DOCUMENTATION/07-DESIGN/ARCHITECTURE/08-TARGET-ARCHITECTURE-MAP-v0.1.md) |
| Contrato por cambio | [Implementation Contract](./WAPSELL-DOCUMENTATION/00-GOVERNANCE/08-IMPLEMENTATION-CONTRACT.md) |
| Controles de calidad | [Quality Gates](./WAPSELL-DOCUMENTATION/00-GOVERNANCE/09-QUALITY-GATES.md) |
| CI/CD y operación vigente | [CI/CD Operations](./engineering/CI-CD-OPERATIONS.md) |
| Código y contratos HTTP actuales | Inspeccionar `apps/api`, los frontends presentes y sus pruebas |

## Advertencia sobre documentación heredada

Varios documentos históricos de `docs/` describen stacks, endpoints, servicios o procedimientos que pueden haber cambiado. No deben utilizarse como instrucciones operativas sin contrastarlos con los workflows activos, scripts, manifests y código de la rama actual.

La documentación de Wapsell conserva AS-IS, TO-BE, decisiones, auditorías y material histórico. La existencia de un documento no prueba que esté aprobado ni implementado.

## Reglas
- No duplicar especificaciones canónicas en esta carpeta.
- No presentar documentación histórica como procedimiento vigente.
- No inferir estado de producción a partir del código o de un workflow solamente.
- Para cada cambio, registrar evidencia y trazabilidad según el Implementation Contract.
