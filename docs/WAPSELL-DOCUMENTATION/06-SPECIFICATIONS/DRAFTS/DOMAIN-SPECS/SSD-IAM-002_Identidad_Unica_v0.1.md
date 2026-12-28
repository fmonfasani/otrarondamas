# SSD-IAM-002 — Identidad única: persona global y cuenta universal de comprador (v0.2)

| Campo | Valor |
|---|---|
| Estado | **DRAFT — reconciliado con código de main al 2026-12-28** |
| Versión | 0.2 |
| Fecha de revisión | 2026-12-28 |
| Tipo | Adenda especializada de SPEC-IAM-001 (Identity & Access) |
| Depende de | SPEC-IAM-001; SSD-RED-000; ADR-IDN-001/008/011 |
| Se coordina con | SSD-IAM-003 (separación por aplicación); SSD-PRF-001; SPEC-PI-001 |
| Baseline | main — 529a2ce60d91d9622a9ee9496e23a26297d6bd79 |
| Fuentes | apps/api/prisma/schema.prisma; apps/api/src/auth/person.ts; apps/api/src/auth/comprador/comprador.service.ts; apps/api/src/auth/comprador/comprador.controller.ts; rutas _customer.cuenta* |
| Alcance | Documentación solamente. No autoriza cambios de código, schema, migraciones, contratos productivos ni despliegues. |

> **Convenciones:** EXISTENTE = verificado en código/schema del baseline; PROPUESTO = diseño sin evidencia de implementación; PENDIENTE = requiere decisión o validación; DEPRECADO = definición histórica que ya no debe guiar el diseño. La mención en otro SPEC no prueba implementación.

---

## 1. Identificación, versión y estado

Este documento especifica la identidad global de una persona en Wapsell y su relación con la cuenta universal de comprador. Es una adenda de Identity & Access, no un módulo de autenticación independiente ni una sustitución de SPEC-IAM-001.

La revisión v0.2 corrige el AS-IS contra el código y schema de main al 2026-12-28. Conserva decisiones registradas, separa identidad de experiencia de ingreso por aplicación y elimina como hechos las hipótesis no verificadas de la versión anterior.

Estado de aprobación: DRAFT. Las decisiones de Owner citadas mantienen su estado histórico; esta revisión no crea decisiones nuevas ni aprueba cambios técnicos.

## 2. Resumen ejecutivo

Wapsell mantiene dos agregados operativos relacionados, pero distintos:

- User: identidad global de una persona, compartida por capacidades de Red y, cuando corresponde, vinculada a una cuenta laboral.
- Comprador: cuenta operativa universal para comprar en múltiples negocios, con credenciales, sesión y datos propios.

La relación opcional Comprador.userId permite vincular ambos registros. La vinculación no puede inferirse solo porque dos registros tengan el mismo email: cuando el email ya pertenece a una cuenta laboral, la persona debe demostrar control de esa cuenta o del canal de correo mediante el flujo admitido.

El código actual implementa la creación oportunista del User de persona cuando el comprador ya demostró su email. El proceso no bloquea el inicio de sesión del comprador si la creación de persona falla; registra el error y permite continuar. Los compradores cuyo email coincide con un User existente no se vinculan automáticamente: pueden confirmar la unión desde su sesión de comprador.

La decisión D-IAM3 de separar Wapsell clientes y Wapsell Negocios cambia los límites de sesión y navegación entre aplicaciones. No elimina la identidad global ni autoriza compartir cookies o tokens entre sitios.

## 3. Contexto del negocio

Una misma persona puede comprar en distintos negocios, participar de Wapsell Red y trabajar en uno o más negocios. La plataforma debe reconocer a la persona sin convertir la cuenta de comprador en credencial de personal ni mezclar contextos comerciales de cada empresa.

La cuenta universal evita que el comprador cree una cuenta nueva en cada tienda. La identidad global permite que perfiles, capacidades y relaciones de Red se anclen a un único identificador de persona.

El negocio conserva su registro comercial de cliente (Cliente) y sus reglas multi-tenant. Comprador no sustituye a Cliente: son conceptos y responsabilidades diferentes.

## 4. Problema y objetivos

**Problema:** podían existir una cuenta laboral y una cuenta de comprador con el mismo email sin relación demostrada. Vincularlas automáticamente expondría cuentas laborales a apropiación mediante un registro de comprador con email ajeno.

**Objetivos**
1. Mantener una identidad global por persona cuando la relación haya sido demostrada.
2. Mantener la cuenta universal de comprador compatible con operaciones actuales.
3. Evitar apropiación de cuentas por coincidencia de email.
4. Mantener separadas credenciales y sesiones de comprador y personal durante la transición.
5. Reutilizar un User de solo-persona al crear posteriormente una cuenta laboral, según D-IAM2-06.
6. Permitir vinculación desde sesión de comprador, incluidos casos Google-only o cuenta laboral dada de baja.
7. Producir trazabilidad sin filtrar email, contraseñas, tokens ni secretos.

**Indicadores:** cero vinculaciones automáticas con User laboral preexistente sin prueba; cero tokens de comprador aceptados como sesiones de personal; duración y tasa de éxito de unión medibles; ninguna duplicación atribuible a carreras concurrentes.

## 5. Alcance funcional y exclusiones

**Incluido:** identidad global User y cuenta Comprador; registro por email; verificación; acceso Google/Facebook y sus pruebas; creación/reutilización de User; unión comprador–cuenta laboral; sesiones; entrada a negocios y Cliente por tenant; anonimización; frontend de cuenta y unión; eventos y analítica de procesos.

**Excluido:** rediseño de login laboral, MFA o RBAC; unificación física de User, Usuario y Comprador; proveedor IAM externo; definición de tablas de perfiles; cambios de dominios/cookies/DNS (SSD-IAM-003); backfill o restricciones DB; cambios de producción.

## 6. Actores, roles y permisos

| Actor | Capacidades | Restricciones |
|---|---|---|
| Visitante | Registro, verificación, inicio OAuth | Sin datos privados antes de autenticarse |
| Comprador autenticado | Perfil, compra, solicitud y confirmación de unión, baja | JWT no habilita operaciones laborales |
| Personal autenticado | Estado de vínculo desde endpoints laborales habilitados | Sesión laboral activa y permiso canónico |
| Sistema de autenticación | Verificar pruebas, vincular, emitir sesiones | No inferir identidad por email coincidente |
| Google | Acreditar identidad OAuth y email según flujo | No reemplaza reglas de asociación |
| Facebook | Identidad OAuth; prueba de email mediante código | Email inicial no se considera prueba |
| Servicio de correo | Entregar links | No recibe secretos reutilizables |

