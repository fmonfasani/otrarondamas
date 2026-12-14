# Auditoría de aislamiento multi-tenant y autorización — AS-IS

**Estado:** DRAFT — auditoría estática de código y migraciones  
**Repositorio:** `fmonfasani/otrarondamas`  
**Rama inspeccionada:** `main`  
**Commit inspeccionado:** `63dc78b56059f6d7dd885cf65a13c6447ebb12f7`  
**Fecha:** 2026-12-14

> Esta auditoría inspecciona código, schema, migraciones y tests. No se conectó a PostgreSQL ni se ejecutaron suites. Por tanto, las conclusiones son sobre mecanismos declarados y cobertura escrita, no una certificación de seguridad del entorno desplegado.

## 1. Dictamen ejecutivo

**La arquitectura implementa defensa en profundidad multi-tenant en tres capas declaradas:**
1. Resolución explícita del BusinessContext a partir de identidad y Membership.
2. Prisma Client Extension que agrega el filtro de tenant y fuerza el tenant en escrituras.
3. PostgreSQL Row-Level Security (RLS), fijando `app.business_id` dentro de cada operación/transacción.

Además, las relaciones entre entidades de negocio usan claves compuestas que incluyen el Business, y hay pruebas de integración diseñadas para evitar lecturas, escrituras y relaciones cruzadas.

**No corresponde declarar el aislamiento certificado ni cerrado.** Hay dos puntos de autorización que requieren revisión específica:
- `PermissionsGuard` decide el rol canónico usando `Usuario.rol` (legacy), no lee directamente `Membership.role`. El servicio de equipo sincroniza ambos en ciertos cambios, pero la fuente de autoridad declarada en la arquitectura es Membership.
- `PermissionsGuard` verifica `Usuario.activo`, mientras que el estado de Membership se verifica en `BusinessContextService`. La protección efectiva ante una Membership suspendida depende de que el endpoint resuelva el BusinessContext antes de operar. Debe comprobarse endpoint por endpoint.

Estos puntos no prueban un bypass explotable, pero sí una divergencia entre el contrato de identidad/autorización y el lugar donde se toma la decisión.

## 2. Modelo de identidad y contexto

### 2.1 Resolución de BusinessContext

**VERIFIED BY CODE** — `apps/api/src/business-context/business-context.service.ts` (blob `5d504e454eb8da90fdb0b0a379149e3e72a379f8`).

Para personal autenticado:
1. Exige `auth.type === 'usuario'`.
2. Busca el User canónico mediante el vínculo explícito `Usuario.id → User.usuarioId`.
3. Obtiene Memberships del User y filtra `status === ACTIVE`.
4. Rechaza cero Memberships activas.
5. Rechaza más de una Membership activa porque el selector de Business está fuera de V1.
6. Comprueba que `businessId` corresponde a un registro Empresa existente.
7. Comprueba que el Usuario legacy pertenece a esa misma Empresa.
8. Construye el contexto con `businessId`, `userId`, `membershipId`, `role` y actorType.

El `empresaId` del JWT no es autoridad para elegir tenant en este flujo.

Para clientes, el contexto se deriva de `Cliente.empresaId`; para usuarios anónimos, del slug público del Business. Los anónimos reciben un contexto sin permisos internos.

### 2.2 Riesgo de sincronización de roles

**VERIFIED BY CODE**
- `BusinessContextService` devuelve `Membership.role`.
- `PermissionsGuard` consulta `Usuario` y pasa `currentUser.rol` al motor de autorización.
- `canonical-permissions.ts` declara la matriz Role → Permission y los roles canónicos.
- El servicio de administración de equipo sincroniza el rol cambiado hacia `Usuario.rol` y `UserEmpresa.role` cuando existe Usuario legacy.

**RISK / DECISION REQUIRED:** el guard global no consume el `BusinessContext` devuelto por Membership; utiliza el rol legacy del Usuario. La sincronización reduce divergencias, pero introduce una doble fuente materializada. Debe decidirse si la autorización debe:
- resolver Membership activa y autorizar con `Membership.role` como fuente de verdad; o
- formalizar una política de sincronización estricta y demostrar que todos los cambios de estado/rol son atómicos y que ningún endpoint puede operar sin contexto activo.

