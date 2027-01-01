# WAPSELL — Criterios de cut-over: Empresa → Business y Usuario → User/Membership (#164)

**Fecha:** 2027-01-01
**Issue:** #164
**Fuente:** SPEC General v0.5 §21 (Brechas AS-IS → SPEC)
**Decisiones:** R8-ID-002, R8-ID-003, AUTH-07, AUTH-11, OR-B4-001, OR-B4-010
**Estado:** lista de criterios y tablero. **El cut-over en sí NO está autorizado**: requiere una decisión explícita del Owner (OR-B4-001). Este documento no cambia código, esquema ni datos.

## 1. Qué es el cut-over

Hoy conviven dos modelos de identidad:

| Modelo | Qué representa | Quién lo usa hoy |
|---|---|---|
| `Usuario` → `Empresa` (legacy) | Una cuenta de personal atada a **un** negocio, con **un** rol (`Usuario.rol`) y un estado (`Usuario.activo`). | Login del panel (el `sub` del JWT es `Usuario.id`), permisos, doble factor, contraseña, y como autor de ventas, caja, compras, pedidos, auditoría, etc. |
| `User` → `Membership` → `Business` (canónico) | Una persona que puede estar en varios negocios, con un rol y un estado por negocio. | Contexto de negocio (`BusinessContext`), Red, creadores, compradores, mensajes, equipo. |

Los une `User.usuarioId` (único). El cut-over es el momento en que el modelo canónico pasa a ser la **única** autoridad de identidad y autorización, y el legacy deja de decidir.

OR-B4-010: el cut-over se hace **por criterios, no por fecha**. R8-ID-003 §5: hacen falta criterios explícitos, coexistencia acotada, contención, procedimiento de rollback y evidencia de que las dos autoridades no divergen.

## 2. Estado actual (evidencia en `main`, 2027-01-01)

| Pieza | Fuente de verdad hoy | Evidencia |
|---|---|---|
| Negocio de la petición (tenant) | **Membership** ACTIVE, verificada contra `Empresa`; el `Usuario` solo se usa para rechazar un negocio distinto. El claim `empresaId` no es autoridad. | `business-context/business-context.service.ts` (`resolveForAuthenticatedUser`) |
| Rol y cuenta activa para permisos | **Usuario** (`rol`, `activo`) | `auth/guards/permissions.guard.ts` (`prisma.usuario.findUnique`) |
| Catálogo de permisos | Matriz canónica de roles (los permisos por usuario y los roles viejos ya se retiraron) | #161 etapas 1–5, PR #766 y #863 (OR-B4-080) |
| Sesión del panel | JWT con `sub = Usuario.id` | `auth/jwt.strategy.ts`, `auth/auth.service.ts` |
| Alta de personal | Crea `Usuario` + `User` + `Membership` en la misma transacción | `invitations/invitations.service.ts`, `platform-admin/create-business.ts`, `auth/person.ts` |
| Cambio de rol / baja | Escribe en `Membership` **y** en `Usuario` (doble escritura) | `membership/team-management.service.ts` |
| Relleno inicial | `prisma/backfill-s-v1-01-user-membership.ts` (idempotente; no toca `Usuario`) | S-V1-01 |

## 3. Criterios verificables

El cut-over puede proponerse al Owner solo cuando **todos** estén en ✅.

| # | Criterio | Cómo se verifica | Estado |
|---|---|---|---|
| **C1** | Ninguna ruta autoriza por `Usuario` ni por `Usuario.businessId` / `empresaId`: rol y estado salen de la `Membership` del negocio activo. | `permissions.guard.ts` y el motor leen `Membership.role`/`status`; el tablero (§4) no lista archivos de autorización; tests de autorización en verde. | ❌ el guardia lee `Usuario.rol` y `Usuario.activo` |
| **C2** | Paridad probada del mapeo `Usuario.id → User.id` (+ Membership). | Consulta de solo lectura [`13-AUDIT/CUTOVER-164-PARIDAD-IDENTIDAD.sql`](../13-AUDIT/CUTOVER-164-PARIDAD-IDENTIDAD.sql) en producción: todas las filas «debe ser 0» dan 0. | ⏳ falta correrla en producción (Owner) |
| **C3** | Permisos legacy mapeados. | `LEGACY_ROLE_MAP` solo para sesiones viejas; sin `UsuarioPermiso` en la decisión; roles viejos retirados. | ✅ #161 cerrado (OR-B4-080) |
| **C4** | Sesión emitida sobre `User` (el `sub` deja de ser `Usuario.id`) y las sesiones viejas tienen un camino definido (re-login). | Revisión de `auth.service.ts`, `jwt.strategy.ts`, `auth.google.service.ts`, MFA y reseteo de contraseña. | ❌ |
| **C5** | Ninguna divergencia nueva: todo cambio de rol, baja o alta escribe primero en `Membership`, y `Usuario` solo se deriva. | Revisión de los sitios de escritura del tablero; C2 sigue en 0 después de una semana de uso real. | ⚠️ hoy hay doble escritura (ambos lados) |
| **C6** | Rollback y contención escritos antes del cut-over (R8-ID-003 §5, OR-B4-001). | Documento de procedimiento aprobado por el Owner. | ❌ |
| **C7** | El tablero (§4) solo conserva archivos que usan `Usuario` como **dato histórico** (autor de una venta, de un movimiento de caja), no como identidad ni autorización. | Revisión del tablero. | ❌ |