Las rutas públicas que consumen JWT de comprador validan ese token explícitamente. Las rutas laborales usan identidad autenticada y permisos canónicos; nunca deben aceptar un token de comprador como sustituto.

## 7. Contexto del dominio y DDD

**Agregados y ownership**
- User: identidad global, email único, perfil básico y relaciones con capacidades de persona.
- Comprador: sesión de compra, credenciales, verificación de email, estado y preferencias de comprador.
- Cliente: registro comercial de la persona dentro de un tenant.
- Usuario: cuenta/ficha laboral asociada a un negocio; no equivale a User.

**Invariantes**
1. Comprador.id y User.id son identificadores distintos.
2. Comprador.userId es nullable y unique en el schema actual.
3. Comprador no obtiene User laboral por coincidencia de email.
4. User de solo-persona no otorga acceso al panel.
5. Sesiones de comprador y personal son tipos distintos.
6. Datos comerciales permanecen bajo tenant correspondiente.

## 8. Bounded Context y Context Map

| Contexto | Responsabilidad | Relación |
|---|---|---|
| Identity & Access | Identidad global, cuentas laborales, sesiones, permisos | Autoridad de identidad laboral |
| Buyer Account | Cuenta universal, registro, verificación y unión | Consume Identity & Access |
| Business Customer | Cliente comercial por negocio | Vinculado al comprador al entrar |
| Network Profiles | Perfil y capacidades de Red | Consume Comprador.userId |
| Process Intelligence | Event log, instancias, métricas | Consume eventos minimizados |
| Notifications | Email transaccional | Entrega links |

Buyer Account no concede permisos laborales. Identity & Access conserva la autoridad de autenticación y autorización.

## 9. Dependencias con otros dominios

- SPEC-IAM-001: User, Usuario, membresías, MFA y autorización.
- SSD-IAM-003: sitios separados, sesión por host y rutas por aplicación.
- SSD-RED-000 / SSD-PRF-001: identidad global y perfiles de Red.
- Pedidos / Clientes: Cliente por negocio.
- Notificaciones: entrega de links.
- Process Platform / SPEC-PI-001: contrato de eventos, outbox y analítica.
- Privacidad: anonimización y retención.

Estas dependencias no autorizan a este documento a modificar contratos de otros dominios.

## 10. Glosario

| Término | Definición |
|---|---|
| Persona | Individuo representado por User |
| Comprador | Cuenta universal de compra representada por Comprador |
| Cuenta laboral | Cuenta de acceso a negocio basada en Usuario y relación con User |
| User de solo-persona | User sin usuarioId ni membresías; no abre panel |
| Vinculación | Asociación explícita Comprador.userId → User.id |
| Prueba de email | Verificación mediante link o proveedor admitido |
| C3 | Comprador sin userId cuyo email coincide con User existente; requiere prueba |
| Token de comprador | JWT con typ comprador, solo para operaciones de comprador |
| Anonimización | Limpieza de datos personales preservando lo exigido por negocio o ley |

## 11. Procesos AS-IS

### P-IAM2-01 — Registro por email
1. Visitante envía nombre, email y contraseña.
2. Servicio normaliza email y valida formato/longitud.
3. Si encuentra comprador verificado, devuelve conflicto con mensaje dependiente del método de acceso.
4. Si encuentra comprador no verificado, actualiza nombre/hash; si no existe, crea Comprador.
5. Envía link de verificación de un solo uso con vigencia de tres días.
6. Verificación consume token y marca emailVerificadoAt.
7. El flujo de sesión intenta garantizar identidad global mediante ensureBuyerPerson.

**Observación de seguridad:** el paso 3 contradice la afirmación histórica de respuesta indistinguible para cualquier email. El código devuelve 409 para comprador verificado y puede incluir mensajes distintos según proveedor. Registrar como riesgo de enumeración; no se modifica en esta entrega documental.

### P-IAM2-02 — Login de comprador
Normaliza email; busca Comprador; exige activo, email verificado y bcrypt válido; ante fallo devuelve mensaje genérico; ante éxito ejecuta signIn, que intenta garantizar persona global y emite sesión de comprador de 30 días.

### P-IAM2-03 — Acceso externo
Google acredita identidad OAuth y el servicio busca/crea comprador por email según reglas de asociación. Facebook no considera prueba suficiente el email recibido inicialmente: envía código al email y solo incorpora la identidad externa tras confirmación.

### P-IAM2-04 — Creación de persona global
1. signIn invoca ensureBuyerPerson después de prueba de email.
2. Si Comprador.userId existe, retorna vínculo.
3. En transacción busca User con email equivalente case-insensitive.
4. Si existe, no vincula automáticamente.
5. Si no existe, crea User sin credencial laboral y actualiza Comprador.userId.
6. Carrera o colisión unique revierte la transacción.
7. Si falla, signIn registra error y permite continuar con sesión de comprador.

### P-IAM2-05 — Unión desde comprador
1. GET /auth/comprador/unir consulta estado.
2. Devuelve unida, nada o por-confirmar con método clave/mail.
3. Con contraseña compara hash laboral y vincula una sola vez.
4. Sin contraseña laboral utilizable solicita link de 30 minutos.
5. Confirmación exige JWT de comprador de la misma cuenta y link válido, no usado y asociado a ese comprador.
6. joinBuyer actualiza solo si userId sigue null; conflictos unique se convierten en conflicto funcional.

### P-IAM2-06 — Unión desde trabajo
**Retirado en SSD-IAM-003 PR 3 (D-IAM3-04):** las rutas `vinculo`, `entrar`, `clave`, `crear`, `mail` y `confirmar` ya no existen; la sesión de trabajo no abre ni une una sesión de comprador. La unión se hace desde la cuenta de comprador (P-IAM2 C3, `unir*`).

### P-IAM2-07 — Borrado de cuenta
Comprador confirma la operación y, cuando tiene contraseña, debe probarla. Se rechaza la baja mientras existan pedidos abiertos. Si no existen, se anonimiza la información personal según reglas implementadas y se conserva lo requerido por registros comerciales.

## 12. Procesos TO-BE

- Mantener prueba de email como precondición para crear identidad global.
- Mantener separación de credenciales y sesiones.
- Hacer explícito el resultado de creación: creado, ya vinculado, requiere prueba, conflicto concurrente o error recuperable.
- Instrumentar eventos sin PII innecesaria.
- Establecer reconciliación para compradores verificados sin persona global.
- No aplicar CHECK/NOT NULL hasta medición y autorización.
- Alinear UX de unión con límites de sitio y sesión de SSD-IAM-003.