No cambiar este comportamiento dentro de esta auditoría documental.

## 3. Aislamiento a nivel Prisma

### 3.1 Registro de modelos

**VERIFIED BY CODE** — `apps/api/src/prisma/company-scope.extension.ts` (blob `1e7b96aac356638b0197872b54dbb3a723021b6e`).

El schema contiene 140 modelos Prisma:
- 100 modelos poseen un campo tenant `empresaId` o `businessId`.
- El registro de aislamiento clasifica 26 modelos bajo `MODELS_WITH_COMPANY_ID` y 72 bajo `MODELS_WITH_BUSINESS_ID`.
- Los modelos restantes son globales o de plataforma; `RoleTemplate` y `DevTicket` se declaran excepciones globales en el registro.

Cruce estático de los 100 modelos con tenant del schema contra los registros de la extensión: **no se encontraron modelos con campo tenant omitidos del registro**.

### 3.2 Operaciones cubiertas

La extensión:
- Inyecta el tenant del contexto en `create` y `createMany`.
- Agrega el tenant al `where` de lecturas, actualizaciones, eliminaciones, conteos, agregaciones y operaciones relacionadas.
- Para `findUnique` y `findUniqueOrThrow`, agrega el tenant al selector antes de ejecutar la consulta.
- Fuerza el tenant autenticado en el payload de `update` y `updateMany`, evitando que el cliente cambie el propietario.
- Rechaza operaciones no contempladas con error explícito.

Las operaciones sin `where` o sin semántica de tenant definida no deben habilitarse implícitamente: requieren tratamiento y tests específicos.

### 3.3 Factory de clientes

**VERIFIED BY CODE**
- `CompanyScopedPrismaService.forCompany(companyId)` es la vía documentada para operar dentro de un Business.
- `TenantPrismaService` se conecta como `wapsell_app`.
- `PrismaService` usa `wapsell_system`, con capacidad de cruzar negocios, para login, recuperación, plataforma, webhooks y jobs.
- `system-client-allowlist.json` lista los archivos autorizados a importar el cliente de sistema.
- `system-client-allowlist.spec.ts` compara imports reales contra la lista y falla ante usos no registrados o entradas obsoletas.

**Riesgo residual:** una allowlist estática controla qué archivos pueden importar el cliente de sistema; no demuestra por sí sola que cada consulta de esos archivos tenga finalidad legítima o controles de autorización correctos. Requiere revisión semántica de los usos y sus rutas de entrada.

## 4. Aislamiento a nivel PostgreSQL (RLS)

**VERIFIED BY CODE** — `apps/api/src/prisma/business-context.ts` (blob `b7b6e5d...` por verificar en el repositorio) y migraciones SQL.

El cliente tenant:
- Fija `app.business_id` mediante `set_config(..., true)`, con alcance transaccional.
- En operaciones individuales usa una transacción corta que fija el Business antes de ejecutar la query.
- En transacciones interactivas fija el Business una sola vez al comienzo.
- Rechaza transacciones batch desde el cliente scoped para no romper el contexto transaccional.

La migración `20261125010000_rls_por_negocio` (blob `0d2adab342b6cdac243e7e9884d717b3339fc231`) habilita RLS y crea políticas `negocio` para tablas de negocio. Las políticas comparan la columna tenant con `current_setting('app.business_id', true)` y aplican tanto a lectura (`USING`) como a escritura (`WITH CHECK`). Sin Business fijado, la condición no permite acceder a filas.

Migraciones posteriores agregan políticas para tablas incorporadas después:
- `ConversationReadState`, `PushSubscription`, `MessageStar`.
- `ConversationPreference`, `CustomerLabel`, `CustomerLabelAssignment`.
- `PosicionRepartidor`, `PagoRepartidor`.
- `RolNegocio`, `RolNegocioPermiso`.
- `ScheduledMessage`, `Poll`, `PollOption`, `PollVote`.
- `ValoracionPedido`, `ImportacionCatalogo`, `PedidoWapsell`, `PropuestaCatalogoBase`.
- `CheckoutPedido` y `ReembolsoPedido`.

