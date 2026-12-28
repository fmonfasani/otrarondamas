# SSD-ORG-001 — Organización: equipo, legajo del colaborador, documentos e identidad

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-ORG-001. El archivo conserva el nombre `SPEC-ORG-001_Organization_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.5 (decisiones aprobadas) — sucede a 0.4 |
| Estado | **DRAFT**. Decisiones nuevas D-ORG-01..09 **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida (§37.2); ninguna implementada todavía. Heredadas como aprobadas: ADR-001, ADR-014, OR-B4-006, OR-B4-027, OR-B4-059 (verificación de identidad con ARCA), OR-B4-060 (rechazo con motivo), RF-17 (legajo por rol, `docs/spec-login-roles.md`), la decisión de guardar documentos en el disco del servidor fuera del webroot y D-UI-05 A (pantallas de formulario) |
| Fecha | 2026-12-28 |
| Dominio | Organization |
| Se usa en | **Panel**: Equipo y Mi legajo |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | IAM (membresías, invitaciones, roles), ARCA (padrón A13), CASH (PIN de caja), CUS (legajo del mayorista), Auditoría |
| Baseline de código revisado | `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28 (post merge PR #728; reconciliación selectiva, no certifica todas las secciones) |
| BPMN | [`SSD-ORG-001-bpmn/`](SSD-ORG-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (legajo por rol, documentos sensibles, verificación de identidad con ARCA, aprobación y rechazo, bloqueo de operación con legajo pendiente, pantalla Equipo), 2 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-ORG-01..09` |
| 0.3 | 2026-12-28 | Reconciliación contra main `529a2ce`: se actualiza baseline, se distingue la cadencia del worker ARCA de la ventana de reintento y se revalida el alcance de ApprovedDossierGuard. No modifica código ni schema |
| 0.4 | 2026-12-28 | Se actualiza la referencia de baseline al merge de PR #728 (`999c05e`); la evidencia de código sigue sin cambios en este merge documental. No modifica código ni schema |
| 0.5 | 2026-12-28 | El Owner aprueba D-ORG con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC): 01 A, 02 A, 03 A, 04 A, 05 A, 06 A, 07 A, 08 A, 09 A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO |

## 2. Resumen ejecutivo

Organización responde tres preguntas: **quién trabaja en el negocio**, **si sus papeles están en regla** y **si ya puede operar**.

Analogía: es la carpeta de personal. Cada persona que entra deja sus datos y sus constancias; el dueño los revisa, aprueba o devuelve con un motivo; hasta que no aprueba, la persona puede entrar al sistema pero no vender ni tocar la caja.

Dónde está hoy (reconciliación documental contra `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28):
- **Legajo por rol** (`Legajo`): OWNER con CUIT, razón social y condición frente al IVA; VENDEDOR, ADMIN y GESTOR_DE_STOCK con DNI, teléfono y dirección; REPARTIDOR además con datos del vehículo y licencia. Los mismos campos sirven al legajo del cliente mayorista (`clienteId`).
- **Documentos sensibles** (antecedentes penales y constancia de CUIL) para el personal, con vencimiento, guardados en el disco del servidor fuera del webroot, servidos solo autenticados con `USERS_MANAGE`.
- **Identidad con ARCA** (OR-B4-059): el DNI del colaborador se verifica contra el padrón A13; el worker corre cada 5 minutos por defecto y cada expediente pendiente respeta una ventana de reintento de 15 minutos.
- **Aprobación y rechazo:** el dueño aprueba si el legajo está completo o lo devuelve con motivo (OR-B4-060). Ambos se auditan.
- **Bloqueo de operación:** con legajo `PENDIENTE` o `RECHAZADO` se puede entrar y completar el legajo. En el baseline actual se identificaron 23 archivos de controladores con `@UseGuards(ApprovedDossierGuard)` mediante búsqueda exacta; esto prueba presencia estática del guard, no cobertura de cada handler ni de toda operación de negocio.
- **Equipo:** la pantalla reúne invitaciones, roles, suspensión, baja con traspaso, MFA y legajos; los servicios de membresía e invitaciones son de IAM (SSD-IAM-001).
- **Huecos:** el tipo de documento se toma de lo que dice el navegador; nadie controla el vencimiento de los documentos; la aprobación no corre en una transacción; el bloqueo se agrega controlador por controlador; no hay equipos ni puestos (v0.1).

## 3. Contexto del negocio

El comercio que contrata personal o repartidores necesita sus datos y constancias antes de dejarlos manejar dinero o entregar pedidos. Wapsell pide esos papeles al entrar y no deja operar hasta que el dueño los aprueba.

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-ORG-01 | Que nadie opere sin legajo aprobado | 0 operaciones de negocio con legajo PENDIENTE o RECHAZADO |
| O-ORG-02 | Que los documentos sensibles no sean públicos | Servidos solo autenticados con `USERS_MANAGE` y del mismo negocio |
| O-ORG-03 | Que la identidad del colaborador esté verificada | Legajos con DNI verificado por ARCA |
| O-ORG-04 | Que una baja no deje tareas sin dueño | Baja con traspaso (IAM) |
| O-ORG-05 | Que las constancias estén vigentes | Documentos vencidos detectados (D-ORG-02) |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- equipos y puestos (`no existe`; el «equipo» es el conjunto de membresías del negocio: D-ORG-05);
- legajos (`EXISTENTE`) y documentos (`EXISTENTE`);
- asignaciones (`EXISTENTE` parcial: pedidos y entregas asignados a una persona, en ORD y FUL; chats asignados, en MSG);
- cobertura (`no existe`);
- transferencia de pendientes (`EXISTENTE`, en la baja con traspaso de IAM);
- verificación de identidad con ARCA (`EXISTENTE`, no estaba en v0.1).

**Excluye:**
- membresías, roles, invitaciones, MFA y permisos (IAM, SSD-IAM-001);
- el PIN de caja (CASH), aunque se carga desde Mi legajo;
- la aprobación del legajo del cliente mayorista (SSD-CUS-001), que usa la misma tabla.

## 6. Actores, roles y permisos

| Actor | Qué hace |
|---|---|
| Colaborador (cualquier rol) | Completa su legajo y sube sus documentos (`AUTHENTICATED`) |
| OWNER, ADMIN | Ven pendientes, aprueban, rechazan, descargan documentos (`USERS_MANAGE`) |
| Sistema | Verifica identidad con ARCA y reintenta |

| Permiso | Para qué | Quién |
|---|---|---|
| `AUTHENTICATED` | Mi legajo: ver, editar, subir documentos, ver estado | Toda persona del equipo |
| `USERS_MANAGE` | Pendientes, aprobar, rechazar, descargar documentos | OWNER, ADMIN |
| `USERS_VIEW` | Ver el equipo | OWNER, ADMIN (ninguno de los otros roles lo tiene) |

v0.1 proponía `TEAM_MANAGE` y `WORK_TRANSFER`: no existen; el traspaso usa `USERS_MANAGE` (IAM).

## 7. Contexto del dominio y DDD

Subdominio **de soporte**. Lenguaje: legajo, documento, vencimiento, identidad verificada, aprobado, rechazado, pendiente, equipo, traspaso.

v0.1 decía «Organization es owner de equipos, legajos y asignaciones; IAM es owner de Membership, roles y permisos». El AS-IS cumple lo segundo. El legajo vive en `Legajo`, pero su estado (`estadoLegajo`) vive en `Usuario` (y en `Cliente` para el mayorista), que es la credencial de IAM (D-IAM-02).

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  ORG["Organización (ORG)<br/>Legajo, DocumentoLegajo, identidad"]
  IAM["IAM<br/>Usuario.estadoLegajo, Membership, invitaciones"]
  ARCA["ARCA<br/>padrón A13"]
  OPS["Módulos de negocio<br/>ventas, caja, pedidos, inventario…"]
  CUS["Clientes (CUS)<br/>legajo del mayorista"]
  CASH["Caja<br/>PIN"]
  AUD["Auditoría"]
  DISK["Disco del servidor<br/>LEGAJO_STORAGE_DIR"]
  IAM -->|"invitación activada crea el legajo vacío"| ORG
  ORG -->|"estadoLegajo"| IAM
  ORG -->|"DNI"| ARCA
  ORG -->|"ApprovedDossierGuard"| OPS
  CUS -->|"clienteId"| ORG
  ORG -. "pantalla Mi legajo" .-> CASH
  ORG --> DISK
  ORG --> AUD
```

| Relación | Tipo | Estado |
|---|---|---|
| ORG ↔ IAM | Shared Kernel: `Usuario.estadoLegajo` | EXISTENTE |
| ORG → módulos | `ApprovedDossierGuard` en cada controlador de negocio | EXISTENTE (D-ORG-08) |
| ORG → ARCA | Padrón A13 por el adaptador `arca/` | EXISTENTE |
| CUS → ORG | Legajo del mayorista en la misma tabla | EXISTENTE (D-ORG-06) |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| IAM | Usuario, rol, membresía, invitación, baja con traspaso | EXISTENTE |
| ARCA | Verificación del DNI | EXISTENTE |
| CASH | PIN de caja desde Mi legajo (`/caja/pin`) | EXISTENTE |
| CUS | Legajo del mayorista | EXISTENTE |
| Disco del servidor | `LEGAJO_STORAGE_DIR`, obligatorio | EXISTENTE (D-ORG-07) |
| Auditoría | `LEGAJO_APROBADO`, `LEGAJO_RECHAZADO` | EXISTENTE |
| Process Platform D2 | Outbox | PROPUESTO (D-ORG-09 A, aprobada 2026-12-28) |

## 10. Glosario

| Término | Significado |
|---|---|
| Legajo | Datos de la persona que pide su rol |
| Documento | Antecedentes penales o constancia de CUIL, con vencimiento |
| Identidad verificada | ARCA confirmó el DNI y devolvió CUIL y nombre |
| PENDIENTE | Legajo sin aprobar: entra, pero no opera |
| RECHAZADO | Devuelto con motivo; al corregir vuelve a PENDIENTE |
| APROBADO | Puede operar |
| Equipo | Las personas con membresía en el negocio |
| Traspaso | Pasar los pendientes de quien se va a otra persona (IAM) |

## 11. Procesos AS-IS

**P-ORG-01 Completar mi legajo.** `/panel/mi-legajo` (intent `save`) → `GET /legajo/mi-legajo` (crea el legajo vacío la primera vez) y `PATCH /legajo/mi-legajo`. Campos según el rol (`dossier.service.ts`, tabla de RF-17). Si estaba RECHAZADO, corregir lo vuelve a PENDIENTE (`resubmitIfRejected`).

**P-ORG-02 Subir documentos.** Intent `upload` → `POST /legajo/mi-legajo/documentos` (hasta 10 MB; PDF, JPG o PNG según el tipo que informa el navegador). Tipo `ANTECEDENTES_PENALES` o `CONSTANCIA_CUIL`, con vencimiento obligatorio. El archivo se guarda con un nombre generado (nunca el original) y la ruta relativa; uno nuevo del mismo tipo reemplaza al anterior y borra el viejo del disco.

**P-ORG-03 Verificar identidad.** Al guardar el DNI, se consulta ARCA (padrón A13) y se guarda solo el resultado, el CUIL y el nombre que devuelve. Si ARCA no responde, queda PENDIENTE y un barrido cada 5 minutos reintenta los que esperan más de 15 (OR-B4-059). Los legajos de mayoristas no se verifican (regla D1). Se pide consentimiento (`identidadConsentimientoAt`).

**P-ORG-04 Aprobar.** Equipo (intent `approve`) → `PATCH /legajo/:usuarioId/aprobar` (`USERS_MANAGE`): si faltan campos o documentos, responde `{ aprobado: false, faltantes }`; si está completo, `estadoLegajo = APROBADO`, limpia el motivo de rechazo y audita `LEGAJO_APROBADO`. Tres escrituras separadas, sin transacción.

**P-ORG-05 Rechazar.** Intent `reject` → `PATCH /legajo/:usuarioId/rechazar` con motivo: solo uno que espera aprobación y nunca el del Owner. La persona ve el motivo en Mi legajo. Audita `LEGAJO_RECHAZADO` (OR-B4-060).

**P-ORG-06 Ver pendientes y descargar.** `GET /legajo/pendientes`, `GET /legajo/documentos/:documentoId/descargar` (solo del mismo negocio).

**P-ORG-07 Bloquear la operación.** `ApprovedDossierGuard`: con legajo RECHAZADO o PENDIENTE responde 403 con el motivo; se aplica en 21 controladores, no en todos (D-ORG-08). Lee el estado del usuario autenticado (A verificar si se actualiza sin volver a iniciar sesión).

**P-ORG-08 Gestionar el equipo.** `/panel/equipo`: invitar, anular y reenviar invitaciones, cambiar rol, suspender, reactivar, baja con traspaso, delegar la asignación de roles, resetear MFA, aprobar y rechazar legajos. Los servicios son de IAM (`/memberships`, `/invitaciones`, `/auth/mfa/equipo`) y de este dominio (`/legajo`).

**P-ORG-09 PIN de caja.** Desde Mi legajo (intent `cashPin`) → `/caja/pin` (CASH).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-ORG-02 | Tipo de archivo leído de los bytes | PROPUESTO (D-ORG-01 A, aprobada 2026-12-28) |
| P-ORG-02, 04 | Vencimiento de documentos controlado | PROPUESTO (D-ORG-02 A, aprobada 2026-12-28) |
| P-ORG-04 | Aprobación en una transacción y sin autoaprobación | PROPUESTO (D-ORG-03 A, aprobada 2026-12-28) |
| P-ORG-03, 04 | Identidad como requisito o como dato | PROPUESTO (D-ORG-04 A, aprobada 2026-12-28) |
| Equipos | Equipos y puestos de v0.1 | PROPUESTO (D-ORG-05 A, aprobada 2026-12-28) |
| Datos | Un legajo o dos (personal y mayorista) | PROPUESTO (D-ORG-06 A, aprobada 2026-12-28) |
| Documentos | Copias, retención y borrado | PROPUESTO (D-ORG-07 A, aprobada 2026-12-28) |
| P-ORG-07 | Bloqueo por defecto | PROPUESTO (D-ORG-08 A, aprobada 2026-12-28) |
| Todos | Eventos por outbox | PROPUESTO (D-ORG-09 A, aprobada 2026-12-28) |
| Mi legajo | Marco `panel-layout` según D-UI-05 A | PROPUESTO |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-ORG-01 | Completar mi legajo | Colaborador | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-02 | Subir documentos | Colaborador | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-03 | Verificar identidad | Sistema | `ORG-identidad-arca.bpmn` |
| P-ORG-04 | Aprobar | USERS_MANAGE | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-05 | Rechazar | USERS_MANAGE | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-06 | Pendientes y descarga | USERS_MANAGE | — |
| P-ORG-07 | Bloquear la operación | Sistema | `ORG-alta-de-colaborador.bpmn` |
| P-ORG-08 | Gestionar el equipo | USERS_MANAGE | `IAM-equipo.bpmn` (SSD-IAM-001) |
| P-ORG-09 | PIN de caja | Colaborador | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-ORG-01 | Una vendedora nueva completa su legajo | Datos y dos constancias | Archivo de más de 10 MB → rechazado |
| UC-ORG-02 | Intenta vender antes de la aprobación | — | 403 «Tu legajo todavía no fue aprobado…» |
| UC-ORG-03 | El dueño aprueba | Ya opera | Faltan campos → lista de faltantes |
| UC-ORG-04 | El dueño rechaza con motivo | Ve el motivo y corrige | Rechazar al Owner → 400 |
| UC-ORG-05 | ARCA no responde | Queda pendiente y se reintenta | El DNI cambió mientras tanto → se descarta el resultado viejo |
| UC-ORG-06 | La constancia vence | — | Hoy nadie avisa (D-ORG-02) |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-ORG-01 | Como dueño quiero que nadie cobre sin que yo revise sus papeles | Dado un legajo pendiente, cuando la persona intenta abrir la caja, entonces recibe 403 |
| HU-ORG-02 | Como colaborador quiero saber por qué me devolvieron el legajo | Dado un rechazo, entonces veo el motivo en Mi legajo |
| HU-ORG-03 | Como dueño quiero saber si el DNI es real | Dado un DNI, entonces veo si ARCA lo confirmó |
| HU-ORG-04 | Como dueño quiero que los antecedentes no queden públicos | Dado un documento, entonces solo lo descarga alguien con `USERS_MANAGE` del negocio |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-ORG-001 | Organización es dueña del legajo; IAM de membresías y roles (v0.1 inv. 1) | Módulos `dossier/` y `membership/` | EXISTENTE |
| BR-ORG-002 | Toda operación valida negocio, actor y permiso (v0.1 inv. 2) | `BusinessContextGuard`, `USERS_MANAGE` | EXISTENTE |
| BR-ORG-003 | Campos obligatorios por rol (RF-17) | `REQUIRED_FIELDS_BY_ROLE` | EXISTENTE |
| BR-ORG-004 | El personal sube antecedentes penales y constancia de CUIL; Owner y proveedor no | `ROLES_WITH_DOCUMENTS`, `REQUIRED_DOCUMENTS` | EXISTENTE |
| BR-ORG-005 | Documentos de hasta 10 MB, PDF, JPG o PNG | `FileInterceptor`, `ALLOWED_MIME` (tipo del navegador) | EXISTENTE (D-ORG-01) |
| BR-ORG-006 | El archivo se guarda con nombre generado, fuera del webroot, con ruta relativa | `uploadDocument` | EXISTENTE |
| BR-ORG-007 | Un documento solo se descarga autenticado con `USERS_MANAGE` y del mismo negocio | `dossier.controller.ts:239` | EXISTENTE |
| BR-ORG-008 | Solo se aprueba un legajo completo | `verifyRoleComplete` | EXISTENTE |
| BR-ORG-009 | Solo se rechaza uno que espera aprobación, con motivo, y nunca el del Owner | `dossier.controller.ts:189-230` | EXISTENTE |
| BR-ORG-010 | Corregir un legajo rechazado lo vuelve a PENDIENTE | `resubmitIfRejected` | EXISTENTE |
| BR-ORG-011 | Con legajo PENDIENTE o RECHAZADO no se opera en los controladores protegidos | `ApprovedDossierGuard` | EXISTENTE (D-ORG-08) |
| BR-ORG-012 | El DNI del personal se verifica con ARCA y se guarda solo el resultado, el CUIL y el nombre | `verifyIdentity` (OR-B4-059) | EXISTENTE |
| BR-ORG-013 | Si ARCA no responde, se reintenta cada 15 minutos | `IDENTITY_RETRY_MS` | EXISTENTE |
| BR-ORG-014 | Los mayoristas no pasan por la verificación de identidad | Regla D1 | EXISTENTE |
| BR-ORG-015 | Aprobar y rechazar se auditan | `LEGAJO_APROBADO`, `LEGAJO_RECHAZADO` | EXISTENTE |
| BR-ORG-016 | Un documento vencido no cuenta como presentado | — | PROPUESTO (D-ORG-02 A, aprobada 2026-12-28) |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 403 | Operar con legajo pendiente | «Tu legajo todavía no fue aprobado por el dueño — completalo y esperá la aprobación antes de operar.» |
| 403 | Operar con legajo rechazado | «Tu legajo fue rechazado — revisá el motivo en Mi legajo, corregilo y esperá la aprobación.» |
| 400 | Formato de documento | «Formato de archivo no permitido — solo PDF, JPG o PNG.» |
| 413 o 400 | Documento de más de 10 MB | Del interceptor |
| 404 | Legajo, usuario o documento de otro negocio | «Legajo no encontrado» · «Usuario no encontrado» · «Documento no encontrado» |
| 200 | Aprobar incompleto | `{ aprobado: false, faltantes: [...] }` |
| 400 | Rechazar al Owner | «El legajo del Owner no se rechaza» |
| 400 | Rechazar uno que no espera | «Solo se rechaza un legajo que está esperando aprobación» |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class Legajo {
    <<Aggregate Root>>
    +usuarioId
    +clienteId
    +cuit
    +razonSocial
    +condicionIva
    +tipoFactura
    +dni
    +telefono
    +direccion
    +vehiculoDatos
    +licenciaConducir
    +cuil
    +rechazoMotivo
    +completar()
    +reenviar()
  }
  class DocumentoLegajo {
    +tipo
    +rutaArchivo
    +nombreArchivo
    +vencimiento
  }
  class IdentidadArca {
    <<Valor dentro de Legajo>>
    +identidadEstado
    +identidadDni
    +identidadNombre
    +identidadMotivo
    +identidadVerificadaAt
    +identidadConsentimientoAt
  }
  class Usuario {
    <<IAM>>
    +rol
    +estadoLegajo
    +pinCajaHash
  }
  Legajo "1" --> "*" DocumentoLegajo
  Legajo *-- IdentidadArca
  Usuario "1" --> "0..1" Legajo
```

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `Legajo` | ORG | Por negocio | EXISTENTE |
| `DocumentoLegajo` | ORG | Por negocio (heredado del usuario) | EXISTENTE |
| `Usuario.estadoLegajo`, `Cliente.estadoLegajo` | Estado en IAM y CUS | Por negocio | EXISTENTE |
| Archivos | Disco `LEGAJO_STORAGE_DIR` | — | EXISTENTE |

**Equivalencias con v0.1:** `Team` y `TeamMembership` = membresías del negocio (IAM), sin equipos internos; `StaffProfile` = `Legajo`; `StaffDocument` = `DocumentoLegajo`; `WorkAssignment` = asignaciones de cada módulo (pedido, entrega, chat), sin tabla común.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Usuario ||--o| Legajo : "legajo del personal"
  Cliente ||--o| Legajo : "legajo del mayorista"
  Legajo ||--o{ DocumentoLegajo : "documentos"
  Legajo {
    string id PK
    string businessId
    string usuarioId "único"
    string clienteId "único"
    string dni
    string cuit
    string cuil
    string identidadEstado
    string rechazoMotivo
    datetime identidadConsentimientoAt
  }
  DocumentoLegajo {
    string id PK
    string legajoId
    string tipo "ANTECEDENTES_PENALES o CONSTANCIA_CUIL"
    string rutaArchivo "relativa"
    datetime vencimiento
  }
```

| Campo | Regla | Estado |
|---|---|---|
| `dni`, `telefono`, `direccion` | Obligatorios para VENDEDOR, ADMIN, GESTOR_DE_STOCK y REPARTIDOR | EXISTENTE |
| `vehiculoDatos`, `licenciaConducir` | Obligatorios para REPARTIDOR | EXISTENTE |
| `cuit`, `razonSocial`, `condicionIva` | Obligatorios para OWNER y mayorista | EXISTENTE |
| `tipoFactura` | Obligatorio para PROVEEDOR (rol heredado, D-IAM-06) | EXISTENTE |
| `identidad*` | Resultado de ARCA, nunca el padrón completo | EXISTENTE |
| `vencimiento` | Obligatorio al subir; nadie lo controla | EXISTENTE (D-ORG-02) |

## 21. Estados y transiciones

### 21.1 Legajo

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: invitación activada
  PENDIENTE --> APROBADO: aprobar (completo)
  PENDIENTE --> RECHAZADO: rechazar con motivo
  RECHAZADO --> PENDIENTE: el colaborador corrige
  APROBADO --> [*]
```

| Transición | Actor | Condición | Efecto | Auditoría | Evento (PROPUESTO) |
|---|---|---|---|---|---|
| → APROBADO | USERS_MANAGE | Completo | Opera | `LEGAJO_APROBADO` | `StaffDossierApproved` |
| → RECHAZADO | USERS_MANAGE | Pendiente, no Owner | Sigue sin operar, ve el motivo | `LEGAJO_RECHAZADO` | `StaffDossierRejected` |
| → PENDIENTE | Colaborador | Estaba rechazado | Vuelve a la cola | No | `StaffDossierResubmitted` |

### 21.2 Identidad

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE: DNI cargado
  PENDIENTE --> VERIFICADA: ARCA confirma DNI y nombre
  PENDIENTE --> NO_COINCIDE: el nombre no coincide
  PENDIENTE --> NO_ENCONTRADA: ARCA no tiene ese DNI
  PENDIENTE --> PENDIENTE: ARCA no responde, barrido a los 15 min
```

`identidadEstado` = `VERIFICADA`, `NO_COINCIDE`, `NO_ENCONTRADA` o `PENDIENTE` (`arca/identity-match.ts`); el nombre se compara sin acentos y sin partículas como «de» o «del».

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Organización — contexto
  Person(colab, "Colaborador")
  Person(duenio, "Dueño o Admin")
  System(sys, "Wapsell", "Panel y API")
  System_Ext(arca, "ARCA", "Padrón A13")
  Rel(colab, sys, "Completa su legajo")
  Rel(duenio, sys, "Aprueba o rechaza")
  Rel(sys, arca, "Verifica el DNI")
```

```mermaid
C4Container
  title Organización — contenedores
  Container(panel, "Panel PWA", "Remix", "Equipo, Mi legajo")
  Container(api, "API", "NestJS", "dossier, membership, invitations")
  ContainerDb(db, "PostgreSQL", "Prisma + RLS", "Legajo, DocumentoLegajo, Usuario")
  Container(disk, "Disco del servidor", "Archivos", "Documentos fuera del webroot")
  Rel(panel, api, "JWT del personal")
  Rel(api, db, "SQL")
  Rel(api, disk, "LEGAJO_STORAGE_DIR")
```

```mermaid
C4Component
  title Organización — componentes
  Container_Boundary(api, "API") {
    Component(dc, "DossierController", "/legajo", "Mi legajo, pendientes, aprobar, rechazar, descargar")
    Component(ds, "DossierService", "Servicio", "Campos por rol, documentos, identidad, barrido")
    Component(g, "ApprovedDossierGuard", "Guardia", "403 con legajo pendiente o rechazado")
    Component(a13, "arca-a13.client", "Adaptador", "Padrón A13")
  }
  Rel(dc, ds, "")
  Rel(ds, a13, "verifyIdentity")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `DossierController` | `dossier/dossier.controller.ts` | EXISTENTE |
| `DossierCustomerController` | `dossier/dossier.customer.controller.ts` | EXISTENTE (CUS) |
| `DossierService` | `dossier/dossier.service.ts` (incluye el barrido de identidad cada 5 min) | EXISTENTE |
| `ApprovedDossierGuard` | `dossier/guards/approved-dossier.guard.ts`, usado en 21 controladores | EXISTENTE (D-ORG-08) |
| Adaptador ARCA | `arca/arca-a13.client.ts`, `identity-match.ts` | EXISTENTE |
| Membresía e invitaciones | `membership/*`, `invitations/*` | EXISTENTE (IAM) |
| Eventos | — | PROPUESTO (D-ORG-09) |

## 24. APIs, DTOs y contratos

### 24.1 Legajo — EXISTENTE (`/legajo`)

| Método y ruta | Permiso | Nota |
|---|---|---|
| `GET mi-legajo` | AUTHENTICATED | Crea el vacío la primera vez |
| `PATCH mi-legajo` | AUTHENTICATED | Campos del rol; reenvía si estaba rechazado |
| `POST mi-legajo/documentos` | AUTHENTICATED | `archivo` (10 MB), `tipo`, `vencimiento` |
| `GET mi-legajo/estado` | AUTHENTICATED | Estado, faltantes, motivo |
| `GET pendientes` | USERS_MANAGE | — |
| `PATCH :usuarioId/aprobar` | USERS_MANAGE | `{ aprobado, faltantes }` |
| `PATCH :usuarioId/rechazar` | USERS_MANAGE | Con motivo |
| `GET documentos/:documentoId/descargar` | USERS_MANAGE | Solo del mismo negocio |

### 24.2 Equipo — EXISTENTE (IAM)

`/memberships/*`, `/invitaciones/*`, `/auth/mfa/equipo/:membershipId/resetear` (SSD-IAM-001 §24.2).

### 24.3 PROPUESTO

| Cambio | Decisión |
|---|---|
| Aviso de documentos por vencer en `GET pendientes` o en alertas | D-ORG-02 |
| Aprobación transaccional | D-ORG-03 |

## 25. Eventos de dominio e integración

AS-IS: ningún evento; auditoría de aprobación y rechazo. v0.1 proponía TEAM_CREATED, STAFF_ONBOARDED, STAFF_ASSIGNED, WORK_TRANSFERRED y STAFF_OFFBOARDED.

| Evento (PROPUESTO) | Origen v0.1 | Payload (sin DNI ni CUIT) |
|---|---|---|
| `StaffDossierSubmitted` | STAFF_ONBOARDED | usuarioId, rol |
| `StaffDossierApproved` / `Rejected` / `Resubmitted` | STAFF_ONBOARDED | usuarioId |
| `StaffIdentityChecked` | — | usuarioId, resultado |
| `StaffDocumentExpiring` | — | usuarioId, tipo, días |
| `WorkTransferred` / `StaffOffboarded` | ídem | Los emite IAM (D-IAM-05) |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `_business.panel.equipo.tsx` (900 líneas) | Equipo: invitaciones, roles, estados, baja con traspaso, MFA, legajos | EXISTENTE; marco 🟧 (usa `PageHeader`) |
| `_business.panel.mi-legajo.tsx` (351 líneas) | Mi legajo, documentos, estado, PIN de caja | EXISTENTE; marco 🟥 (sin `PageHeader`); se normaliza según D-UI-05 A |

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Panel["Panel"]
    V01["ORG-V01 Equipo"]
    V02["ORG-V02 Mi legajo"]
  end
  V01 -. "legajo pendiente" .-> V01
  V02 -. "aprobado" .-> OPS["Módulos de negocio"]
```

### 27.2 Flujo de navegación (alta de un colaborador)

```mermaid
flowchart LR
  A["Activa la invitación"] --> B["ORG-V02 Mi legajo"]
  B --> C["Datos del rol"]
  C --> D["Documentos con vencimiento"]
  D --> E{"¿Completo?"}
  E -- No --> B
  E -- Sí --> F["Espera la aprobación"]
  F --> G{"Dueño en ORG-V01"}
  G -- Aprueba --> H["Opera"]
  G -- Rechaza --> I["Ve el motivo"] --> B
```

### 27.3 User journey

```mermaid
journey
  title Primer día de un repartidor
  section Antes
    Recibe la invitación: 4: Repartidor
    Completa datos y licencia: 2: Repartidor
    Sube antecedentes y CUIL: 2: Repartidor
  section Dueño
    Revisa y aprueba: 4: Dueño
  section Después
    Ve sus entregas: 5: Repartidor
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V02["ORG-V02 Mi legajo"]
    E["Estado y motivo"] --> D["Datos del rol"] --> DOC["Documentos"] --> PIN["PIN de caja"]
  end
  D -- "Guardar" --> PD["PATCH /legajo/mi-legajo"]
  DOC -- "Subir" --> PU["POST /legajo/mi-legajo/documentos"]
  PIN -- "Guardar" --> PP["/caja/pin"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Incompleto
  Cargando --> Esperando
  Cargando --> Rechazado
  Cargando --> Aprobado
  Incompleto --> Esperando: completa
  Rechazado --> Esperando: corrige
  Esperando --> Aprobado: el dueño aprueba
```

### ORG-V01 — Equipo

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/equipo` |
| Contenido | Personas, roles, estados, invitaciones pendientes, legajos por aprobar |
| Acciones | invitar, anular, reenviar, rol, suspender, reactivar, baja con traspaso, delegar roles, resetear MFA, aprobar, rechazar |
| Permiso | USERS_MANAGE |
| Marco | 🟧 → 7/5 de la Ola 0 (D-UI-01 A) |

### ORG-V02 — Mi legajo

| Atributo | Especificación |
|---|---|
| Entrada | `/panel/mi-legajo` |
| Contenido | Estado y motivo, campos del rol, documentos con vencimiento, PIN de caja |
| Permiso | AUTHENTICATED |
| Marco | 🟥 → encabezado y tarjetas, sin KPIs (D-UI-05 A) |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `ORG.ALTA` (caso: legajo; de invitación activada a aprobado) e `ORG.IDENTIDAD` (caso: verificación; de DNI cargado a resultado).

### 28.B Contrato canónico

`tenant_id` = negocio; `actor_id` = usuarioId; `correlation_id` = legajoId; `result` = `APROBADO`, `RECHAZADO`, `ARCA_SIN_RESPUESTA`; `source` = `api.dossier`. **Nunca** DNI, CUIL, nombre, antecedentes ni documentos.

### 28.C Análisis

- Tiempo de invitación a aprobación; rechazos por motivo (agrupado, sin texto libre).
- Disponibilidad de ARCA y reintentos.
- Documentos por vencer.

### 28.D Data Mining

No se propone: son datos laborales sensibles (ley 25.326).

### 28.E Process Mining

Conformidad: una operación de negocio de alguien con legajo no aprobado no debería existir.

### 28.F Visualización

Equipo muestra pendientes; analítica solo agregada en PI.

### 28.G Gobierno de datos

Datos sensibles (antecedentes penales); acceso mínimo; retención y borrado tras la baja según D-ORG-07; consentimiento de verificación guardado.

## 29. Seguridad y aislamiento multi-tenant

- Documentos fuera del webroot, con nombre generado y ruta relativa; descarga autenticada con `USERS_MANAGE` y del mismo negocio.
- `LEGAJO_STORAGE_DIR` obligatorio: sin él el servicio no arranca.
- **Riesgo:** el tipo de archivo se toma del navegador, no de los bytes, a diferencia de fotos y adjuntos (D-ORG-01).
- Identidad: se guarda solo el resultado de ARCA.
- El barrido de identidad cruza negocios con el cliente de sistema.
- `ApprovedDossierGuard` en 21 controladores (D-ORG-08).

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Dos legajos creados a la vez | Único por usuario; P2002 controlado |
| DNI cambiado mientras ARCA responde | Se descarta el resultado si el DNI ya no es el verificado |
| Aprobar | Tres escrituras sin transacción (D-ORG-03) |
| Documento del mismo tipo | Reemplaza y borra el archivo viejo |

## 31. Auditoría y trazabilidad

Se auditan `LEGAJO_APROBADO` y `LEGAJO_RECHAZADO` con antes y después. No se auditan la carga de datos ni de documentos ni el resultado de identidad.

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `org_dossiers_pending` (gauge) | Alerta si uno espera más de 7 días |
| `org_identity_arca_failures_total` | Alerta por pico |
| `org_documents_expired` (gauge) | Alerta ante cualquiera (D-ORG-02) |
| `org_guard_denials_total` | — |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-ORG-01 | Documentos con copia de seguridad | A verificar (D-ORG-07) |
| RNF-ORG-02 | Accesibilidad AA de Mi legajo | A verificar |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `dossier.service.spec`, `dossier.customer.controller.spec` | Servicio | EXISTENTE |
| `p27-identidad-arca` | Identidad | EXISTENTE |
| `s-v1-02-team-invitations`, `p18-9-claves-compuestas-equipo-avisos` | Equipo | EXISTENTE |
| Guardia en todos los controladores de negocio | — | PROPUESTO (D-ORG-08) |

## 35. Criterios UAT

UAT-ORG-001..010 de v0.1 se conservan. Nuevos:

- UAT-ORG-011: un vendedor con legajo pendiente no puede vender ni abrir la caja.
- UAT-ORG-012: un documento de otro negocio no se descarga.
- UAT-ORG-013: un legajo incompleto no se aprueba y devuelve los faltantes.
- UAT-ORG-014: el legajo del Owner no se puede rechazar.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| Tipo por bytes (D-ORG-01) | No | — |
| Vencimientos (D-ORG-02) | No | Tarea programada y regla de aprobación |
| Transacción (D-ORG-03) | No | — |
| Legajo separado del mayorista (D-ORG-06 B) | Sí | — |
| Guardia por defecto (D-ORG-08) | No | Lista de exentos y test de cobertura |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-ORG-01 | Un archivo malicioso con extensión de PDF | D-ORG-01 |
| R-ORG-02 | Constancias vencidas sin aviso | D-ORG-02 |
| R-ORG-03 | Aprobación a medias si falla la auditoría | D-ORG-03 |
| R-ORG-04 | Un controlador nuevo sin la guardia deja operar a un pendiente | D-ORG-08 |
| R-ORG-05 | Documentos sensibles solo en un disco | D-ORG-07 |
| R-ORG-06 | El estado del legajo podría leerse de la sesión y no de la base | Verificar P-ORG-07 |

### 37.2 Decisiones

Heredadas: ADR-001, ADR-014; OR-B4-006, 027, 059, 060; RF-17; almacenamiento en el disco del servidor fuera del webroot; D-UI-05 A.

Nuevas, **APROBADAS** por el Owner el 2026-12-28 con la opción sugerida («Todas, con la A», 2026-12-28 16:34 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-ORG-01 | ¿Cómo se valida el tipo de documento? | Leer los primeros bytes, como fotos y adjuntos | Como hoy (tipo del navegador) | Además, convertir todo a PDF | **A — APROBADA 2026-12-28** |
| D-ORG-02 | ¿Se controla el vencimiento de los documentos? | Aviso 30 días antes al colaborador y al dueño; un vencido no cuenta para aprobar | Solo aviso | No | **A — APROBADA 2026-12-28** |
| D-ORG-03 | ¿La aprobación corre en una transacción? | Sí, estado, legajo y auditoría juntos; y nadie aprueba su propio legajo | Solo la transacción | Como hoy | **A — APROBADA 2026-12-28** |
| D-ORG-04 | ¿La identidad no verificada impide aprobar? | No: se muestra el resultado y decide el dueño | Sí, salvo que el dueño confirme a mano con motivo | Sí, siempre | **A — APROBADA 2026-12-28** (ARCA puede no responder) |
| D-ORG-05 | ¿Equipos y puestos, como pedía v0.1? | No por ahora: el equipo es el conjunto de membresías | Equipos dentro del negocio (por ejemplo, mostrador y depósito) | Puestos con horario | **A — APROBADA 2026-12-28** |
| D-ORG-06 | ¿El legajo del personal y el del mayorista comparten tabla? | Sí, como hoy | Separar el legajo del mayorista en CUS | Una tabla con tipo explícito | **A — APROBADA 2026-12-28** (funciona; revisar si crecen los campos) |
| D-ORG-07 | ¿Copias, retención y borrado de documentos? | Copia de seguridad cifrada del directorio; borrar documentos N meses después de la baja; con legales | Solo copia de seguridad | Mover a almacenamiento externo cifrado | **A — APROBADA 2026-12-28** |
| D-ORG-08 | ¿Cómo se aplica el bloqueo por legajo? | Guardia por defecto en todo endpoint de negocio, con lista de exentos y un test de cobertura como el de permisos | Como hoy, controlador por controlador | Dentro del motor de autorización | **A — APROBADA 2026-12-28** |
| D-ORG-09 | ¿Cómo llegan los hechos del legajo a PI? | Eventos de §25 por el outbox de D2, sin datos personales | Solo auditoría | Nada | **A — APROBADA 2026-12-28** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-ORG-003, 004, 008 | RF-17 | P-ORG-01, 04 | `/legajo/mi-legajo`, `:usuarioId/aprobar` | ORG-V01, V02 | `dossier.service.spec` |
| BR-ORG-005..007 | Decisión de almacenamiento | P-ORG-02, 06 | `mi-legajo/documentos`, `documentos/:id/descargar` | ORG-V02 | A verificar |
| BR-ORG-009, 010 | OR-B4-060 | P-ORG-05 | `:usuarioId/rechazar` | ORG-V01 | A verificar |
| BR-ORG-011 | RF-17 | P-ORG-07 | Controladores de negocio | — | A verificar |
| BR-ORG-012..014 | OR-B4-059 | P-ORG-03 | interno | ORG-V02 | `p27-identidad-arca` |

## 39. Diagramas de secuencia

### 39.1 Aprobar un legajo

```mermaid
sequenceDiagram
  actor O as Dueño
  participant E as Equipo
  participant C as DossierController
  participant S as DossierService
  participant DB as PostgreSQL
  O->>E: Aprobar a Ana
  E->>C: PATCH /legajo/:usuarioId/aprobar
  C->>S: verifyRoleComplete(Ana, VENDEDOR)
  alt faltan datos o documentos
    S-->>E: aprobado false y faltantes
  else completo
    C->>DB: Usuario.estadoLegajo = APROBADO
    C->>DB: limpia el motivo de rechazo
    C->>DB: auditoría LEGAJO_APROBADO
    C-->>E: aprobado true
  end
```

### 39.2 Verificar identidad con ARCA

```mermaid
sequenceDiagram
  actor A as Colaborador
  participant S as DossierService
  participant X as ARCA A13
  participant DB as PostgreSQL
  A->>S: guarda su DNI
  S->>X: consulta el DNI
  alt ARCA responde
    X-->>S: CUIL y nombre
    S->>DB: guarda resultado si el DNI sigue igual
  else no responde
    S->>DB: identidad pendiente
    loop cada 5 min
      S->>X: reintenta los que esperan más de 15 min
    end
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-ORG-001-bpmn/ORG-alta-de-colaborador.bpmn`](SSD-ORG-001-bpmn/ORG-alta-de-colaborador.bpmn) | P-ORG-01, 02, 04, 05 y 07: legajo, documentos, aprobación o rechazo y bloqueo | Colaborador, Sistema, Dueño | Conceptual |
| [`SSD-ORG-001-bpmn/ORG-identidad-arca.bpmn`](SSD-ORG-001-bpmn/ORG-identidad-arca.bpmn) | P-ORG-03: verificación del DNI y barrido | Colaborador, Sistema, ARCA | Conceptual |

La gestión del equipo (invitar, rol, suspender, baja con traspaso) conserva su diagrama en SSD-IAM-001 (`IAM-equipo.bpmn`).