## 13. Catálogo de procesos y subprocesos

| ID | Proceso | Inicio | Fin | Estado |
|---|---|---|---|---|
| P-IAM2-01 | Registro y verificación | Formulario | Email probado o abandono | EXISTENTE |
| P-IAM2-02 | Login comprador | Credenciales | Sesión o rechazo | EXISTENTE |
| P-IAM2-03 | Login externo | Callback OAuth | Cuenta identificada/prueba pendiente | EXISTENTE |
| P-IAM2-04 | Garantizar persona global | Email probado | User vinculado/no elegible/error | EXISTENTE |
| P-IAM2-05 | Unión desde comprador | Solicitud desde perfil | Unido o fallo | EXISTENTE |
| P-IAM2-06 | Unión desde trabajo | Solicitud laboral | Unido o fallo | EXISTENTE; UI por IAM-003 |
| P-IAM2-07 | Baja/anonimización | Solicitud | Anonimizado o rechazo | EXISTENTE |
| P-IAM2-08 | Reconciliación | Hallazgo de no vinculado | Resultado auditado | PROPUESTO |

## 14. Casos de uso y escenarios

| ID | Caso | Resultado esperado |
|---|---|---|
| UC-IAM2-01 | Registrar comprador | Comprador creado; verificación enviada |
| UC-IAM2-02 | Verificar email | Token consumido una vez; sesión comprador |
| UC-IAM2-03 | Login | Sesión solo si cuenta activa/verificada y credenciales correctas |
| UC-IAM2-04 | Crear persona global | User creado y Comprador unido si no hay User previo |
| UC-IAM2-05 | Email coincide con User laboral | Sin unión automática; requiere prueba |
| UC-IAM2-06 | Unión con contraseña laboral | Vínculo único tras bcrypt válido |
| UC-IAM2-07 | Unión por email | Link 30 min, un uso, misma cuenta |
| UC-IAM2-08 | Cuenta laboral dada de baja | No usar contraseña laboral anterior |
| UC-IAM2-09 | Cuenta Google-only | Confirmación por email |
| UC-IAM2-10 | Eliminar cuenta | Rechazo con pedidos abiertos; anonimización en caso permitido |
| UC-IAM2-11 | Solicitudes concurrentes | Una asociación, resultado controlado |
| UC-IAM2-12 | Token comprador en panel | Rechazo |

## 15. Historias de usuario y criterios de aceptación

- HU-IAM2-01: Como comprador quiero cuenta universal para comprar en varios negocios.
- HU-IAM2-02: Como persona con cuenta laboral quiero confirmar que la cuenta de comprador es mía.
- HU-IAM2-03: Como comprador quiero seguir comprando aunque mi identidad de Red no esté vinculada.
- HU-IAM2-04: Como usuario Google-only quiero vincular por email.
- HU-IAM2-05: Como persona dada de baja quiero conservar compra sin recuperar panel.
- HU-IAM2-06: Como responsable de privacidad quiero anonimización compatible con obligaciones comerciales.

La aceptación exige pruebas de servicio, integración y frontend; la descripción documental no constituye evidencia de implementación.

## 16. Reglas de negocio

| ID | Regla | Estado | Evidencia / observación |
|---|---|---|---|
| BR-IAM2-001 | Identidad de comprador se crea/vincula después de probar email | EXISTENTE | signIn, ensureBuyerPerson |
| BR-IAM2-002 | No copiar hashes entre User, Usuario y Comprador | EXISTENTE | Credenciales separadas; D-IAM2-01 |
| BR-IAM2-003 | Nunca vincular por coincidencia de email solamente | EXISTENTE | ensureBuyerPerson, buyerAndWork, joinBuyer |
| BR-IAM2-004 | Comprador no unido puede comprar; Red puede exigir vínculo | EXISTENTE / DEPENDENCIA | Reglas de Red |
| BR-IAM2-005 | Comprador no verificado/inactivo no obtiene User por flujo comprador | EXISTENTE | registro, verificación y login |
| BR-IAM2-006 | Cuenta anonimizada no debe convertirse en nueva persona | PENDIENTE E2E | Reconciliar baja y perfiles |
| BR-IAM2-007 | JWT comprador no sirve como sesión laboral | EXISTENTE | typ comprador; JwtStrategy |
| BR-IAM2-008 | CHECK activo=false OR userId IS NOT NULL solo tras medir remanentes y aprobar | PROPUESTO | No está en schema |
| BR-IAM2-009 | Baja anonimiza datos personales y respeta pedidos abiertos/retención | EXISTENTE, validar privacidad | deleteAccount |
| BR-IAM2-010 | Unión actualiza solo si userId es null y maneja unique conflict | EXISTENTE | joinBuyer |
| BR-IAM2-011 | Unión por email exige token único, vigente, del mismo comprador y su sesión | EXISTENTE | joinWithToken |
| BR-IAM2-012 | Cuenta laboral elegible y probada; inactiva no valida con clave anterior | EXISTENTE | buyerAndWork, workPerson |
| BR-IAM2-013 | User de solo-persona se puede reutilizar si no tiene usuarioId ni Membership | EXISTENTE | findPersonOnlyUser, claimStaffUser; D-IAM2-06 |
| BR-IAM2-014 | Alta laboral no puede apropiarse de User laboral existente | EXISTENTE | emailHasStaffUser y flujos de alta |
| BR-IAM2-015 | Unión con contraseña: cinco intentos cada 15 min | EXISTENTE EN MEMORIA | linkThrottle |
| BR-IAM2-016 | Token verificación: un uso, vigencia 3 días | EXISTENTE | VERIFY_TTL_MS, verify |
| BR-IAM2-017 | Sitios separados no comparten cookies/sesiones | DECISIÓN APROBADA; runtime por verificar | SSD-IAM-003 |

## 17. Validaciones y excepciones

| Condición | Resultado | Tratamiento |
|---|---|---|
| Email inválido | Solicitar corrección | Validación |
| Nombre menor a 2 caracteres | Rechazar | Validación |
| Password registro menor a 8 | Rechazar | Validación |
| Comprador verificado existente | Conflicto con instrucción de acceso | Revisar enumeración |
| Email no verificado | Esperar verificación | No crear User |
| Token usado/vencido | Rechazar | Token one-time |
| Cuenta laboral no elegible | No ofrecer unión | Respuesta controlada |
| Password laboral incorrecta | Rechazar y contabilizar | Rate limit |
| Cinco intentos de unión | HTTP 429 | Contador en memoria |
| Link usado/vencido/de otro comprador | Rechazar | No vincular |
| Comprador ya unido | Estado unido/conflicto | No sobrescribir |
| User unido a otro comprador | Conflicto unique | No reasignar |
| Carrera concurrente | Resultado controlado | Transacción y unique |
| Error al crear persona | Login comprador continúa y error logueado | Reintento/reconciliación pendiente |
| Pedido abierto al borrar | Rechazar baja | No perder datos de entrega |