Excepciones declaradas:
- `wapsell_owner` es owner de tablas y no tiene FORCE RLS, para operaciones de migración.
- `wapsell_system` tiene BYPASSRLS para operaciones de sistema autorizadas.
- `RoleTemplate` permite lectura global de plantillas y escritura acotada al tenant.
- `CatalogoBase` y `CatalogoBaseItem` son datos globales: las empresas solo pueden leer registros publicados; la administración se realiza por la ruta de plataforma.
- `DevTicket` es plataforma; su política deniega acceso al cliente de negocio.

**Límite:** el SQL del repositorio muestra la intención de las políticas. La aplicación real de RLS depende de que los roles, grants, ownership, configuración de conexión y migraciones desplegadas coincidan con esos archivos. No se verificó PostgreSQL en runtime.

## 5. Integridad referencial entre tenants

**VERIFIED BY CODE** — `schema.prisma`, migraciones de claves compuestas y tests B3.

Los modelos de negocio usan relaciones compuestas que incluyen tenant y el ID de la entidad referenciada. El objetivo es impedir que un registro de Business A apunte a un producto, regla, pedido o proveedor de Business B aunque el caller conozca el ID.

La suite `b3-tenant-isolation.integration-spec.ts` incluye escenarios para:
- lectura y actualización desde otro Business;
- override de `empresaId` enviado por el cliente;
- relaciones anidadas con productos de otro Business;
- `connect` y `connectOrCreate`;
- creación directa de líneas;
- `createMany`;
- actualizaciones anidadas;
- rollback de operaciones mixtas con una línea cross-tenant;
- transacciones interactivas;
- operaciones de persistencia no soportadas.

También hay pruebas de integración específicas de BusinessContext para compras, pedidos, ventas y clientes.

**PRESENT IN TESTS ≠ PASS:** los nombres y casos existen en el repositorio; no se ejecutaron en esta auditoría.

## 6. Autorización funcional

### 6.1 Guard global y orden

**VERIFIED BY CODE** — `apps/api/src/app.module.ts`.

Orden registrado:
1. `JwtAuthGuard`
2. `PermissionsGuard`
3. `StaffIdentityGuard`

El guard de identidad rechaza tokens de cliente en endpoints internos salvo rutas marcadas como públicas o explícitamente habilitadas para clientes.

### 6.2 Motor canónico

**VERIFIED BY CODE** — `apps/api/src/authorization/authorization-engine.ts` y `canonical-permissions.ts`.

- El modo por defecto es `enforce`.
- En `enforce`, el motor canónico toma la decisión y el resultado legacy se compara para registrar divergencias.
- En `shadow`, la autorización legacy decide y el motor solo registra diferencias.
- Los códigos desconocidos y roles desconocidos fallan cerrados.
- La matriz define OWNER, ADMIN, VENDEDOR, GESTOR_DE_STOCK y REPARTIDOR.
- Hay permisos separados por dominio para ventas, pedidos, inventario, caja, pagos, compras, mensajería, reportes y entregas.

**Punto de atención:** `PermissionsGuard` consulta `Usuario.rol` y `Usuario.activo`; no consulta `Membership.status` ni `Membership.role` en el mismo guard. El BusinessContext sí exige Membership ACTIVE, pero debe verificarse que todos los endpoints internos sensibles resuelvan ese contexto o tengan una protección equivalente.

## 7. Riesgos priorizados

| ID | Severidad preliminar | Hallazgo | Qué falta verificar |
|---|---|---|---|
| TEN-001 | Alta | El guard autoriza con `Usuario.rol`, no directamente con `Membership.role` | Endpoint-by-endpoint: contexto activo, sincronización, revocación y race conditions |
| TEN-002 | Alta | `Usuario.activo` y `Membership.status` son estados separados | Probar que Membership suspendida/inactiva no puede operar en ningún endpoint staff |
| TEN-003 | Media | `wapsell_system` BYPASSRLS y allowlist de archivos | Revisión semántica de cada import y endpoint/job que lo invoca |
| TEN-004 | Media | El registro de operaciones Prisma rechaza las no soportadas | Inventario de usos de raw SQL, batch, upsert y operaciones fuera del extension path |
| TEN-005 | Media | RLS no FORCE para owner y system bypass | Verificar roles efectivos, grants, ownership y conexión desplegada |
| TEN-006 | Media | Transición `empresaId` → `businessId` en fases | Verificar tabla de migraciones real y correspondencia con versión de aplicación |
| TEN-007 | Media | Varias entidades nuevas tienen políticas RLS creadas en migraciones posteriores | Comprobar que ninguna migración pendiente deje tablas creadas sin política |
| TEN-008 | Media | Tests B3 cubren relaciones complejas pero no se ejecutaron aquí | Ejecutar contra PostgreSQL limpio y el entorno de staging autorizado |

