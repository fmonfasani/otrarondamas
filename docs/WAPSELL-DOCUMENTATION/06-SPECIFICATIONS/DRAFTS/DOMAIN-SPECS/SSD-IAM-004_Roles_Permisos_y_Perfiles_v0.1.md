# SSD-IAM-004 — Roles, permisos y perfiles

> Cada elemento lleva su clasificación: **EXISTENTE** (verificado en el repositorio), **PROPUESTO** (diseño TO-BE sin código), **PENDIENTE** (requiere decisión del Owner) o **DEPRECADO** (existe y se propone retirar). Nada marcado PROPUESTO está implementado. Este documento no autoriza código, migraciones, cambios de contratos ni despliegues.

## 1. Identificación, versión y estado

| Campo | Valor |
|---|---|
| Documento | SSD-IAM-004 |
| Versión | 0.1 |
| Estado | **DRAFT**. Describe lo que ya está en producción y propone cómo completarlo. Las 13 decisiones nuevas, D-IAM4-01..13, están **PENDIENTES** (§37.2) |
| Fecha | 2027-01-02 |
| Dominio | Identidad y acceso (IAM), subdominio Autorización: qué puede hacer cada persona del equipo de un negocio, quién se lo da y cómo se le quita |
| Se usa en | Panel del negocio (Colaboradores) y consola de plataforma (Roles de un negocio) |
| Patrón | Skill `ssd-modulo` (40 secciones). Vistas según la skill `panel-layout` v1.3 (checklist L1–L20, DL-01..13, N-01..20) |
| Decisiones heredadas, ya aprobadas | AUTH-01..10 y la matriz (OR-B4-024, 025, 027, 033, 041), OR-B4-054 decisión 1 (Repartidor), OR-B4-068 (motor único), OR-B4-080 (roles viejos), OR-B4-084 y D-PRO-01 (roles guardados), OR-B4-087 y D-PRO-02, 04, 05, 06 (perfiles), OR-B4-088 y D-PRO-03 (varios perfiles), D-SUC-04 y D-SUC-15 (sucursales), D-IAM-05 (eventos de acceso), D-COL-04, D-STL-08, D-INV-09, D-FIN-16 C. Este documento no las reabre |
| Convive con | [SPEC-IAM-001](SPEC-IAM-001_Identity_Access_v0.1.md) conserva sesiones, MFA, invitaciones, equipo y bajas. Este SSD toma roles, permisos y perfiles. [05-AUTHORIZATION-SPEC](../../SPECIALIZED/05-AUTHORIZATION-SPEC.md) v0.9 conserva la política aprobada; [05b](../../SPECIALIZED/05b-PERFILES-FUNCIONALES-PROPUESTA.md) conserva el origen de los perfiles |
| No confundir con | SSD-PRF-001: son los perfiles **públicos** de la Red (creadores, negocios). Acá «perfil» es un conjunto de permisos |
| AS-IS verificado | `origin/main` `d42289d1`, 2027-01-02, leyendo el código. No se corrieron pruebas ni se miraron datos de producción. El PR #932, abierto a esa fecha, lleva el catálogo de 56 a 60 permisos |
| BPMN | [`SSD-IAM-004-bpmn/`](SSD-IAM-004-bpmn/) |

Pedidos del Owner, en sus palabras:

- 2027-01-02 07:31 UTC: «quiero que me analices todo el repo y me digas como esta el estado de roles, permisos, perfiles, y si hay un sepct ssd module, dentor de los spect».
- 2027-01-02 07:40 UTC, a la pregunta de si se escribía este documento en un PR borrador y solo documentación: «Escribir el SSD».

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2027-01-02 | Primera versión: AS-IS verificado en `d42289d1`, catálogo de 56 permisos, 8 roles y 21 perfiles generado desde el código, 8 vistas, Process Intelligence, 2 BPMN y decisiones D-IAM4-01..13 |

## 2. Resumen ejecutivo

Cada persona del equipo tiene **un rol principal** y puede tener **perfiles sumados**. Cada rol o perfil es una lista de permisos. Cuando alguien toca un botón, la API se fija en la base si esa persona tiene el permiso que pide ese botón. Esto ya funciona y está en producción.

Una analogía: los permisos son llaves, los roles y perfiles son llaveros, y el motor es la cerradura. La cerradura no sabe cómo se llama el llavero: solo mira si la llave está.

Lo que existe hoy, verificado en el código:

| Pieza | Cuánto | Dónde |
|---|---|---|
| Permisos del negocio | 56, de ellos 17 de alta sensibilidad | `canonical-permissions.ts:12` |
| Permisos de plataforma | 6, que nunca entran en un rol de negocio | `canonical-permissions.ts:108` |
| Roles fijos | 5: Owner, Administrador, Vendedor, Gestor de stock, Repartidor | `canonical-permissions.ts:125` |
| Roles guardados por negocio al nacer | 8: los 5 fijos más Encargado de local, Cajero y Gerente de compras | `role-templates.ts:62` |
| Perfiles listos para usar | 21, en 5 familias, desde el plan Cadena | `role-library.ts:56` |
| Combinaciones riesgosas | 6 (SOD-01..06), se avisan y piden motivo | `risky-combinations.ts:14` |

Lo que el análisis encontró y conviene resolver:

1. **La consola de Wapsell dice que editar un rol todavía no tiene efecto, y ya lo tiene.** Desde OR-B4-084 el cambio se aplica al instante a quien tenga ese rol (H-03).
2. **Los perfiles de creadores no pueden usar Campañas ni Liquidaciones**, que se publicaron después que ellos (H-05).
3. **El Owner no puede ver en una pantalla qué puede hacer una persona** con su rol y sus perfiles sumados (PR-3).
4. **Los documentos quedaron atrás del código.** 05-AUTHORIZATION-SPEC lista 42 de los 56 permisos, y SPEC-IAM-001 todavía dice que la matriz es fija y que los roles guardados no deciden (H-12).

El plan (§36) son cinco etapas chicas. Solo la última cambia la estructura de la base; la segunda puede necesitar actualizar datos.

## 3. Contexto del negocio

Un comercio chico arranca con el dueño haciendo todo. Cuando suma gente, la pregunta no es técnica: «¿qué le dejo tocar?». El cajero cobra pero no cambia precios. El de depósito cuenta mercadería pero no ve la caja. La contadora mira todo y no toca nada.

Wapsell lo resolvió en capas, cada una aprobada por el Owner:

| Fecha | Qué se decidió | Fuente |
|---|---|---|
| 2026-11-10 | Una lista cerrada de permisos y una matriz fija por rol | OR-B4-024, 025 |
| 2026-12-03 | «El Owner asigna, Wapsell diseña»: cada negocio tiene sus roles guardados, y Wapsell los edita a pedido | OR-B4-060 |
| 2026-12-29 | Un solo motor: se retiran los permisos sueltos por persona | OR-B4-068 |
| 2027-01-01 | Los roles guardados empiezan a decidir para quien recibe uno | OR-B4-084 |
| 2027-01-02 | 21 perfiles listos, según el plan | OR-B4-087 |
| 2027-01-02 | Más de un perfil por persona, con fecha de fin opcional y aviso de riesgo | OR-B4-088 |

Cambió mucho en pocas semanas y ningún SSD lo juntaba. Ese es el motivo de este documento.

## 4. Problema y objetivos

### 4.1 Problemas

| ID | Problema | Evidencia |
|---|---|---|
| PR-1 | No hay un documento que diga qué puede hacer cada rol y perfil hoy | 05-AUTHORIZATION-SPEC lista 42 de 56 permisos; los perfiles están en una propuesta (05b) |
| PR-2 | Falta una regla escrita de qué se corta, y cuándo, al quitar un acceso | BR-IAM4-028; D-IAM4-09 |
| PR-3 | El Owner no puede ver en una pantalla qué puede hacer **una persona** con su rol y sus perfiles sumados | El panel muestra permisos por rol (`/panel/roles`), no por persona |
| PR-4 | Cuando se agrega un módulo, los perfiles no se enteran | H-05; los negocios que ya crearon la fila tampoco (H-06) |
| PR-5 | Los cinco roles de siempre y los guardados se deciden por caminos distintos | D-PRO-01: la matriz decide para los cinco hasta medir 14 días sin diferencias |

### 4.2 Objetivos

| ID | Objetivo | Cómo se mide |
|---|---|---|
| OB-1 | Una sola fuente legible de permisos, roles y perfiles | El Anexo A coincide con el código; una prueba lo controla (D-IAM4-13) |
| OB-2 | Quitar un acceso corta todos los canales en el acto | UAT-05 y UAT-06 |
| OB-3 | El Owner sabe qué puede hacer cada persona sin leer 56 permisos | Vista IAM4-V04 |
| OB-4 | Ningún módulo nuevo sale sin decir a qué roles y perfiles llega | BR-IAM4-027 y su prueba |
| OB-5 | Poder reconstruir quién tuvo qué acceso, desde cuándo y por qué | Registro de eventos de §28 |

## 5. Alcance funcional y exclusiones

**Incluye**

- Catálogo de permisos, niveles, áreas y sensibilidad.
- Roles fijos, roles guardados por negocio, roles a medida y perfiles listos.
- Dar, cambiar, sumar, quitar y dejar vencer roles y perfiles.
- Quién puede darlos y el aviso de combinaciones riesgosas.
- El motor que decide cada pedido y las reglas que dependen del nombre del rol.
- Diseño de roles desde la consola de Wapsell.

**No incluye**

| Tema | Dónde vive |
|---|---|
| Inicio de sesión, MFA, recuperación, invitación por mail | SPEC-IAM-001 |
| Legajo: documentos, aprobación y rechazo | SPEC-ORG-001. Acá solo de dónde se lee su estado al decidir (D-IAM4-10) |
| En qué sucursales trabaja cada persona | SSD-SUC-001. Acá solo el cruce con perfiles (D-IAM4-04) |
| Administradores de Wapsell | SPEC-PLT-001. Acá solo los 6 permisos de plataforma, como límite |
| Compradores y clientes | No tienen permisos de personal: usan el marcador `CUSTOMER_POLICY` |
| Que cada negocio diseñe sus propios roles | Excluido por decisión del Owner («Wapsell diseña») |
| Permisos sueltos por persona | Excluido por AUTH-04 |
| Permisos nuevos | Ninguno por ahora (D-PRO-05 A) |

## 6. Actores, roles y permisos

### 6.1 Actores

| Actor | Qué hace en este módulo |
|---|---|
| Owner | Da cualquier rol menos Owner; suma y quita perfiles; pone fecha de fin; acepta combinaciones riesgosas con motivo; habilita a un Administrador a asignar |
| Administrador habilitado | Da roles menores al suyo y perfiles que no superen lo que él tiene. Nunca Administrador ni Owner, ni un rol que gestione el equipo |
| Administrador sin habilitar | Ve el equipo y los roles; suspende, aprueba legajos. No da ni quita roles |
| Persona del equipo | Ve su rol y sus perfiles en el encabezado y en «Mi perfil» |
| Quien tiene `USERS_VIEW` sin gestionar (Encargado de local, Gerente de operaciones, Auditor interno, Administrador de reportes) | Ve el equipo y la pantalla Roles y permisos, sin acciones |
| Wapsell (administrador de plataforma) | Diseña y edita los roles de un negocio; responde sus pedidos |
| Sistema | Resuelve los permisos en cada pedido; deja de contar lo vencido |

### 6.2 Quién puede hacer qué sobre roles

| Acción | Owner | Admin habilitado | Admin | Otros | Regla |
|---|:-:|:-:|:-:|:-:|---|
| Ver equipo y roles (`USERS_VIEW`) | ● | ● | ● | según permiso | BR-IAM4-001 |
| Dar Vendedor, Gestor de stock o Repartidor | ● | ● | | | BR-IAM4-008, 009 |
| Dar Administrador | ● | | | | BR-IAM4-009 |
| Dar Owner | | | | | BR-IAM4-007 |
| Dar un rol guardado o un perfil | ● | si no supera lo suyo | | | BR-IAM4-010, 011 |
| Sumar y quitar perfiles | ● | si no supera lo suyo | | | BR-IAM4-014 a 018 |
| Poner fecha de fin a un perfil | ● | | | | BR-IAM4-019 |
| Aceptar una combinación riesgosa nueva | ● con motivo | | | | BR-IAM4-020 |
| Habilitar a un Administrador a asignar | ● | | | | BR-IAM4-012 |
| Suspender y reactivar | ● | ● | ● | | D-IAM4-08 |
| Diseñar o editar un rol | | | | Wapsell | BR-IAM4-022 |

### 6.3 Permisos propios del módulo

`USERS_VIEW` (ver) y `USERS_MANAGE` ★ (gestionar) en el negocio. `PLATFORM_BUSINESSES_VIEW` y `PLATFORM_BUSINESSES_MANAGE` en la consola. El catálogo completo y la matriz están en el **Anexo A**.

### 6.4 Roles y perfiles

Los 8 roles con los que nace un negocio (EXISTENTE, `role-templates.ts:62`):

| Rol | Código | Rol de base | Permisos | Cuáles | Combinación riesgosa propia |
|---|---|---|---|---|---|
| Owner | `OWNER` | OWNER | 56 | Todos | SOD-01, SOD-02, SOD-03, SOD-04, SOD-05, SOD-06 |
| Administrador | `ADMIN` | ADMIN | 51 | Todos menos `PAYMENTS_CONFIGURE`, `BRAND_MANAGE`, `AUDIT_VIEW_ALL`, `BRANCHES_MANAGE`, `BRANCH_ACCESS_MANAGE` | SOD-01, SOD-02, SOD-03, SOD-04, SOD-05, SOD-06 |
| Encargado de local | `ENCARGADO_LOCAL` | VENDEDOR | 35 | Los de Vendedor más `ORDER_CANCEL`, `SALES_CANCEL`, `RETURNS_RECEIVE`, `REFUNDS_MANAGE`, `INVENTORY_MOVE`, `CASH_WITHDRAW`, `CASH_ADJUST`, `SALES_ADJUST`, `REPORTS_VIEW`, `USERS_VIEW`, `MESSAGING_MANAGE`, `CAMPAIGNS_VIEW`, `CAMPAIGNS_APPROVE_DELIVERABLES`, `SETTLEMENTS_VIEW` | SOD-01 |
| Cajero | `CAJERO` | VENDEDOR | 11 | `CATALOG_VIEW`, `CUSTOMERS_VIEW`, `SALES_VIEW`, `SALES_CREATE`, `CASH_VIEW`, `CASH_OPEN`, `CASH_CLOSE`, `CASH_EXPENSE`, `PAYMENTS_VIEW`, `PAYMENTS_REGISTER`, `AUDIT_VIEW_OWN` | — |
| Vendedor / Atención | `VENDEDOR` | VENDEDOR | 21 | La matriz de su rol | — |
| Gerente de compras | `GERENTE_COMPRAS` | GESTOR_DE_STOCK | 7 | `CATALOG_VIEW`, `INVENTORY_VIEW`, `PURCHASES_VIEW`, `PURCHASES_MANAGE`, `REPORTS_VIEW`, `MESSAGING_USE`, `AUDIT_VIEW_OWN` | — |
| Gestor de stock / Depósito | `GESTOR_DE_STOCK` | GESTOR_DE_STOCK | 14 | La matriz de su rol | SOD-03 |
| Repartidor | `REPARTIDOR` | REPARTIDOR | 2 | La matriz de su rol | — |

Los 21 perfiles listos (EXISTENTE, `role-library.ts:56`). Todos incluyen `AUDIT_VIEW_OWN`. Sus permisos exactos están en el **Anexo B**:

| Familia | Perfil | Rol de base | Permisos | Para qué | Combinación riesgosa propia |
|---|---|---|---|---|---|
| Dirección | Gerente de operaciones | VENDEDOR | 39 | Lo del encargado de local y lo del gestor de stock juntos: ventas, caja, depósito y compras. | SOD-01, SOD-03 |
| Dirección | Auditor interno | VENDEDOR | 19 | Mira todo el negocio y lo que hizo cada persona. No puede cambiar nada. | — |
| Comercial | Gerente comercial | VENDEDOR | 10 | Decide precios, ofertas y descuentos, gestiona clientes y ve ventas y reportes. | — |
| Comercial | Gestor de precios | GESTOR_DE_STOCK | 4 | Cambia precios y arma ofertas. | — |
| Comercial | Gestor de catálogo | GESTOR_DE_STOCK | 3 | Corrige productos, fotos y categorías. No cambia precios ni da de alta productos nuevos. | — |
| Comercial | Gestor de marketing | VENDEDOR | 6 | Arma ofertas, trabaja con creadores y atiende chats. | — |
| Comercial | Responsable de creadores | VENDEDOR | 6 | Busca creadores, maneja sus códigos y ve cuánto vende cada uno. | — |
| Operaciones | Administrador de caja | VENDEDOR | 8 | Abre, cierra y corrige la caja, anota gastos, retira dinero y ve los cobros. No vende. | SOD-01 |
| Operaciones | Gestor de pedidos | VENDEDOR | 9 | Lleva los pedidos de punta a punta: confirma, prepara, envía, cancela y habla con el cliente. | — |
| Operaciones | Preparador de pedidos | GESTOR_DE_STOCK | 5 | Prepara y despacha los pedidos ya confirmados. No los confirma ni los cancela. | — |
| Operaciones | Responsable de cobranzas | VENDEDOR | 7 | Lleva la cuenta corriente: ve quién debe, carga deudas, acuerda cuotas y registra pagos. | SOD-06 |
| Operaciones | Encargado de devoluciones | VENDEDOR | 9 | Autoriza, recibe y revisa devoluciones, y devuelve el dinero. | — |
| Operaciones | Coordinador de entregas | VENDEDOR | 6 | Asigna repartidores, sigue los envíos y les paga sus entregas. | — |
| Operaciones | Responsable de inventario | GESTOR_DE_STOCK | 4 | Hace el conteo físico y corrige diferencias de stock. No compra ni cambia productos. | — |
| Comunicación | Agente de mensajería | VENDEDOR | 5 | Atiende los chats y mira clientes, productos y pedidos para responder. | — |
| Comunicación | Supervisor de mensajería | VENDEDOR | 6 | Atiende los chats, los reparte entre el equipo y ve todas las conversaciones. | — |
| Comunicación | Atención al cliente | VENDEDOR | 8 | Atiende los chats, corrige datos de clientes y mira ventas y devoluciones. | — |
| Análisis | Analista de negocio | VENDEDOR | 5 | Mira reportes, ventas, pedidos y productos. | — |
| Análisis | Analista de inventario | GESTOR_DE_STOCK | 5 | Mira stock, productos, compras y reportes. | — |
| Análisis | Administrador de reportes | VENDEDOR | 18 | Ve los reportes y los datos de cada área. No ve la auditoría de todo el equipo. | — |
| Análisis | Contador externo | VENDEDOR | 8 | Mira ventas, devoluciones, compras, cobros, caja, deudas y reportes. No puede cambiar nada. | — |