**Riesgo de enumeración:** la rama de registro de cuentas verificadas devuelve 409 y mensajes diferenciados. La afirmación histórica de respuesta indistinguible no está respaldada por el código. Se registra como hallazgo; no se cambia contrato en esta revisión.

## 18. Modelo de dominio y agregados

**User:** identidad global; email único; nombre; credencial opcional; Google ID; usuarioId opcional; relaciones con Comprador, Membership, perfiles y capacidades.

**Comprador:** cuenta universal; email y nombre; credenciales; Google/Facebook IDs; emailVerificadoAt; activo; userId nullable unique; tokens, favoritos, direcciones, clientes y estado de suspensión.

**Cliente:** registro comercial por negocio; relación con Comprador según flujo; conserva datos fiscales/comerciales cuando se requieran.

No se declara que User y Comprador sean un solo agregado de persistencia. La transacción de creación/vínculo coordina ambos con invariantes explícitas.

## 19. Modelo de datos conceptual y lógico

| Entidad | Campo | Tipo/restricción | Estado |
|---|---|---|---|
| User | id | String UUID PK | EXISTENTE |
| User | email | String UNIQUE | EXISTENTE |
| User | nombre | String requerido | EXISTENTE |
| User | passwordHash | String nullable | EXISTENTE |
| User | googleId | String nullable UNIQUE | EXISTENTE |
| User | usuarioId | String nullable UNIQUE | EXISTENTE |
| Comprador | id | String UUID PK | EXISTENTE |
| Comprador | email | String UNIQUE | EXISTENTE |
| Comprador | nombre | String requerido | EXISTENTE |
| Comprador | passwordHash | String nullable | EXISTENTE |
| Comprador | googleId/facebookId | String nullable UNIQUE | EXISTENTE |
| Comprador | emailVerificadoAt | DateTime nullable | EXISTENTE |
| Comprador | activo | Boolean default true | EXISTENTE |
| Comprador | userId | String nullable UNIQUE, FK User.id, onDelete SetNull | EXISTENTE |

No se propone cambiar campos en esta revisión. El CHECK sobre compradores activos sin userId queda condicionado a medición y autorización.

## 20. ERD y diccionario de datos

```mermaid
erDiagram
  USER ||--o| COMPRADOR : "userId nullable unique"
  USER ||--o{ MEMBERSHIP : "identidad laboral"
  COMPRADOR ||--o{ CLIENTE : "cliente por negocio"
  COMPRADOR ||--o{ COMPRADOR_TOKEN : "tokens"
  COMPRADOR ||--o{ COMPRADOR_DIRECCION : "direcciones"
  COMPRADOR ||--o{ COMPRADOR_FAVORITO : "favoritos"
  USER {
    string id PK
    string email UK
    string nombre
    string passwordHash
    string googleId UK
    string usuarioId UK
  }
  COMPRADOR {
    string id PK
    string email UK
    string nombre
    string passwordHash
    string googleId UK
    string facebookId UK
    datetime emailVerificadoAt
    boolean activo
    string userId FK_UK
  }
```

Diagrama conceptual: omite atributos secundarios. Antes de convertirlo en contrato físico, contrastar cardinalidades y nombres con schema. La relación User–Comprador es opcional, no obligatoria.

## 21. Estados y transiciones

```mermaid
stateDiagram-v2
  [*] --> NoVerificado: registro
  NoVerificado --> VerificadoSinPersona: confirma email
  VerificadoSinPersona --> Unido: crea User de persona
  VerificadoSinPersona --> RequierePrueba: email coincide con User
  RequierePrueba --> Unido: password laboral válida
  RequierePrueba --> LinkPendiente: sin password laboral utilizable
  LinkPendiente --> Unido: link válido y sesión comprador
  Unido --> Anonimizado: baja permitida
  VerificadoSinPersona --> Anonimizado: baja permitida
  RequierePrueba --> Anonimizado: baja permitida
  LinkPendiente --> RequierePrueba: link vence o falla
```

| Transición | Actor | Condición | Efecto | Estado |
|---|---|---|---|---|
| Registro → NoVerificado | Visitante | Datos válidos | Crea/actualiza Comprador y envía email | EXISTENTE |
| NoVerificado → VerificadoSinPersona | Comprador | Token válido/no usado/no vencido | Marca email probado | EXISTENTE |
| VerificadoSinPersona → Unido | Sistema | No existe User con email equivalente | Crea User y fija userId en transacción | EXISTENTE |
| VerificadoSinPersona → RequierePrueba | Sistema | Existe User laboral | No vincula automáticamente | EXISTENTE |
| RequierePrueba → Unido | Comprador | Password laboral válida | Fija userId | EXISTENTE |
| RequierePrueba → LinkPendiente | Comprador | Sin password utilizable | Genera hash y envía link | EXISTENTE |
| LinkPendiente → Unido | Comprador | Link válido y sesión misma cuenta | Consume token y vincula | EXISTENTE |
| * → Anonimizado | Comprador | Confirmación y pedidos cerrados | Anonimiza | EXISTENTE |

## 22. Arquitectura C4: Context, Container y Component

**Contexto**

```mermaid
flowchart LR
  Buyer["Comprador"] --> App["Wapsell App"]
  Staff["Personal"] --> Biz["Wapsell Negocios"]
  App --> BuyerAPI["Buyer Account API"]
  Biz --> IAM["Identity & Access"]
  BuyerAPI --> IAM
  BuyerAPI --> DB[("PostgreSQL")]
  IAM --> DB
  BuyerAPI --> Mail["Email Service"]
  BuyerAPI --> PI["Process Intelligence"]
  IAM --> PI
```

**Containers:** Wapsell App; Wapsell Negocios; API NestJS; PostgreSQL/Prisma; Email Service; Process Platform. La integración PI de este dominio sigue PROPUESTA hasta evidencia de emisión.

**Components:** CompradorController; CompradorService; ensureBuyerPerson; helpers de person.ts; JwtStrategy; buyer-session.server; _customer.cuenta.tsx; _customer.cuenta_.unir.tsx.

