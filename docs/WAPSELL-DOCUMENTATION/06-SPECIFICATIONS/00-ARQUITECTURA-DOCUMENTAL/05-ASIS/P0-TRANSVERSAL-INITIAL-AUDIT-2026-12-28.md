# Auditoría semántica inicial — dominios transversales P0

**Estado:** DRAFT — revisión inicial con evidencia del repositorio; no certifica las SPEC completas.  
**Fecha:** 2026-12-28  
**Baseline:** `main` @ `529a2ce60d91d9622a9ee9496e23a26297d6bd79`  
**Alcance:** SPEC-IAM-001, SPEC-TEN-001, SPEC-ORG-001 y adenda SSD-IAM-003.  
**Método:** lectura de SPEC y contraste selectivo contra código, schema Prisma y rutas del baseline.

## 1. Resultado ejecutivo

Las tres SPEC principales tienen 40 secciones, pero sus metadatos AS-IS apuntan a commits del 19/12/2026. El baseline actual inspeccionado es del 28/12/2026; por lo tanto, los documentos necesitan una reconciliación de evidencia antes de considerarse vigentes.

| SPEC | Estructura | Estado semántico inicial | Hallazgos prioritarios |
|---|---|---|---|
| IAM-001 | 40/40 secciones | PARTIAL | Baseline antiguo; coexistencia de User/Usuario/Comprador/Cliente; contradicción IAM-002/IAM-003; doble representación de membresías |
| TEN-001 | 40/40 secciones | PARTIAL | Baseline antiguo; suspensión por moderación no diferenciada de ciclo de vida; contexto V1 y switch legacy no unificados |
| ORG-001 | 40/40 secciones | PARTIAL | Baseline antiguo; aprobación no atómica; cadencia de worker y ventana de reintento deben distinguirse |
| IAM-003 | Adenda de 7 secciones | PARTIAL / DECISIONS APPROVED | Separación por app aprobada; el host Android de Negocios sigue usando el host compartido por defecto |

**Conclusión:** no se deben reescribir estas SPEC a ciegas. Primero hay que reconciliar las decisiones y ownership entre IAM/TEN/ORG y distinguir el estado actual de las decisiones aprobadas aún no desplegadas.

## 2. IAM — Identidad y acceso

### 2.1 Hallazgos

| ID | Hallazgo | Evidencia | Clasificación | Acción documental |
|---|---|---|---|---|
| IAM-AUD-001 | El AS-IS de IAM-001 declara baseline `b4c55d9` del 19/12, no el main actual. | SPEC-IAM-001 §1; main `529a2ce` | FAIL (metadatos obsoletos) | Actualizar baseline y repetir las afirmaciones de AS-IS afectadas. |
| IAM-AUD-002 | IAM-001 dice que absorbe IAM-002 y que el archivo IAM-002 no se modifica; IAM-003 declara que IAM-002 se mantiene y existe PR #728 con una revisión v0.2 separada. | SPEC-IAM-001 §1; SSD-IAM-003 §1; PR #728 | FAIL (gobierno documental contradictorio) | Definir si IAM-002 queda como adenda autónoma, se integra en IAM-001 o ambas cosas con jerarquía explícita. No borrar ni cerrar PR #728 por inferencia. |
| IAM-AUD-003 | IAM-003 aprobó separación de apps, pero la configuración Android conserva `app.wapsell.com` como host por defecto y `WAPSELL_NEGOCIOS_SITE` cae al mismo host si no se configura. | `apps/android/app/build.gradle:5-10,44-50`; SSD-IAM-003 §3–4 | PARTIAL (decisión aprobada, activación condicionada) | En IAM-001 documentar sesiones/hosts por app como TO-BE aprobado, no como comportamiento productivo ya separado. |
| IAM-AUD-004 | La identidad canónica `User` coexiste con `Usuario` legado, `Comprador` y `Cliente` por negocio; `Comprador.userId` sigue nullable y unique. | `schema.prisma:1888` (User), `:2809-2836` (Comprador), `:936` (Legajo); `auth/person.ts:17-29,45-59,63-96` | VERIFIED BY CODE | Mantener el mapa de identidades con cardinalidades y estados reales; no describir la convergencia como completa. |
| IAM-AUD-005 | El código crea/reutiliza User de solo persona y lo reclama para staff, mientras que la unión comprador↔cuenta laboral exige prueba y maneja concurrencia. | `auth/person.ts:17-59` y `:63-96` | VERIFIED BY CODE | Reconciliar BR y procesos con el helper vigente; conservar los escenarios de carrera y conflicto unique. |
| IAM-AUD-006 | Membership es lectura read-only desde `MembershipService`; el contexto autenticado resuelve User por el link desde Usuario y falla cerrado si no hay Membership activa o hay más de una. | `membership/membership.service.ts:4-46`; `business-context/business-context.service.ts:38-62` | VERIFIED BY CODE | Documentar límite V1 y el fallo por múltiples memberships; no afirmar selector funcional basado solo en este servicio. |
| IAM-AUD-007 | El flujo legacy `switchBusiness` sigue consultando `Usuario.UserEmpresa` y actualiza `Usuario.businessId`, mientras el contexto nuevo usa `Membership`. | `auth/auth.service.ts:81-107`; `schema.prisma` modelos Membership y UserEmpresa | VERIFIED BY CODE / CONFLICT | Registrar doble camino transitorio y decidir su convergencia; no equiparar UserEmpresa con Membership. |