Severidad preliminar significa prioridad de revisión, no una vulnerabilidad confirmada.

## 8. Pruebas que deben ejecutarse para cerrar la auditoría

1. Suite `tenant-isolation.integration-spec.ts`.
2. Suite `b3-tenant-isolation.integration-spec.ts`.
3. Suites `s-v1-02-business-context`, `s-v1-03-clientes`, `s-v1-04-catalog`, `s-v1-05-inventory`, `s-v1-05-purchases`, `s-v1-06-orders`, `s-v1-07-sales`.
4. Tests `permissions.guard.spec.ts`, `staff-identity.guard.spec.ts`, `system-client-allowlist.spec.ts`.
5. Test de regresión dedicado: Membership suspendida con Usuario todavía activo intentando acceder a cada clase de endpoint interno.
6. Test de regresión dedicado: cambio concurrente de rol/estado y request en vuelo.
7. Validación SQL de RLS en PostgreSQL: `current_user`, `rolsuper`, `rolbypassrls`, ownership, grants, `relrowsecurity`, políticas y `app.business_id` en pooled connections.
8. Verificar que todas las migraciones hasta el commit desplegado figuren aplicadas en `_prisma_migrations`.

No ejecutar migraciones ni pruebas destructivas en producción como parte de esta auditoría.

## 9. Decisiones requeridas antes de declarar el aislamiento cerrado

- **AUTH-TENANT-01:** confirmar que `Membership.role` y `Membership.status` son la autoridad final para autorización de personal, y definir cómo el guard global obtiene el contexto sin depender del rol legacy.
- **AUTH-TENANT-02:** definir si la suspensión de Membership debe invalidar sesiones/tokens inmediatamente y qué respuesta HTTP corresponde.
- **DB-TENANT-01:** confirmar el estado real de despliegue de RLS, roles y grants en staging y producción.
- **DB-TENANT-02:** establecer un control automatizado que compare modelos tenant del Prisma schema, registro de Prisma Extension y políticas RLS/migraciones.
- **DB-TENANT-03:** mantener un inventario explícito de operaciones Prisma/SQL que pueden cruzar tenants y su autorización.

## 10. Fuentes inspeccionadas

- `apps/api/src/business-context/business-context.service.ts`
- `apps/api/src/prisma/company-scope.extension.ts`
- `apps/api/src/prisma/company-scoped-prisma.service.ts`
- `apps/api/src/prisma/business-context.ts`
- `apps/api/src/prisma/tenant-prisma.service.ts`
- `apps/api/src/prisma/prisma.service.ts`
- `apps/api/src/prisma/system-client-allowlist.json`
- `apps/api/src/prisma/system-client-allowlist.spec.ts`
- `apps/api/src/auth/guards/permissions.guard.ts`
- `apps/api/src/auth/guards/staff-identity.guard.ts`
- `apps/api/src/authorization/authorization-engine.ts`
- `apps/api/src/authorization/canonical-permissions.ts`
- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/20261125010000_rls_por_negocio/migration.sql`
- Migraciones posteriores de mensajería, repartidores, roles, checkout, reembolsos, pedidos Wapsell, catálogo base, importación y valoraciones.
- `apps/api/test/integration/tenant-isolation.integration-spec.ts`
- `apps/api/test/integration/b3-tenant-isolation.integration-spec.ts`
- `apps/api/test/integration/s-v1-02-business-context.integration-spec.ts`
- `apps/api/test/integration/s-v1-05-purchases-business-context.integration-spec.ts`
- `apps/api/test/integration/s-v1-06-orders-business-context.integration-spec.ts`
- `apps/api/test/integration/s-v1-07-sales-business-context.integration-spec.ts`