## 23. Arquitectura backend

- Controller: valida DTO, extrae token y delega.
- Service: reglas, verificación, vínculo, sesión y anonimización.
- Person helper: localiza/crea User de solo-persona y permite reutilizarlo en alta laboral.
- Prisma: transacciones y restricciones únicas.
- Email service: entrega links; tokens no se almacenan en claro.
- JWT: separa tipo de sesión y audiencia lógica.

**Transacciones verificadas:** verify consume token y marca email probado en transacción; ensureBuyerPerson crea User y fija Comprador.userId dentro de $transaction; joinBuyer usa updateMany condicionado a userId null y maneja P2002. Confirmación de link consume token y luego vincula en secuencia; revisar atomicidad conjunta como pendiente.

El fallo de ensureBuyerPerson no bloquea login. Esto favorece disponibilidad, pero exige métrica, alerta y reconciliación.

## 24. APIs, DTOs y contratos

Controlador: apps/api/src/auth/comprador/comprador.controller.ts, prefijo /auth/comprador.

| Método | Ruta | Acceso | Contrato / resultado | Estado |
|---|---|---|---|---|
| POST | /registro | Público | nombre,email,password; crea/actualiza comprador no verificado | EXISTENTE |
| POST | /verificar | Público | token; verifica y abre sesión | EXISTENTE |
| POST | /login | Público | email,password; sesión comprador | EXISTENTE |
| GET | /google | OAuth | Inicio Google comprador | EXISTENTE |
| GET | /facebook + callback | OAuth | Facebook con prueba de email | EXISTENTE |
| POST | /facebook/codigo, /facebook/confirmar | Público | Código y confirmación | EXISTENTE; revisar servicio para contrato final |
| GET | /me | Bearer comprador | Perfil del comprador | EXISTENTE |
| GET/PUT/DELETE | /foto | Bearer comprador | Leer/cargar/quitar foto | EXISTENTE |
| GET | /unir | Bearer comprador | unida, nada o por-confirmar | EXISTENTE |
| POST | /unir/clave | Bearer comprador | Password laboral | EXISTENTE |
| POST | /unir/mail | Bearer comprador | Solicita link | EXISTENTE |
| POST | /unir/confirmar | Bearer comprador | Consume link | EXISTENTE |
| GET | /vinculo | Sesión trabajo + permiso | Estado de vínculo | RETIRADO (SSD-IAM-003 PR 3) |
| POST | /vinculo/entrar | Sesión trabajo + permiso | Emite sesión comprador | RETIRADO (SSD-IAM-003 PR 3) |
| POST | /vinculo/clave | Sesión trabajo + permiso | Une por clave | RETIRADO (SSD-IAM-003 PR 3) |
| POST | /vinculo/crear | Sesión trabajo + permiso | Crea cuenta comprador unida | RETIRADO (SSD-IAM-003 PR 3) |
| POST | /vinculo/mail | Sesión trabajo + permiso | Solicita link | RETIRADO (SSD-IAM-003 PR 3) |
| POST | /vinculo/confirmar | Sesión trabajo + permiso | Consume link | RETIRADO (SSD-IAM-003 PR 3) |
| GET | /negocios | Público | Negocios disponibles | EXISTENTE |
| POST | /negocio/:businessSlug | Bearer comprador | Entra como Cliente de negocio | EXISTENTE |
| POST | /eliminar-cuenta | Bearer comprador | Confirmación y baja | EXISTENTE |

Rutas relativas al prefijo del controlador. Contratos deben documentarse con DTOs y tests reales; no agregar identidad: UNIDA a response sin verificar.

## 25. Eventos de dominio e integración

**Estado actual:** en el código revisado no hay evidencia suficiente para afirmar que se emitan transaccionalmente todos los eventos propuestos. No confundir logs, auditoría o métricas con eventos de dominio.

**Catálogo propuesto**

| Evento | Momento | Datos mínimos |
|---|---|---|
| buyer.registration.requested | Alta recibida | process_instance_id, channel, result |
| buyer.email.verified | Token consumido | buyer_id seudonimizado, occurred_at |
| identity.person.created | User creado | IDs seudonimizados |
| identity.link.required | User laboral existente | buyer_id, method_available |
| identity.link.requested | Solicitud de unión | process_instance_id, method |
| identity.link.succeeded | Unión confirmada | IDs seudonimizados, method |
| identity.link.failed | Rechazo/conflicto | reason_code |
| buyer.account.anonymized | Baja concluida | buyer_id seudonimizado, result |

Nunca incluir email, password, JWT, token en claro, código, foto ni payload OAuth.

## 26. Arquitectura frontend

La App Wapsell contiene el área de comprador. La cuenta laboral pertenece a Wapsell Negocios según IAM-003. La interfaz de unión no depende de cookie laboral ni de compartir sesión entre hosts.

Componentes observados: AuthShell; buyer-session.server; buyerApi; formulario de unión; ruta de confirmación. No se especifica panel de administración de identidades dentro de este alcance.

## 27. Especificación de vistas y navegación

### IAM2-V01 — Registro
- Objetivo: crear cuenta de comprador. Actor: visitante.
- Campos: nombre, email, password.
- API: POST /auth/comprador/registro.
- Validaciones: nombre mínimo 2; email válido; password mínimo 8.
- Estados: idle, enviando, email enviado, validación, conflicto.
- Seguridad: no revelar cuentas ajenas; revisar uniformidad de 409.
- Aceptación: no crear User global antes de probar email.

### IAM2-V02 — Verificación
- Entrada: link recibido por email.
- API: POST /auth/comprador/verificar.
- Estados: validando, éxito con sesión, vencido/usado, error.
- Aceptación: token no reutilizable; éxito abre sesión comprador.

### IAM2-V03 — Login
- Campos: email y password; Google/Facebook.
- API: POST /auth/comprador/login u OAuth.
- Estados: loading, autenticado, credenciales inválidas, no verificado, inactivo.
- Aceptación: JWT comprador no habilita endpoints laborales.

### IAM2-V04 — Mi cuenta y estado
- Implementación: _customer.cuenta.tsx.
- Contenido: nombre, email, foto, aviso de vínculo, compras/favoritos.
- Loader obtiene /me y /unir.
- Estados: unida, nada, por-confirmar clave/mail, error.
- Aceptación: tarjeta solo con estado por-confirmar; puede comprar sin unir.

### IAM2-V05 — Unión con contraseña
- Implementación: action de _customer.cuenta.tsx.
- Campo: contraseña laboral.
- API: POST /auth/comprador/unir/clave.
- Estados: enviando, éxito, incorrecta, rate limit, conflicto.
- Aceptación: solo vincula tras bcrypt válido.