**Rol de base.** Un rol guardado o perfil decide por sus permisos, pero conserva el «comportamiento que no es un permiso» de uno de los cinco roles: qué datos pide el legajo, el tipo de cuenta en `UserEmpresa` y el orden en la lista de repartidores.

### 6.5 Permisos que ningún rol menor tiene

Siete permisos solo los tienen el Owner o el Administrador. Cuatro son deliberados y exclusivos del Owner: `BRAND_MANAGE`, `PAYMENTS_CONFIGURE`, `BRANCHES_MANAGE` y `BRANCH_ACCESS_MANAGE`. Los otros tres son `USERS_MANAGE` (solo el Owner da un rol que gestiona el equipo), `CAMPAIGNS_MANAGE` y `SETTLEMENTS_MANAGE` (D-COL-04, D-STL-08). `AUDIT_VIEW_ALL` lo tienen el Owner y el Auditor interno.

## 7. Contexto del dominio y DDD

Autorización es un subdominio **de soporte** de Identidad y acceso. No tiene reglas comerciales propias: responde una sola pregunta, «¿esta persona puede hacer esto en este negocio?», y todos los módulos la usan.

| Concepto DDD | En este módulo |
|---|---|
| Lenguaje ubicuo | Permiso, rol principal, rol guardado, perfil, perfil sumado, rol de base, vigente, combinación riesgosa (§10) |
| Agregados | `RolNegocio` con sus permisos; `Membership` con sus perfiles (§18) |
| Objetos de valor | Permiso, Área, Nivel, Combinación riesgosa: viven en código y no en la base |
| Servicio de dominio | El motor `evaluate`, una función pura sin base de datos (`authorization-engine.ts:64`) |
| Políticas | Quién da qué (`role-grants.ts`), combinaciones (`risky-combinations.ts`), oferta por plan (`planOffers`) |

## 8. Bounded Context y Context Map

```mermaid
flowchart LR
  subgraph IAM["Identidad y acceso"]
    AUT["Autorización<br/>permisos, roles, perfiles, motor<br/>SSD-IAM-004"]
    EQ["Equipo, sesiones, invitaciones<br/>SPEC-IAM-001"]
  end
  TEN["Negocios y plan<br/>SPEC-TEN-001"]
  ORG["Legajo<br/>SPEC-ORG-001"]
  SUC["Sucursales<br/>SSD-SUC-001"]
  PLT["Consola de plataforma<br/>SPEC-PLT-001"]
  AUD["Auditoría"]
  PI["Process Intelligence<br/>SPEC-PI-001"]
  MSG["Mensajería en vivo"]
  MOD["Todos los módulos con endpoints de personal"]
  EQ -->|"a quién se le da"| AUT
  TEN -->|"plan: qué perfiles se ofrecen"| AUT
  ORG -->|"estado del legajo"| EQ
  SUC -->|"dónde vale"| AUT
  PLT -->|"diseña los roles"| AUT
  AUT -->|"CanonicalPermission en cada endpoint"| MOD
  AUT -->|"permisos al conectar"| MSG
  AUT -->|"quién dio qué"| AUD
  AUD -->|"registro de eventos"| PI
```

| Relación | Patrón | Estado |
|---|---|---|
| Autorización → módulos | Open Host Service: el decorador `@CanonicalPermission` y `hasCanonicalPermission` | EXISTENTE |
| Negocios → Autorización | Customer/Supplier: el plan filtra qué perfiles se pueden dar | EXISTENTE (`role-library.ts:291`) |
| Plataforma → Autorización | Partnership: Wapsell escribe los roles del negocio con cliente acotado y RLS | EXISTENTE |
| Autorización → Mensajería | Conformist: la conexión en vivo toma los permisos de la persona | EXISTENTE; contrato a precisar (D-IAM4-09) |
| Autorización → PI | Published Language: eventos reconstruidos desde la auditoría | PROPUESTO (§28) |

## 9. Dependencias con otros dominios

| Dominio | Qué necesita de él | Qué le da | Pendiente |
|---|---|---|---|
| SPEC-IAM-001 | Membresía activa, invitación, baja | Permisos resueltos | Actualizar sus §6, IAM-V07, IAM-V09, BR-IAM-006 y 025, R-IAM-03 |
| SPEC-ORG-001 | `estadoLegajo` | — | D-IAM4-10 |
| SSD-SUC-001 | Sucursales de la persona (`MembershipSucursal`) | Permisos dentro de ese alcance | D-IAM4-04 |
| SPEC-TEN-001 y SPEC-PLT-001 | `Empresa.plan`; consola | Roles de cada negocio | D-IAM4-07 |
| SSD-COL-001, SSD-STL-001, SSD-ATR-001, SSD-CRE-001 | Permisos de la Red | Perfiles que los usan | D-IAM4-01 |
| SPEC-INV-001 y SSD-SUC-001 | Transferencias: `INVENTORY_MOVE` reservado (D-INV-09 A) o los `STOCK_TRANSFER_*` del PR #932 | Permisos de transferencias | D-IAM4-02 |
| SPEC-PI-001 | Patrón de registros de eventos | Registro de accesos | D-IAM4-11 |
| SPEC-MSG-001 | Conexión en vivo | Aviso de que cambió un acceso | D-IAM4-09 |

## 10. Glosario

| Término | Significado |
|---|---|
| Permiso | Una acción concreta, con código estable. Ejemplo: `CASH_CLOSE` es cerrar la caja |
| Permiso sensible (★) | Uno de los 17 que mueven plata, precios, marca, gente o auditoría |
| Rol fijo | Owner, Administrador, Vendedor, Gestor de stock o Repartidor. Lo decide la matriz del código |
| Matriz | La tabla rol → permisos que está en el código y aprobó el Owner |
| Rol guardado | Una fila `RolNegocio` del negocio, con sus propios permisos |
| Rol a medida | Un rol guardado que diseñó Wapsell a pedido de ese negocio (`plantilla = false`) |
| Perfil listo | Uno de los 21 de la biblioteca. Se convierte en rol guardado la primera vez que el negocio lo da |
| Rol principal | El que figura en la membresía. Siempre hay uno solo |
| Perfil sumado | Un rol o perfil que se agrega al principal; los permisos se suman y nunca se restan |
| Vigente | Un perfil sumado sin fecha de baja y con fecha de fin vacía o futura |
| Rol de base | El rol fijo cuyo comportamiento sin permiso hereda un rol guardado |
| Habilitado | El Administrador al que el Owner le permitió asignar roles menores (`asignaRoles`) |
| Combinación riesgosa (SOD) | Permisos que conviene que tengan personas distintas |
| Comparación en sombra | Un registro que avisa si la fila guardada de un rol fijo decidiría distinto que la matriz. No decide nada |

## 11. Procesos AS-IS

### 11.1 Cómo se decide cada pedido (EXISTENTE)

```mermaid
flowchart TD
  A["Llega un pedido HTTP"] --> B{"¿Sesión válida?<br/>JwtAuthGuard"}
  B -->|no| X1["401"]
  B -->|sí| C{"¿El endpoint declara<br/>un permiso?"}
  C -->|"no declara nada"| X2["403, falla cerrado"]
  C -->|"es una política<br/>(propio, cliente, webhook, plataforma)"| P["Lo decide su propio guard"]
  C -->|sí| D["Lee de la base: activo, rol,<br/>rol guardado y perfiles"]
  D --> E{"¿Cuenta activa?"}
  E -->|no| X3["401"]
  E -->|sí| F{"¿Tiene rol guardado<br/>o perfiles vigentes?"}
  F -->|no| G["Matriz del rol fijo"]
  F -->|sí| H["Suma: rol principal<br/>+ perfiles vigentes"]
  G --> I{"¿Están TODOS los<br/>permisos pedidos?"}
  H --> I
  I -->|no| X4["403 «Requiere …»"]
  I -->|sí| J["BusinessContext: exige<br/>membresía ACTIVE"]
  J --> K["Corre la operación<br/>acotada al negocio"]
  G -.-> S["Comparación en sombra<br/>solo registra diferencias"]
```

- El rol, el estado y los perfiles se leen de la base **en cada pedido** y no de la sesión (`permissions.guard.ts:62`). Un cambio vale desde el pedido siguiente.
- La suma se calcula en un solo lugar, `storedPermissionsOf` (`canonical-permissions.ts:312`). Falla cerrado: un rol dado de baja o que no se puede leer no da nada, y nunca vuelve a su rol de base.
- El guard mira si la **cuenta** está activa. Que la **membresía** esté activa lo exige `BusinessContextService` (`business-context.service.ts:47`), que usan los endpoints con datos del negocio. No encontré ningún controlador que tome el negocio directo de la sesión.
- Una prueba exige que toda ruta declare su política (`endpoint-policy-coverage.spec.ts`).

### 11.2 Dar y quitar (EXISTENTE)

| Proceso | Cómo es hoy | Código |
|---|---|---|
| Invitar con un rol | Un solo rol, guardado o perfil por invitación. La fila del perfil se crea al invitar. Al activar se revisa que el rol siga existiendo | `invitations.service.ts:69`, `invitations.service.ts:301` |
| Cambiar el rol principal | Con control de concurrencia. Los perfiles sumados siguen, salvo que el nuevo rol sea Administrador (terminan todos) o sea uno de ellos (termina ese) | `team-management.service.ts:179`, `team-management.service.ts:263` |
| Sumar un perfil | Bloquea la fila de la persona, suma, calcula el riesgo nuevo, cierra uno vencido igual y crea el registro | `team-profiles.service.ts:55` |
| Quitar un perfil | Baja lógica (`bajaAt`). Deja de contar en el pedido siguiente. No pide motivo | `team-profiles.service.ts:133` |
| Vencer un perfil | No corre nada: cada pedido compara la fecha. El último día cuenta entero, hora argentina | `canonical-permissions.ts:283`, `team-profiles.service.ts:26` |
| Habilitar a un Administrador | Solo el Owner. Se pierde si deja de ser Administrador | `team-management.service.ts:127` |
| Dar de baja a la persona | Cierra sus perfiles y desactiva su cuenta. Suspenderla no cierra los perfiles | `team-management.service.ts:488` |
| Diseñar un rol | Wapsell lo crea, edita o da de baja desde la consola, dentro del negocio | `business-roles-design.service.ts:82`, `business-roles-design.service.ts:135`, `business-roles-design.service.ts:166` |

### 11.3 Huecos encontrados (verificados leyendo el código)

La numeración no es corrida: los que faltan los sigue el Owner fuera de este documento.

| ID | Hueco | Evidencia | Qué puede pasar | Se resuelve con |
|---|---|---|---|---|
| H-03 | La consola dice que los cambios de un rol no se aplican todavía | El aviso de la pantalla (`_platform.$lang.platform-admin.negocios_.$id_.roles.tsx:94`) contradice al servicio (`business-roles-design.service.ts:44`) | Wapsell edita un rol creyendo que es un borrador y le cambia el acceso a gente real | BR-IAM4-025; corrección de texto, §36 etapa 1 |
| H-05 | «Responsable de creadores» y «Gestor de marketing» no tienen ningún permiso de Campañas ni de Liquidaciones | `role-library.ts:121` | No ven las campañas que les tocaría seguir | D-IAM4-01 |
| H-06 | La fila de un perfil se crea una vez y después no se actualiza | `createTemplateRows` usa `skipDuplicates` (`business-roles.ts:17`) | Si cambia la biblioteca, unos negocios tienen el perfil nuevo y otros el viejo | D-IAM4-06 |
| H-08 | Dar **un** rol que ya trae una combinación riesgosa no avisa al darlo | El aviso sale solo al sumar (`added-profiles.ts:13`). Después se ve en «Más acciones» | El Owner se entera tarde o no se entera. Pasa con 5 roles (Anexo C) | D-IAM4-05 |
| H-09 | `INVENTORY_MOVE` no protege ningún endpoint | Aparece solo en el catálogo y en los roles que lo llevan (Gestor de stock, Encargado de local, Gerente de operaciones, Owner y Administrador). Estaba reservado para transferencias (D-INV-09 A), pero el PR #932, abierto, las hace con cuatro permisos propios, `STOCK_TRANSFER_*` | La pantalla dice que deja «registrar entradas y salidas de stock», y no deja hacer nada | D-IAM4-02 |
| H-10 | `PLATFORM_SUPPORT_ACCESS` no protege ningún endpoint | `canonical-permissions.ts:111` | Sin efecto. Queda para SPEC-PLT-001 | Se informa; fuera de alcance |
| H-11 | Hay reglas que miran el nombre del rol y no un permiso | §11.4 | Un rol a medida con los mismos permisos se comporta distinto | BR-IAM4-006 |
| H-12 | Documentos atrasados | 05 v0.9 (42 de 56), 05b v0.2 (dice que varios perfiles está en borrador; ya está en producción), SPEC-IAM-001 v0.5 (matriz fija) | Se programa o se decide mirando algo viejo | D-IAM4-13; un PR por documento |
| H-13 | OR-B4-060 no tiene entrada propia en el registro de decisiones | Lo dice el propio registro en OR-B4-084 | La regla «el Owner asigna, Wapsell diseña» se cita y no se puede leer | D-IAM4-12 |
| H-14 | Editar un rol en la consola no muestra cuánta gente lo tiene ni si crea una combinación riesgosa, y no controla que otra persona lo haya cambiado a la vez | `business-roles-design.service.ts:135` | Un cambio con más alcance del pensado, o pisar el de un compañero | BR-IAM4-025, 026 |
| H-15 | La consola deja editar los permisos de los roles fijos del negocio, y eso no cambia nada | Para los cinco decide la matriz (`canonical-permissions.ts:294`) | Parece que se guardó un cambio y no pasó nada; además ensucia la comparación en sombra | D-IAM4-07 |

### 11.4 Reglas que miran el nombre del rol (EXISTENTE)

| Dónde | Qué mira | ¿Está bien? |
|---|---|---|
| `profitability.controller.ts:33` y `money.controller.ts:36` | Owner | Sí: la ganancia es solo del Owner (D-FIN-16 C) |
| `branches.service.ts:68` | Owner | Sí: D-SUC-15 |
| `dossier.customer.controller.ts:115` | Owner o Administrador | Sí: OR-B4-080 |
| `mfa.controller.ts:184` | Owner | Sí: resetear el segundo factor |
| `pedidos-wapsell.service.ts:44` | Owner | Sí: OR-B4-060 |
| `deliveries.service.ts:89` | Repartidor | Solo ordena la lista; no da ni quita acceso |
| `membership/*` | Owner y Administrador | Sí: son las reglas de quién da qué |

## 12. Procesos TO-BE

No se propone otro motor. Se cierran los huecos y se completa lo ya aprobado.

| Tema | Hoy | Propuesto | Estado |
|---|---|---|---|
| Quitar un acceso | La API se entera en el pedido siguiente | Un solo aviso, `AccesoCambiado`, para baja, suspensión, perfil quitado y rol cambiado. Mensajería lo usa para cerrar la conexión y el panel se reconecta con lo que corresponda | PROPUESTO, D-IAM4-09 |
| Vencimiento | Se calcula al leer | La conexión en vivo guarda la fecha de fin más próxima y se cierra al llegar | PROPUESTO, D-IAM4-09 |
| Ver qué puede hacer alguien | Hay que mirar cada rol por separado | Vista IAM4-V04: permisos de la persona, por área y de dónde sale cada uno | PROPUESTO |
| Dar un rol con riesgo propio | No avisa | Avisa antes de confirmar | PROPUESTO, D-IAM4-05 |
| Módulo nuevo con permisos nuevos | Cada perfil se acuerda o no | Una prueba exige declarar a qué roles y perfiles llega, o «a ninguno» con el motivo | PROPUESTO, BR-IAM4-027 |
| Biblioteca que cambia | Las filas viejas quedan atrás | Cada cambio lleva una migración de datos que agrega el permiso solo a las filas que nadie editó | PROPUESTO, D-IAM4-06 |
| Roles fijos | Decide la matriz | Decide la fila guardada cuando haya 14 días sin diferencias (D-PRO-01 A, aprobada) | PROPUESTO: falta medir |
| Editar un rol en la consola | Se guarda sin más | Muestra cuánta gente lo tiene, qué cambia y qué riesgo suma; pide confirmar | PROPUESTO |

