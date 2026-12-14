# Arquitectura documental de especificaciones Wapsell

**Estado:** Propuesta documental  
**Versión:** 1.0  
**Fecha:** 2026-12-14  
**Ubicación:** `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/00-ARQUITECTURA-DOCUMENTAL/`

## Propósito

Esta carpeta contiene los documentos que gobiernan la estructura, organización, cobertura y trazabilidad de las especificaciones de Wapsell. Se mantiene separada de las especificaciones funcionales existentes para no mezclarlas ni alterar su ubicación.

## Relación con la estructura vigente

La raíz de `06-SPECIFICATIONS/` conserva su organización actual:
- `CANONICAL/`: especificaciones ubicadas como canónicas; la ubicación no implica aprobación.
- `DRAFTS/`: especificaciones en elaboración.
- `SPECIALIZED/`: especificaciones especializadas por tema.

Esta carpeta **no reemplaza** esas categorías ni mueve documentos. Define la arquitectura documental transversal y los criterios para evolucionar el conjunto.

## Estructura

| Carpeta | Responsabilidad |
|---|---|
| `00-GOVERNANCE/` | Reglas, estados, versionado y aprobación documental |
| `01-SOURCE-INVENTORY/` | Inventario de fuentes y especificaciones existentes |
| `02-DOMAIN-MAP/` | Catálogo y límites de dominios |
| `03-DEPENDENCIES/` | Dependencias e integraciones entre dominios |
| `04-DATA-OWNERSHIP/` | Ownership de entidades, datos y procesos |
| `05-ASIS/` | Evidencia del estado actual |
| `06-CONFLICTS/` | Duplicaciones, contradicciones y gaps |
| `07-DECISIONS/` | Decisiones de arquitectura y negocio |
| `08-TRANSFORMATION/` | Plan de consolidación y transición |
| `09-TRACEABILITY/` | Trazabilidad de requisitos, procesos, datos y tests |
| `10-TEMPLATES/` | Plantillas documentales comunes |

## Registro de decisiones

- [Decision Register — Wapsell TO-BE v0.1](07-DECISIONS/DECISION-REGISTER-TOBE-v0.1.md): 14 decisiones aprobadas como dirección funcional y arquitectónica del TO-BE. La aprobación no autoriza implementación técnica ni cambios productivos.

## Reglas obligatorias

1. No mover, renombrar ni sobrescribir especificaciones existentes como parte de esta propuesta.
2. No inferir implementación a partir de una SPEC, mockup, demo o documento de diseño.
3. Clasificar evidencia como `VERIFIED BY CODE`, `PRESENT IN TESTS`, `DATA OBSERVED`, `DEMO ONLY`, `NOT VERIFIED` o `DECISION REQUIRED`.
4. Cada entidad y proceso debe tener un único dominio owner declarado. Otros dominios consumen contratos; no duplican su autoridad.
5. Los conflictos se registran antes de consolidar o reescribir contenido.
6. Una especificación solo cambia de estado mediante el flujo de aprobación vigente del repositorio.
7. Esta estructura documental no autoriza cambios de código, contratos, base de datos, migraciones ni despliegues.

## Orden de trabajo

1. Inventariar fuentes y documentos existentes.
2. Definir el mapa de dominios respetando el Plan Maestro vigente.
3. Resolver dependencias y ownership.
4. Registrar conflictos y decisiones.
5. Consolidar AS-IS con evidencia.
6. Elaborar TO-BE y contratos.
7. Completar trazabilidad y criterios de aceptación.

## Fuente de verdad

Ante contradicciones, no resolver por conveniencia: registrar el conflicto y aplicar la jerarquía de autoridad documental y decisiones aprobadas definida en la documentación principal de Wapsell.