### IAM2-V06 — Solicitar link
- API: POST /auth/comprador/unir/mail.
- Link de 30 minutos, abierto en la misma sesión/dispositivo.
- Estados: enviando, enviado, fallo, rate limit.
- Aceptación: token previo pendiente se invalida; nuevo token se guarda como hash.

### IAM2-V07 — Confirmar link
- Implementación: _customer.cuenta_.unir.tsx.
- API: POST /auth/comprador/unir/confirmar.
- Estados: redirect login preservando retorno, confirmando, éxito, error.
- Aceptación: rechaza token de otro comprador, usado o vencido.

### IAM2-V08 — Eliminar cuenta
- Confirmación textual y password cuando aplica.
- API: POST /auth/comprador/eliminar-cuenta.
- Estados: confirmación, pedidos abiertos, procesando, anonimizada, error.
- Aceptación: no baja con pedidos abiertos.

### IAM2-V09 — Entrar a negocio
- API: GET /auth/comprador/negocios y POST /auth/comprador/negocio/:businessSlug.
- Aceptación: Cliente propio por negocio; aislamiento tenant conservado.

**Mapa de navegación**

```mermaid
flowchart TD
  A["Wapsell App"] --> B["Registro / Login"]
  B --> C["Mi cuenta"]
  C --> D{"Estado de unión"}
  D -->|"Unida"| E["Perfil y compras"]
  D -->|"Sin cuenta laboral"| E
  D -->|"Por confirmar: clave"| F["Confirmar contraseña"]
  D -->|"Por confirmar: email"| G["Solicitar link"]
  F --> E
  G --> H["Abrir link con sesión comprador"]
  H --> E
  C --> I["Eliminar cuenta"]
  E --> J["Explorar / comprar"]
```

**Estados de pantalla**

| Vista | Loading | Vacío | Error | Éxito |
|---|---|---|---|---|
| Registro | Enviando | — | Validación/conflicto | Email enviado |
| Verificación | Validando | — | Vencido/usado | Sesión iniciada |
| Cuenta | Cargando | Sin vínculo | API no disponible | Perfil |
| Unión | Enviando | Nada que unir | Clave/link inválido | Cuentas unidas |
| Baja | Procesando | — | Pedidos abiertos | Anonimizada |

Responsive: formulario de una columna en móvil; labels persistentes; errores asociados; foco visible; mensajes no dependientes solo del color; estados anunciables.

## 28. Integración con Process Intelligence & Data Mining

### 28.A Captura
Procesos: IAM2.REGISTRO (solicitud a verificación/abandono); IAM2.PERSONA (intento de crear User a resultado); IAM2.UNION (detección de coincidencia a unión/abandono); IAM2.BAJA (solicitud a anonimización/rechazo).

### 28.B Contrato canónico

| Campo | Mapeo |
|---|---|
| tenant_id | null: identidad global/comprador universal; no inferir tenant |
| process_id | IAM2.REGISTRO / PERSONA / UNION / BAJA |
| process_instance_id | UUID de instancia |
| process_version | Versión BPMN publicada |
| activity_id | Actividad normalizada |
| event_id | UUID idempotente |
| entity_type/entity_id | Comprador/identidad, ID seudonimizado según política |
| previous_state/current_state | Estado anterior/nuevo |
| occurred_at/recorded_at | Hecho/ingestión |
| actor_id | ID interno seudonimizado |
| correlation_id/causation_id | Correlación y causa |
| result | OK / REJECTED / EXPIRED / CONFLICT / ERROR |
| source | api.auth.comprador, api.auth.person, web.customer |

Alinear estructura final al contrato vigente de SPEC-PI-001; esta tabla no crea contrato nuevo.

### 28.C Análisis
Conversión registro-verificación; tiempo de verificación; compradores con User global; colisiones con User laboral; conversión y duración de unión; fallos por método; tokens vencidos; bajas rechazadas por pedidos abiertos; duración de anonimización.

### 28.D Data Mining
Casos potenciales: detección de picos de fallos; patrones técnicos de abuso por proceso/IP agregada con gobierno de privacidad; predicción de abandono de verificación/unión; clasificación de causas operativas. No generar puntajes de riesgo individual ni inferencias sensibles.

### 28.E Process Mining
Process Discovery; Variant Analysis por método; Performance Analysis; Conformance Checking contra BPMN aprobado; detectar transiciones inválidas, tokens reusados, unión sin prueba y baja con pedidos abiertos.

### 28.F Visualización
App comprador: estado individual y mensajes accionables, nunca analítica global. Consola PI: agregados de conversión, duración, errores y variantes. No duplicar el motor analítico en este dominio.

### 28.G Gobierno
Idempotencia por event_id; Outbox transaccional para eventos ligados a persistencia; prohibido enviar PII/secretos; retención según SPEC-PI-001 y política legal vigente; versionado; tenant_id null para procesos globales; occurred_at y recorded_at para tardíos; alertar fallos de ensureBuyerPerson.

## 29. Seguridad y aislamiento multi-tenant

- User y Comprador son registros globales; no añadir businessId.
- Operaciones comerciales usan contexto de negocio y autorización vigente.
- JWT comprador lleva typ comprador y no se convierte en sesión laboral.
- No confiar en email Facebook hasta prueba requerida.
- Tokens aleatorios, almacenados como hash, de un uso y con vencimiento.
- No registrar secretos ni PII innecesaria.
- Revisar enumeración de cuentas en registro y respuestas.
- Rate limit de unión está en memoria; evaluar mecanismo distribuido.
- No inferir sesión compartida entre Wapsell App y Negocios; aplicar IAM-003.

## 30. Integridad transaccional y concurrencia

**Invariantes:** User.email unique; Comprador.email unique; Comprador.userId nullable unique; User.usuarioId nullable unique; token hash unique; unión condicionada a userId null.

**Carreras**
1. Logins simultáneos intentan crear persona: transacción y unique constraints deben dejar una identidad.
2. Dos compradores no pueden reclamar mismo User: unique de Comprador.userId.
3. Link no se consume más de una vez: update condicional de usedAt.
4. Creación User + asignación userId debe ser atómica.
5. Fallo debe revertir User huérfano.

**Pendiente:** confirmación de link consume token y luego ejecuta unión en secuencia de servicio. Revisar si ambas operaciones deben ser una única transacción para evitar token consumido sin vínculo. No cambiar en esta entrega.

## 31. Auditoría y trazabilidad