### 2.2 Observaciones de consistencia

- La frase de IAM-001 «una persona = un User» está respaldada por el helper de identidad y el modelo actual, pero no significa que las cuentas legacy `Usuario` y `Cliente` ya hayan sido eliminadas.
- El modelo `Comprador.userId` sigue siendo nullable en Prisma. Cualquier CHECK que exija User para compradores activos debe permanecer PROPUESTO hasta que exista evidencia de migración/constraint.
- IAM-003 tiene decisiones aprobadas; aprobación no equivale a activación en DNS, hosting, Android ni sesiones productivas.
- IAM-001 contiene la vista «Entrar: comprar o trabajar». Debe revisarse frente a la separación por app aprobada; no debe inducir a creer que hay una única sesión compartida como TO-BE.

## 3. TEN — Business & Tenancy

### 3.1 Hallazgos

| ID | Hallazgo | Evidencia | Clasificación | Acción documental |
|---|---|---|---|---|
| TEN-AUD-001 | El AS-IS de TEN-001 declara baseline `26c3d9f` del 19/12. | SPEC-TEN-001 §1; main `529a2ce` | FAIL (metadatos obsoletos) | Revalidar campos, estado, contexto, alta y configuración contra main actual. |
| TEN-AUD-002 | `Empresa` no tiene un enum/campo general de ciclo de vida en el fragmento del modelo, pero sí contiene `suspendidaAt` y `suspensionMotivo` por OR-B4-065. Esta suspensión detiene tienda/productos/nuevos pedidos, no equivale automáticamente a cierre/suspensión contractual. | `schema.prisma:701-738` | PARTIAL (modelo más rico que la descripción) | Distinguir suspensión de moderación, estado operativo y futuro ciclo de vida de negocio. |
| TEN-AUD-003 | El contexto V1 usa Membership y exige exactamente una activa; sin Membership activa deniega y con más de una responde conflicto. | `business-context/business-context.service.ts:38-62` | VERIFIED BY CODE | Documentar el comportamiento de fail-closed y su límite V1. |
| TEN-AUD-004 | Coexiste un cambio de negocio legacy basado en UserEmpresa y Usuario.businessId. | `auth/auth.service.ts:81-107`; `schema.prisma` modelo UserEmpresa | VERIFIED BY CODE / CONFLICT | Aclarar que el selector legacy no prueba que el BusinessContext V1 soporte múltiples Memberships. |
| TEN-AUD-005 | El módulo de contexto declara explícitamente que es un adaptador consumido por nuevas superficies; el ERP legacy conserva AuthenticatedUser/empresaId. | `business-context/business-context.module.ts:1-10` | VERIFIED BY CODE | No afirmar que cada request de toda la API ya usa BusinessContext. |
| TEN-AUD-006 | `Empresa.configuracion` es JSON y el servicio de Negocio lee/escribe claves de negocio, tienda y precios; parte de la actualización se audita transaccionalmente. | `schema.prisma:701-738`; `negocio/negocio.service.ts:46-62,118-173` | VERIFIED BY CODE | Documentar ownership por clave y riesgo de escritura compartida; no proponer migración sin aprobación. |

### 3.2 Decisiones que no deben confundirse

- `suspendidaAt` / `suspensionMotivo` pertenecen a OR-B4-065; no prueban que se haya implementado el ciclo PENDING → ACTIVE → SUSPENDED → CLOSED de la propuesta TEN.
- La única Membership activa por usuario es una limitación explícita del BusinessContext V1; no debe borrarse por el hecho de que haya endpoints legacy de cambio de empresa.
- El ownership de configuración JSON compartida necesita resolución documental: cada dominio debe ser dueño de sus datos y cambios, aunque hoy varias capacidades convivan dentro de `Empresa.configuracion`.

## 4. ORG — Organization

### 4.1 Hallazgos