Fuera de alcance: renombrar la tabla `Empresa` a `Business` y retirar las columnas que apuntan a `Usuario` en ventas, caja, etc. Son migraciones destructivas y requieren su propia decisión (R8-ID-003 §6).

## 4. Tablero de avance

El test `apps/api/src/authorization/legacy-identity-usage.spec.ts` contiene las dos listas y **solo deja que se achiquen**:

- un archivo nuevo que use el modelo `Usuario` o el nombre `empresaId` hace fallar el CI;
- un archivo de la lista que deja de usarlos también lo hace fallar, hasta que se lo saque de la lista.

Así la lista en el código es siempre el estado real. Foto al 2027-01-01:

### 4.1 Acceso al modelo `Usuario` — 29 archivos

| Grupo | Archivos | Qué hace con `Usuario` | Criterio |
|---|---|---|---|
| Autorización | `auth/guards/permissions.guard.ts` | lee rol y estado para decidir | C1 |
| Sesión y cuenta | `auth/auth.service.ts`, `auth/auth.controller.ts`, `auth/auth.google.service.ts`, `auth/signup.service.ts`, `auth/account.service.ts`, `auth/password-reset.service.ts`, `auth/comprador/comprador.service.ts` | login, Google, alta, nombre, contraseña | C4 |
| Doble factor | `auth/mfa/mfa-policy.service.ts`, `auth/mfa/mfa.service.ts` | quién necesita MFA | C4 |
| Contexto de negocio | `business-context/business-context.service.ts` | contraste legacy (no autoridad) | C1 |
| Equipo y altas | `membership/team-management.service.ts`, `membership/membership-revocation.service.ts`, `invitations/invitations.service.ts`, `platform-admin/create-business.ts` | doble escritura de rol/baja, alta | C5 |
| Legajo | `dossier/dossier.controller.ts`, `dossier/dossier.service.ts` | estado del legajo en `Usuario` | C5/C7 |
| Operación | `cash-register/cash-register.service.ts`, `orders/deliveries.service.ts`, `messaging/messaging.service.ts`, `users/users.controller.ts` | PIN de caja, repartidores, participantes, lista del personal activo | C7 |
| Auditoría y reportes | `audit/audit-reporting.service.ts`, `auditoria/auditoria.service.ts` | nombre del autor | C7 |
| Plataforma | `platform-admin/platform-admin.service.ts`, `platform-admin/platform-insights.service.ts`, `platform-mail/platform-mail.service.ts`, `platform-mail/platform-mail-organize.service.ts`, `platform-mail/platform-mail-templates.service.ts`, `mass-mail/mass-mail.service.ts` | listados y destinatarios | C7 |

### 4.2 Nombre legacy `empresaId` — 15 archivos

`analytics/analytics.controller.ts`, `auth/auth.customer.service.ts`, `authorizations/authorizations.controller.ts`, `business-context/business-context.module.ts`, `business-context/business-context.service.ts`, `cash-register/cash-register.controller.ts`, `catalog/catalog-hierarchy.controller.ts`, `catalog/catalog.controller.ts`, `customers/customers.controller.ts`, `customers/customers.service.ts`, `dossier/dossier.controller.ts`, `inventory/inventory.service.ts`, `messaging/messaging.service.ts`, `prisma/company-scope.extension.ts`, `prisma/company-scoped-prisma.service.ts`.

Se revisan para C1: confirmar que ninguno **decide** el negocio a partir de `empresaId` (el adaptador `BusinessContext` dice que no es autoridad).

## 5. Orden sugerido (propuesta, no decisión)

1. **C2:** correr la consulta en producción y corregir divergencias con el backfill existente.
2. **C1:** el guardia de permisos lee `Membership` del negocio activo (con prueba de paridad antes de activar, como en OR-B4-026).
3. **C5:** `Membership` pasa a ser la única escritura de rol y baja; `Usuario` se deriva.
4. **C4 + C6:** sesión sobre `User`, plan de re-login y rollback. Aquí se pide la decisión del Owner.
5. **C7:** lo que queda en el tablero es solo dato histórico.

Cada paso es un PR propio, con tests, y ninguno retira datos.