Registrar: alta, email verificado, User creado, unión solicitada/confirmada/rechazada, método, anonimización, conflicto unique y error recuperable.

No registrar email completo, password, tokens, identificadores OAuth sensibles ni payloads completos. Distinguir actor humano, sistema y proveedor; correlacionar sin PII como clave.

## 32. Observabilidad y métricas

| Métrica | Tipo | Segmentación |
|---|---|---|
| buyer_registration_total | Counter | canal, resultado |
| buyer_email_verification_total | Counter | resultado, latencia |
| identity_person_creation_total | Counter | creado/existente/conflicto/error |
| buyer_link_attempt_total | Counter | método, resultado |
| buyer_link_duration_seconds | Histogram | método, resultado |
| buyer_link_rate_limited_total | Counter | endpoint |
| buyer_account_anonymization_total | Counter | resultado |
| buyer_identity_reconciliation_backlog | Gauge | clase de estado, nunca email |

Alertar por errores de creación, rate limit anómalo, links vencidos/no entregados, divergencia de estado y fallos de anonimización.

## 33. Requisitos no funcionales

Seguridad OWASP; disponibilidad de compra independiente de la creación secundaria de persona; asociaciones únicas y atómicas; minimización y retención legal; índices adecuados para email/IDs; rate limit distribuido antes de escalar horizontalmente; accesibilidad; compatibilidad de tokens y contratos hasta migración aprobada.

## 34. Testing y estrategia QA

**Unit:** normalización email; clasificación de unión; elegibilidad laboral; token vencido/usado; rate limit; no crear User si ya existe; login no bloqueado por fallo recuperable de ensureBuyerPerson.

**Integración PostgreSQL:** registro/verificación; Google/Facebook; C3 por clave/link; cuenta laboral inactiva; token de otro comprador; dos uniones concurrentes; dos creaciones concurrentes; antisecuestro; baja con pedidos abiertos/cerrados; rechazo JWT comprador en guard laboral.

**Frontend:** estados unida/nada/por-confirmar; password; link; redirect de retorno; loading/error/success; accesibilidad.

**E2E:** registro → verificación → compra; colisión laboral sin unión automática; unión y perfil Red; baja laboral conserva compra pero no panel; apps con sesiones independientes IAM-003.

## 35. Criterios UAT

- UAT-IAM2-001: comprador nuevo prueba email y obtiene User si no existe User previo.
- UAT-IAM2-002: User laboral coincidente no se vincula automáticamente.
- UAT-IAM2-003: comprador C3 compra antes de unirse.
- UAT-IAM2-004: password laboral válida une una sola vez.
- UAT-IAM2-005: password incorrecta no une y limita intentos.
- UAT-IAM2-006: Google-only requiere link.
- UAT-IAM2-007: link vencido/usado/de otro comprador no une.
- UAT-IAM2-008: token comprador no abre panel.
- UAT-IAM2-009: cuenta laboral dada de baja no se recupera con clave antigua.
- UAT-IAM2-010: baja con pedidos abiertos se rechaza.
- UAT-IAM2-011: baja permitida anonimiza según política.
- UAT-IAM2-012: sesiones de Wapsell y Negocios separadas.

## 36. Migración y compatibilidad

Esta revisión no autoriza migración de schema.

**Estado observado:** Comprador.userId nullable unique; no se encontró CHECK que exija userId para comprador activo; ensureBuyerPerson cubre creación oportunista; coincidencias con User laboral requieren prueba. Los conteos de producción del 2026-12-17 son históricos y no constituyen medición actual.

**Pasos condicionados:** consulta C1–C5 solo lectura; reconciliar anonimización/inactivos; presentar al Owner; diseñar CHECK reversible solo con remanente compatible y autorización explícita. No ejecutar backfill ni ALTER en este trabajo.

Compatibilidad: conservar JWT comprador; mantener endpoints mientras apps se separan; no trasladar cookies entre hosts; User de solo-persona no abre panel.

## 37. Riesgos y decisiones pendientes

| ID | Riesgo | Severidad | Mitigación |
|---|---|---|---|
| R-IAM2-01 | Enumeración por 409 de registro | Alta | Uniformar respuestas y test seguridad |
| R-IAM2-02 | ensureBuyerPerson falla y comprador queda sin identidad | Media | Métrica, alerta, reconciliación |
| R-IAM2-03 | Rate limit local no compartido entre réplicas | Media | Store distribuido |
| R-IAM2-04 | Token consumido sin vínculo ante fallo posterior | Media | Revisar atomicidad |
| R-IAM2-05 | CHECK prematuro | Alta | Medición y autorización |
| R-IAM2-06 | Confusión de sesión entre apps | Alta | IAM-003 y pruebas host/cookie |
| R-IAM2-07 | Eventos PI con PII o sin correlación | Alta | Contrato minimizado |

**Decisiones registradas**

| ID | Decisión | Estado histórico |
|---|---|---|
| D-IAM2-01 | Credenciales separadas durante transición; no copiar hashes | APROBADA 2026-12-17 |
| D-IAM2-02 | Unión desde sesión de comprador | APROBADA 2026-12-17 |
| D-IAM2-03 | C3 puede seguir comprando sin plazo forzoso | APROBADA 2026-12-17 |
| D-IAM2-04 | Anonimizar perfil Red al borrar según política | APROBADA 2026-12-17 |
| D-IAM2-05 | Medición de producción solo lectura antes de cambio estructural | APROBADA 2026-12-17 |
| D-IAM2-06 | Reutilizar User de solo-persona al crear cuenta laboral | APROBADA 2026-12-17 |

**Decisiones pendientes**
- D-IAM2-07: ¿Uniformar respuesta de registro? A) respuesta/tiempo indistinguibles y envío seguro (sugerida); B) mantener 409 específico; C) diferir. Impacto seguridad/UX.
- D-IAM2-08: ¿CHECK para compradores activos con userId? A) solo tras medición y remanente cero (sugerida); B) excepción documentada por Owner; C) mantener nullable. Impacto datos/migración.
- D-IAM2-09: ¿Consumo link y asignación userId en una transacción? A) atómica (sugerida); B) secuencia con compensación; C) diferir. Impacto integridad.
- D-IAM2-10: ¿Rate limit compartido? A) antes de escalar API horizontalmente (sugerida); B) memoria si una réplica; C) gateway. Impacto seguridad/operación.
- D-IAM2-11: ¿Retención de eventos PI? A) heredar SPEC-PI-001 y política legal vigente (sugerida); B) retención fija aquí; C) no persistir event log. Impacto privacidad/analítica.

