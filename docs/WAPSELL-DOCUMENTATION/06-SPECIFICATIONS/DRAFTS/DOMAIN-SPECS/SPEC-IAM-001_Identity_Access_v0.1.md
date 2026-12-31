# SSD-IAM-001 — Identidad y acceso: personas, sesiones, equipo, roles y permisos

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE), **PENDIENTE** (requiere decisión) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, contratos productivos, merges ni despliegues: cada incremento va en su propio PR.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-IAM-001. El archivo conserva el nombre `SPEC-IAM-001_Identity_Access_v0.1.md` (renombre: D-ORD-07 en SSD-ORD-001) |
| Versión | 0.4 (reconciliación AS-IS y decisiones transversales) — sucede a 0.3 |
| Estado | **DRAFT**. Decisiones D-IAM-01..07 **APROBADAS** por el Owner el 2026-12-21; ninguna implementada por el solo hecho de estar aprobada. Heredadas como aprobadas: OR-B4-006, 008, 024..027, 033, 060 (etapas aprobadas), AUTH-04, D-RED-03 y D-IAM2-01..06. D-IAM3-01..04 (separación por app) aprobadas el 2026-12-28; activación productiva condicionada, ver SSD-IAM-003 |
| Fecha | 2026-12-28 |
| Dominio | Identity & Access |
| Se usa en | **Ambos** y **Plataforma**: login del personal, alta de negocio, MFA, invitaciones, equipo y roles en el panel; cuenta del comprador en la App Cliente; roles por negocio en la consola |
| Se complementa con | **SSD-IAM-002** mantiene el detalle de identidad única del comprador y sus decisiones D-IAM2. SSD-IAM-003 mantiene la decisión de separación por app. IAM-002 v0.2 fue mergeada en PR #728 (2026-12-28) y forma parte de main; esta SPEC conserva las reglas transversales y remite al detalle, sin duplicarlo ni declarar absorbido/eliminado el documento complementario |
| Patrón | Skill `ssd-modulo` (40 secciones). Modelos: SSD-CASH-001, SSD-PRF-001 |
| Depende de | TEN (negocio), ORG (legajo), Auditoría |
| Baseline de código revisado | `main` `999c05ebf85f65129096743c8739bee048629e4f`, 2026-12-28 (post merge PR #728; reconciliación selectiva, no certifica todas las secciones) |
| BPMN | [`SSD-IAM-001-bpmn/`](SSD-IAM-001-bpmn/) |

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-14 | SPEC base del pack (#508), 17 secciones, modelo conceptual |
| 0.2 | 2026-12-19 | Esqueleto `ssd-modulo`: AS-IS verificado (cuatro identidades, sesiones, MFA, equipo, motor de autorización), 9 vistas, Process Intelligence, Mermaid, 2 BPMN y decisiones `D-IAM-01..07`. Absorbe SSD-IAM-002 |
| 0.3 | 2026-12-21 | El Owner aprueba D-IAM-01..07 con la opción sugerida («Apruebo las sugeridas», 2026-12-21 23:12 UTC): todas A. §37.2 pasa a APROBADA y lo que esperaba esas decisiones pasa de PENDIENTE a PROPUESTO. Nada de esto está implementado todavía |
| 0.4 | 2026-12-28 | Reconciliación contra main `529a2ce`: se actualiza la jerarquía IAM-001/IAM-002/IAM-003, se documenta el estado aprobado pero condicionado de separación por app y se distingue Membership del flujo legacy UserEmpresa. No modifica código ni contratos |
| 0.5 | 2026-12-28 | Se actualiza la referencia de baseline al merge de PR #728 (`999c05e`) y se refleja que SSD-IAM-002 v0.2 ya está integrada en main. No modifica código ni contratos |

## 2. Resumen ejecutivo

Identidad y acceso responde tres preguntas: **quién es la persona**, **en qué negocio está trabajando** y **qué puede hacer ahí**.

Analogía: el edificio tiene un registro de personas (quién sos), una credencial por empresa donde trabajás (con qué empresa entrás hoy y con qué cargo) y un reglamento fijo de qué puede hacer cada cargo. El dueño reparte cargos; no escribe el reglamento.

Dónde está hoy (reconciliación documental contra `main` `529a2ce60d91d9622a9ee9496e23a26297d6bd79`, 2026-12-28; los hechos anteriores que no se revalidaron individualmente conservan su referencia histórica):
- **Cuatro registros de identidad conviven:** `Usuario` (credencial del personal, con la que se inicia sesión en el panel), `User` (la persona, ancla de la Red y de las membresías), `Comprador` (cuenta universal de compra) y las cuentas de cliente por tienda (`/auth/cliente/negocio/:slug`).
- **Sesiones:** JWT de 8 horas para el personal; 30 días para el comprador; un token de comprador nunca sirve en el panel (validar TTL completo contra el módulo de sesión antes de certificarlo).
- **Separación por app (SSD-IAM-003):** D-IAM3-01..04 están aprobadas. La configuración Android permite un host Negocios separado mediante `WAPSELL_NEGOCIOS_SITE`, pero su valor por defecto sigue siendo `app.wapsell.com`; no declarar la separación productiva como activa sin verificar DNS, hosting, configuración y pruebas de sesión por host.
- **Membresías:** `MembershipService` es read-only; `BusinessContextService` usa Membership y deniega sin exactamente una activa. El flujo legacy `AuthService.switchBusiness` sigue usando `Usuario.UserEmpresa`; ambos modelos no son equivalentes ni representan todavía un único camino convergido.
- **MFA (TOTP)** opcional para todos los roles de un negocio y obligatorio para administradores de la plataforma (OR-B4-073); 5 errores bloquean 15 minutos; dispositivo recordado 30 días.
- **Equipo:** invitaciones de 7 días, cambio de rol, suspender, reactivar, baja con traspaso de pendientes, y «puede asignar roles» para un ADMIN (OR-B4-060).
- **Autorización:** catálogo canónico de permisos y matriz fija rol → permisos (AUTH-04), con motor en modo `enforce`; el modelo viejo (`UsuarioPermiso`, plantillas) solo se compara en el log.
- **Identidad única del comprador (IAM-002):** `User` es la identidad canónica; `Comprador.userId` continúa nullable en el schema actual. El CHECK para compradores activos permanece PROPUESTO; la especificación complementaria IAM-002 v0.2 se tramita en PR #728 (abierta al corte de esta revisión).
- **Huecos:** el login del personal no tiene límite de intentos; los cuatro registros no tienen plan de convergencia; no hay eventos de proceso; quedan roles y tablas de autorización heredados.

## 3. Contexto del negocio

Wapsell sirve a comercios chicos donde la misma persona puede ser dueña de un negocio, empleada de otro y compradora en un tercero. El acceso tiene que ser simple para el comprador y seguro para quien maneja dinero (caja, cobros): por eso el MFA se ofrece a todo el equipo y es obligatorio solo para quienes administran Wapsell (OR-B4-073).

## 4. Problema y objetivos

| ID | Objetivo | Medida |
|---|---|---|
| O-IAM-01 | Que nadie opere un negocio sin membresía activa | 0 accesos con membresía SUSPENDED o INACTIVE (pruebas de §34) |
| O-IAM-02 | Que una cuenta de comprador nunca abra el panel | `JwtStrategy` rechaza tokens con `typ` |
| O-IAM-03 | Que no se unan cuentas sin prueba | Test antisecuestro de IAM-002 en verde |
| O-IAM-04 | Que todo endpoint tenga política declarada | `endpoint-policy-coverage.spec.ts` en verde |
| O-IAM-05 | Que quien administra Wapsell tenga segundo factor (OR-B4-073) | 100 % de los administradores de la plataforma con MFA confirmado |

## 5. Alcance funcional y exclusiones

**Incluye (v0.1 con su estado):**
- login con email y contraseña y con Google (`EXISTENTE`), «multi-provider» de v0.1 = estos dos; el comprador, además, con Facebook (OR-B4-061);
- MFA y políticas de sesión (`EXISTENTE`: MFA por rol, dispositivo recordado; «según riesgo» no existe);
- recuperación de contraseña (`EXISTENTE`);
- invitaciones (`EXISTENTE`), incluida la del cliente mayorista;
- selección de negocio (`EXISTENTE`: `switch-business`);
- autorización por recurso (`EXISTENTE`: permiso por endpoint y alcance por negocio);
- revocación de sesiones (`EXISTENTE` parcial: al suspender o dar de baja se revoca el acceso; no hay «cerrar todas mis sesiones», PENDIENTE);
- alta de negocio con su Owner (`EXISTENTE`);
- cuenta universal del comprador y unión con la cuenta de trabajo (`EXISTENTE`, IAM-002);
- borrado de la cuenta del comprador con anonimización (`EXISTENTE`).

**Excluye:**
- el negocio como tenant (TEN);
- el legajo del empleado, sus documentos y su aprobación (ORG);
- el perfil público de la Red (PRF);
- la consola de plataforma como producto (PLT), salvo los roles por negocio.

## 6. Actores, roles y permisos

| Actor | Identidad | Sesión |
|---|---|---|
| Personal del negocio | `Usuario` (+ `User` + `Membership`) | JWT 8 h |
| Comprador | `Comprador` (+ `User` cuando está unido) | JWT `typ: 'comprador'` 30 días |
| Cliente de una tienda (cuenta por tienda) | Cliente del negocio | Sesión de cliente por slug (D-IAM-03) |
| Administrador de la plataforma | `Usuario` con email en la lista de plataforma | JWT + MFA obligatorio |
| Sistema | — | — |

**Roles de membresía** (`enum RolUsuario`): OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK, REPARTIDOR; heredados: ASISTENTE_LOCAL (alias de VENDEDOR hasta el 2026-12-31) y PROVEEDOR (no es rol de membresía) (`canonical-permissions.ts:170-188`).

**Matriz** (fija, AUTH-04): OWNER tiene todo; ADMIN todo menos `BRAND_MANAGE`, `PAYMENTS_CONFIGURE` y `AUDIT_VIEW_ALL` (`canonical-permissions.ts:122-124`); VENDEDOR, GESTOR_DE_STOCK y REPARTIDOR tienen listas cerradas. Permisos de este dominio: `USERS_VIEW`, `USERS_MANAGE` (v0.1). Autenticarse no es un permiso (`AUTHENTICATED`).

Reglas del equipo (OR-B4-027, OR-B4-060): solo el Owner actúa sobre un Owner; solo el Owner quita el rol de ADMIN o da de baja a un ADMIN; solo el Owner habilita a un ADMIN a asignar roles; nadie cambia su propio rol ni se da de baja a sí mismo.

## 7. Contexto del dominio y DDD

Subdominio **genérico pero crítico**. Lenguaje: persona, cuenta, sesión, negocio activo, membresía, rol, permiso, invitación, unir cuentas.

v0.1 decía «la identidad global no equivale al cliente comercial» y «legacy Usuario/rol se mantiene solo durante transición controlada». Ambas siguen vigentes: `Cliente` (CUS) es el cliente comercial de cada negocio; `Usuario` sigue siendo la credencial del personal y la ficha laboral, y `User` es la persona.

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  IAM["Identidad y acceso (IAM)<br/>Usuario, User, Membership, Comprador, sesiones, MFA, invitaciones"]
  AUTHZ["Motor de autorización<br/>catálogo y matriz"]
  TEN["Negocios (TEN)"]
  ORG["Organización (ORG)<br/>legajo"]
  CUS["Clientes (CUS)<br/>Cliente por negocio"]
  PRF["Perfiles de la Red (PRF)"]
  AUD["Auditoría"]
  ALL["Todos los módulos"]
  IAM --> AUTHZ
  TEN -->|"negocio activo"| IAM
  IAM -->|"Usuario es la ficha del legajo"| ORG
  IAM -->|"Comprador se une a Cliente"| CUS
  IAM -->|"User es el ancla"| PRF
  IAM --> AUD
  AUTHZ -->|"CanonicalPermission en cada endpoint"| ALL
```

| Relación | Tipo | Estado |
|---|---|---|
| IAM → todos | Open Host Service: `@CanonicalPermission`, `CurrentUser`, `BusinessContextService` | EXISTENTE |
| IAM ↔ ORG | Shared Kernel: `Usuario` es credencial y ficha laboral (`estadoLegajo`, `pinCajaHash`) | EXISTENTE (D-IAM-02) |
| IAM → CUS | `Comprador` → `Cliente.compradorId` por negocio | EXISTENTE |
| IAM → PRF | `User.id` es la persona de la Red (R-RED-002) | EXISTENTE |

## 9. Dependencias con otros dominios

| Dominio | Qué | Estado |
|---|---|---|
| TEN | `Empresa`, alta de negocio | EXISTENTE |
| ORG | `Legajo`, `estadoLegajo` | EXISTENTE |
| CUS | `Cliente` | EXISTENTE |
| Email | Verificación, recuperación, invitaciones, unión | EXISTENTE |
| Google OAuth | Login del personal, del comprador y de la tienda | EXISTENTE |
| Facebook Login | Login del comprador (y del creador, que usa la misma cuenta) | EXISTENTE; el botón se muestra cuando Meta aprueba la app (`FACEBOOK_LOGIN_ENABLED`) |
| Auditoría | `AuditLog` | EXISTENTE (parcial) |
| Process Platform D2 | Outbox | PENDIENTE |

## 10. Glosario

| Término | Significado |
|---|---|
| `Usuario` | Credencial del personal en un negocio (email único global, contraseña, Google, MFA) y ficha laboral |
| `User` | La persona: una por email; ancla de membresías y de la Red |
| `Membership` | Pertenencia de un `User` a un negocio con un rol y un estado (ACTIVE, SUSPENDED, INACTIVE) |
| `Comprador` | Cuenta universal para comprar en cualquier tienda |
| Unir cuentas | Abrochar `Comprador` a `User` con prueba («Login por rol», IAM-002) |
| Negocio activo | El negocio con el que el personal está trabajando en la sesión (`switch-business`) |
| Invitación | Link de 7 días para sumar a alguien al equipo con un rol |
| Baja | La membresía pasa a INACTIVE con `bajaAt`; sus pendientes se traspasan |
| Matriz | Tabla fija rol → permisos (AUTH-04) |
| Modo del motor | `enforce` (decide el catálogo) o `shadow` (deciden los guardias viejos) |

## 11. Procesos AS-IS

**P-IAM-01 Alta de negocio.** `/registro` (`registro.tsx`, `registro_.google.tsx`) → `POST /auth/registro` o con Google (`google/iniciar`, `google/datos`, `google`). Crea el negocio, el `Usuario` OWNER, el `User` y la `Membership`; si el email ya tiene un `User` de solo persona, lo reutiliza (D-IAM2-06 A).

**P-IAM-02 Login del personal.** `/:lang/auth/login` → `POST /auth/login { email, password, dispositivo? }` sobre `Usuario`. Si la cuenta activó el MFA o administra la plataforma (OR-B4-073): con MFA activo y dispositivo recordado entra; con MFA activo pide el código (`/auth/mfa/verificar`); sin MFA activo obliga a activarlo (`activar/iniciar`, `activar/confirmar`). Devuelve JWT de 8 horas. Google: `GET /auth/google` y su callback. **Sin límite de intentos** (D-IAM-01).

**P-IAM-03 Elegir negocio (caminos coexistentes).** `GET /auth/memberships` y `POST /auth/switch-business/:businessId` son el flujo legacy que opera con `Usuario.UserEmpresa` (`auth.service.ts`). El `BusinessContextService` nuevo resuelve `User` → `Membership` y en V1 falla cerrado si hay más de una Membership activa; no asumir que el selector legacy ya resuelve ese límite del contexto nuevo. Reconciliación pendiente de migración/convergencia.

**P-IAM-04 Recuperar contraseña.** `POST /auth/password/forgot` responde siempre igual; link de un solo uso de 1 hora (`PASSWORD_RESET_TTL_MS`); `POST /auth/password/reset`. Sirve para la cuenta de trabajo y la de comprador; con el mismo email en las dos, un solo link cambia ambas. En una cuenta de comprador sin confirmar, abrirlo también confirma el email. Cambiarla con sesión: `POST /auth/password/change`.

**P-IAM-05 MFA del personal.** `/auth/mfa`: ver estado, iniciar, confirmar, generar 10 códigos de recuperación, desactivar; un USERS_MANAGE puede resetear el MFA de un miembro (`PATCH /auth/mfa/equipo/:membershipId/resetear`). Secreto cifrado AES-256-GCM, un paso TOTP nunca se acepta dos veces, 5 errores → 15 minutos de bloqueo.

**P-IAM-06 Invitar.** `POST /invitaciones { email, rol }` (USERS_MANAGE) → token, 7 días, email. Anular y reenviar. La persona activa con `POST /invitaciones/activar` (pública) y una contraseña; si ya tiene `User`, se reutiliza. Invitación de cliente mayorista: `POST /invitaciones/mayorista` y `mayorista/activar`.

**P-IAM-07 Gestionar el equipo.** `/memberships`: listar, roles disponibles, suspender, reactivar, cambiar rol, ver pendientes, traspasar, dar de baja (con traspaso), habilitar a un ADMIN a asignar roles. La pantalla Equipo es de ORG.

**P-IAM-08 Cuenta del comprador.** `/entrar`, `/registro` (App) → `/auth/comprador/registro | verificar | login | google`. El registro responde igual exista o no el email (no revela cuentas). Con Facebook (OR-B4-061), la primera vez se confirma el email con un código de 6 números y después entra directo. Sesión de 30 días. Foto, negocios donde compró, entrar como cliente de un negocio (`negocio/:businessSlug`; con `{ existente: true }` solo si ya lo es, y así su tienda se abre con la sesión puesta, OR-B4-063), borrar la cuenta con anonimización.

**P-IAM-09 Unir cuentas (IAM-002).** Solo desde la cuenta de comprador: `GET /auth/comprador/unir` y `unir/{clave,mail,confirmar}` (`_customer.cuenta_.unir.tsx`). Las rutas desde la cuenta de trabajo (`vinculo*`) se borraron en SSD-IAM-003 PR 3 (D-IAM3-04). Prueba con la contraseña de la otra cuenta, link de 30 minutos o Google; 5 intentos cada 15 minutos. Los compradores verificados reciben su `User` al iniciar sesión si nadie más tiene ese email.

**P-IAM-10 Cuenta de cliente por tienda.** `/auth/cliente/negocio/:businessSlug/registro | confirmar | login | google` con límite de 5 altas y 8 ingresos cada 5 minutos por cuenta. Convive con la cuenta universal (D-IAM-03).

**P-IAM-11 Autorizar una petición.** Cada endpoint declara `@CanonicalPermission` (permiso, función del cuerpo, `AUTHENTICATED` o política de cliente). El motor resuelve rol → matriz; en `enforce` decide él y la decisión vieja solo se registra (`authorization-engine.ts`).

## 12. Procesos TO-BE

| Proceso | Cambio | Estado |
|---|---|---|
| P-IAM-02 | Límite de intentos por cuenta e IP | PROPUESTO (D-IAM-01 A, aprobada 2026-12-21) |
| P-IAM-02 | Login del personal por `User` | PROPUESTO (D-IAM-02 A, aprobada 2026-12-21) |
| P-IAM-10 | Retirar o mantener la cuenta por tienda | PROPUESTO (D-IAM-03 A, aprobada 2026-12-21) |
| IAM-002 PR 4 | CHECK `activo = false OR userId IS NOT NULL` en `Comprador` | PROPUESTO (D-IAM-04 A, aprobada 2026-12-21) |
| Todos | Eventos por outbox | PROPUESTO (D-IAM-05 A, aprobada 2026-12-21) |
| Roles | Retirar ASISTENTE_LOCAL y PROVEEDOR del enumerado | PROPUESTO (D-IAM-06 A, aprobada 2026-12-21). Migración `20270112010000_quitar_roles_viejos` (OR-B4-080), a mergear desde el 2027-01-01 |
| Autorización | Retirar `UsuarioPermiso`, `RoleTemplate` y `CapabilityGrant` heredados | Sin efecto: OR-B4-080 las deja en la base sin usar (la comparación de D-IAM-07 se quitó con OR-B4-068) |
| Sesiones | «Cerrar todas mis sesiones» | PROPUESTO |

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Actor | BPMN |
|---|---|---|---|
| P-IAM-01 | Alta de negocio | Persona | — |
| P-IAM-02 | Login del personal con MFA | Personal | `IAM-login-personal.bpmn` |
| P-IAM-03 | Elegir negocio | Personal | `IAM-login-personal.bpmn` |
| P-IAM-04 | Recuperar contraseña | Personal, comprador | — |
| P-IAM-05 | MFA | Personal | `IAM-login-personal.bpmn` |
| P-IAM-06 | Invitar y activar | OWNER/ADMIN, invitado | `IAM-equipo.bpmn` |
| P-IAM-07 | Gestionar el equipo | OWNER/ADMIN | `IAM-equipo.bpmn` |
| P-IAM-08 | Cuenta del comprador | Comprador | — |
| P-IAM-09 | Unir cuentas | Comprador o personal | — (IAM-002 §4) |
| P-IAM-10 | Cuenta por tienda | Cliente | — |
| P-IAM-11 | Autorizar | Sistema | — |

## 14. Casos de uso y escenarios

| ID | Caso | Principal | Alternativos |
|---|---|---|---|
| UC-IAM-01 | Iniciar sesión (personal) | Credenciales válidas → JWT | MFA requerido → ticket de 10 min; dispositivo recordado → entra; contraseña inválida → 401 sin límite (D-IAM-01) |
| UC-IAM-02 | Activar MFA | Escanea el QR y confirma | 5 códigos malos → 15 min de bloqueo |
| UC-IAM-03 | Recuperar contraseña | Llega el link, cambia | Link vencido o usado → error; email inexistente → misma respuesta |
| UC-IAM-04 | Invitar | Llega el link de 7 días | Ya invitado → 400; email con cuenta → 400 o reutiliza el `User` de solo persona; rol no asignable → 403 |
| UC-IAM-05 | Activar invitación | Pone contraseña y entra | Usada, vencida o anulada → 400 |
| UC-IAM-06 | Cambiar rol | OWNER cambia a VENDEDOR | Propio → 409; Owner → 403; quitar ADMIN sin ser Owner → 403; mismo rol → 409 |
| UC-IAM-07 | Dar de baja con traspaso | Pendientes a otra persona | A sí mismo → 409; al Owner → 403; traspaso a alguien sin acceso → 400 |
| UC-IAM-08 | Suspender y reactivar | El acceso se corta y vuelve | — |
| UC-IAM-09 | Registrarse como comprador | Verifica el email | Email existente → misma respuesta (no revela) |
| UC-IAM-10 | Unir cuentas | Prueba con contraseña, link o Google | 5 intentos cada 15 min; link vencido |
| UC-IAM-11 | Borrar la cuenta del comprador | Anonimiza | Pedidos abiertos → no se permite |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios |
|---|---|---|
| HU-IAM-01 | Como dueño quiero que nadie entre a mi caja con solo mi contraseña | Dado un OWNER que activó el MFA, cuando inicia sesión, entonces necesita el código además de la contraseña (OR-B4-073) |
| HU-IAM-02 | Como empleada de dos negocios quiero cambiar de negocio sin salir | Dado dos membresías activas, cuando elijo el otro, entonces opero con su rol |
| HU-IAM-03 | Como dueño quiero sacar a alguien sin perder sus pendientes | Dado una baja con traspaso, entonces los pendientes pasan a la otra persona y el acceso se corta |
| HU-IAM-04 | Como comprador quiero una sola cuenta para todas las tiendas | Dado mi cuenta universal, cuando entro a otra tienda, entonces soy su cliente sin registrarme de nuevo |
| HU-IAM-05 | Como comprador quiero que nadie se apropie de mi cuenta de trabajo | Dado un comprador con el email de un dueño, entonces no obtiene el `User` del dueño sin prueba |

## 16. Reglas de negocio

| ID | Regla | Evidencia | Estado |
|---|---|---|---|
| BR-IAM-001 | La identidad global no es el cliente comercial; operar un negocio exige membresía activa y contexto de negocio explícito (v0.1 inv. 1) | `BusinessContextService`: sin membresía ACTIVE no hay contexto | EXISTENTE |
| BR-IAM-002 | Toda operación valida negocio, actor, permiso y estado en el servidor (v0.1 inv. 2) | `@CanonicalPermission` + `endpoint-policy-coverage.spec.ts` | EXISTENTE |
| BR-IAM-003 | Los cambios conservan actor, momento y motivo (v0.1 inv. 3) | `recordAudit` en equipo e invitaciones | EXISTENTE parcial (D-IAM-05) |
| BR-IAM-004 | Reintentos sin efectos duplicados (v0.1 inv. 4) | Invitación única pendiente por email; tokens de un solo uso | EXISTENTE |
| BR-IAM-005 | Ninguna transición arbitraria (v0.1 inv. 5) | Servicios de equipo con estados controlados | EXISTENTE |
| BR-IAM-006 | La matriz rol → permisos es fija; no hay permisos por persona (AUTH-04) | `canonical-permissions.ts` | EXISTENTE |
| BR-IAM-007 | Un token de comprador nunca es sesión del personal | `JwtStrategy` rechaza tokens con `typ` | EXISTENTE |
| BR-IAM-008 | Sesión del personal de 8 horas; del comprador de 30 días | `auth-jwt.module.ts:14`; `BUYER_SESSION_TTL` | EXISTENTE |
| BR-IAM-009 | MFA obligatorio solo para administradores de la plataforma; opcional para todo rol de un negocio, que lo activa y desactiva por su cuenta (OR-B4-073) | `mfa-policy.service.ts` | EXISTENTE |
| BR-IAM-010 | MFA: 5 errores → 15 minutos de bloqueo; un paso TOTP no se acepta dos veces; 10 códigos de recuperación guardados como hash; dispositivo recordado 30 días | `mfa.service.ts` | EXISTENTE |
| BR-IAM-011 | Recuperar la contraseña responde igual exista o no la cuenta; link de un solo uso de 1 hora | `password-reset.service.ts` | EXISTENTE |
| BR-IAM-012 | Una invitación vence a los 7 días; una sola pendiente por email y negocio | `invitations.service.ts` | EXISTENTE |
| BR-IAM-013 | Solo el Owner actúa sobre un Owner (OR-B4-027) | `team-management.service.ts` | EXISTENTE |
| BR-IAM-014 | Solo el Owner quita el rol de ADMIN, da de baja a un ADMIN o lo habilita a asignar roles (OR-B4-060) | ídem | EXISTENTE |
| BR-IAM-015 | Nadie cambia su propio rol ni se da de baja a sí mismo | ídem | EXISTENTE |
| BR-IAM-016 | La baja es lógica (INACTIVE con `bajaAt`) y exige traspasar los pendientes a alguien con acceso activo | ídem | EXISTENTE |
| BR-IAM-017 | Nunca se unen cuentas sin prueba (BR-IAM2-003) | `comprador.service.ts` (vínculo y unión) | EXISTENTE |
| BR-IAM-018 | Todo comprador nuevo nace unido a un `User` cuando su email queda probado (BR-IAM2-001, con el hallazgo 1 de IAM-002) | PR #585 | EXISTENTE |
| BR-IAM-019 | El registro del comprador no revela si el email existe | `comprador.service.ts` (`register`) | EXISTENTE |
| BR-IAM-020 | Unión: 5 intentos cada 15 minutos; link de 30 minutos y un solo uso | `comprador.service.ts` | EXISTENTE |
| BR-IAM-021 | Borrar la cuenta del comprador anonimiza, solo con pedidos cerrados (PR #416, D-IAM2-04) | `comprador.service.ts` (`DELETED_CUSTOMER`) | EXISTENTE |
| BR-IAM-022 | `Comprador.userId` obligatorio para activos, por CHECK y no por NOT NULL (BR-IAM2-008) | — | PROPUESTO (D-IAM-04 A, aprobada 2026-12-21) |
| BR-IAM-023 | Cuenta por tienda: 5 altas y 8 ingresos cada 5 minutos por cuenta | `LIMITS.signUp`, `LIMITS.signIn` | EXISTENTE |
| BR-IAM-024 | Login del personal con límite de intentos | — | PROPUESTO (D-IAM-01 A, aprobada 2026-12-21) |
| BR-IAM-025 | ASISTENTE_LOCAL es alias de VENDEDOR hasta el 2026-12-31; las invitaciones nuevas crean VENDEDOR | `ASISTENTE_LOCAL_ALIAS_DEADLINE` | EXISTENTE (después: D-IAM-06) |
| BR-IAM-026 | El email que da Facebook no prueba nada: la primera vez, un código enviado a ese email (30 minutos, 5 intentos, 10 por día) une o crea la cuenta; antes de eso no se guarda ningún dato (OR-B4-061) | `facebook-login.service.ts` | EXISTENTE |
| BR-IAM-027 | Quien fue dado de baja de un equipo sigue en Wapsell como comprador: con Google entra a su cuenta de comprador y la cuenta de trabajo no abre nada. Su persona se une con el enlace enviado al email, nunca con la contraseña anterior; desde «Vendé en Wapsell» se le pide otro email | `auth.controller.ts` (`staffGoogle`), `comprador.service.ts` (`buyerAndWork`) | EXISTENTE |

## 17. Validaciones y excepciones

| HTTP | Cuándo | Mensaje |
|---|---|---|
| 401 | Credenciales del personal inválidas | «Credenciales inválidas» |
| 401 | `Usuario` inactivo | «Usuario no encontrado o inactivo» |
| 401 | Negocio sin acceso | «No tienes acceso a esta empresa» |
| 423 o 401 | MFA bloqueado (5 errores) | Según `mfa.service.ts` (A verificar el código exacto) |
| 403 | Sin USERS_MANAGE | «Requiere el permiso USERS_MANAGE para gestionar el equipo» |
| 403 | Habilitar asignación sin ser Owner | «Solo el Owner habilita a un Administrador para asignar roles» |
| 404 | Persona fuera del equipo | «Esa persona no es parte del equipo» |
| 400 | Rol no asignable | «Ese rol no se puede asignar desde el equipo» |
| 409 | Cambiar el propio rol | «No podés cambiar tu propio rol» |
| 403 | Cambiar el rol del Owner | «El rol del Owner no se cambia desde el equipo» |
| 403 | Quitar ADMIN sin ser Owner | «Solo el Owner quita el rol de Administrador» |
| 409 | Mismo rol | «Esa persona ya tiene ese rol» |
| 400 | Traspaso a sí mismo o sin acceso | «Elegí a otra persona para el traspaso» · «El traspaso va a alguien con acceso activo» |
| 409 / 403 | Baja propia, del Owner o de un ADMIN sin ser Owner; ya dada de baja | Mensajes de `team-management.service.ts` |
| 409 | Carrera al editar | «La persona cambió mientras la editabas; recargá» |
| 400 | Invitación duplicada | «Ya hay una invitación pendiente para …» |
| 400 | Email con cuenta | «Ya existe una cuenta con el email …» |
| 400 | Invitación usada, vencida o cambiada | «Esa invitación ya fue usada…» · «…ya no está vigente» · «La invitación cambió; recargá la página» |
| 400 | Activar sin contraseña | «La contraseña es obligatoria para activar la cuenta» |
| 429 | Límites de la cuenta por tienda | Del `RateLimit` |
| 409 | Red con comprador sin unir | `IDENTIDAD_SIN_UNIR` (IAM-002) |

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class User {
    <<Aggregate Root (persona)>>
    +email
    +nombre
    +googleId
    +usuarioId
  }
  class Usuario {
    <<Credencial del personal>>
    +email
    +passwordHash
    +googleId
    +rol
    +activo
    +estadoLegajo
  }
  class Membership {
    <<Aggregate Root>>
    +role
    +status
    +asignaRoles
    +bajaAt
    +suspender()
    +reactivar()
    +cambiarRol()
    +darDeBaja(traspaso)
  }
  class Comprador {
    <<Aggregate Root>>
    +email
    +emailVerificadoAt
    +activo
    +userId
  }
  class Invitacion {
    +email
    +rol
    +expiraEn
    +usadaEn
  }
  class MfaFactor {
    +secretEnc
    +confirmedAt
    +failedAttempts
    +lockedUntil
  }
  class PasswordResetToken
  class CompradorToken
  User "1" --> "0..1" Usuario : usuarioId
  User "1" --> "0..*" Membership
  User "1" --> "0..1" Comprador : userId
  Usuario "1" --> "0..1" MfaFactor
  Usuario "1" --> "0..*" PasswordResetToken
  Comprador "1" --> "0..*" CompradorToken
  Usuario "1" --> "0..*" Invitacion : invitó
```

| Agregado | Raíz | Invariantes |
|---|---|---|
| Persona | `User` | Email único |
| Credencial del personal | `Usuario` | Email único global; MFA por elección, obligatorio en la plataforma |
| Membresía | `Membership` | Única por `(userId, businessId)`; BR-IAM-013..016 |
| Comprador | `Comprador` | Email único; unión con prueba |
| Invitación | `Invitacion` | Token único; 7 días |

## 19. Modelo de datos conceptual y lógico

| Tabla | Dueño | RLS | Estado |
|---|---|---|---|
| `User` | IAM | Sin RLS (acceso por servicio) | EXISTENTE |
| `Usuario` | IAM / ORG | Por negocio (`businessId`) | EXISTENTE |
| `Membership` | IAM | Por negocio | EXISTENTE |
| `Invitacion` | IAM | Por negocio | EXISTENTE |
| `MfaFactor` | IAM | — | EXISTENTE |
| `PasswordResetToken` | IAM | — | EXISTENTE |
| `Comprador`, `CompradorToken` | IAM | Sin RLS (lista de clientes de sistema permitidos) | EXISTENTE |
| `UsuarioPermiso` | Autorización heredada | — | EXISTENTE, solo comparación → DEPRECADO propuesto (D-IAM-07) |
| `RoleTemplate`, `RoleGrant`, `CapabilityGrant`, `CapabilityDefinition` | OR-B4-060 etapa C | Por negocio | EXISTENTE; no deciden en `enforce` (D-IAM-07) |

**Equivalencias con v0.1:** `User` = User; `IdentityProvider` = columnas `googleId` y `passwordHash`; `Session` = JWT sin tabla (no hay sesiones guardadas); `Membership` = Membership; `Role` = `enum RolUsuario`; `Permission` = catálogo tipado en código; `Invitation` = `Invitacion`.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  User ||--o| Usuario : "usuarioId"
  User ||--o{ Membership : "membresías"
  Empresa ||--o{ Membership : "equipo"
  User ||--o| Comprador : "userId (unión)"
  Usuario ||--o| MfaFactor : "segundo factor"
  Usuario ||--o{ PasswordResetToken : "recuperación"
  Comprador ||--o{ CompradorToken : "verificación y unión"
  Empresa ||--o{ Invitacion : "invitaciones"
  Membership ||--o| RoleGrant : "plantilla (heredado)"
  User {
    string id PK
    string email UK
    string nombre
    string passwordHash "nullable"
    string googleId UK
    string usuarioId UK "nullable"
  }
  Usuario {
    string id PK
    string businessId FK
    string email UK
    string passwordHash "nullable"
    string googleId UK
    string rol "RolUsuario"
    boolean activo
    string estadoLegajo "ORG"
  }
  Membership {
    string id PK
    string userId FK
    string businessId FK
    string role "RolUsuario"
    string status "ACTIVE SUSPENDED INACTIVE"
    boolean asignaRoles
    datetime bajaAt
    datetime lastSeenAt
  }
  Comprador {
    string id PK
    string email UK
    string passwordHash "nullable"
    string googleId UK
    datetime emailVerificadoAt
    boolean activo
    string userId UK "nullable hoy, CHECK pendiente"
  }
  Invitacion {
    string id PK
    string businessId FK
    string email
    string rol
    string token UK
    datetime expiraEn "7 días"
    datetime usadaEn
  }
  MfaFactor {
    string id PK
    string usuarioId UK
    string secretEnc "AES-256-GCM"
    json recoveryHashes
    int lastStep
    int failedAttempts
    datetime lockedUntil
  }
```

Campos sensibles: `passwordHash` (bcrypt), `secretEnc` (cifrado con `MFA_SECRET_KEY`), `recoveryHashes`, `tokenHash`. Nunca salen por la API ni a los logs.

## 21. Estados y transiciones

### 21.1 Membresía

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: alta de negocio o invitación activada
  ACTIVE --> SUSPENDED: suspender (USERS_MANAGE)
  SUSPENDED --> ACTIVE: reactivar
  ACTIVE --> INACTIVE: baja con traspaso
  SUSPENDED --> INACTIVE: baja con traspaso
  INACTIVE --> [*]
```

| Transición | Actor | Condición | Efecto | Auditoría | Evento (PROPUESTO) |
|---|---|---|---|---|---|
| → ACTIVE | Sistema | Alta o invitación válida | Membresía con rol | Sí | `MembershipActivated` |
| ACTIVE ⇄ SUSPENDED | USERS_MANAGE | BR-IAM-013, 014 | Corta o devuelve el acceso; el chat en vivo se desconecta (`MembershipStatusChanged` en memoria) | Sí | `MembershipSuspended` / `MembershipReactivated` |
| → INACTIVE | USERS_MANAGE | BR-IAM-013..016 | `bajaAt`; pendientes traspasados | Sí | `MembershipDeactivated` |
| Cambio de rol | USERS_MANAGE | BR-IAM-013..015 | Nuevo rol | Sí | `MembershipRoleChanged` |

### 21.2 Invitación

`PENDIENTE` (sin `usadaEn`, sin vencer) → `USADA` (activada) · `VENCIDA` (`expiraEn`) · `ANULADA`. El estado vive en la invitación, no en la membresía (v0.1, OR-B4-008).

### 21.3 Comprador (IAM-002)

```mermaid
stateDiagram-v2
  [*] --> SinUnir: alta antes de IAM-002
  [*] --> Unido: alta con email probado (BR-IAM2-001)
  SinUnir --> Unido: unión con prueba o al iniciar sesión si nadie tiene el email
  SinUnir --> Anonimizado: borra su cuenta
  Unido --> Anonimizado: borra su cuenta
  Anonimizado --> [*]
```

Medición en producción del 2026-12-17 (solo lectura, IAM-002 §10.1): 3 compradores, los 3 en C3 (mismo email que un `User`, sin unir). Volver a medir antes del PR 4 (D-IAM-04).

### 21.4 Factor MFA

`Sin factor` → `Pendiente` (iniciado, sin `confirmedAt`) → `Activo` → `Bloqueado` (15 min tras 5 errores) → `Activo`; `Desactivado` por la persona o reseteado por USERS_MANAGE.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Identidad y acceso — contexto
  Person(personal, "Personal del negocio")
  Person(comprador, "Comprador")
  Person(plataforma, "Administrador de Wapsell")
  System(wapsell, "Wapsell", "Panel, App, consola y API")
  System_Ext(google, "Google", "OAuth")
  System_Ext(mail, "Correo", "Verificación, recuperación, invitaciones")
  Rel(personal, wapsell, "Inicia sesión con MFA, gestiona el equipo")
  Rel(comprador, wapsell, "Cuenta universal, unión")
  Rel(plataforma, wapsell, "Diseña roles por negocio")
  Rel(wapsell, google, "OAuth")
  Rel(wapsell, mail, "Envía links")
```

```mermaid
C4Container
  title Identidad y acceso — contenedores
  Container(panel, "Panel PWA", "Remix", "Login, MFA, perfil, roles, equipo")
  Container(app, "App Cliente", "Remix", "Entrar, registro, cuenta, unir")
  Container(consola, "Consola", "Remix", "Roles por negocio")
  Container(api, "API", "NestJS", "auth, membership, invitations, authorization")
  ContainerDb(db, "PostgreSQL", "Prisma", "User, Usuario, Membership, Comprador, MfaFactor")
  Rel(panel, api, "JWT de 8 h")
  Rel(app, api, "JWT de comprador 30 días")
  Rel(consola, api, "JWT de plataforma + MFA")
  Rel(api, db, "SQL")
```

```mermaid
C4Component
  title Identidad y acceso — componentes
  Container_Boundary(api, "API") {
    Component(ac, "AuthController", "/auth/*", "Login, recuperación, me, negocio activo, Google")
    Component(mfa, "MfaController y MfaService", "/auth/mfa/*", "TOTP, códigos, bloqueo")
    Component(sc, "SignupController", "/auth/registro/*", "Alta de negocio")
    Component(cc, "CompradorController", "/auth/comprador/*", "Cuenta universal y unión")
    Component(cu, "AuthCustomerController", "/auth/cliente/*", "Cuenta por tienda")
    Component(mc, "MembershipController y TeamManagementService", "/memberships/*", "Equipo")
    Component(ic, "InvitationsController", "/invitaciones/*", "Invitaciones")
    Component(eng, "Motor de autorización", "authorization-engine.ts", "Catálogo, matriz, enforce o shadow")
    Component(bc, "BusinessContextService", "Contexto", "Membresía activa del pedido")
  }
  Rel(ac, mfa, "exige MFA a la plataforma y a quien lo activó")
  Rel(eng, bc, "rol del negocio activo")
```

## 23. Arquitectura backend

| Componente | Archivo | Estado |
|---|---|---|
| `AuthController` / `AuthService` | `auth/auth.controller.ts`, `auth/auth.service.ts` | EXISTENTE |
| `JwtStrategy` | `auth/jwt.strategy.ts` (rechaza tokens con `typ`) | EXISTENTE |
| `GoogleStrategy`, `AuthGoogleService`, `StoreGoogleService` | `auth/google.strategy.ts` y servicios | EXISTENTE |
| `PasswordResetService` | `auth/password-reset.service.ts` | EXISTENTE |
| `MfaController`, `MfaService`, `MfaPolicyService` | `auth/mfa/*` | EXISTENTE |
| `SignupController` / `SignupService` | `auth/signup.*` | EXISTENTE |
| `CompradorController` / `CompradorService` | `auth/comprador/*` | EXISTENTE |
| `FacebookLoginController` / `FacebookLoginService` | `auth/comprador/facebook-login.*` | EXISTENTE |
| `AuthCustomerController` / `AuthCustomerService` | `auth/auth.customer.*` | EXISTENTE (D-IAM-03) |
| `MembershipController`, `TeamManagementService`, `MembershipRevocationService` | `membership/*` | EXISTENTE |
| `InvitationsController` / `InvitationsService` | `invitations/*` | EXISTENTE |
| Motor y catálogo | `authorization/*` (con `endpoint-policy-coverage.spec.ts`) | EXISTENTE |
| `RateLimit` | `common/rate-limit/rate-limit.ts` (sin regla para el login del personal) | EXISTENTE |
| Publicación de eventos | — | PROPUESTO (D-IAM-05) |

## 24. APIs, DTOs y contratos

### 24.1 Personal — EXISTENTE

| Método y ruta | Acceso | Nota |
|---|---|---|
| `POST /auth/login` | Público | `{ email, password, dispositivo? }` → JWT o desafío MFA `{ mfa: 'verificar' | 'activar', ticket }` |
| `POST /auth/password/forgot`, `POST /auth/password/reset` | Público | Respuesta igual exista o no |
| `POST /auth/validate`, `GET /auth/me`, `PATCH /auth/me`, `GET|PUT|DELETE /auth/me/foto`, `POST /auth/password/change` | `AUTHENTICATED` | — |
| `GET /auth/memberships`, `POST /auth/switch-business/:businessId` | `AUTHENTICATED` | Negocio activo |
| `GET /auth/google`, `GET /auth/google/callback` | Público | OAuth |
| `POST /auth/mfa/activar/iniciar|confirmar`, `POST /auth/mfa/verificar` | Público con ticket | Durante el login |
| `GET /auth/mfa`, `POST /auth/mfa/iniciar|confirmar|codigos|desactivar` | `AUTHENTICATED` | — |
| `PATCH /auth/mfa/equipo/:membershipId/resetear` | `USERS_MANAGE` | — |
| `POST /auth/registro`, `GET /auth/registro/google/iniciar`, `GET /auth/registro/catalogo`, `POST /auth/registro/google/datos`, `POST /auth/registro/google` | Público | Alta de negocio |

### 24.2 Equipo — EXISTENTE

| Método y ruta | Permiso |
|---|---|
| `GET /memberships`, `GET /memberships/roles` | `USERS_VIEW` |
| `PATCH /memberships/:id/suspend`, `PATCH /memberships/:id/reactivate`, `PATCH /memberships/:id/rol`, `GET /memberships/:id/pendientes`, `POST /memberships/:id/traspaso`, `POST /memberships/:id/baja`, `PATCH /memberships/:id/asigna-roles` | `USERS_MANAGE` (+ reglas del Owner) |
| `POST /invitaciones`, `GET /invitaciones`, `POST /invitaciones/:id/anular`, `POST /invitaciones/:id/reenviar`, `POST /invitaciones/mayorista` | `USERS_MANAGE` |
| `POST /invitaciones/activar`, `POST /invitaciones/mayorista/activar` | Público con token |
| `GET /usuarios` | `USERS_VIEW` |

### 24.3 Comprador — EXISTENTE

`POST /auth/comprador/registro|verificar|login`, `GET /auth/comprador/google`, `GET /auth/comprador/facebook` (vuelve por `GET /auth/facebook/callback`), `POST /auth/comprador/facebook/{codigo,confirmar}`, `GET /auth/comprador/me`, `GET|PUT|DELETE /auth/comprador/foto`, `GET /auth/comprador/negocios`, `POST /auth/comprador/negocio/:businessSlug`, `POST /auth/comprador/eliminar-cuenta`; unión desde la cuenta de trabajo `GET /auth/comprador/vinculo` y `POST vinculo/{entrar,clave,crear,mail,confirmar}`; unión desde la cuenta de comprador `GET /auth/comprador/unir` y `POST unir/{clave,mail,confirmar}`. IAM-002 §6 proponía nombres descriptivos; estos son los reales.

### 24.4 Cuenta por tienda — EXISTENTE

`POST /auth/cliente/negocio/:businessSlug/{registro,confirmar,login}`, `GET …/google`, `GET /auth/cliente/me`.

### 24.5 Consola — EXISTENTE

`GET|POST /businesses/:id/roles` (y edición y baja) en `platform-admin.controller.ts`: plantillas de rol por negocio (OR-B4-060 etapa C). En `enforce` no deciden permisos (D-IAM-07).

### 24.6 PROPUESTO

| Cambio | Para qué |
|---|---|
| `@RateLimit` en `POST /auth/login` y `POST /auth/mfa/verificar` | D-IAM-01 |
| `POST /auth/sesiones/cerrar-todas` | Revocar todas las sesiones propias |
| `identidad: 'UNIDA' | 'SIN_UNIR'` en `GET /auth/comprador/me` | IAM-002 §6 (A verificar si ya existe) |

## 25. Eventos de dominio e integración

AS-IS: `MembershipStatusChanged` en memoria (lo usa el chat para desconectar). Nada en outbox. v0.1 proponía IDENTITY_CREATED, SESSION_ESTABLISHED, MEMBERSHIP_ACTIVATED, MEMBERSHIP_SUSPENDED, MEMBERSHIP_DEACTIVATED, INVITATION_ACCEPTED y ACCESS_DENIED; IAM-002 proponía `identity.BuyerRegistered`, `BuyerLinked` y `BuyerDeleted`.

| Evento (PROPUESTO) | Origen v0.1 / IAM-002 | Payload (sin emails) |
|---|---|---|
| `IdentityCreated` | IDENTITY_CREATED | userId, origen (negocio, invitación, comprador) |
| `SessionEstablished` | SESSION_ESTABLISHED | usuarioId, método (clave, Google), MFA sí o no |
| `SignInFailed` | — | método, motivo (sin email) |
| `MfaLocked` | — | usuarioId |
| `MembershipActivated` / `Suspended` / `Reactivated` / `Deactivated` / `RoleChanged` | v0.1 | membershipId, rol |
| `InvitationSent` / `Accepted` / `Expired` / `Cancelled` | INVITATION_ACCEPTED | invitacionId, rol |
| `AccessDenied` | ACCESS_DENIED | permiso, endpoint (agregado por hora) |
| `BuyerRegistered` / `BuyerLinked` / `BuyerLinkFailed` / `BuyerDeleted` | IAM-002 §9 | compradorId, método |

## 26. Arquitectura frontend

| Ruta | Para qué | Estado |
|---|---|---|
| `$lang.auth.login.tsx` | Login del personal | EXISTENTE |
| `$lang.auth.activar-mfa.tsx` | Activar MFA y guardar códigos | EXISTENTE |
| `$lang.auth.activar.tsx` | Activar una invitación | EXISTENTE |
| `$lang.auth.recuperar.tsx` | Recuperar contraseña | EXISTENTE |
| `registro.tsx`, `registro_.google.tsx`, `registro_.verificar.tsx` | Alta de negocio y de comprador | EXISTENTE |
| `entrar.tsx`, `entrar.unir.tsx` | Elegir «comprar» o «trabajar»; unir | EXISTENTE |
| `_business.panel.perfil.tsx`, `_business.panel.perfil_.foto.tsx` | Mi perfil: nombre, foto, contraseña, MFA | EXISTENTE; marco 🟧 |
| `_business.panel.roles.tsx` | Catálogo de roles con «Resumen por área» | EXISTENTE; marco 🟥 |
| `_customer.cuenta.tsx`, `_customer.cuenta_.unir.tsx`, `_customer.cuenta_.foto.tsx` | Cuenta del comprador y unión | EXISTENTE |
| `_platform.$lang.platform-admin.negocios_.$id_.roles.tsx` | Roles por negocio en la consola | EXISTENTE |

La pantalla Equipo es de ORG (SPEC-ORG-001).

## 27. Especificación de vistas y navegación

### 27.1 Mapa de navegación

```mermaid
flowchart TB
  subgraph Publico["Público"]
    L["IAM-V01 Login del personal"] --> M["IAM-V02 MFA"]
    R["IAM-V03 Recuperar"]
    I["IAM-V04 Activar invitación"]
    E["IAM-V05 Entrar: comprar o trabajar"]
  end
  subgraph Panel["Panel"]
    P["IAM-V06 Mi perfil"]
    RO["IAM-V07 Roles"]
    EQ["Equipo (ORG)"]
  end
  subgraph App["App Cliente"]
    C["IAM-V08 Mi cuenta y unir"]
  end
  subgraph Consola["Consola"]
    CR["IAM-V09 Roles por negocio"]
  end
  L --> P
  M --> P
  E --> C
  E --> P
  EQ -. "invitar" .-> I
```

### 27.2 Flujo de navegación (login con MFA)

```mermaid
flowchart LR
  A["Email y contraseña"] --> B{"¿Credenciales válidas?"}
  B -- No --> C["Credenciales inválidas"]
  B -- Sí --> D{"¿Requiere MFA?"}
  D -- No --> P["Panel"]
  D -- Sí --> E{"¿MFA activo?"}
  E -- No --> F["Activar MFA y guardar códigos"] --> P
  E -- Sí --> G{"¿Dispositivo recordado?"}
  G -- Sí --> P
  G -- No --> H["Código de 6 dígitos"]
  H --> I{"¿Válido?"}
  I -- Sí --> P
  I -- "No, 5 veces" --> J["Bloqueo 15 minutos"]
```

### 27.3 User journey

```mermaid
journey
  title De la invitación al primer día
  section Dueño
    Invita a Ana como vendedora: 4: Owner
  section Ana
    Recibe el mail: 4: Ana
    Pone su contraseña: 4: Ana
    Entra al panel: 5: Ana
  section Dueño
    Ve a Ana en el equipo: 5: Owner
```

### 27.4 Wireflow

```mermaid
flowchart LR
  subgraph V06["IAM-V06 Mi perfil"]
    N["Nombre"] --> F["Foto"] --> C["Contraseña"] --> M["Segundo factor"]
  end
  N -- "Guardar" --> PN["PATCH /auth/me"]
  C -- "Cambiar" --> PC["POST /auth/password/change"]
  M -- "Activar" --> PM["POST /auth/mfa/iniciar y confirmar"] --> COD["Códigos de recuperación"]
```

### 27.5 Estados de pantalla

```mermaid
stateDiagram-v2
  [*] --> Formulario
  Formulario --> Enviando: enviar
  Enviando --> Error: credencial inválida
  Enviando --> Desafio: MFA requerido
  Enviando --> Listo: JWT
  Desafio --> Enviando: código
  Error --> Formulario
  Desafio --> Bloqueado: 5 errores
```

### IAM-V01 — Login del personal

| Atributo | Especificación |
|---|---|
| Entrada | `/:lang/auth/login` |
| Campos | Email, contraseña, «recordar este dispositivo» (para MFA) |
| Acciones | Entrar; Google; «¿Olvidaste tu contraseña?» |
| Endpoints | `POST /auth/login`, `GET /auth/google` |
| Estados | Error «Credenciales inválidas»; desafío MFA → IAM-V02 |
| Criterios | Un comprador no puede entrar al panel con su cuenta de comprador |

### IAM-V02 — MFA (activar o verificar)

| Atributo | Especificación |
|---|---|
| Entrada | Redirección con el ticket de 10 minutos |
| Activar | QR, confirmar con un código, «Guardá tus códigos.» (10 códigos) |
| Verificar | Código TOTP o código de recuperación |
| Estados | Bloqueo de 15 minutos a los 5 errores |
| Criterios | Un paso TOTP usado no vuelve a servir |

### IAM-V03 — Recuperar contraseña

Pide el email; responde siempre igual; el link vence en 1 hora y sirve una vez.

### IAM-V04 — Activar invitación

| Atributo | Especificación |
|---|---|
| Entrada | Link del mail (`/:lang/auth/activar?token=…`) |
| Campos | Nombre, contraseña |
| Estados | Invitación usada, vencida o anulada → mensaje y «pedí una nueva» |
| Criterios | Si la persona ya tiene `User`, se reutiliza (D-IAM2-06 A) |

### IAM-V05 — Entrar: comprar o trabajar

`entrar.tsx`: desde SSD-IAM-003 PR 3 lleva al panel (ya no ofrece «comprar» ni une cuentas; comprar es la app Wapsell con su propio ingreso).

### IAM-V06 — Mi perfil (panel)

| Atributo | Especificación |
|---|---|
| Entrada | Menú de la persona → `/panel/perfil` |
| Contenido | Nombre, foto (subir o quitar), contraseña, estado del MFA con activar, regenerar códigos y desactivar (salvo quien administra Wapsell) |
| Acciones (`intent`) | `profile`, `password`, `foto-subir`, `foto-quitar`, `mfa-start`, `mfa-confirm`, `mfa-codes` |
| Criterios | Al confirmar MFA se renueva el JWT de la sesión |
| Marco | 🟧 (D-UI-05: encabezado y tabs, formulario en tarjetas, sin KPIs) |

### IAM-V07 — Roles (panel)

| Atributo | Especificación |
|---|---|
| Entrada | Colaboradores › Roles → `/panel/roles` |
| Contenido | Cada rol con su descripción y sus permisos agrupados («Resumen por área») |
| Datos | `GET /memberships/roles` |
| Criterios | Solo lectura: la matriz es fija (AUTH-04) |
| Marco | 🟥 (roadmap §3) |

### IAM-V08 — Mi cuenta y unir (App Cliente)

`_customer.cuenta.tsx`: saludo, foto, negocios, y si la cuenta no está unida la tarjeta para unirla con contraseña o mail (`unir-clave`, `unir-mail`); `_customer.cuenta_.unir.tsx` confirma el link o muestra «No pudimos unir tus cuentas».

### IAM-V09 — Roles por negocio (consola)

`_platform…negocios_.$id_.roles.tsx`: «Lo diseña Wapsell; el Owner los asigna a su equipo». Crear, editar y quitar plantillas (`intent` `create`, `update`, `remove`). Ver D-IAM-07: hoy no deciden permisos en `enforce`.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Procesos PI: `IAM.ACCESO` (caso: sesión de login, desde el primer intento hasta el JWT o el abandono), `IAM.INCORPORACION` (caso: invitación, de enviada a activa) y `IAM.UNION` (caso: comprador, de sin unir a unido). Catálogo de §25.

### 28.B Contrato canónico

`tenant_id` = negocio (null en login antes de elegir negocio y en el comprador); `process_instance_id` según §28.A; `actor_id` = usuarioId, userId o compradorId; `correlation_id` = id del ticket MFA en el login, `invitacionId` en la incorporación; `result` = `OK` o el motivo (`CREDENCIALES`, `MFA_BLOQUEADO`, `VENCIDA`); `source` = `api.auth`, `api.membership`, `api.invitations`. Nunca emails ni contraseñas.

### 28.C Análisis

- Duración del login con MFA y abandono en la activación.
- Invitaciones: tiempo hasta la activación, vencidas y anuladas.
- Unión: cuántos C3 confirman y en cuánto tiempo (IAM-002 §9).
- Excepciones: logins fallidos, bloqueos de MFA, accesos denegados por permiso.
- Cumplimiento: 100 % de los administradores de la plataforma con MFA; 0 accesos con membresía no activa.
- Anomalías: picos de logins fallidos (posible ataque), siempre como alerta del proceso.

### 28.D Data Mining

Detección de abuso por picos de fallos y por IP (proceso, no persona); predicción de invitaciones que vencen sin usar; **sin** puntajes de riesgo de personas (decisión ética y legal pendiente, como D-CASH-20).

### 28.E Process Mining

Discovery de los tres procesos; conformidad: un JWT de personal sin MFA para un administrador de la plataforma, o para quien lo activó, no debería existir; una membresía INACTIVE sin traspaso no debería existir.

### 28.F Visualización

El panel no muestra analítica de accesos. El módulo PI y la consola de plataforma sí.

### 28.G Gobierno de datos

Datos personales mínimos; retención de eventos de acceso 13 meses (D-RED-16 como referencia; a confirmar en SPEC-PI-001); outbox en la misma transacción; `AccessDenied` agregado para no inflar el volumen.

## 29. Seguridad y aislamiento multi-tenant

- Contraseñas con bcrypt; secreto MFA cifrado; tokens de recuperación, verificación e invitación de un solo uso y guardados como hash donde corresponde.
- Respuestas que no revelan si un email existe (recuperar, registrar comprador).
- Tokens separados por tipo; el de comprador nunca sirve en el panel.
- Antisecuestro de cuentas (IAM-002, PR #459).
- Autorización por endpoint con cobertura comprobada por test.
- **Riesgo:** el login del personal y la verificación MFA del login no tienen `RateLimit` (el MFA sí bloquea a los 5 errores) (D-IAM-01).
- `User` y `Comprador` sin RLS: acceso solo por servicios en la lista de clientes de sistema.

## 30. Integridad transaccional y concurrencia

| Caso | Protección |
|---|---|
| Dos cambios de rol a la vez | Actualización condicionada: «La persona cambió mientras la editabas; recargá» |
| Baja y traspaso | Una transacción; la carrera responde 409 |
| Activar una invitación dos veces | Condición sobre `usadaEn`: «La invitación cambió; recargá la página» |
| Alta de comprador y de `User` | Misma transacción (BR-IAM2-001) |
| Paso TOTP repetido | `lastStep` |

## 31. Auditoría y trazabilidad

Hoy se auditan cambios de rol, suspensión, reactivación, baja con traspaso, invitaciones y la unión de cuentas (`IDENTIDAD_UNIDA`, IAM-002). No se auditan los logins exitosos ni fallidos del personal (D-IAM-05 lo cubre con eventos).

## 32. Observabilidad y métricas

| Métrica | Umbral |
|---|---|
| `iam_login_failed_total{metodo}` | Alerta por pico |
| `iam_mfa_locked_total` | Alerta ante cualquiera en OWNER |
| `iam_access_denied_total{permiso}` | — |
| `iam_invitations_expired_total` | — |
| `iam_buyers_unlinked` (gauge) | Debe llegar a 0 para el PR 4 |

## 33. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-IAM-01 | Login p95 < 500 ms (bcrypt incluido) | A verificar |
| RNF-IAM-02 | Límite de intentos en todos los logins | Parcial (D-IAM-01) |
| RNF-IAM-03 | Accesibilidad AA en login, MFA y registro | A verificar |

## 34. Testing y estrategia QA

| Suite | Cubre | Estado |
|---|---|---|
| `auth.controller.spec`, `auth.customer.service.spec`, `auth.google.service.spec`, `google.strategy.spec`, `jwt.strategy.spec`, `password-reset.service.spec`, `signup-profile.spec`, `store-google.service.spec` | Autenticación | EXISTENTE |
| `membership-revocation.service.spec`, `team-management.service.spec`, `role-grants.spec`, `invitations.cancel-resend.spec` | Equipo e invitaciones | EXISTENTE |
| `authorization-engine.spec`, `canonical-permission.decorator.spec`, `canonical-permissions.spec`, `endpoint-policy-coverage.spec`, `role-catalog.spec`, `role-templates.spec` | Autorización | EXISTENTE |
| Integración IAM-002 (antisecuestro, unión) | PRs #585, #586 | EXISTENTE (A verificar nombres de archivo) |
| `RateLimit` del login | — | PROPUESTO (D-IAM-01) |

## 35. Criterios UAT

UAT-IAM-001..010 de v0.1 se conservan (flujo principal, sin permiso, otro negocio, idempotencia, transición inválida, falla de dependencia, eventos con correlación, auditoría, vistas por permiso, compensaciones). Nuevos:

- UAT-IAM-011: un OWNER sin MFA entra con su contraseña; un administrador de la plataforma sin MFA no entra hasta activarlo (OR-B4-073).
- UAT-IAM-012: una persona dada de baja pierde el acceso en el siguiente pedido y su chat en vivo se desconecta.
- UAT-IAM-013: un comprador con el email de un dueño no obtiene la cuenta del dueño.
- UAT-IAM-014: una invitación vencida no se puede activar.

## 36. Migración y compatibilidad

| Incremento | Migración | Nota |
|---|---|---|
| `RateLimit` en login (D-IAM-01) | No | — |
| IAM-002 PR 4: CHECK en `Comprador` (D-IAM-04) | Sí | Medir antes en producción, solo lectura y con el OK del Owner |
| Retirar ASISTENTE_LOCAL y PROVEEDOR (D-IAM-06) | Sí | Desde el 2027-01-01; la migración de OR-B4-080 convierte las filas |
| Retirar autorización heredada (D-IAM-07) | No | OR-B4-080: las tablas quedan sin usar; borrarlas necesita otra decisión |
| Login por `User` (D-IAM-02) | Sí, por fases | Grande; requiere su propio SSD técnico |

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-IAM-01 | Fuerza bruta en el login del personal | D-IAM-01 |
| R-IAM-02 | Cuatro registros de identidad con reglas distintas | D-IAM-02, D-IAM-03 |
| R-IAM-03 | La consola edita plantillas de rol que no deciden permisos en `enforce` | D-IAM-07 |
| R-IAM-04 | `BusinessContextService` documenta «una sola membresía activa en V1» mientras existe `switch-business` | Verificar el comportamiento con dos membresías activas (A verificar) |
| R-IAM-05 | Sin eventos de acceso no se detectan ataques | D-IAM-05 |

### 37.2 Decisiones

Heredadas: OR-B4-006, 008, 024..027, 033, 060; AUTH-04; D-RED-03; D-IAM2-01..06 (IAM-002 §13, sin cambios).

**2026-12-28 — Una app, una sesión (SSD-IAM-003):** D-IAM3-01..04 aprobadas por el Owner. Cada app tiene su propio sitio, ingreso y sesión: Wapsell Negocios en `negocios.wapsell.com` (solo cuentas de trabajo) y Wapsell en `app.wapsell.com` (solo compradores). Reemplaza la parte de «Login por rol» (2026-11-26) que abría las dos cosas con una sola clave (IAM-V05) y el ingreso único de ADR-IDN-008. SSD-IAM-002 sigue vigente: una persona = un `User`.

Nuevas, **APROBADAS** por el Owner el 2026-12-21 con la opción sugerida («Apruebo las sugeridas», 2026-12-21 23:12 UTC). La columna de la sugerida queda como registro de lo que se propuso:

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-IAM-01 | ¿Límite de intentos en el login del personal? | `RateLimit` por cuenta y por IP (por ejemplo 8 intentos cada 5 minutos, como la cuenta por tienda) en `login` y en `mfa/verificar` | Bloquear la cuenta después de N fallos hasta que la desbloquee un Owner | Como hoy | **A** (B permite bloquear a otro a propósito) |
| D-IAM-02 | ¿Cómo convergen `Usuario` y `User`? | Por fases: el login del personal pasa a `User`; `Usuario` queda como ficha laboral del negocio (ORG) | Mantener los dos indefinidamente | Unificar todo en una sola migración | **A**, con SSD técnico propio |
| D-IAM-03 | ¿Seguimos con la cuenta de cliente por tienda? | Medir su uso; si es bajo, retirarla y dejar solo la cuenta universal del comprador | Mantener las dos | Retirarla ya | **A** |
| D-IAM-04 | ¿Cuándo va el PR 4 de IAM-002 (CHECK de `userId`)? | Volver a medir en producción (solo lectura) y aplicarlo si no quedan activos sin unir | Aplicarlo ya aceptando el remanente como excepción | Posponerlo hasta que la Red abra al público | **A** |
| D-IAM-05 | ¿Cómo llegan los accesos a PI? | Eventos por el outbox de D2, sin emails; los denegados agregados | Solo auditoría | Nada hasta D2 | **A** |
| D-IAM-06 | ¿Qué hacemos con ASISTENTE_LOCAL y PROVEEDOR en el enumerado? | Después del 2026-12-31, convertir las filas y quitarlos en una migración | Mantenerlos | Quitar solo ASISTENTE_LOCAL | **A** |
| D-IAM-07 | ¿Qué hacemos con la autorización heredada (`UsuarioPermiso`, plantillas y concesiones)? | Retirarla cuando el log de comparación dé 0 diferencias durante 30 días; la consola de roles se rediseña sobre la matriz | Hacer que las plantillas decidan en `enforce` | Dejar todo como está | **A** |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Test |
|---|---|---|---|---|---|
| BR-IAM-001 | v0.1 inv. 1 | P-IAM-11 | Todos | — | s-v1-06, integración por módulo |
| BR-IAM-006 | AUTH-04 | P-IAM-11 | Todos | IAM-V07 | `canonical-permissions.spec` |
| BR-IAM-007 | — | P-IAM-02, 08 | — | IAM-V01 | `jwt.strategy.spec` |
| BR-IAM-009, 010 | — | P-IAM-02, 05 | `/auth/mfa/*` | IAM-V02 | `mfa` specs |
| BR-IAM-012 | — | P-IAM-06 | `/invitaciones/*` | IAM-V04 | `invitations.cancel-resend.spec` |
| BR-IAM-013..016 | OR-B4-027, 060 | P-IAM-07 | `/memberships/*` | Equipo (ORG) | `team-management.service.spec` |
| BR-IAM-017..021 | IAM-002 | P-IAM-08, 09 | `/auth/comprador/*` | IAM-V05, V08 | Integración IAM-002 |

## 39. Diagramas de secuencia

### 39.1 Login con MFA

```mermaid
sequenceDiagram
  actor U as Personal
  participant W as Login
  participant A as AuthService
  participant P as MfaPolicyService
  participant M as MfaService
  U->>W: email y contraseña
  W->>A: POST /auth/login
  A->>A: bcrypt
  alt inválidas
    A-->>W: 401 Credenciales inválidas
  else válidas
    A->>P: requiresMfa(usuarioId)
    alt no requiere
      A-->>W: JWT 8 h
    else requiere
      A->>M: isActive y deviceIsRemembered
      alt recordado
        A-->>W: JWT
      else
        A-->>W: desafío mfa con ticket 10 min
        W->>M: POST /auth/mfa/verificar
        M-->>W: JWT o error y bloqueo a los 5
      end
    end
  end
```

### 39.2 Dar de baja con traspaso

```mermaid
sequenceDiagram
  actor O as Owner
  participant E as Equipo (ORG)
  participant T as TeamManagementService
  participant DB as PostgreSQL
  participant R as MembershipRevocationService
  O->>E: Dar de baja a Ana, traspasar a Juan
  E->>T: POST /memberships/:id/baja
  T->>DB: valida reglas del Owner y que Juan tenga acceso
  T->>DB: traspasa pendientes, INACTIVE con bajaAt, auditoría
  T->>R: MembershipStatusChanged
  R-->>E: el chat de Ana se desconecta
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Proceso | Carriles | Tipo |
|---|---|---|---|
| [`SSD-IAM-001-bpmn/IAM-login-personal.bpmn`](SSD-IAM-001-bpmn/IAM-login-personal.bpmn) | P-IAM-02, 03 y 05 | Personal, Sistema | Conceptual |
| [`SSD-IAM-001-bpmn/IAM-equipo.bpmn`](SSD-IAM-001-bpmn/IAM-equipo.bpmn) | P-IAM-06 y 07: invitar, activar, rol, suspender, baja | OWNER o ADMIN, Sistema, Invitado | Conceptual |

El proceso de unión del comprador conserva su diagrama en SSD-IAM-002 §4.