```mermaid
flowchart LR
  subgraph O["Owner o Administrador habilitado"]
    A["Elige persona y perfil"] --> B["Ve qué suma y qué riesgo crea"]
    B --> C{"¿Combinación<br/>riesgosa nueva?"}
    C -->|sí| D["El Owner escribe el motivo"]
    C -->|no| E["Confirma"]
    D --> E
  end
  subgraph S["Sistema"]
    E --> F["Revisa quién lo da, plan y límites"]
    F --> G["Guarda y audita"]
    G --> H["Emite AccesoCambiado"]
    H --> I["Cierra la conexión en vivo"]
    H --> J["Registro de eventos para PI"]
  end
  subgraph P["Persona"]
    I --> K["El panel se reconecta<br/>con su menú nuevo"]
  end
```

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Disparador | Resultado | Estado |
|---|---|---|---|---|
| P-IAM4-01 | Resolver qué puede hacer una persona | Cada pedido | Permite o rechaza, con motivo | EXISTENTE |
| P-IAM4-02 | Dar un rol al invitar | El Owner o un Admin habilitado invita | Invitación con un rol | EXISTENTE (la invitación es de SPEC-IAM-001) |
| P-IAM4-03 | Cambiar el rol principal | «Cambiar rol» | Rol nuevo, perfiles ajustados | EXISTENTE |
| P-IAM4-04 | Sumar un perfil | «Sumar perfil» | Perfil vigente, con o sin fin | EXISTENTE |
| P-IAM4-05 | Quitar un perfil o dejarlo vencer | «Quitar perfil» o llega la fecha | Deja de contar | EXISTENTE |
| P-IAM4-06 | Habilitar a un Administrador a asignar | El Owner | `asignaRoles` | EXISTENTE |
| P-IAM4-07 | Pedir y diseñar un rol a medida | Pedido a Wapsell | Rol guardado del negocio | EXISTENTE |
| P-IAM4-08 | Dar de baja un rol | Wapsell | Rol inactivo, si nadie lo tiene | EXISTENTE |
| P-IAM4-09 | Propagar un cambio de acceso | P-IAM4-03, 04, 05, suspensión o baja | Conexión en vivo al día | PROPUESTO |
| P-IAM4-10 | Encender los roles fijos guardados | 14 días sin diferencias | La fila decide para los cinco | PROPUESTO (D-PRO-01 A) |
| P-IAM4-11 | Mantener la biblioteca | Un módulo agrega permisos | Roles y perfiles actualizados en código y base | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Camino principal | Alternativas |
|---|---|---|---|
| UC-IAM4-01 | Dar «Cajero» a quien entra | El Owner invita, elige Cajero, la persona activa | Rol dado de baja antes de activar → «El rol de esta invitación ya no existe» |
| UC-IAM4-02 | El vendedor también cobra deudas | El Owner le suma «Responsable de cobranzas» → SOD-06 → escribe el motivo | Si se lo da como rol principal, hoy no avisa nada (H-08) |
| UC-IAM4-03 | Cubrir vacaciones | El Owner suma «Administrador de caja» hasta el 15/1 | Un Administrador no puede poner fecha: «Solo el Owner da un perfil por un tiempo» |
| UC-IAM4-04 | Combinación riesgosa | Suma «Gestor de precios» a un Vendedor → SOD-04 → escribe el motivo | Sin motivo → 409 `COMBINACION_RIESGOSA`; si lo hace un Administrador → «La tiene que dar el Owner» |
| UC-IAM4-05 | Ascender a Administrador | Cambia el rol; terminan todos los perfiles sumados | — |
| UC-IAM4-06 | Un Administrador habilitado da un perfil | Da «Agente de mensajería» | «Auditor interno»: no puede, porque incluye `AUDIT_VIEW_ALL`, que él no tiene |
| UC-IAM4-07 | Rol a medida | El Owner pide «Cajero sábado»; Wapsell lo copia de Cajero y lo ajusta; el Owner lo da | Nombre igual al de una plantilla → «elegí otro» |
| UC-IAM4-08 | El negocio baja de plan | Quien tiene un perfil lo conserva; no se da de nuevo | — |
| UC-IAM4-09 | Saber qué puede hacer Ana | El Owner abre «Qué puede hacer» en su ficha | PROPUESTO (IAM4-V04) |
| UC-IAM4-10 | Dar de baja a alguien | Se cierran perfiles y cuenta; PROPUESTO: también su conexión en vivo | Con entregas en camino, se espera |

## 15. Historias de usuario y criterios de aceptación

| ID | Historia | Criterios de aceptación |
|---|---|---|
| HU-IAM4-01 | Como Owner quiero sumarle un perfil a alguien sin sacarle el que tiene | Los permisos se suman; el cambio vale en su pedido siguiente; queda en auditoría con nombre, perfil, fin y motivo |
| HU-IAM4-02 | Como Owner quiero que un reemplazo termine solo | El último día cuenta entero, hora argentina; al día siguiente la acción da 403; la conexión en vivo también se cierra (PROPUESTO) |
| HU-IAM4-03 | Como Owner quiero que me avisen si alguien va a poder controlarse a sí mismo | Se nombra el riesgo en palabras; no se guarda sin motivo de al menos 5 letras |
| HU-IAM4-04 | Como Owner quiero ver qué puede hacer una persona | Lista por área con el origen de cada permiso; lo que vence muestra la fecha (PROPUESTO) |
| HU-IAM4-05 | Como Administrador habilitado quiero sumar gente sin molestar al Owner | Solo veo los roles y perfiles que puedo dar |
| HU-IAM4-06 | Como Owner quiero que quien se va no vea nada más | API, panel y conexión en vivo cortados en el acto |
| HU-IAM4-07 | Como equipo de Wapsell quiero saber a quién afecta editar un rol | Antes de guardar veo cuántas personas e invitaciones lo tienen y qué permisos entran y salen (PROPUESTO) |
| HU-IAM4-08 | Como responsable de creadores quiero ver las campañas | Con D-IAM4-01 A, veo campañas, apruebo entregas y veo lo que se debe |

## 16. Reglas de negocio

| ID | Regla | Dónde se cumple | Estado |
|---|---|---|---|
| BR-IAM4-001 | Toda ruta de personal declara su permiso o su política; sin declaración se rechaza (AUTH-10) | `endpoint-policy-coverage.spec.ts`, `authorization-engine.ts:70` | EXISTENTE |
| BR-IAM4-002 | Hay que tener **todos** los permisos que declara la ruta | `authorization-engine.ts:102` | EXISTENTE |
| BR-IAM4-003 | El rol y los perfiles se leen de la base en cada pedido, nunca de la sesión | `permissions.guard.ts` | EXISTENTE. Para el estado del legajo: D-IAM4-10 |
| BR-IAM4-004 | No hay permisos sueltos por persona (AUTH-04) | No existe ningún endpoint que los dé | EXISTENTE |
| BR-IAM4-005 | Un rol dado de baja o ilegible no da nada; nunca vuelve a su rol de base | `canonical-permissions.ts:302` | EXISTENTE |
| BR-IAM4-006 | Una regla nueva pregunta por un permiso. Mirar el nombre del rol necesita una decisión del Owner citada en el código | §11.4 | PROPUESTO |
| BR-IAM4-007 | El rol Owner no se da ni se quita desde el equipo | `role-grants.ts:28` | EXISTENTE |
| BR-IAM4-008 | Solo dan roles el Owner y el Administrador habilitado | `role-grants.ts:34` | EXISTENTE |
| BR-IAM4-009 | El Administrador solo lo da y lo quita el Owner | `role-grants.ts:36` | EXISTENTE |
| BR-IAM4-010 | Nadie da más de lo que tiene | `role-grants.ts:80` | EXISTENTE |
| BR-IAM4-011 | Solo el Owner da un rol que gestiona el equipo | `role-grants.ts:75` | EXISTENTE |
| BR-IAM4-012 | Solo el Owner habilita a un Administrador, y lo pierde si cambia de rol | `team-management.service.ts:127` | EXISTENTE |
| BR-IAM4-013 | Nadie cambia su propio rol ni sus propios perfiles | `team-management.service.ts:190`, `team-profiles.service.ts:47` | EXISTENTE |
| BR-IAM4-014 | Una persona tiene un rol principal y cero o más perfiles; los permisos se suman y nunca se restan (D-PRO-03 A) | `canonical-permissions.ts:312` | EXISTENTE |
| BR-IAM4-015 | Owner y Administrador no llevan perfiles sumados: ya incluyen al resto | `team-profiles.service.ts:63` | EXISTENTE |
| BR-IAM4-016 | El mismo perfil está vigente una sola vez por persona | Índice único `MembershipPerfil_uno_vigente` | EXISTENTE |
| BR-IAM4-017 | Solo se suma a una persona con acceso activo | `team-profiles.service.ts:87` | EXISTENTE |
| BR-IAM4-018 | Quien no podría dar un perfil tampoco lo quita | `team-profiles.service.ts:159` | EXISTENTE |
| BR-IAM4-019 | Solo el Owner pone fecha de fin; no puede estar pasada; el último día cuenta entero, hora argentina | `team-profiles.service.ts:172` | EXISTENTE |
| BR-IAM4-020 | Una combinación riesgosa **nueva** la decide el Owner con un motivo de 5 a 500 letras (D-PRO-04 A) | `added-profiles.ts:13` | EXISTENTE al sumar y al cambiar el rol con perfiles; al dar un rol solo: PENDIENTE, D-IAM4-05 |
| BR-IAM4-021 | Los 21 perfiles se ofrecen desde el plan Cadena; quien ya tiene uno lo conserva si baja el plan (D-PRO-02 C) | `role-library.ts:284` | EXISTENTE |
| BR-IAM4-022 | El contenido de un rol lo cambia solo Wapsell; el del Owner no se edita, copia ni da de baja | `business-roles-design.service.ts:228` | EXISTENTE |
| BR-IAM4-023 | Ningún rol de negocio tiene permisos `PLATFORM_*` | `business-roles-design.service.ts:19` | EXISTENTE |
| BR-IAM4-024 | Un rol no se da de baja si lo tiene alguien o una invitación pendiente; las plantillas no se dan de baja | `business-roles-design.service.ts:193` | EXISTENTE |
| BR-IAM4-025 | La consola dice a cuántas personas afecta un cambio y que se aplica al instante | — | PROPUESTO (H-03, H-14) |
| BR-IAM4-026 | Guardar un rol que otra persona cambió mientras tanto da 409 | — | PROPUESTO (H-14) |
| BR-IAM4-027 | Un permiso nuevo no se mergea sin decir a qué roles y perfiles llega | Prueba nueva junto a `role-library.spec.ts` | PROPUESTO |
| BR-IAM4-028 | Baja, suspensión, cambio de rol y perfil quitado o vencido cierran la conexión en vivo de esa persona | `AccesoCambiado` | PENDIENTE, D-IAM4-09 |
| BR-IAM4-029 | Suspender no termina los perfiles; dar de baja sí | `team-management.service.ts` | EXISTENTE |
| BR-IAM4-030 | Todo cambio de acceso queda en la auditoría del negocio, incluido el que hace Wapsell | §31 | EXISTENTE |
| BR-IAM4-031 | La persona opera con sus permisos **dentro** de sus sucursales (D-SUC-04 A) | `branch-scope.interceptor.ts` | EXISTENTE por persona; por perfil: D-IAM4-04 |

## 17. Validaciones y excepciones

| Situación | Respuesta | Mensaje |
|---|---|---|
| Ningún rol elegido, o más de uno a la vez | 400 | «Elegí un rol» |
| Sumar Administrador como perfil | 400 | «El Administrador ya incluye al resto: dalo como rol principal» |
| Sumar a un Owner o Administrador | 400 | «El Owner y el Administrador ya incluyen a los demás perfiles» |
| Fecha de fin pasada | 400 | «La fecha de fin ya pasó» |
| Permiso que no existe o de plataforma, en la consola | 400 | «Permisos que no existen: …» |
| Administrador no habilitado | 403 | «El Owner todavía no te habilitó para asignar roles» |
| Da más de lo que tiene | 403 | «Ese rol puede hacer cosas que el tuyo no: lo da el Owner» |
| Combinación riesgosa dada por un Administrador | 403 | «Con esa combinación … La tiene que dar el Owner.» |
| Perfil fuera del plan | 403 | «Ese perfil viene desde el plan Cadena. …» |
| Rol o perfil de otro negocio | 404 | «Ese rol no existe en este negocio» |
| Combinación riesgosa sin motivo | 409 `COMBINACION_RIESGOSA` | «… Si igual querés seguir, escribí el motivo: queda en la auditoría.» |
| Ya lo tiene | 409 | «Esa persona ya tiene ese perfil» |
| Dos cambios a la vez sobre la misma persona | 409 | «El rol cambió mientras lo editabas; recargá e intentá de nuevo» |
| Propio rol o propios perfiles | 409 | «No podés cambiar tu propio rol» |
| Dar de baja un rol en uso | 409 | «Ese rol lo tiene gente del equipo o una invitación pendiente: cambiales el rol antes» |
| Le falta un permiso para la acción | 403 | «Requiere CASH_CLOSE» |

El último mensaje muestra el código del permiso. PROPUESTO: que el panel lo traduzca con el texto del catálogo («No podés cerrar la caja. Pedíselo al Owner.»).

## 18. Modelo de dominio y agregados

```mermaid
classDiagram
  class RolNegocio {
    <<Aggregate Root>>
    +codigo
    +nombre
    +base : RolUsuario
    +plantilla
    +fijo
    +activo
    +disenar(permisos)
    +darDeBaja()
  }
  class Permiso {
    <<Value Object, en código>>
    +codigo
    +area
    +nivel
    +sensible
  }
  class Membership {
    <<Aggregate Root>>
    +role : RolUsuario
    +rolNegocioId
    +asignaRoles
    +status
    +cambiarRol()
    +sumarPerfil(hasta, motivo)
    +quitarPerfil()
  }
  class MembershipPerfil {
    <<Entity>>
    +hasta
    +motivo
    +bajaAt
    +vigente(ahora) bool
  }
  class PerfilListo {
    <<Plantilla, en código>>
    +familia
    +descripcion
    +ofrecidoEn(plan) bool
  }
  class CombinacionRiesgosa {
    <<Policy>>
    +id
    +permisos
    +riesgo
  }
  class Motor {
    <<Domain Service>>
    +evaluate(persona, declarado) Decision
  }
  RolNegocio "1" *-- "1..*" Permiso : contiene
  Membership "0..*" --> "0..1" RolNegocio : rol principal guardado
  Membership "1" *-- "0..*" MembershipPerfil : perfiles sumados
  MembershipPerfil "0..*" --> "1" RolNegocio
  PerfilListo ..> RolNegocio : se crea al darlo por primera vez
  Motor ..> Membership : lee
  Motor ..> Permiso : compara
  CombinacionRiesgosa ..> Permiso : agrupa
```

| Agregado | Raíz | Invariantes |
|---|---|---|
| Rol del negocio | `RolNegocio` | Código único por negocio; el fijo no se toca; solo permisos del catálogo, ninguno de plataforma; no se da de baja en uso |
| Acceso de una persona | `Membership` | Un rol principal; un perfil igual vigente a la vez; nadie se da permisos a sí mismo; cada cambio es una transacción con auditoría |

**Un detalle del modelo.** El acceso está escrito en dos lugares: `Membership` y la cuenta anterior `Usuario`. El guard lee `Usuario`; el contexto del negocio lee `Membership`. Todos los cambios escriben los dos en la misma transacción. La convergencia es D-IAM-02, en SPEC-IAM-001.

## 19. Modelo de datos conceptual y lógico

| Tabla | Para qué | Dueño | Estado |
|---|---|---|---|
| `RolNegocio` | Roles de cada negocio | IAM | EXISTENTE (`schema.prisma:3571`) |
| `RolNegocioPermiso` | Permisos de cada rol | IAM | EXISTENTE (`schema.prisma:3631`) |
| `MembershipPerfil` | Perfiles sumados | IAM | EXISTENTE (`schema.prisma:3605`) |
| `Membership` | Rol principal, habilitación, estado | IAM | EXISTENTE (`schema.prisma:1152`) |
| `Usuario` | Copia del rol principal para el guard | IAM y ORG | EXISTENTE |
| `Invitacion` | Rol que se va a dar | IAM | EXISTENTE |
| `MembershipSucursal` | Sucursales de la persona | SUC | EXISTENTE (`schema.prisma:5579`) |
| `PedidoWapsell` | Pedido de un rol | PLT | EXISTENTE |
| `AuditLog` | Quién dio qué | Auditoría | EXISTENTE |
| `PerfilAlcance` | Dónde vale un perfil | IAM | PENDIENTE (D-IAM4-04; aprobada en rumbo por D-PRO-06 A) |
| `Permiso`, `UsuarioPermiso`, `RoleTemplate`, `RoleGrant`, `RoleCapability`, `CapabilityDefinition`, `CapabilityGrant` | Autorización vieja | IAM | DEPRECADO: nada decide con ellas. OR-B4-080 resolvió dejarlas; borrarlas pide otra decisión |

Los permisos, las áreas, los niveles, los perfiles listos y las combinaciones riesgosas **no están en la base**: viven en código, así que cambian con un PR y una prueba.