D-IAM3-01..04 pertenecen a SSD-IAM-003 y permanecen decisiones aprobadas de separación por aplicación.

## 38. Matriz de trazabilidad

| Regla/requisito | Proceso | API/componente | Vista | Test/UAT |
|---|---|---|---|---|
| BR-IAM2-001 | P-IAM2-01/04 | register, verify, signIn, ensureBuyerPerson | V01–V03 | Integración, UAT-001 |
| BR-IAM2-002 | P-IAM2-02/05 | login, joinWithWorkPassword | V03/V05 | Unit + integración |
| BR-IAM2-003 | P-IAM2-04/05 | ensureBuyerPerson, buyerAndWork, joinBuyer | V04–V07 | Antisecuestro, UAT-002/004 |
| BR-IAM2-007 | P-IAM2-02 | JWT typ, JwtStrategy | V03 | Guard, UAT-008 |
| BR-IAM2-009 | P-IAM2-07 | deleteAccount | V08 | Integración, UAT-010/011 |
| BR-IAM2-010/011 | P-IAM2-05 | joinBuyer, joinWithToken | V05–V07 | Concurrencia/token |
| BR-IAM2-013 | Alta laboral | findPersonOnlyUser, claimStaffUser | Fuera de UI comprador | Integración |
| BR-IAM2-017 | P-IAM2-02/05 | Cookies por host / IAM-003 | V01–V09 | E2E IAM-003 |
| PI-IAM2-01 | P-IAM2-01..08 | Catálogo propuesto de eventos | Consola PI | Outbox pendiente |

## 39. Diagramas de secuencia

### 39.1 Registro, verificación y creación de persona

```mermaid
sequenceDiagram
  actor B as Comprador
  participant W as Wapsell App
  participant C as CompradorController
  participant S as CompradorService
  participant DB as PostgreSQL
  participant M as EmailService
  B->>W: Completa registro
  W->>C: POST /auth/comprador/registro
  C->>S: register(dto)
  S->>DB: Busca o crea Comprador
  S->>M: Envía link
  M-->>B: Email con token
  B->>W: Abre link
  W->>C: POST /auth/comprador/verificar
  C->>S: verify(token)
  S->>DB: Consume token y verifica email
  S->>S: signIn -> ensureBuyerPerson
  S->>DB: Crea User y fija userId si email libre
  S-->>W: Sesión comprador
```

### 39.2 Unión desde sesión de comprador

```mermaid
sequenceDiagram
  actor B as Comprador
  participant W as Wapsell App
  participant C as CompradorController
  participant S as CompradorService
  participant DB as PostgreSQL
  participant M as EmailService
  B->>W: Abre Mi cuenta
  W->>C: GET /auth/comprador/unir
  C->>S: joinStatus(token)
  S->>DB: Busca User laboral elegible
  S-->>W: por-confirmar + método
  alt Cuenta laboral con password
    B->>W: Ingresa password
    W->>C: POST /unir/clave
    C->>S: joinWithWorkPassword
    S->>DB: Verifica hash y actualiza userId
  else Sin password laboral utilizable
    B->>W: Solicita link
    W->>C: POST /unir/mail
    C->>S: joinByEmail
    S->>DB: Guarda hash del token
    S->>M: Envía link
    B->>W: Abre link con sesión comprador
    W->>C: POST /unir/confirmar
    C->>S: joinWithToken
    S->>DB: Consume token y vincula
  end
  S-->>W: Estado unido o error
```

## 40. BPMN 2.0 y diagramas complementarios

No se declara un archivo BPMN existente como validado en esta revisión. El flujo de unión debe modelarse como BPMN 2.0 conceptual con lanes Comprador, Wapsell App, API de identidad y Servicio de correo.

**Flujo conceptual (no ejecutable)**

```mermaid
flowchart TD
  A["Comprador autenticado"] --> B["Consultar estado de unión"]
  B --> C{"¿Ya está unido?"}
  C -->|"Sí"| Z["Fin: identidad unida"]
  C -->|"No"| D{"¿Existe cuenta laboral elegible?"}
  D -->|"No"| N["Fin: continúa como comprador"]
  D -->|"Sí"| E{"¿Tiene contraseña laboral activa?"}
  E -->|"Sí"| F["Validar contraseña"]
  F --> G{"¿Válida?"}
  G -->|"No"| H["Rechazar y aplicar rate limit"]
  H --> Z2["Fin: no vinculado"]
  G -->|"Sí"| I["Vincular userId si sigue null"]
  E -->|"No"| J["Generar token y enviar email"]
  J --> K["Abrir link con sesión del mismo comprador"]
  K --> L{"¿Token válido, vigente y no usado?"}
  L -->|"No"| Z2
  L -->|"Sí"| M["Consumir token y vincular"]
  I --> Z
  M --> Z
```

Es conceptual, no BPMN ejecutable. La futura versión BPMN debe incluir eventos, gateways, service tasks, message flows y BPMN DI. No se afirma validación XML porque no se creó ni ejecutó archivo BPMN en este cambio.

---

## Anexo A — Evidencia de código del baseline

| Archivo | Evidencia |
|---|---|
| apps/api/prisma/schema.prisma | Modelos User y Comprador; Comprador.userId nullable unique |
| apps/api/src/auth/person.ts | findPersonOnlyUser, emailHasStaffUser, claimStaffUser, ensureBuyerPerson |
| apps/api/src/auth/comprador/comprador.service.ts | Registro, verify, login, signIn, unión y baja |
| apps/api/src/auth/comprador/comprador.controller.ts | Rutas reales y DTOs |
| apps/wapsell-remix/app/routes/_customer.cuenta.tsx | Perfil, estado y acciones de unión |
| apps/wapsell-remix/app/routes/_customer.cuenta_.unir.tsx | Confirmación del link con sesión comprador |
| apps/api/src/auth/jwt.strategy.ts | Rechazo de token comprador en sesión laboral; ubicación exacta a verificar |

## Anexo B — Limitaciones

Revisión estática de código/schema; no se ejecutaron tests ni SQL productivo. No se validaron todos los tests ni runtime de ambas apps. Eventos PI siguen propuestos. Mermaid no fue ejecutado en validador en esta entrega. No se creó ni validó XML BPMN. La clasificación de decisiones refleja registros documentales disponibles.

## Anexo C — Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-17 | Versión original y decisiones D-IAM2 |
| 0.2 | 2026-12-28 | Reconciliación con main; corrección AS-IS, reglas, APIs, frontend, seguridad, estados, PI y trazabilidad; coordinación con SSD-IAM-003 |