| ID | Hallazgo | Evidencia | Clasificación | Acción documental |
|---|---|---|---|---|
| ORG-AUD-001 | El AS-IS de ORG-001 declara baseline `26c3d9f` del 19/12. | SPEC-ORG-001 §1; main `529a2ce` | FAIL (metadatos obsoletos) | Revalidar el dominio con código actual y actualizar baseline. |
| ORG-AUD-002 | `Legajo` guarda campos del colaborador y tiene relación opcional a Usuario o Cliente; el estado de legajo del personal está en Usuario y el de cliente mayorista en Cliente. | `schema.prisma:1921-1960` (Usuario), `:936-960` (Legajo), `:261-272` (Cliente); `dossier/dossier.service.ts:105-161` | VERIFIED BY CODE | Documentar ownership dividido entre expediente ORG y estado de habilitación en IAM/Cliente. |
| ORG-AUD-003 | El flujo de aprobación actualiza Usuario.estadoLegajo, luego actualiza Legajo.rechazoMotivo/rechazadoAt y después escribe auditoría; son operaciones separadas, no una única transacción. | `dossier/dossier.controller.ts:142-183` | VERIFIED BY CODE / RISK | Mantener el riesgo de atomicidad como hallazgo; no afirmar consistencia atómica. |
| ORG-AUD-004 | El worker de verificación de identidad corre cada 5 minutos por defecto; la política de reintento de un caso pendiente es de 15 minutos. | `dossier/dossier.service.ts:20-22,77-91` | VERIFIED BY CODE | Distinguir frecuencia del scheduler de la ventana de reintento. |
| ORG-AUD-005 | Las vistas de Equipo y Mi legajo tienen rutas frontend dedicadas. | `routes/_business.panel.equipo.tsx:53-87,297`; `routes/_business.panel.mi-legajo.tsx:46-83,169` | VERIFIED BY CODE | Mantener el catálogo de dos vistas principales y detallar subestados/acciones. |
| ORG-AUD-006 | La búsqueda exacta de `@UseGuards(ApprovedDossierGuard)` devuelve 23 archivos de controladores en el baseline actual. | GitHub code search exact decorator, `repo:fmonfasani/otrarondamas`; 23 rutas `apps/api/src/**/**.controller.ts` | VERIFIED STATICALLY; runtime coverage NOT VERIFIED | Corregir el conteo documental a 23 archivos; comprobar cobertura por handler y bypasses antes de certificar protección completa. |

### 4.2 Riesgos y límites

- La aprobación de legajo no es atómica hoy; cualquier solución transaccional queda TO-BE y requiere cambio posterior autorizado.
- La verificación ARCA depende de disponibilidad externa y reintentos; la cadencia de scheduler no debe confundirse con la cadencia por expediente.
- El estado del legajo es consumido por múltiples controladores; se identificaron 23 archivos con el decorador exacto. La cobertura por handler, rutas alternativas y bypasses debe verificarse automáticamente antes de certificar la protección.

## 5. Panel Layout — evidencia acotada para P0

Se confirmaron las rutas principales `_business.panel.equipo.tsx` y `_business.panel.mi-legajo.tsx`, pero esta revisión no ejecutó navegador ni capturas a 1280/1024/390 px. Por lo tanto:
- la existencia de rutas no equivale a conformidad visual;
- la adopción de PageHeader, tabs, KPIs, filtros y estados debe auditarse con el checklist del skill;
- no se certifica accesibilidad ni responsive en esta revisión.

## 6. Backlog inmediato derivado

| Orden | Acción | Documento afectado | Dependencia |
|---:|---|---|---|
| 1 | Resolver jerarquía IAM-001 / IAM-002 / IAM-003 y cerrar PR #728 solo con CI y revisión correspondientes | IAM | Decisiones IAM aprobadas |
| 2 | Actualizar IAM-001 a baseline actual, estados de separación por app y coexistencia User/Usuario/Comprador/Cliente | IAM | Acción 1 |
| 3 | Actualizar TEN-001 para distinguir suspensión OR-B4-065, ciclo de vida propuesto, Membership y UserEmpresa | TEN | IAM/TEN ownership |
| 4 | Actualizar ORG-001 con baseline actual, ownership del estado de legajo y atomicidad de aprobación | ORG | IAM/ORG ownership |
| 5 | Ejecutar inventario automatizado de ApprovedDossierGuard y rutas Panel Layout | ORG | Validadores y navegador |
| 6 | Registrar decisiones de ownership/contratos compartidos sin alterar persistencia | IAM/TEN/ORG | Decision Register |

## 7. Validación y límites

- Se inspeccionaron las tres SPEC principales y la adenda IAM-003 desde `main`.
- Se contrastaron archivos de código y schema Prisma indicados en las tablas.
- No se ejecutaron tests, migraciones, SQL sobre producción, navegador, parser Mermaid ni validador BPMN.
- No se modificó código ni schema.
- Este informe no aprueba decisiones nuevas ni declara conformes las SPEC completas.

**Estado:** auditoría inicial P0 completada a nivel de hallazgos principales. La remediación de los documentos y la validación integral siguen pendientes.