Migraciones ya aplicadas del módulo: `20261203030000_roles_del_negocio`, `20261203040000_delegacion_asignar_roles`, `20270112010000_quitar_roles_viejos`, `20270123010000_roles_asignables`, `20270128010000_varios_perfiles_por_persona`; y las de datos que sumaron permisos a plantillas: `20270120020000_permisos_atribucion`, `20270124010000_permisos_campanas`, `20270124020000_permisos_sucursales`, `20270127010000_liquidaciones_saldo_y_permisos`.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  Empresa ||--o{ RolNegocio : "tiene"
  RolNegocio ||--o{ RolNegocioPermiso : "contiene"
  Empresa ||--o{ Membership : "tiene"
  User ||--o{ Membership : "es"
  RolNegocio |o--o{ Membership : "rol principal guardado"
  RolNegocio |o--o{ Usuario : "copia para el guard"
  Membership ||--o{ MembershipPerfil : "perfiles sumados"
  RolNegocio ||--o{ MembershipPerfil : "se suma como"
  Usuario ||--o{ MembershipPerfil : "asignó"
  RolNegocio |o--o{ Invitacion : "se va a dar"
  Membership ||--o{ MembershipSucursal : "alcanza"
  MembershipPerfil ||--o{ PerfilAlcance : "vale en (PENDIENTE)"
  RolNegocio {
    string id PK
    string businessId FK
    string codigo "único por negocio"
    string nombre
    string descripcion "opcional"
    enum base "RolUsuario"
    boolean plantilla
    boolean fijo
    boolean activo
    datetime bajaAt "opcional"
  }
  RolNegocioPermiso {
    string rolId PK, FK
    string permiso PK
    string businessId FK
    datetime createdAt
  }
  Membership {
    string id PK
    string userId FK
    string businessId FK
    enum role "RolUsuario"
    string rolNegocioId FK "null: decide la matriz"
    boolean asignaRoles
    boolean todasLasSucursales
    enum status "ACTIVE SUSPENDED INACTIVE"
    datetime bajaAt "opcional"
  }
  MembershipPerfil {
    string id PK
    string businessId FK
    string membershipId FK
    string usuarioId FK "opcional"
    string rolId FK
    datetime hasta "null: sin fin"
    string motivo "opcional"
    string asignadoPorId FK
    datetime bajaAt "opcional"
    datetime createdAt
  }
  PerfilAlcance {
    string perfilId FK
    enum tipo "SUCURSAL CAJA DEPOSITO CANAL"
    string recursoId
  }
```

| Campo | Tipo | Regla | Estado |
|---|---|---|---|
| `RolNegocio.codigo` | texto | Único con `businessId`. Los cinco fijos usan el nombre de `RolUsuario`. Un rol a medida lo saca del nombre: «Cajero sábado» → `CAJERO_SABADO` | EXISTENTE |
| `RolNegocio.base` | `RolUsuario` | Nunca Owner en un rol a medida | EXISTENTE |
| `RolNegocio.plantilla` | booleano | Verdadero en los 8 iniciales y los 21 perfiles; falso en los que diseñó Wapsell a pedido | EXISTENTE |
| `RolNegocio.editadoAt` | fecha | Cuándo lo tocó Wapsell. Permite saber qué filas no pisar al actualizar la biblioteca | PENDIENTE (D-IAM4-06 A) |
| `RolNegocioPermiso.permiso` | texto | Un código del catálogo. La base no lo controla; lo controla `cleanPermissions` | EXISTENTE |
| `Membership.rolNegocioId` | id | Nulo cuando el rol es uno de los cinco fijos | EXISTENTE |
| `MembershipPerfil.hasta` | fecha y hora | 23:59:59.999 del último día, UTC−3 | EXISTENTE |
| `MembershipPerfil.motivo` | texto | Obligatorio si crea una combinación riesgosa nueva | EXISTENTE |
| `MembershipPerfil.usuarioId` | id | La misma persona en la cuenta anterior; lo lee el guard | EXISTENTE |

Claves foráneas compuestas con `businessId` y RLS por negocio en las tres tablas del módulo: un rol de otro negocio no entra ni por error de programación.

## 21. Estados y transiciones

### 21.1 Perfil sumado

```mermaid
stateDiagram-v2
  [*] --> Vigente : sumar
  Vigente --> Vencido : pasa la fecha de fin
  Vigente --> Quitado : quitar, baja de la persona, pasa a Administrador o pasa a ser el rol principal
  Vencido --> Quitado : se vuelve a sumar el mismo (el viejo se cierra)
  Quitado --> [*]
```

| Transición | Actor | Condición | Efecto | Evento |
|---|---|---|---|---|
| → Vigente | Owner o Admin habilitado | BR-IAM4-010, 014 a 020 | Cuenta desde el pedido siguiente | `AccessProfileAdded` |
| Vigente → Vencido | Sistema | `hasta` ≤ ahora | Deja de contar. No hay fila nueva ni auditoría | `AccessProfileExpired`, calculado desde `hasta` |
| Vigente → Quitado | Owner o Admin habilitado; o el sistema al cambiar rol o dar de baja | BR-IAM4-018 | `bajaAt` | `AccessProfileRemoved` |

Una suspensión no cambia el estado del perfil: la persona no entra, y al reactivarla vuelve con lo que siga vigente.

### 21.2 Rol del negocio

```mermaid
stateDiagram-v2
  [*] --> Activo : nace el negocio, primera vez que se da un perfil, o lo diseña Wapsell
  Activo --> Activo : editar permisos (solo Wapsell, nunca el Owner)
  Activo --> DeBaja : dar de baja (solo a medida y sin gente)
  DeBaja --> [*]
```

| Transición | Actor | Condición | Evento |
|---|---|---|---|
| → Activo | Sistema o Wapsell | Código libre en el negocio | `BusinessRoleCreated` |
| Editar | Wapsell | No fijo; permisos del catálogo | `BusinessRoleEdited` |
| → De baja | Wapsell | No plantilla; nadie lo tiene ni está invitado | `BusinessRoleRetired` |

### 21.3 Cómo decide cada rol fijo (D-PRO-01)

```mermaid
stateDiagram-v2
  [*] --> Matriz
  Matriz --> Comparando : las filas guardadas existen
  Comparando --> Comparando : hay diferencias, se corrigen y se cuenta de nuevo
  Comparando --> FilaGuardada : 14 días sin diferencias y OK del Owner
  FilaGuardada --> Matriz : vuelta atrás por variable
```

Hoy está en **Comparando**. No se miraron los registros de producción, así que no se sabe cuántos días van.

## 22. Arquitectura C4: Context, Container y Component

```mermaid
C4Context
  title Roles, permisos y perfiles: contexto
  Person(owner, "Owner", "Asigna roles y perfiles")
  Person(admin, "Administrador habilitado", "Asigna roles menores")
  Person(equipo, "Persona del equipo", "Trabaja con lo que le dieron")
  Person(wapsell, "Equipo de Wapsell", "Diseña los roles de un negocio")
  System(sys, "Wapsell", "Panel, consola y API")
  Rel(owner, sys, "Da, suma y quita")
  Rel(admin, sys, "Da lo que no supera lo suyo")
  Rel(equipo, sys, "Opera")
  Rel(wapsell, sys, "Crea y edita roles")
```

```mermaid
C4Container
  title Roles, permisos y perfiles: contenedores
  Person(owner, "Owner")
  Person(wapsell, "Equipo de Wapsell")
  Container(panel, "Panel del negocio", "React Router", "Equipo, Roles y permisos, Mi perfil")
  Container(consola, "Consola de plataforma", "React Router", "Roles de un negocio")
  Container(api, "API", "NestJS", "Guard, motor, equipo, diseño de roles, mensajería en vivo")
  ContainerDb(db, "PostgreSQL", "Prisma y RLS", "RolNegocio, MembershipPerfil, Membership, AuditLog")
  Rel(owner, panel, "Usa")
  Rel(wapsell, consola, "Usa, con MFA")
  Rel(panel, api, "REST con JWT de 8 h")
  Rel(consola, api, "REST con permiso de plataforma")
  Rel(api, db, "SQL acotado al negocio")
```

```mermaid
C4Component
  title Roles, permisos y perfiles: componentes de la API
  Container_Boundary(api, "API") {
    Component(guard, "PermissionsGuard", "auth/guards", "Lee a la persona y pide una decisión en cada pedido")
    Component(engine, "Motor evaluate", "authorization", "Decide; función pura")
    Component(cat, "Catálogo, matriz, plantillas, biblioteca", "authorization", "Qué existe")
    Component(risk, "Combinaciones riesgosas", "authorization", "SOD-01 a 06")
    Component(team, "TeamManagementService", "membership", "Cambiar rol, habilitar, baja")
    Component(prof, "TeamProfilesService", "membership", "Sumar y quitar perfiles")
    Component(grants, "role-grants y role-assignment", "membership", "Quién da qué")
    Component(inv, "InvitationsService", "invitations", "Rol al invitar")
    Component(design, "BusinessRolesDesignService", "platform-admin", "Diseñar roles")
    Component(shadow, "BusinessRolesShadow", "authorization", "Compara y registra; no decide")
    Component(ws, "MessagingGateway", "messaging", "Permisos copiados al conectar")
  }
  ContainerDb(db, "PostgreSQL", "Prisma")
  Rel(guard, engine, "evaluate")
  Rel(engine, cat, "consulta")
  Rel(guard, shadow, "solo roles fijos")
  Rel(team, grants, "resolveGrant")
  Rel(prof, grants, "resolveAddedProfile")
  Rel(inv, grants, "resolveGrant")
  Rel(prof, risk, "risksAdded")
  Rel(team, risk, "risksAdded")
  Rel(design, db, "escribe roles")
  Rel(guard, db, "lee persona")
  Rel(team, ws, "avisa cambios de estado")
```

## 23. Arquitectura backend

| Pieza | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| Catálogo y matriz | `authorization/canonical-permissions.ts` | Permisos, roles, matriz, cálculo de lo que tiene una persona | EXISTENTE |
| Motor | `authorization/authorization-engine.ts` | Decisión pura con motivo | EXISTENTE |
| Decorador | `authorization/canonical-permission.decorator.ts` | Permiso fijo o según el contenido del pedido (confirmar o cancelar un pedido; retiro o gasto de caja; precio en un producto) | EXISTENTE |
| Guard | `auth/guards/permissions.guard.ts` | Aplica el motor a todo pedido HTTP | EXISTENTE |
| Plantillas y biblioteca | `role-templates.ts`, `role-library.ts` | Los 8 roles y los 21 perfiles | EXISTENTE |
| Vista legible | `role-catalog.ts` | 13 áreas y 4 niveles para la pantalla | EXISTENTE |
| Riesgos | `risky-combinations.ts`, `membership/added-profiles.ts` | SOD y motivo | EXISTENTE |
| Equipo | `membership/*` | Dar, cambiar, sumar, quitar | EXISTENTE |
| Diseño | `platform-admin/business-roles-design.service.ts` | Roles a medida | EXISTENTE |
| Aviso de cambio | `membership/access-changed.ts` | Un solo emisor `AccesoCambiado` que usan todos los servicios que tocan un acceso | PROPUESTO (D-IAM4-09) |
| Permisos de una persona | `membership/member-permissions.ts` | De dónde sale cada permiso, para IAM4-V04 | PROPUESTO |

Apagado de emergencia que ya existe: `BUSINESS_ROLES_SHADOW=off` frena la comparación (`business-roles.ts:48`).

## 24. APIs, DTOs y contratos

### 24.1 EXISTENTE — negocio

| Método y ruta | Permiso | Entrada | Salida |
|---|---|---|---|
| `GET /memberships/roles` | `USERS_VIEW` | — | Áreas, niveles, permisos y cuáles tiene cada rol fijo |
| `GET /memberships/roles-asignables` | `USERS_MANAGE` | — | Roles y perfiles que **quien pregunta** puede dar. `id` nulo: perfil todavía sin usar |
| `GET /memberships` | `USERS_VIEW` | — | Equipo con rol, perfiles vigentes, `riesgos` (solo al Owner), estado |
| `PATCH /memberships/:id/rol` | `USERS_MANAGE` | `ChangeRoleDto`: exactamente uno de `rol`, `rolNegocioId`, `perfil`; `motivo` opcional, 5 a 500 | `membershipId`, `role`, `rolNegocioId` |
| `POST /memberships/:id/perfiles` | `USERS_MANAGE` | `AddProfileDto`: lo anterior más `hasta` `AAAA-MM-DD` | `id`, `nombre`, `hasta` |
| `POST /memberships/:id/perfiles/:perfilId/baja` | `USERS_MANAGE` | — | `id`, `membershipId` |
| `PATCH /memberships/:id/asigna-roles` | `USERS_MANAGE` y ser Owner | `asignaRoles` | Estado nuevo |
| `PATCH /memberships/:id/suspend`, `/reactivate` | `USERS_MANAGE` | — | Estado nuevo |
| `POST /invitaciones` | `USERS_MANAGE` | `email` y uno de `rol`, `rolNegocioId`, `perfil` | Link y si salió el mail |
| `GET /auth/me` | Propio | — | `rol`, `rolNegocio`, `perfiles`, `permisosRol` |
| `GET` y `POST /pedidos-wapsell` | `USERS_MANAGE` y ser Owner | `tipo`, `asunto`, `detalle` | Pedidos y respuestas |

Error con código propio: 409 `{ code: "COMBINACION_RIESGOSA", message, riesgos: [{ id, riesgo }] }`.

### 24.2 EXISTENTE — consola

| Método y ruta | Permiso | Entrada |
|---|---|---|
| `GET /platform-admin/businesses/:id/roles` | `PLATFORM_BUSINESSES_VIEW` | — |
| `POST /platform-admin/businesses/:id/roles` | `PLATFORM_BUSINESSES_MANAGE` | `nombre` 3 a 60, `base`, `copiarDe` o `permisos` |
| `PUT /platform-admin/businesses/:id/roles/:rolId` | `PLATFORM_BUSINESSES_MANAGE` | `nombre`, `permisos` (reemplaza todos) |
| `POST /platform-admin/businesses/:id/roles/:rolId/baja` | `PLATFORM_BUSINESSES_MANAGE` | — |

### 24.3 PROPUESTO

| Método y ruta | Permiso | Contrato | Para |
|---|---|---|---|
| `GET /memberships/:id/permisos` | `USERS_VIEW` | `{ areas: [{ nombre, permisos: [{ codigo, nombre, nivel, sensible, de: [{ rol, hasta }] }] }], riesgos? }`. `riesgos` solo al Owner | IAM4-V04 |
| `GET /platform-admin/businesses/:id/roles/:rolId/impacto` | `PLATFORM_BUSINESSES_VIEW` | `{ personas, perfilesSumados, invitaciones, riesgosPropios }` | IAM4-V07 |
| `PUT …/roles/:rolId` con `updatedAt` | igual | 409 si cambió desde que se abrió (BR-IAM4-026) | IAM4-V07 |
| `PATCH …/rol` y `POST /invitaciones` avisan riesgo propio | igual | `riesgos` en la respuesta, sin exigir motivo (D-IAM4-05 A) | IAM4-V01, V03 |

Los cambios agregan campos. Ninguno rompe un contrato existente.

## 25. Eventos de dominio e integración

Hoy hay **un** evento de dominio en memoria, el cambio de estado de la membresía. Lo demás queda en auditoría. El catálogo definitivo:

| Evento | Cuándo | De dónde sale hoy | Estado |
|---|---|---|---|
| `AccessRoleGranted` | Alta por invitación | `AuditLog` `EQUIPO_ALTA` | Reconstruible |
| `AccessRoleChanged` | Cambia el rol principal | `EQUIPO_ROL_CAMBIADO` | Reconstruible. Guarda el **nombre** del rol y no el código: si se renombra, se pierde la continuidad (§28.G) |
| `AccessProfileAdded` | Se suma un perfil | `EQUIPO_PERFIL_SUMADO` y `MembershipPerfil` | Reconstruible |
| `AccessProfileRemoved` | Se quita | `EQUIPO_PERFIL_QUITADO` o `bajaAt` | Reconstruible |
| `AccessProfileExpired` | Vence | `MembershipPerfil.hasta` | Reconstruible, no hay fila de auditoría |
| `AccessDelegationChanged` | Se habilita o no a un Administrador | `EQUIPO_DELEGACION_ROLES` | Reconstruible |
| `AccessSuspended`, `AccessReactivated`, `AccessEnded` | Suspensión, reactivación, baja | `EQUIPO_SUSPENDIDO`, `EQUIPO_REACTIVADO`, `EQUIPO_BAJA` | Reconstruible; dueño: SPEC-IAM-001 |
| `BusinessRoleRequested`, `BusinessRoleAnswered` | Pedido a Wapsell | `PedidoWapsell` | Reconstruible |
| `BusinessRoleCreated`, `BusinessRoleEdited`, `BusinessRoleRetired` | Diseño | `PLATFORM_ROL_DISENADO`, `PLATFORM_ROL_BAJA` | Reconstruible. Crear y editar comparten acción: se distinguen porque crear no tiene valores anteriores |
| `AccessDenied` | Un 403 por falta de permiso | No se guarda | PROPUESTO, agregado por permiso y rol, sin persona (D-IAM-05 A) |
| `AccesoCambiado` (interno) | Cualquier cambio que afecte a alguien conectado | — | PROPUESTO (D-IAM4-09) |

## 26. Arquitectura frontend

| Pieza | Archivo | Rol |
|---|---|---|
| Sesión con permisos | `_business.tsx:47` | Carga rol, perfiles y permisos en el loader del panel |
| ¿Puede verlo? | `viewer.ts:25` | Con rol guardado o perfiles mira permisos; con rol fijo, el nombre |
| Menú | `AppShell.tsx:294` | Muestra solo lo que la persona puede abrir |
| Opciones del equipo | `utils/team.ts` | Espejo de las reglas de la API, para no ofrecer lo que va a rechazar |
| Pantalla de roles | `utils/roles.ts` | Arma columnas y familias |

Dos reglas de diseño:

- **El panel oculta; la API decide.** Un botón que falta no es seguridad.
- **Una sola fuente.** El panel repite reglas de la API a mano (`canChangeStatus`, `canRemove`, `roleOptionsFor`). PROPUESTO: que `GET /memberships` mande qué acciones puede hacer quien mira sobre cada persona, y el panel solo las pinte.

## 27. Especificación de vistas y navegación

### 27.1 Catálogo de vistas

| ID | Vista | Ruta | Quién | Estado |
|---|---|---|---|---|
| IAM4-V01 | Equipo: roles y perfiles | `/panel/equipo` | `USERS_VIEW` | EXISTENTE, con cambios propuestos |
| IAM4-V02 | Roles y permisos | `/panel/roles` | `USERS_VIEW` | EXISTENTE, con cambios propuestos |
| IAM4-V03 | Cambiar rol o sumar un perfil | Panel lateral de V01 | Owner, Admin habilitado | EXISTENTE como formulario en «Más acciones»; PROPUESTO como panel lateral |
| IAM4-V04 | Qué puede hacer esta persona | `/panel/equipo/:membershipId` | `USERS_VIEW` | PROPUESTO |
| IAM4-V05 | Invitar con un rol | Tarjeta de V01 | Owner, Admin habilitado | EXISTENTE, con cambios propuestos |
| IAM4-V06 | Mi rol | `/panel/perfil` y encabezado | Toda persona del equipo | EXISTENTE, con cambios propuestos |
| IAM4-V07 | Roles de un negocio | Consola, `/:lang/platform-admin/negocios/:id/roles` | `PLATFORM_BUSINESSES_VIEW` y `_MANAGE` | EXISTENTE, con cambios propuestos |
| IAM4-V08 | Pedir un rol a Wapsell | `/panel/pedidos-wapsell` | Owner | EXISTENTE, con cambios propuestos |

El historial no necesita vista propia: es Auditoría con el tema «equipo» (`/panel/auditoria?tema=equipo`), y V01 y V04 enlazan ahí.

### 27.2 Mapa de navegación

```mermaid
flowchart LR
  MENU["Barra lateral<br/>Colaboradores"] --> V01["IAM4-V01 Equipo"]
  MENU --> V02["IAM4-V02 Roles y permisos"]
  V01 --> V05["IAM4-V05 Invitar con un rol"]
  V01 --> V03["IAM4-V03 Cambiar rol o sumar perfil"]
  V01 --> V04["IAM4-V04 Qué puede hacer"]
  V04 --> V03
  V02 --> V08["IAM4-V08 Pedir un rol a Wapsell"]
  V04 --> AUD["Auditoría, tema equipo"]
  AVATAR["Avatar del encabezado"] --> V06["IAM4-V06 Mi rol"]
  V08 -.->|"Wapsell responde"| V07["IAM4-V07 Roles de un negocio (consola)"]
  V07 -.->|"el rol aparece para dar"| V03
```

### 27.3 Flujo entre vistas: sumar un perfil

```mermaid
flowchart TD
  A["V01 Equipo"] -->|"Sumar perfil"| B["V03: elegir perfil"]
  B --> C["V03: qué va a poder hacer de más"]
  C --> D{"¿Riesgo nuevo?"}
  D -->|no| F["Confirmar"]
  D -->|sí| E["V03: aviso y motivo"]
  E --> F
  F -->|"200"| G["V01 con el perfil nuevo<br/>y «Listo: sumamos …»"]
  F -->|"409 cambió"| A
  F -->|"403"| H["V03 con el error"]
```

### 27.4 User journey

```mermaid
journey
  title Cubrir las vacaciones del cajero
  section Decidir
    Abre Equipo: 5: Owner
    Busca a Ana y mira qué puede hacer: 4: Owner
  section Dar
    Suma Administrador de caja hasta el 15: 5: Owner
    Lee el aviso y escribe el motivo: 3: Owner
  section Usar
    El menú muestra Caja sin volver a entrar: 5: Ana
    Cierra la caja: 5: Ana
  section Terminar
    El 16 Caja ya no aparece: 5: Ana, Owner
```

### 27.5 Wireflow

```mermaid
flowchart LR
  subgraph W1["V01 Equipo"]
    A1["Ana Pérez<br/>Vendedor<br/>+ Agente de mensajería"]
    A2["[Qué puede hacer] [Cambiar rol o perfiles]"]
  end
  subgraph W2["V03 panel lateral"]
    B1["Rol principal: Vendedor ▾"]
    B2["Perfiles: Agente de mensajería ✕"]
    B3["Sumar: Administrador de caja ▾ · Hasta 15/01"]
    B4["Va a poder además: corregir diferencias, retirar dinero"]
    B5["⚠ Puede cerrar la caja y aprobar su propia diferencia. Motivo: ____"]
    B6["[Guardar]"]
  end
  subgraph W3["V04 Qué puede hacer"]
    C1["Caja: abrir, cerrar, gastos · de Vendedor"]
    C2["Caja: corregir, retirar · de Administrador de caja, hasta 15/01"]
  end
  W1 --> W2 --> W1
  W1 --> W3
```

### 27.6 Estados de pantalla (V03)

```mermaid
stateDiagram-v2
  [*] --> Cargando
  Cargando --> Listo : llegan roles asignables
  Cargando --> SinPermiso : 403
  Cargando --> Error : falla la carga
  Listo --> ConRiesgo : la elección suma un riesgo
  ConRiesgo --> Listo : cambia la elección
  ConRiesgo --> Guardando : motivo escrito
  Listo --> Guardando : confirmar
  Guardando --> Exito : 200
  Guardando --> Conflicto : 409, cambió mientras tanto
  Guardando --> ConRiesgo : 409 COMBINACION_RIESGOSA
  Conflicto --> Cargando : recargar
  Exito --> [*]
```

### 27.7 Fichas de las vistas

#### IAM4-V01 — Equipo: roles y perfiles

EXISTENTE. Los cambios propuestos están marcados. El resto de la pantalla (legajos, invitaciones, traspaso, MFA) es de SPEC-IAM-001 y SPEC-ORG-001.

| Campo | Especificación |
|---|---|
| Objetivo | Ver quién trabaja en el negocio, con qué rol y qué perfiles, y llegar a cambiarlo |
| Proceso y caso | P-IAM4-03 a 06; UC-IAM4-02 a 06, 10 |
| Actor y permisos | Ver: `USERS_VIEW`. Gestionar: `USERS_MANAGE`, más BR-IAM4-007 a 020 |
| Entrada y navegación | Colaboradores › Equipo. Sale a V03, V04, V05 y a Auditoría › equipo |
| Layout | `.ws-page.ws-page--wide`; `PageHeader` (eyebrow «Colaboradores», título «Equipo», lead); `KpiCards` con 4 tarjetas; invitación, tabla del equipo e invitaciones. PROPUESTO: `FilterBar` y `.ws-workspace`, con la ficha de la persona elegida a la derecha |
| Componentes | `PageHeader`, `KpiCards`, `.ws-table`, `<details>` «Más acciones». PROPUESTO: `StatusPill`, `FilterBar`, `Pagination` |
| Campos y datos | Nombre, mail, rol principal, «+ perfil (hasta el …)», estado, legajo. En «Más acciones», la nota de riesgo, solo para el Owner |
| Acciones | Cambiar rol, Sumar perfil, Quitar perfil, Permitir asignar roles, Suspender, Reactivar. PROPUESTO: «Qué puede hacer» (V04) y filtrar por rol o perfil |
| Validaciones | Las opciones ya vienen filtradas por lo que puede dar quien mira; la API vuelve a controlar |
| Estados | Carga: navegación de React Router. Vacío: no hay, siempre está el Owner. Sin permiso: «Solo el Owner y los administradores ven el equipo.» Error: `.ws-alert`. Éxito: «Listo: sumamos «Cajero» hasta el 15/1/2027. Ya puede usarlo.» |
| Habilitado y deshabilitado | Botones deshabilitados mientras guarda. Sin acciones sobre uno mismo ni sobre el Owner. Personas de baja: al final, sin acciones. PROPUESTO (D-IAM4-08 A): Suspender a un Administrador lo ve solo el Owner |
| Confirmaciones y mensajes | Confirma cambiar de rol y suspender. PROPUESTO: confirmar también quitar un perfil, porque corta un acceso en el acto |
| Modales y formularios | Hoy formularios en línea; PROPUESTO: panel lateral V03 |
| Endpoints | `GET /memberships`, `GET /memberships/roles-asignables`, `GET /invitaciones`, y los de §24.1 |
| Eventos de negocio | `AccessRoleChanged`, `AccessProfileAdded`, `AccessProfileRemoved`, `AccessDelegationChanged`, `AccessSuspended` |
| Eventos de PI | Los mismos, con `source = panel` (§28). Visita de pantalla `/equipo` |
| Responsive y accesibilidad | Menos de 1280 px, una columna; en celular la tabla hace scroll dentro de `.ws-table-wrap`. Nombre accesible en «Quitar perfil» con la persona y el perfil (ya está). Foco visible; `<output>` en lugar de `role="status"` |
| Criterios de aceptación | AC-1 cada perfil vigente se ve con su fecha; AC-2 uno vencido no se ve; AC-3 el riesgo lo ve solo el Owner; AC-4 quien no puede dar roles no ve el selector; AC-5 L1–L20 en ✅ o N/A |

Flujo: Tocar «Quitar perfil» → confirmar → `POST …/perfiles/:id/baja` → BR-IAM4-013, 018 → `bajaAt` y auditoría → 200 → la fila se actualiza → `AccessProfileRemoved`.

#### IAM4-V02 — Roles y permisos

EXISTENTE, solo lectura.

| Campo | Especificación |
|---|---|
| Objetivo | Entender qué hace cada rol y cada perfil antes de darlo |
| Proceso y caso | Consulta. Apoya P-IAM4-02 a 04 |
| Actor y permisos | `USERS_VIEW`. Las columnas de roles guardados y los perfiles salen solo para quien tiene `USERS_MANAGE` |
| Entrada y navegación | Colaboradores › Roles y permisos. Enlace a V08. PROPUESTO: el enlace se muestra solo al Owner, porque al resto V08 lo rechaza |
| Layout | PROPUESTO: `.ws-page.ws-page--wide` (hoy no tiene contenedor). `PageHeader`; resumen por área; perfiles por familia; una tabla por área |
| Componentes | `PageHeader`, `.ws-table--roles`, etiquetas de nivel, `<details>` por perfil |
| Campos y datos | Área, permiso en palabras, nivel, si es sensible, ✓ por rol; «3 de 5» en el resumen. PROPUESTO: ⚠ en los roles que traen una combinación riesgosa, y cuánta gente tiene cada uno |
| Acciones | Abrir y cerrar perfiles. PROPUESTO: buscar un permiso («¿quién puede anular una venta?») |
| Validaciones | Ninguna: no escribe |
| Estados | Carga: navegación. Vacío: un negocio en plan Negocio no ve perfiles; PROPUESTO: decir que vienen desde Cadena. Error: falla la página si no hay catálogo; si fallan los roles guardados, se muestran los fijos. Éxito: no aplica |
| Habilitado y deshabilitado | No aplica |
| Confirmaciones y mensajes | «Esto es lo que hoy puede hacer cada rol. Los das desde Equipo; si necesitás cambiar uno, lo arma Wapsell.» PROPUESTO (D-IAM4-02): `INVENTORY_MOVE` deja de mostrarse |
| Modales y formularios | Ninguno |
| Endpoints | `GET /memberships/roles`, `GET /memberships/roles-asignables` |
| Eventos de negocio | Ninguno |
| Eventos de PI | Visita de pantalla `/roles` |
| Responsive y accesibilidad | Scroll horizontal dentro de la tabla; primera columna como `<th scope="row">`; ✓ con texto accesible «Sí» |
| Criterios de aceptación | AC-1 los 56 permisos aparecen una sola vez; AC-2 lo que se ve coincide con lo que decide la API; AC-3 tiene `.ws-page` y `lead` |

Flujo: Abrir la pestaña → sin validación → `GET /memberships/roles` → matriz del código → lectura → tablas por área → visita de pantalla.

#### IAM4-V03 — Cambiar rol o sumar un perfil

EXISTENTE como formularios dentro de «Más acciones»; PROPUESTO como un solo panel lateral.

| Campo | Especificación |
|---|---|
| Objetivo | Cambiar lo que puede hacer una persona sabiendo qué gana, qué pierde y qué riesgo crea |
| Proceso y caso | P-IAM4-03, 04 y 05; UC-IAM4-02 a 06 |
| Actor y permisos | Owner, o Administrador habilitado dentro de lo que él tiene |
| Entrada y navegación | V01 o V04, «Cambiar rol o perfiles». Vuelve a donde estaba |
| Layout | Panel lateral de 480 px desde 1024 px; pantalla completa en celular. Arriba la persona; después rol principal, perfiles actuales, sumar uno, diferencia y botones |
| Componentes | `.ws-field`, selector con grupos por familia, lista de perfiles con quitar, resumen de diferencia, aviso de riesgo |
| Campos y datos | Rol principal; perfil a sumar; «Hasta (opcional)», solo el Owner; motivo. PROPUESTO: «Va a poder además: …» y «Deja de poder: …» en palabras |
| Acciones | Guardar, Cancelar, Quitar perfil |
| Validaciones | Una sola elección; fecha de hoy en adelante; motivo de 5 a 500 letras cuando hay riesgo nuevo. PROPUESTO: pedir el motivo antes de enviar y no después del 409 |
| Estados | Ver §27.6. Vacío: «No hay perfiles para sumarle: ya tiene los que podés dar.» |
| Habilitado y deshabilitado | Guardar deshabilitado sin cambios, sin motivo cuando hace falta o mientras guarda. Owner y Administrador: sin la parte de perfiles, con la explicación |
| Confirmaciones y mensajes | Pasar a Administrador: «Va a poder hacer casi todo. Se le quitan los perfiles sumados.» Riesgo: la frase de la API |
| Modales y formularios | Este panel. Sin modal encima |
| Endpoints | `GET /memberships/roles-asignables`, `PATCH …/rol`, `POST …/perfiles`, `POST …/perfiles/:id/baja` |
| Eventos de negocio | `AccessRoleChanged`, `AccessProfileAdded`, `AccessProfileRemoved` |
| Eventos de PI | Los mismos; `result = rejected` cuando la API dice que no, con el motivo del rechazo y sin el texto escrito |
| Responsive y accesibilidad | El foco entra al abrir y vuelve al botón al cerrar; Escape cierra; el aviso de riesgo es `role="alert"`; campos con `<label>` |
| Criterios de aceptación | AC-1 la diferencia coincide con lo que después permite la API; AC-2 no se guarda un riesgo nuevo sin motivo; AC-3 un 409 por cambio simultáneo recarga sin perder lo elegido; AC-4 un Administrador no ve fecha ni motivo |

Flujo: Elegir perfil → ¿fecha y motivo válidos? → `POST /memberships/:id/perfiles` → BR-IAM4-010, 013 a 020 → `MembershipPerfil` y auditoría en una transacción → 201 con nombre y fin → V01 actualizada y aviso → `AccessProfileAdded`.

#### IAM4-V04 — Qué puede hacer esta persona

PROPUESTO. Contesta la pregunta que hoy no tiene pantalla.

| Campo | Especificación |
|---|---|
| Objetivo | Ver todo lo que puede hacer una persona, y por qué |
| Proceso y caso | Consulta. UC-IAM4-09 |
| Actor y permisos | `USERS_VIEW`. Los riesgos, solo el Owner |
| Entrada y navegación | V01, «Qué puede hacer». Sale a V03 y a Auditoría › equipo |
| Layout | `.ws-page` (1200 px, detalle de una entidad); `PageHeader` con eyebrow «Colaboradores · Equipo», título con el nombre; `KpiCards` con 4 tarjetas; `.ws-workspace`: a la izquierda los permisos por área, a la derecha rol, perfiles, sucursales e historial corto |
| Componentes | `PageHeader`, `KpiCards`, `.ws-table`, `StatusPill`, `.ws-chip` para filtrar |
| Campos y datos | KPIs: permisos que tiene (azul), sensibles (amarillo), perfiles vigentes (neutro), riesgos (rojo, solo el Owner). Por permiso: qué deja hacer, nivel, de qué rol o perfil sale y hasta cuándo |
| Acciones | Filtrar: Todo, Sensibles, Por vencer. «Cambiar rol o perfiles». «Ver historial» |
| Validaciones | Ninguna: no escribe |
| Estados | Carga: `aria-busy`. Vacío: «No puede hacer nada todavía: su rol se dio de baja. Dale uno nuevo.» Error: `.ws-alert` y reintentar. Persona de baja: encabezado en gris, sin acciones |
| Habilitado y deshabilitado | «Cambiar rol o perfiles» solo si quien mira puede hacerlo |
| Confirmaciones y mensajes | Ninguna |
| Modales y formularios | Abre V03 |
| Endpoints | `GET /memberships/:id/permisos` (§24.3) |
| Eventos de negocio | Ninguno |
| Eventos de PI | Visita de pantalla `/equipo/persona`, sin guardar a quién se miró |
| Responsive y accesibilidad | Menos de 1280 px, una columna con rol y perfiles arriba; encabezados por área; el origen es texto y no solo color |
| Criterios de aceptación | AC-1 la lista es igual a `permisosRol` de esa persona en `GET /auth/me`; AC-2 un permiso que llega por dos lados muestra los dos; AC-3 un Administrador no ve riesgos; AC-4 404 para alguien de otro negocio |

Flujo: Tocar «Qué puede hacer» → sin validación → `GET /memberships/:id/permisos` → BR-IAM4-014 → lectura → lista por área → visita de pantalla.

#### IAM4-V05 — Invitar con un rol

EXISTENTE como tarjeta de V01. El envío y la activación son de SPEC-IAM-001.

| Campo | Especificación |
|---|---|
| Objetivo | Sumar a alguien con el acceso justo desde el primer día |
| Proceso y caso | P-IAM4-02; UC-IAM4-01 |
| Actor y permisos | Owner o Administrador habilitado |
| Entrada y navegación | Arriba de la tabla en V01 |
| Layout | Tarjeta `.ws-card` con dos campos y un botón |
| Componentes | `.ws-field`, selector con grupos, texto de ayuda según el rol |
| Campos y datos | Mail; rol o perfil, con su explicación debajo |
| Acciones | Mandar invitación; copiar el link si el mail no salió |
| Validaciones | Mail con formato; un rol elegido; cupo de personas del plan |
| Estados | Carga: «Invitando…». Vacío: «Invitar es darle un rol a alguien. El Owner todavía no te habilitó para asignar roles.» Error: `.ws-alert`. Éxito: «Le mandamos la invitación a …» |
| Habilitado y deshabilitado | Deshabilitado mientras invita |
| Confirmaciones y mensajes | «La invitación vence en 7 días. Antes de operar, la persona completa su legajo y vos lo aprobás.» PROPUESTO (D-IAM4-05 A): si el rol trae una combinación riesgosa, avisar antes de mandar |
| Modales y formularios | La tarjeta. PROPUESTO solo con D-IAM4-03 A: perfiles sumados en la invitación |
| Endpoints | `POST /invitaciones` |
| Eventos de negocio | `EQUIPO_INVITACION`; al activar, `AccessRoleGranted` |
| Eventos de PI | `AccessRoleGranted` al activar, con `correlation_id` de la invitación |
| Responsive y accesibilidad | Una columna en celular; ayuda enlazada al selector con `aria-describedby` (PROPUESTO) |
| Criterios de aceptación | AC-1 solo aparecen roles que puede dar; AC-2 si el rol se da de baja antes de activar, la invitación no da otro en su lugar |

Flujo: Mail y rol → formato → `POST /invitaciones` → BR-IAM4-008 a 011, 021 y cupo → `Invitacion` y auditoría → link y mail → aviso → al activar, `AccessRoleGranted`.

#### IAM4-V06 — Mi rol

EXISTENTE: el encabezado y «Mi perfil» muestran «Vendedor + Agente de mensajería».

| Campo | Especificación |
|---|---|
| Objetivo | Que cada persona sepa qué rol tiene y hasta cuándo |
| Proceso y caso | P-IAM4-01 |
| Actor y permisos | Cualquier persona del equipo, sobre sí misma |
| Entrada y navegación | Avatar del encabezado → Mi perfil |
| Layout | `.ws-page`; tarjeta con los datos propios |
| Componentes | Etiqueta del rol en el encabezado; campo de solo lectura. PROPUESTO: lista «Qué podés hacer» por área |
| Campos y datos | Rol principal y perfiles. PROPUESTO: la fecha de fin de cada perfil |
| Acciones | Ninguna sobre el rol: nadie cambia el propio |
| Validaciones | No aplica |
| Estados | Carga: la del panel. Vacío: «Rol del negocio» si no tiene nombre. Error: el de la sesión. PROPUESTO: aviso cuando un perfil vence en 3 días o menos |
| Habilitado y deshabilitado | Solo lectura |
| Confirmaciones y mensajes | PROPUESTO: al cambiar el acceso en vivo, «Cambió lo que podés hacer. Actualizamos tu menú.» |
| Modales y formularios | Ninguno |
| Endpoints | `GET /auth/me` |
| Eventos de negocio | Ninguno |
| Eventos de PI | Ninguno |
| Responsive y accesibilidad | La etiqueta del encabezado se corta con puntos en celular y el texto completo queda accesible (PROPUESTO) |
| Criterios de aceptación | AC-1 el menú y el rol salen de la misma respuesta; AC-2 un perfil vencido no figura |

Flujo: Abrir Mi perfil → sin validación → `GET /auth/me` → BR-IAM4-014 → lectura → rol y perfiles en pantalla → sin evento.

#### IAM4-V07 — Roles de un negocio (consola)

EXISTENTE. Es la pantalla con el aviso equivocado (H-03).

| Campo | Especificación |
|---|---|
| Objetivo | Que Wapsell diseñe los roles que pide un negocio, sin sorpresas para su gente |
| Proceso y caso | P-IAM4-07 y 08; UC-IAM4-07 |
| Actor y permisos | Administrador de plataforma: ver con `PLATFORM_BUSINESSES_VIEW`; escribir con `PLATFORM_BUSINESSES_MANAGE` |
| Entrada y navegación | Consola › Negocios › un negocio › Roles. Vuelve al negocio |
| Layout | `PlatformShell`; alta arriba; una tarjeta por rol con permisos por área |
| Componentes | Formularios y casillas. PROPUESTO: las tarjetas empiezan cerradas; resumen de cambios antes de guardar |
| Campos y datos | Nombre, «Se comporta como», copiar de, permisos, cantidad, tipo (fijo, plantilla, a pedido), de baja. PROPUESTO: personas, perfiles sumados e invitaciones que lo usan; última edición y quién |
| Acciones | Crear, guardar permisos, dar de baja |
| Validaciones | Nombre de 3 a 60; permisos del catálogo; sin nombre de plantilla; sin repetir. PROPUESTO: 409 si otra persona lo cambió (BR-IAM4-026) |
| Estados | Carga: navegación. Vacío: nunca, hay 8 roles desde el alta. Error: mensaje en la tarjeta. Éxito: «Permisos guardados.» |
| Habilitado y deshabilitado | Owner y roles de baja: sin formulario. PROPUESTO (D-IAM4-07 A): los otros cuatro fijos en solo lectura, con «Lo decide la matriz de Wapsell» |
| Confirmaciones y mensajes | PROPUESTO: reemplazar el aviso actual por «Los cambios valen desde el próximo pedido de quien tenga este rol.» Confirmar con «Lo tienen 3 personas. Suma: retirar dinero. Quita: —. Riesgo nuevo: SOD-01.» |
| Modales y formularios | PROPUESTO: confirmación con la diferencia. Dar de baja hoy no pide confirmar; PROPUESTO: que pida |
| Endpoints | §24.2 y, PROPUESTO, `GET …/impacto` |
| Eventos de negocio | `BusinessRoleCreated`, `BusinessRoleEdited`, `BusinessRoleRetired` |
| Eventos de PI | Los mismos, con `source = consola` |
| Responsive y accesibilidad | Uso de escritorio; casillas dentro de `<fieldset>` con `<legend>` (ya está); `<output>` en lugar de `role="status"` |
| Criterios de aceptación | AC-1 el aviso dice la verdad; AC-2 no se guarda sin ver a cuántos afecta; AC-3 el cambio figura en la auditoría del negocio con quién lo hizo; AC-4 no se puede poner un permiso de plataforma |

Flujo: Cambiar casillas → diferencia y confirmación → `PUT …/roles/:rolId` → BR-IAM4-022, 023, 026 → reemplaza permisos y audita en una transacción → 200 → tarjeta actualizada → `BusinessRoleEdited`.

#### IAM4-V08 — Pedir un rol a Wapsell

EXISTENTE. Dueño de la tabla: SPEC-PLT-001; acá se describe su uso para roles.

| Campo | Especificación |
|---|---|
| Objetivo | Que el Owner pida un rol nuevo o un cambio, con palabras suyas |
| Proceso y caso | P-IAM4-07; UC-IAM4-07 |
| Actor y permisos | Owner |
| Entrada y navegación | Ajustes › Pedidos a Wapsell, o desde V02 |
| Layout | PROPUESTO: `.ws-page` (hoy no tiene). Formulario y lista de pedidos |
| Componentes | `.ws-field`, `.ws-card`, lista. PROPUESTO: `StatusPill` |
| Campos y datos | Qué necesitás (cambiar un rol, uno nuevo, otra cosa), título, detalle. PROPUESTO: «Parecido a» con los roles que ya existen |
| Acciones | Enviar |
| Validaciones | Título de 5 a 120; detalle de 10 a 2000 |
| Estados | Carga: botón deshabilitado. Vacío: «Todavía no hiciste pedidos.» Sin permiso: «Solo el Owner hace pedidos a Wapsell.» Éxito: «Listo, Wapsell recibió tu pedido. Te respondemos acá.» Error: `.ws-alert` |
| Habilitado y deshabilitado | Un pedido cerrado no se reabre: se hace otro |
| Confirmaciones y mensajes | PROPUESTO: cuando el rol queda listo, la respuesta enlaza a V03 |
| Modales y formularios | El formulario de la página |
| Endpoints | `GET` y `POST /pedidos-wapsell` |
| Eventos de negocio | `BusinessRoleRequested`, `BusinessRoleAnswered` |
| Eventos de PI | Los mismos: permiten medir cuánto tarda Wapsell en responder |
| Responsive y accesibilidad | Una columna; campos con `<label>` |
| Criterios de aceptación | AC-1 solo el Owner los ve; AC-2 la respuesta aparece en la misma página; AC-3 tiene `.ws-page` |

Flujo: Escribir el pedido → largos mínimos → `POST /pedidos-wapsell` → ser Owner → `PedidoWapsell` y auditoría → 201 → aparece en la lista → `BusinessRoleRequested`.

### 27.8 Conformidad con `panel-layout`

Medida leyendo el código en `d42289d1`, sin capturas.

| Vista | Lo que no cumple hoy | Regla |
|---|---|---|
| IAM4-V01 | Estados con `.ws-chip--*` en lugar de `StatusPill` (`_business.panel.equipo.tsx:588`); `role="status"` en el aviso (`_business.panel.equipo.tsx:404`); contenedor `.ws-team` en lugar de `.ws-workspace`; sin `FilterBar` ni `Pagination` | L18/N-06, L20/N-02, L8/N-11, L7, L10 |
| IAM4-V02 | Sin `.ws-page` (N-08); sin `lead` | L17, L2 |
| IAM4-V07 | Usa Tailwind y `role="status"`. Es la consola, fuera del panel: el marco no la alcanza hoy | Informado |
| IAM4-V08 | Sin `.ws-page` (N-08); estados con chip | L17, L18 |

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura

Los eventos de §25 se reconstruyen **desde lo que ya se guarda**, sin tablas nuevas: `AuditLog` (tema «equipo» y acciones `PLATFORM_ROL_*`), `MembershipPerfil` y `PedidoWapsell`. Es el mismo patrón de Colaboraciones, Atribución y Liquidaciones (`collaborations-event-log.ts:2`). Cuando exista el outbox de D2, los mismos nombres salen por ahí (D-IAM-05 A). Archivos propuestos: `process-intelligence/access-event-log.ts` y `access-process.service.ts` (D-IAM4-11).

Qué es cada cosa:

| Tipo | Ejemplo | Va a PI |
|---|---|---|
| Evento de negocio | `AccessProfileAdded` | Sí |
| Evento de proceso | El paso «Owner confirmó el riesgo» dentro de P-IAM4-04 | Sí, como actividad |
| Log técnico | `authz.business-roles.divergence` | No: lo usa D-PRO-01 |
| Métrica de infraestructura | Duración del guard | No |

### 28.B Contrato canónico

| Campo | En este dominio |
|---|---|
| `tenant_id` | `businessId` |
| `process_id` | `P-IAM4-04`, etc. |
| `process_instance_id` | Acceso de una persona: `membershipId`. Rol a medida: `PedidoWapsell.id`, o `rolId` si nadie lo pidió |
| `process_version` | `1`; sube si cambian los pasos de §13 |
| `activity_id` | El nombre del evento |
| `event_id` | `AuditLog:<id>`; para un vencimiento, `MembershipPerfil:<id>:expired` |
| `entity_type` | `Membership`, `MembershipPerfil` o `RolNegocio` |
| `entity_id` | Su id |
| `previous_state` | Códigos de roles antes, ordenados: `VENDEDOR` |
| `current_state` | Códigos después: `VENDEDOR+ADMINISTRADOR_DE_CAJA` |
| `occurred_at` | `AuditLog.fechaHora`; en un vencimiento, `hasta` |
| `recorded_at` | `AuditLog.createdAt` |
| `actor_id` | Quien lo hizo; vacío si fue el sistema. Al analizar se usa el papel (Owner, Administrador, Wapsell, Sistema), no la persona |
| `correlation_id` | La invitación o el pedido que lo originó; si no hay, el de la request |
| `causation_id` | El evento que lo causó. Ejemplo: pasar a Administrador causa los `AccessProfileRemoved` |
| `result` | `ok` o `rejected` |
| `source` | `panel`, `consola` o `sistema` |

### 28.C Casos de análisis

| Pregunta | Cómo se contesta |
|---|---|
| ¿Cuánto tarda alguien en tener el acceso que necesita? | De la invitación al alta, y del alta al primer perfil |
| ¿Cuánto tarda Wapsell en entregar un rol a medida? | `BusinessRoleRequested` → `BusinessRoleAnswered` |
| ¿Qué roles y perfiles se usan y cuáles no? | Personas vigentes por código |
| ¿Cuántas combinaciones riesgosas se aceptan, y cuáles? | `AccessProfileAdded` con `riesgos` |
| ¿Cuántos reemplazos terminan solos y cuántos hay que quitar a mano? | `Expired` contra `Removed` |
| ¿Qué le falta a cada rol? | `AccessDenied` agregado por permiso y rol |
| ¿Cuánto retrabajo hay? | Cambios de rol de la misma persona en 7 días |
| ¿Se cumplen las reglas? | §28.E |

### 28.D Data Mining

| Caso | Qué busca | Cuidado |
|---|---|---|
| Patrones | Qué perfiles se dan juntos seguido: candidatos a perfil nuevo | Con pocos negocios, una coincidencia no es un patrón: mínimo 20 negocios |
| Agrupamiento | Negocios con equipos parecidos, para sugerir una configuración inicial | Agrupa negocios, no personas |
| Anomalías | Muchos cambios de acceso en poco tiempo en un negocio | Alerta sobre el proceso, nunca sobre una persona (D-CASH-20) |
| Predicción | No se propone. No hay volumen ni un resultado que justifique predecir | — |

No se propone ningún puntaje de riesgo de personas. Que alguien tenga una combinación riesgosa **no** indica que haya hecho algo mal.

### 28.E Process Mining

- **Discovery:** el recorrido real de cada `membershipId`, de la invitación a la baja.
- **Variantes:** invitación → alta → perfil; invitación → alta → cambio de rol → perfil; etc.
- **Conformance** contra los BPMN de §40. Lo que no debería aparecer: una actividad después de `AccessEnded` en la misma membresía; un riesgo nuevo sin motivo; un `AccessProfileAdded` de un Administrador con fecha de fin; un rol a medida dado de baja con gente.
- **Actividades omitidas:** altas que nunca pasaron por legajo aprobado (dueño: SPEC-ORG-001).
- **Cuellos de botella:** la espera de Wapsell en P-IAM4-07 y la del Owner en la aprobación.

### 28.F Visualización

V01 y V04 muestran estado, no métricas. Los análisis van en el módulo transversal de Process Intelligence, hoy en la consola de plataforma. Este dominio no guarda modelos ni tableros.

### 28.G Gobierno de datos

| Tema | Regla |
|---|---|
| Idempotencia y duplicados | `event_id` estable: releer no duplica |
| Orden | `occurred_at`; lo escrito en la misma transacción se ordena por causa |
| Eventos tardíos | No hay: se leen de la base. El vencimiento aparece cuando pasa la fecha |
| Calidad | **Hueco:** `EQUIPO_ROL_CAMBIADO` y `EQUIPO_PERFIL_SUMADO` guardan el nombre del rol, que puede cambiar. PROPUESTO: sumar `rolCodigo` a la auditoría, sin migración. Lo anterior se completa por nombre y se marca «inferido» |
| Identidad | `EQUIPO_ALTA` guarda el id de `Usuario`, no el de la membresía: se une por `User.usuarioId` |
| Retención | La de la auditoría |
| Aislamiento | Cliente acotado al negocio y RLS; los análisis entre negocios, solo agregados |
| Datos personales | Ni nombres, ni mails, ni el texto del motivo salen del registro |
| Versionado | `process_version`; un nombre de evento no cambia de significado |
| Consistencia | El cambio y su auditoría van en la misma transacción. Excepción de hoy: suspender y reactivar auditan después de guardar (`membership-revocation.service.ts:219`) |

## 29. Seguridad y aislamiento multi-tenant

| Control | Estado |
|---|---|
| Falla cerrado en todo lo desconocido: permiso, rol, ruta sin declarar, rol ilegible | EXISTENTE |
| RLS y claves compuestas con `businessId` en `RolNegocio`, `RolNegocioPermiso` y `MembershipPerfil` | EXISTENTE |
| Un rol de otro negocio da 404, en la API y en la base | EXISTENTE (`p69`, `p70`) |
| Nadie escala sus propios permisos: ni el propio rol, ni más de lo que tiene, ni gestionar el equipo sin el Owner | EXISTENTE |
| Segundo factor para la consola | EXISTENTE (OR-B4-073) |
| Revocación inmediata en HTTP | EXISTENTE |
| Revocación en la conexión en vivo | D-IAM4-09 |
| OWASP A01, control de acceso roto | Prueba de cobertura de rutas y pruebas de aislamiento |
| Registro de intentos denegados | PROPUESTO, agregado |

## 30. Integridad transaccional y concurrencia

| Caso | Cómo se resuelve |
|---|---|
| Dos personas cambian el rol de Ana a la vez | Comparar y guardar: la segunda recibe 409 |
| Dos perfiles a la vez a la misma persona | Se toma la fila de la membresía; el segundo ve lo que sumó el primero y recalcula el riesgo |
| El mismo perfil dos veces | Índice único parcial |
| Se invita con un rol que se da de baja antes de activar | La activación lo revisa dentro de la transacción y la rechaza |
| La fila de un perfil se crea dos veces a la vez | `skipDuplicates` y código único |
| Wapsell edita un rol mientras alguien opera | Borra y vuelve a crear los permisos en una transacción; un pedido ve los viejos o los nuevos, nunca la mitad |
| Dos personas de Wapsell editan el mismo rol | Hoy gana la última, sin aviso. PROPUESTO: 409 (BR-IAM4-026) |
| El plan baja mientras se da un perfil | Se lee el plan al darlo |

## 31. Auditoría y trazabilidad

Todo queda en la auditoría del negocio, con tema «equipo» o «plataforma». El Owner ve todo; el resto, lo propio (OR-B4-041).

| Acción | Qué guarda | Falta |
|---|---|---|
| `EQUIPO_INVITACION`, `EQUIPO_ALTA` | Mail, rol | Código del rol |
| `EQUIPO_ROL_CAMBIADO` | Rol antes y después, motivo, riesgos, perfiles que terminaron | Código del rol |
| `EQUIPO_PERFIL_SUMADO` | Perfil, hasta, motivo, riesgos | Código del perfil |
| `EQUIPO_PERFIL_QUITADO` | Perfil | Motivo (hoy no se pide, a propósito: solo reduce) |
| `EQUIPO_DELEGACION_ROLES` | Habilitado o no | Valor anterior |
| `PLATFORM_ROL_DISENADO`, `PLATFORM_ROL_BAJA` | Permisos antes y después, y quién de Wapsell | A cuántas personas afectó |

Un vencimiento no deja fila: se deduce de la fecha del alta. PROPUESTO: que la Actividad de la persona (V04) lo muestre igual.

## 32. Observabilidad y métricas

| Señal | Para qué | Estado |
|---|---|---|
| `authz.business-roles.divergence` | Medir los 14 días de D-PRO-01 | EXISTENTE; falta un conteo diario y una fecha de inicio |
| 403 por permiso y rol | Encontrar roles que quedaron cortos, o una ruta mal declarada después de un deploy | PROPUESTO |
| Personas con rol guardado o perfiles, por negocio | Uso de la función | PROPUESTO, desde el mapa de uso |
| Tiempo del guard (p95) | Que leer rol y perfiles no demore cada pedido | PROPUESTO |
| Conexiones en vivo cerradas por cambio de acceso | Verificar D-IAM4-09 | PROPUESTO |

Alerta sugerida: el 403 de un permiso se triplica en una hora respecto de la misma hora de la semana anterior.

## 33. Requisitos no funcionales

| ID | Requisito | Medida |
|---|---|---|
| RNF-IAM4-01 | Un cambio de acceso vale en el pedido siguiente | 0 pedidos permitidos después del 200 |
| RNF-IAM4-02 | Un acceso quitado cierra la conexión en vivo | 2 segundos o menos (PROPUESTO) |
| RNF-IAM4-03 | Resolver permisos no demora el pedido | Una consulta; 15 ms p95 (PROPUESTO, a medir) |
| RNF-IAM4-04 | Hasta 10 perfiles por persona sin degradar | Prueba de carga (PROPUESTO). Hoy no hay tope |
| RNF-IAM4-05 | Contraste AA y uso completo con teclado en V03 y V04 | Revisión de `panel-layout` |
| RNF-IAM4-06 | La lista del panel y la de la API no se contradicen | Prueba de igualdad por rol |

## 34. Testing y estrategia QA

| Nivel | Qué cubre hoy | Qué falta |
|---|---|---|
| Unitario, API | `canonical-permissions`, `authorization-engine`, `role-templates`, `role-library`, `role-catalog`, `risky-combinations`, `role-grants`, `role-assignment`, `team-profiles`, `team-management` | Un permiso nuevo sin destino declarado (BR-IAM4-027); Anexo A contra el código (D-IAM4-13) |
| Cobertura de rutas | `endpoint-policy-coverage` | — |
| Integración | `p29` plantillas, `p31` diseño, `p69` roles asignables, `p70` varios perfiles | Casos de D-IAM4-08; editar un rol con gente; 409 de la consola |
| Conexión en vivo | `membership-revocation` | Casos de D-IAM4-09 |
| Panel | `nav-roles`, `stored-roles`, `team-management`, `roles-view`, `roles-design` | V03 con diferencia y riesgo; V04 |
| Por perfil | — | Recorrer las rutas con cada uno de los 21 perfiles y comparar con el Anexo B (estaba pedido en 05b §8, P2) |
| Seguridad | Aislamiento en `p69` y `p70` | Intento de escalar por cada camino de §6.2 |

No se corrió ninguna prueba para escribir este documento.

## 35. Criterios UAT

| ID | Prueba | Resultado esperado | Hoy |
|---|---|---|---|
| UAT-IAM4-01 | Dar «Cajero» y entrar como esa persona | Ve Ventas y Caja; no ve Compras ni Precios | Debería pasar |
| UAT-IAM4-02 | Sumarle «Agente de mensajería» con la sesión abierta | Al recargar la página aparece Mensajería, sin volver a ingresar | Debería pasar |
| UAT-IAM4-03 | Sumar «Administrador de caja» a un Vendedor sin motivo | Avisa el riesgo y no guarda | Debería pasar |
| UAT-IAM4-04 | Perfil hasta hoy | Mañana ya no puede | Debería pasar |
| UAT-IAM4-05 | Dar de baja a alguien conectado | No recibe nada más | Se define con D-IAM4-09 |
| UAT-IAM4-06 | Quitar «Supervisor de mensajería» a alguien conectado | Deja de ver conversaciones ajenas | Se define con D-IAM4-09 |
| UAT-IAM4-07 | Suspender a un Administrador | Solo quien corresponda puede | Se define con D-IAM4-08 |
| UAT-IAM4-08 | Wapsell edita un rol que tiene gente | Ve a cuántos afecta antes de guardar | **Falla** (H-03, H-14) |
| UAT-IAM4-09 | «Responsable de creadores» abre Campañas | Ve las campañas | **Falla** (H-05) |
| UAT-IAM4-10 | Rechazar o aprobar el legajo de alguien con sesión abierta | Se aplica en el acto | Se define con D-IAM4-10 |

## 36. Migración y compatibilidad

Este documento no cambia la base. El plan propuesto, cada etapa en su PR y con su OK:

| Etapa | Qué | Migración | Depende de |
|---|---|---|---|
| 1. Reglas de acceso | Aviso único de cambio de acceso; quién suspende a un Administrador; de dónde se lee el legajo; texto de la consola (H-03) | No | D-IAM4-08, 09, 10. El texto de H-03 no necesita decisión |
| 2. Perfiles al día | Permisos de la Red en los perfiles; resolver `INVENTORY_MOVE`; prueba de permiso sin destino | No para el código. Sí, solo datos, para los negocios que ya crearon esas filas | D-IAM4-01, 02, 06 |
| 3. Ver y dar mejor | V03 como panel lateral, V04, riesgo al dar un rol solo, impacto en la consola, marco de V01 y V02 | No | D-IAM4-03, 05, 07 |
| 4. Encender los fijos guardados | Medir 14 días; la fila decide para los cinco, con vuelta atrás por variable | No | D-PRO-01 A; leer los registros de producción con el OK del Owner |
| 5. Alcance por sucursal | `PerfilAlcance` | Sí, solo agrega | D-IAM4-04; abrir una segunda sucursal (SSD-SUC-001) |

Compatibilidad: los contratos solo agregan campos. Una sesión vieja sigue valiendo, porque los permisos no viajan en ella.

Vuelta atrás: etapas 1 a 3, revertir el PR. Etapa 4, la variable. Etapa 5, la tabla queda vacía y nadie la lee.

Documentos que quedan para actualizar, cada uno en su PR: 05-AUTHORIZATION-SPEC (14 permisos que faltan), 05b (estado de P3), SPEC-IAM-001 (§6, IAM-V07, IAM-V09, BR-IAM-006, BR-IAM-025, R-IAM-03, tablas de §19) y OR-B4-060 en el registro.

## 37. Riesgos y decisiones pendientes

### 37.1 Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-IAM4-01 | Quitar un acceso sin una regla única lleva a que cada canal lo resuelva a su manera | Etapa 1, primera en el plan |
| R-IAM4-02 | Un negocio chico acepta todos los avisos sin leerlos | Aviso corto, en palabras, solo cuando el riesgo es nuevo; medir cuántos se aceptan |
| R-IAM4-03 | 28 opciones para elegir confunden más de lo que ayudan | Grupos por familia, explicación al elegir; revisar con PI cuáles no usa nadie |
| R-IAM4-04 | Encender los roles fijos guardados le cambia el acceso a alguien | 14 días sin diferencias y vuelta atrás |
| R-IAM4-05 | Un permiso `_VIEW` nuevo entra solo en «Auditor interno» y «Administrador de reportes», porque se arman con todos los `_VIEW` (`role-library.ts:29`) | Está bien para quien mira todo; la prueba de BR-IAM4-027 lo deja a la vista |
| R-IAM4-06 | «Roles a medida» se promete en Franquicia, pero la consola deja diseñarlos para cualquier plan | Es una decisión manual de Wapsell; se informa en la consola (V07) |
| R-IAM4-07 | Cerrar la conexión en vivo corta un chat a mitad de camino | El panel se reconecta solo y conserva el borrador |

### 37.2 Decisiones

Todas **PENDIENTES**. La columna «Sugerida» es una recomendación, no una aprobación.

| ID | Pregunta | A | B | C | Sugerida |
|---|---|---|---|---|---|
| D-IAM4-01 | ¿Qué permisos de la Red suman los perfiles de creadores? | «Responsable de creadores» suma ver campañas, aprobar entregas y ver lo que se debe; «Gestor de marketing» suma ver campañas. Nadie nuevo compromete plata | Además, armar campañas (`CAMPAIGNS_MANAGE`): el responsable puede acordar montos en nombre del negocio | Dejarlos como están | **A**. Es lo mismo que ya tiene el Encargado de local, y respeta que solo Owner y Administrador comprometen al negocio |
| D-IAM4-02 | ¿Qué hacemos con `INVENTORY_MOVE`, que no protege nada? | Sacarlo del catálogo y de los roles cuando se mergee el PR #932, que hace las transferencias con permisos propios. Revisa D-INV-09 A, que lo reservaba para eso | Dejarlo reservado, sin mostrarlo | Seguir mostrándolo | **A**, si #932 sale como está; si no, B. Hoy la pantalla promete algo que no existe |
| D-IAM4-03 | ¿Se puede invitar con más de un perfil? | Sí: rol y perfiles en la misma invitación | No: se suman cuando la persona ya entró | Sí, solo el Owner | **B**. Hasta que el legajo esté aprobado la persona no opera, así que hay tiempo; A complica la invitación y necesita una migración |
| D-IAM4-04 | ¿Cómo se limita un perfil a una sucursal? (El rumbo ya está aprobado: D-PRO-06 A) | Una tabla aparte: cada perfil puede valer en una o más sucursales, cajas o depósitos; vacía es en todas | Una sola sucursal por perfil, como un dato del perfil | No se limita el perfil, solo la persona (como hoy, D-SUC-04 A) | **A**, recién cuando abra una segunda sucursal. Sirve también para cajas y depósitos |
| D-IAM4-05 | Al dar **un** rol que ya trae una combinación riesgosa, ¿qué hacemos? | Avisar en la pantalla antes de confirmar, sin pedir motivo | Pedir motivo, igual que al sumar | Nada, como hoy | **A**. El Encargado de local y el Gestor de stock la traen por diseño: pedir motivo cada vez haría que nadie lo lea |
| D-IAM4-06 | Cuando cambia la biblioteca, ¿qué pasa con los negocios que ya usan ese perfil? | Una migración de datos por cambio, que actualiza solo las filas que Wapsell no editó | Los perfiles listos se leen siempre del código, salvo que Wapsell los haya editado | Quedan como estaban | **A**. Es como ya se hizo cuatro veces con las plantillas; B cambia accesos sin que nadie lo pida |
| D-IAM4-07 | Mientras la matriz decida para los roles fijos, ¿qué muestra la consola? | Los muestra en solo lectura y dice por qué | Deja editarlos con un aviso de que no tiene efecto | Como hoy | **A**. Hoy parece que guarda un cambio y no pasa nada |
| D-IAM4-08 | ¿Quién puede suspender a un Administrador? | Solo el Owner, igual que la baja y el cambio de rol | El Owner o un Administrador habilitado | Cualquier Administrador | **A**. Las tres acciones quedan con la misma regla |
| D-IAM4-09 | Cuando cambia el acceso de alguien, ¿qué hacemos con su conexión en vivo? | Cerrarla siempre: baja, suspensión, cambio de rol, perfil quitado o vencido. El panel se reconecta con lo que le quedó | Solo en la baja y la suspensión | Dejarla hasta que se reconecte | **A**. Una sola regla para todos los casos |
| D-IAM4-10 | ¿De dónde se lee el estado del legajo? | De la base en cada pedido, junto con el rol | De la sesión, pero más corta | De la sesión de 8 horas | **A**. No agrega consultas, y quien se aprueba no tiene que volver a entrar |
| D-IAM4-11 | ¿Cuándo llegan estos eventos a Process Intelligence? | Ahora, leyendo la auditoría, y por el outbox cuando exista | Esperar al outbox | No hacerlo | **A**. No escribe nada y es como se hizo en la Red |
| D-IAM4-12 | OR-B4-060 se cita y no está en el registro. ¿Quién lo escribe? | Se redacta desde las citas del código, marcado como reconstruido, y lo confirmás | Lo dictás vos | Queda así | **A**. Es lo que se hizo con OR-B4-054 |
| D-IAM4-13 | ¿Dónde vive la lista oficial de permisos y roles? | 05-AUTHORIZATION-SPEC sigue siendo la política y se actualiza; los Anexos de este SSD se generan del código y una prueba avisa si difieren | Este SSD reemplaza a 05 | Solo el código | **A**. Separa lo que aprobaste de lo que hoy corre, y avisa cuando se apartan |

## 38. Matriz de trazabilidad

| Regla | Origen | Proceso | Endpoint | Vista | Prueba |
|---|---|---|---|---|---|
| BR-IAM4-001, 002 | AUTH-10 | P-IAM4-01 | Todos | — | `endpoint-policy-coverage`, `authorization-engine` |
| BR-IAM4-003, 005 | AUTH-02, OR-B4-084 | P-IAM4-01 | Todos | V06 | `canonical-permissions`, `p69`, `p70` |
| BR-IAM4-004 | AUTH-04, OR-B4-068 | P-IAM4-01 | — | — | `canonical-permissions` |
| BR-IAM4-006 | OR-B4-084 | P-IAM4-01 | §11.4 | — | Revisión; prueba por escribir |
| BR-IAM4-007 a 011 | OR-B4-027, 060, 084 | P-IAM4-02, 03, 04 | `…/rol`, `…/perfiles`, `/invitaciones` | V01, V03, V05 | `role-grants`, `p69` |
| BR-IAM4-012 | OR-B4-060 | P-IAM4-06 | `…/asigna-roles` | V01 | `team-management` |
| BR-IAM4-013 | OR-B4-027, 088 | P-IAM4-03 a 05 | `…/rol`, `…/perfiles` | V03 | `p70` |
| BR-IAM4-014 a 019 | D-PRO-03 A | P-IAM4-04, 05 | `…/perfiles` y `/baja` | V01, V03, V04 | `team-profiles`, `p70` |
| BR-IAM4-020 | D-PRO-04 A, D-IAM4-05 | P-IAM4-03, 04 | `…/rol`, `…/perfiles` | V03, V05 | `risky-combinations`, `p70` |
| BR-IAM4-021 | D-PRO-02 C | P-IAM4-02, 04 | `/memberships/roles-asignables` | V02, V03 | `role-library`, `p69` |
| BR-IAM4-022 a 024 | OR-B4-060, 084 | P-IAM4-07, 08 | §24.2 | V07 | `p31`, `p69` |
| BR-IAM4-025, 026 | H-03, H-14 | P-IAM4-07 | `…/impacto`, `PUT …/roles/:rolId` | V07 | Por escribir |
| BR-IAM4-027 | H-05 | P-IAM4-11 | — | V02 | Por escribir |
| BR-IAM4-028 | D-IAM4-09 | P-IAM4-09 | Conexión en vivo | V06 | Por escribir |
| BR-IAM4-029 | OR-B4-088 | P-IAM4-05 | `…/suspend`, `…/baja` | V01 | `p70` |
| BR-IAM4-030 | OR-B4-041 | Todos | Todos los que escriben | V04 | `p15-1`, `p31`, `p70` |
| BR-IAM4-031 | D-SUC-04 A, D-IAM4-04 | P-IAM4-01 | Todos con sucursal | V04 | Las de SSD-SUC-001 |

## 39. Diagramas de secuencia

### 39.1 Sumar un perfil con riesgo (EXISTENTE)

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Panel (V03)
  participant A as API membership
  participant D as Base
  O->>P: Ana + Administrador de caja, hasta 15/1
  P->>A: POST /memberships/:id/perfiles
  A->>D: ¿Quién pide? ¿Ana? ¿Rol y plan?
  A->>A: resolveAddedProfile, puede darlo
  A->>D: Toma la fila de Ana
  A->>A: risksAdded devuelve SOD-01
  A-->>P: 409 COMBINACION_RIESGOSA y la frase
  P-->>O: Muestra el riesgo y pide el motivo
  O->>P: «Cubre vacaciones de Juan»
  P->>A: POST con motivo
  A->>D: MembershipPerfil y AuditLog, en una transacción
  A-->>P: 201 nombre y fin
  P-->>O: «Listo: sumamos …»
```

### 39.2 Dar de baja a alguien conectado (propuesto)

```mermaid
sequenceDiagram
  actor O as Owner
  participant A as API membership
  participant D as Base
  participant G as Mensajería en vivo
  actor X as Persona dada de baja
  X->>G: Conexión abierta
  O->>A: POST /memberships/:id/baja
  A->>D: INACTIVE, cierra perfiles, cuenta inactiva
  A-->>O: 200
  X->>A: Cualquier pedido HTTP
  A-->>X: 401, la cuenta ya no está activa
  A->>G: PROPUESTO, AccesoCambiado(membershipId)
  G--xX: PROPUESTO, cierra la conexión
```

### 39.3 Wapsell edita un rol en uso (PROPUESTO)

```mermaid
sequenceDiagram
  actor W as Equipo de Wapsell
  participant C as Consola (V07)
  participant A as API platform-admin
  participant D as Base
  W->>C: Marca «Retirar dinero»
  C->>A: GET /roles/:rolId/impacto
  A->>D: Cuenta personas, perfiles e invitaciones
  A-->>C: 3 personas, riesgo nuevo SOD-01
  C-->>W: «Lo tienen 3 personas. ¿Guardar?»
  W->>C: Confirma
  C->>A: PUT /roles/:rolId con updatedAt
  alt Nadie lo cambió
    A->>D: Reemplaza permisos y audita
    A-->>C: 200
  else Cambió mientras tanto
    A-->>C: 409
    C-->>W: Muestra la versión nueva
  end
```

## 40. BPMN 2.0 y diagramas complementarios

| Archivo | Qué modela | Carriles | Tipo |
|---|---|---|---|
| [`SSD-IAM-004-bpmn/IAM4-asignar-perfil.bpmn`](SSD-IAM-004-bpmn/IAM4-asignar-perfil.bpmn) | P-IAM4-04, 05 y 09: elegir, controlar, motivo, guardar, usar, vencer o quitar, cortar la conexión | Owner o Admin habilitado, Sistema, Persona | Conceptual, no ejecutable, con DI |
| [`SSD-IAM-004-bpmn/IAM4-rol-a-medida.bpmn`](SSD-IAM-004-bpmn/IAM4-rol-a-medida.bpmn) | P-IAM4-07: pedir, diseñar, revisar el impacto, guardar, responder, dar | Owner, Wapsell, Sistema | Conceptual, no ejecutable, con DI |

Son modelos conceptuales. No crean nada en el motor BPMN, que sigue en pausa.

## Anexo A. Catálogo de permisos y matriz

Generado desde `canonical-permissions.ts` y `role-catalog.ts` en `d42289d1`. El PR #932 (abierto) suma `STOCK_TRANSFER_REQUEST`, `_APPROVE`, `_DISPATCH` y `_RECEIVE`: aprobar queda para Owner y Administrador, y las otras tres también para el Gestor de stock. No cambia las plantillas ni la biblioteca, así que falta decir a qué otros roles y perfiles llegan (BR-IAM4-027). ★ alta sensibilidad. Para los cinco roles fijos decide esta matriz (D-PRO-01).

| Área | Permiso | Nivel | Qué deja hacer | Owner | Admin | Vendedor | Gestor de stock | Repartidor |
|---|---|---|---|:-:|:-:|:-:|:-:|:-:|
| Equipo | `USERS_VIEW` | Leer | Ver el equipo y sus legajos | ● | ● |  |  |  |
| Equipo | `USERS_MANAGE` ★ | Modificar | Invitar, cambiar roles, suspender, aprobar legajos y dar de baja | ● | ● |  |  |  |
| Sucursales | `BRANCHES_VIEW` | Leer | Ver las sucursales donde trabaja | ● | ● |  |  |  |
| Sucursales | `BRANCHES_MANAGE` ★ | Modificar | Crear, editar y desactivar sucursales y puntos de venta | ● |  |  |  |  |
| Sucursales | `BRANCH_ACCESS_MANAGE` ★ | Modificar | Decidir en qué sucursales trabaja cada persona | ● |  |  |  |  |
| Clientes | `CUSTOMERS_VIEW` | Leer | Ver clientes | ● | ● | ● |  |  |
| Clientes | `CUSTOMERS_MANAGE` | Modificar | Cargar y corregir clientes | ● | ● | ● |  |  |
| Precios y productos | `CATALOG_VIEW` | Leer | Ver la mercadería | ● | ● | ● | ● |  |
| Precios y productos | `CATALOG_MANAGE` | Escribir | Cargar productos, fotos y publicaciones | ● | ● |  | ● |  |
| Precios y productos | `PRICING_CHANGE` ★ | Modificar | Cambiar precios | ● | ● |  |  |  |
| Precios y productos | `PROMOTIONS_MANAGE` | Modificar | Crear y terminar ofertas | ● | ● |  |  |  |
| Pedidos y ventas | `ORDERS_VIEW` | Leer | Ver pedidos | ● | ● | ● | ● |  |
| Pedidos y ventas | `SALES_VIEW` | Leer | Ver ventas | ● | ● | ● |  |  |
| Pedidos y ventas | `RETURNS_VIEW` | Leer | Ver devoluciones | ● | ● | ● | ● |  |
| Pedidos y ventas | `SALES_CREATE` | Escribir | Vender en el mostrador | ● | ● | ● |  |  |
| Pedidos y ventas | `ORDERS_MANAGE` | Modificar | Mover pedidos de estado (preparar, enviar) | ● | ● | ● | ● |  |
| Pedidos y ventas | `ORDER_CONFIRM` ★ | Modificar | Confirmar pedidos | ● | ● | ● |  |  |
| Pedidos y ventas | `RETURNS_RECEIVE` | Modificar | Recibir y revisar productos devueltos | ● | ● |  | ● |  |
| Pedidos y ventas | `REFUNDS_MANAGE` ★ | Modificar | Resolver devoluciones con dinero | ● | ● |  |  |  |
| Pedidos y ventas | `SALES_ADJUST` ★ | Modificar | Hacer descuentos sobre el tope y fijar el tope | ● | ● |  |  |  |
| Pedidos y ventas | `ORDER_CANCEL` ★ | Borrar | Cancelar pedidos (queda registrado) | ● | ● |  |  |  |
| Pedidos y ventas | `SALES_CANCEL` ★ | Borrar | Anular ventas (queda registrado) | ● | ● |  |  |  |
| Stock y compras | `INVENTORY_VIEW` | Leer | Ver el stock | ● | ● | ● | ● |  |
| Stock y compras | `PURCHASES_VIEW` | Leer | Ver compras y proveedores | ● | ● |  | ● |  |
| Stock y compras | `INVENTORY_MOVE` | Escribir | Registrar entradas y salidas de stock | ● | ● |  | ● |  |
| Stock y compras | `PURCHASES_MANAGE` | Escribir | Cargar compras y órdenes a proveedores | ● | ● |  | ● |  |
| Stock y compras | `INVENTORY_ADJUST` ★ | Modificar | Ajustar el stock (conteos) | ● | ● |  | ● |  |
| Caja | `CASH_VIEW` | Leer | Ver la caja | ● | ● | ● |  |  |
| Caja | `CASH_OPEN` | Escribir | Abrir la caja | ● | ● | ● |  |  |
| Caja | `CASH_CLOSE` | Escribir | Cerrar la caja | ● | ● | ● |  |  |
| Caja | `CASH_EXPENSE` | Escribir | Anotar gastos | ● | ● | ● |  |  |
| Caja | `CASH_ADJUST` ★ | Modificar | Corregir diferencias de caja | ● | ● |  |  |  |
| Caja | `CASH_WITHDRAW` ★ | Modificar | Retirar dinero de la caja | ● | ● |  |  |  |
| Cobros | `PAYMENTS_VIEW` | Leer | Ver cobros | ● | ● | ● |  |  |
| Cobros | `RECEIVABLES_VIEW` | Leer | Ver cuentas corrientes | ● | ● | ● |  |  |
| Cobros | `PAYMENTS_REGISTER` | Escribir | Registrar cobros | ● | ● | ● |  |  |
| Cobros | `RECEIVABLES_MANAGE` | Modificar | Gestionar cuentas corrientes | ● | ● |  |  |  |
| Cobros | `PAYMENTS_REFUND` ★ | Modificar | Devolver dinero cobrado | ● | ● |  |  |  |
| Cobros | `PAYMENTS_CONFIGURE` ★ | Modificar | Conectar Mercado Pago y el CUIT | ● |  |  |  |  |
| Mensajería | `MESSAGING_USE` | Escribir | Atender chats | ● | ● | ● | ● |  |
| Mensajería | `MESSAGING_MANAGE` | Modificar | Asignar y reasignar chats | ● | ● |  |  |  |
| Repartos | `DELIVERIES_OWN` | Escribir | Llevar los pedidos que le asignan | ● | ● | ● | ● | ● |
| Repartos | `COURIER_PAYOUTS` ★ | Modificar | Pagar a los repartidores | ● | ● |  |  |  |
| Tienda y marca | `BRAND_MANAGE` ★ | Modificar | Cambiar logo, colores y datos de la tienda | ● |  |  |  |  |
| Red de creadores | `CREATORS_VIEW` | Leer | Buscar creadores y ver sus vidrieras | ● | ● | ● |  |  |
| Red de creadores | `CREATORS_MANAGE` | Modificar | Guardar creadores en favoritos | ● | ● |  |  |  |
| Red de creadores | `ATTRIBUTION_VIEW` | Leer | Ver cuánto vende cada creador | ● | ● |  |  |  |
| Red de creadores | `ATTRIBUTION_MANAGE` | Modificar | Proponer y pausar códigos de creador | ● | ● |  |  |  |
| Red de creadores | `CAMPAIGNS_VIEW` | Leer | Ver las campañas con creadores | ● | ● |  |  |  |
| Red de creadores | `CAMPAIGNS_MANAGE` | Modificar | Armar campañas y acordar con creadores | ● | ● |  |  |  |
| Red de creadores | `CAMPAIGNS_APPROVE_DELIVERABLES` | Modificar | Aprobar lo que entregan los creadores | ● | ● |  |  |  |
| Red de creadores | `SETTLEMENTS_VIEW` | Leer | Ver cuánto se le debe a cada creador | ● | ● |  |  |  |
| Red de creadores | `SETTLEMENTS_MANAGE` | Modificar | Ajustar e informar pagos a creadores | ● | ● |  |  |  |
| Reportes y auditoría | `REPORTS_VIEW` | Leer | Ver reportes | ● | ● |  |  |  |
| Reportes y auditoría | `AUDIT_VIEW_OWN` | Leer | Ver lo que hizo uno mismo | ● | ● | ● | ● | ● |
| Reportes y auditoría | `AUDIT_VIEW_ALL` ★ | Leer | Ver lo que hizo todo el negocio | ● |  |  |  |  |

Permisos de plataforma, que nunca entran en un rol de negocio: `PLATFORM_BUSINESSES_VIEW`, `PLATFORM_BUSINESSES_MANAGE`, `PLATFORM_SUPPORT_ACCESS`, `PLATFORM_DESIGN_MANAGE`, `PLATFORM_MODERATE`, `PLATFORM_MAIL`.

## Anexo B. Permisos de cada perfil

Generado desde `role-library.ts` en `d42289d1`.

| Perfil | Código | Permisos |
|---|---|---|
| Gerente de operaciones | `GERENTE_OPERACIONES` | `USERS_VIEW`, `CUSTOMERS_VIEW`, `CUSTOMERS_MANAGE`, `CATALOG_VIEW`, `CATALOG_MANAGE`, `ORDERS_VIEW`, `ORDERS_MANAGE`, `ORDER_CONFIRM`, `ORDER_CANCEL`, `SALES_VIEW`, `SALES_CREATE`, `SALES_CANCEL`, `SALES_ADJUST`, `REFUNDS_MANAGE`, `RETURNS_VIEW`, `RETURNS_RECEIVE`, `INVENTORY_VIEW`, `INVENTORY_MOVE`, `INVENTORY_ADJUST`, `CASH_VIEW`, `CASH_OPEN`, `CASH_CLOSE`, `CASH_EXPENSE`, `CASH_ADJUST`, `CASH_WITHDRAW`, `PAYMENTS_VIEW`, `PAYMENTS_REGISTER`, `RECEIVABLES_VIEW`, `PURCHASES_VIEW`, `PURCHASES_MANAGE`, `MESSAGING_USE`, `MESSAGING_MANAGE`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN`, `DELIVERIES_OWN`, `CREATORS_VIEW`, `CAMPAIGNS_VIEW`, `CAMPAIGNS_APPROVE_DELIVERABLES`, `SETTLEMENTS_VIEW` |
| Auditor interno | `AUDITOR_INTERNO` | `USERS_VIEW`, `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW`, `SALES_VIEW`, `RETURNS_VIEW`, `INVENTORY_VIEW`, `CASH_VIEW`, `PAYMENTS_VIEW`, `RECEIVABLES_VIEW`, `PURCHASES_VIEW`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN`, `AUDIT_VIEW_ALL`, `CREATORS_VIEW`, `ATTRIBUTION_VIEW`, `CAMPAIGNS_VIEW`, `SETTLEMENTS_VIEW`, `BRANCHES_VIEW` |
| Gerente comercial | `GERENTE_COMERCIAL` | `CUSTOMERS_VIEW`, `CUSTOMERS_MANAGE`, `CATALOG_VIEW`, `PRICING_CHANGE`, `PROMOTIONS_MANAGE`, `ORDERS_VIEW`, `SALES_VIEW`, `SALES_ADJUST`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN` |
| Gestor de precios | `GESTOR_DE_PRECIOS` | `CATALOG_VIEW`, `PRICING_CHANGE`, `PROMOTIONS_MANAGE`, `AUDIT_VIEW_OWN` |
| Gestor de catálogo | `GESTOR_DE_CATALOGO` | `CATALOG_VIEW`, `CATALOG_MANAGE`, `AUDIT_VIEW_OWN` |
| Gestor de marketing | `GESTOR_DE_MARKETING` | `CATALOG_VIEW`, `PROMOTIONS_MANAGE`, `MESSAGING_USE`, `AUDIT_VIEW_OWN`, `CREATORS_VIEW`, `CREATORS_MANAGE` |
| Responsable de creadores | `RESPONSABLE_DE_CREADORES` | `CATALOG_VIEW`, `AUDIT_VIEW_OWN`, `CREATORS_VIEW`, `CREATORS_MANAGE`, `ATTRIBUTION_VIEW`, `ATTRIBUTION_MANAGE` |
| Administrador de caja | `ADMINISTRADOR_DE_CAJA` | `CASH_VIEW`, `CASH_OPEN`, `CASH_CLOSE`, `CASH_EXPENSE`, `CASH_ADJUST`, `CASH_WITHDRAW`, `PAYMENTS_VIEW`, `AUDIT_VIEW_OWN` |
| Gestor de pedidos | `GESTOR_DE_PEDIDOS` | `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW`, `ORDERS_MANAGE`, `ORDER_CONFIRM`, `ORDER_CANCEL`, `INVENTORY_VIEW`, `MESSAGING_USE`, `AUDIT_VIEW_OWN` |
| Preparador de pedidos | `PREPARADOR_DE_PEDIDOS` | `CATALOG_VIEW`, `ORDERS_VIEW`, `ORDERS_MANAGE`, `INVENTORY_VIEW`, `AUDIT_VIEW_OWN` |
| Responsable de cobranzas | `RESPONSABLE_DE_COBRANZAS` | `CUSTOMERS_VIEW`, `SALES_VIEW`, `PAYMENTS_VIEW`, `PAYMENTS_REGISTER`, `RECEIVABLES_VIEW`, `RECEIVABLES_MANAGE`, `AUDIT_VIEW_OWN` |
| Encargado de devoluciones | `ENCARGADO_DE_DEVOLUCIONES` | `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `SALES_VIEW`, `REFUNDS_MANAGE`, `RETURNS_VIEW`, `RETURNS_RECEIVE`, `PAYMENTS_VIEW`, `PAYMENTS_REFUND`, `AUDIT_VIEW_OWN` |
| Coordinador de entregas | `COORDINADOR_DE_ENTREGAS` | `CUSTOMERS_VIEW`, `ORDERS_VIEW`, `ORDERS_MANAGE`, `MESSAGING_USE`, `AUDIT_VIEW_OWN`, `COURIER_PAYOUTS` |
| Responsable de inventario | `RESPONSABLE_DE_INVENTARIO` | `CATALOG_VIEW`, `INVENTORY_VIEW`, `INVENTORY_ADJUST`, `AUDIT_VIEW_OWN` |
| Agente de mensajería | `AGENTE_DE_MENSAJERIA` | `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW`, `MESSAGING_USE`, `AUDIT_VIEW_OWN` |
| Supervisor de mensajería | `SUPERVISOR_DE_MENSAJERIA` | `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW`, `MESSAGING_USE`, `MESSAGING_MANAGE`, `AUDIT_VIEW_OWN` |
| Atención al cliente | `ATENCION_AL_CLIENTE` | `CUSTOMERS_VIEW`, `CUSTOMERS_MANAGE`, `CATALOG_VIEW`, `ORDERS_VIEW`, `SALES_VIEW`, `RETURNS_VIEW`, `MESSAGING_USE`, `AUDIT_VIEW_OWN` |
| Analista de negocio | `ANALISTA_DE_NEGOCIO` | `CATALOG_VIEW`, `ORDERS_VIEW`, `SALES_VIEW`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN` |
| Analista de inventario | `ANALISTA_DE_INVENTARIO` | `CATALOG_VIEW`, `INVENTORY_VIEW`, `PURCHASES_VIEW`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN` |
| Administrador de reportes | `ADMINISTRADOR_DE_REPORTES` | `USERS_VIEW`, `CUSTOMERS_VIEW`, `CATALOG_VIEW`, `ORDERS_VIEW`, `SALES_VIEW`, `RETURNS_VIEW`, `INVENTORY_VIEW`, `CASH_VIEW`, `PAYMENTS_VIEW`, `RECEIVABLES_VIEW`, `PURCHASES_VIEW`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN`, `CREATORS_VIEW`, `ATTRIBUTION_VIEW`, `CAMPAIGNS_VIEW`, `SETTLEMENTS_VIEW`, `BRANCHES_VIEW` |
| Contador externo | `CONTADOR_EXTERNO` | `SALES_VIEW`, `RETURNS_VIEW`, `CASH_VIEW`, `PAYMENTS_VIEW`, `RECEIVABLES_VIEW`, `PURCHASES_VIEW`, `REPORTS_VIEW`, `AUDIT_VIEW_OWN` |

## Anexo C. Combinaciones riesgosas

| ID | Permisos juntos | Riesgo que se le avisa al Owner | Roles que ya la traen solos (además de Owner y Administrador) |
|---|---|---|---|
| SOD-01 | `CASH_CLOSE` + `CASH_ADJUST` | puede cerrar la caja y aprobar su propia diferencia | Encargado de local, Gerente de operaciones, Administrador de caja |
| SOD-02 | `SALES_CREATE` + `SALES_CANCEL` + `PAYMENTS_REFUND` | puede vender, anular la venta y devolver la plata | ninguno |
| SOD-03 | `PURCHASES_MANAGE` + `INVENTORY_ADJUST` | puede comprar y ajustar el stock de lo que no llegó | Gestor de stock / Depósito, Gerente de operaciones |
| SOD-04 | `PRICING_CHANGE` + `SALES_CREATE` | puede cambiar un precio y vender a ese precio | ninguno |
| SOD-05 | `COURIER_PAYOUTS` + `DELIVERIES_OWN` | puede repartir y pagarse a sí mismo las entregas | ninguno |
| SOD-06 | `RECEIVABLES_MANAGE` + `PAYMENTS_REGISTER` | puede cobrar una deuda y anularla | Responsable de cobranzas |

Entre los 27 roles que se pueden dar sin ser Administrador (3 fijos, 3 guardados y 21 perfiles) hay 351 pares posibles. Solo 16 crean un riesgo que ninguno de los dos tenía por su cuenta. El aviso también aparece cuando el perfil que se suma ya trae el suyo y la persona no lo tenía.
