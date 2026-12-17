# SSD-IAM-002 — Identidad única: todo comprador es una persona (`User`) (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-IAM2-01..05 **APROBADAS por el Owner 2026-12-17** (opción recomendada) |
| Fecha | 2026-12-17 |
| Tipo | Adenda de SPEC-IAM-001 (Identity & Access) |
| Origen | D-RED-03 (Owner 2026-12-17): `Comprador` se consolida en `User`, `Comprador.userId` obligatorio |
| Depende de | SSD-RED-000 (R-RED-001..005) |
| Bloquea | SSD-PRF-001 Perfiles de la Red |
| Base de código | `origin/main` `f3323720` |

---

## 1. Resumen

Hoy una persona puede tener **dos cuentas que no se conocen**: la de trabajo (`User`, con la que entra al panel) y la de comprador (`Comprador`, con la que compra en las tiendas). Solo se unen si la persona lo pide y demuestra que es la misma: el «Login por rol» del 2026-11-26.

Wapsell Red necesita que **toda persona sea un `User`**, porque perfiles, seguidores, creadores y postulaciones se cuelgan de `User.id` (R-RED-002). Este SSD define cómo llegar a eso:

- **Sin borrar `Comprador`**: el ERP lo sigue usando (`Cliente.compradorId`, favoritos, direcciones, tokens).
- **Sin unir cuentas sin prueba**: se respeta el resguardo contra secuestro de cuentas (PR #459).
- **Sin cortar sesiones**: los compradores siguen entrando como hoy.

Analogía: hoy la persona tiene una credencial del trabajo y una tarjeta de cliente, cada una con su propio número. Pasamos a que toda tarjeta de cliente esté abrochada a una credencial-persona. Si ya existe una credencial con el mismo email pero nadie demostró que es la misma persona, no se abrochan solas: se le pide a la persona que lo confirme.

## 2. AS-IS (verificado)

| Hecho | Evidencia |
|---|---|
| `User`: `email @unique`, `googleId @unique`, `passwordHash?`, foto; relación `Comprador?` | `prisma/schema.prisma`, `model User` |
| `Comprador`: `email @unique`, `googleId @unique`, `passwordHash?`, `emailVerificadoAt?`, `activo`, **`userId String? @unique`** con `onDelete: SetNull` | `prisma/schema.prisma:2625-2644` |
| Dependen de `Comprador.id`: `Cliente.compradorId`, `CompradorDireccion`, `CompradorFavorito` (cascade), `CompradorToken`, y otros (15 referencias en el schema) | `prisma/schema.prisma:2654-2712` |
| Sesión de comprador: JWT `{ sub: compradorId, typ: 'comprador' }`, 30 días. `JwtStrategy` rechaza todo token con `typ`, así que **nunca** sirve como sesión de staff | `src/auth/comprador/comprador.service.ts:42,64,332` |
| Unión de cuentas existente («Login por rol», Owner 2026-11-26): `linkStatus`, `linkWithPassword`, `linkCreate`, `linkByEmail` (link de 30 min), `linkWithToken`, con 5 intentos cada 15 min | `comprador.service.ts:155-330` |
| La unión exige que el comprador esté activo, con el email verificado y sin otro `userId`; si el comprador ya está unido a otra persona → conflicto | `comprador.service.ts:177,184,209,259` |
| `User` y `Comprador` **sin RLS**; acceso por servicio y cliente de sistema permitido | `system-client-allowlist.json` (`auth/comprador/comprador.service.ts`) |
| Borrar la cuenta del comprador = anonimizar («Cliente eliminado»), solo con pedidos cerrados | `comprador.service.ts` (`DELETED_CUSTOMER`, `CLOSED_ORDER_STATES`); PR #416 |

### 2.1 Estados posibles de un comprador hoy

| Caso | Situación | Cantidad en prod |
|---|---|---|
| C1 | `Comprador` con `userId` (unido) | **Por medir** (consulta de §10.1) |
| C2 | `Comprador` sin `userId` y **ningún** `User` con su email | 0 |
| C3 | `Comprador` sin `userId` y **existe** un `User` con el mismo email, sin unir | **3** |
| C4 | `Comprador` sin `userId`, inactivo o sin email verificado | 0 |
| C5 | `Comprador` anonimizado (cuenta borrada) | 0 |

## 3. TO-BE

```mermaid
erDiagram
  User ||--|| Comprador : "userId obligatorio (todo comprador activo)"
  Comprador ||--o{ Cliente : "uno por negocio"
  Comprador ||--o{ CompradorFavorito : ""
  Comprador ||--o{ CompradorDireccion : ""
  User ||--o{ Membership : "staff"
  User {
    string id PK
    string email UK
    string passwordHash "nullable"
    string googleId UK
  }
  Comprador {
    string id PK
    string userId UK "FK User — NOT NULL para activos"
    string email UK
    datetime emailVerificadoAt
    boolean activo
  }
```

Reglas nuevas:

- **BR-IAM2-001:** dar de alta un comprador nuevo (email/contraseña o Google) crea en **la misma transacción** el `User` y el `Comprador` unido. Si ya existe un `User` con ese email → se aplica **BR-IAM2-003**, no se crea nada nuevo.
- **BR-IAM2-002:** **dónde vive la credencial** — `PENDIENTE` (D-IAM2-01). Recomendado: mientras dure la transición, cada tabla conserva la suya; no se copian hashes de contraseña entre tablas.
- **BR-IAM2-003:** **nunca se unen cuentas sin prueba de la persona.** Si el email coincide con un `User` existente, la persona debe probarlo con la contraseña de la otra cuenta, con el link por email o con Google verificado. Es el flujo de «Login por rol», reutilizado.
- **BR-IAM2-004:** un comprador en estado **C3** puede seguir comprando, pero **no puede usar Wapsell Red** hasta unir. La App le muestra «Confirmá que esta cuenta es tuya para usar tu perfil».
- **BR-IAM2-005:** un comprador **C4** (inactivo o sin verificar) no recibe `User` hasta que verifique el email.
- **BR-IAM2-006:** un comprador **C5** (anonimizado) no recibe `User` nunca.
- **BR-IAM2-007:** la sesión del comprador **no cambia de formato** (`typ: 'comprador'`). Los endpoints de la Red obtienen la persona con `Comprador.userId`; un comprador sin unir recibe `409 IDENTIDAD_SIN_UNIR`.
- **BR-IAM2-008:** cuando ya no queden compradores activos sin `userId` (C2 = C3 = C4 = 0, salvo anonimizados), la columna pasa a obligatoria por CHECK: `activo = false OR "userId" IS NOT NULL`. No se usa `NOT NULL` liso, para no romper a los anonimizados.
- **BR-IAM2-009:** borrar la cuenta conserva el patrón actual: se anonimiza el `Comprador` y, con D-IAM2-04, también el perfil de la Red. El `User` se borra o anonimiza solo si no tiene `Membership` activa.

## 4. Procesos

### 4.1 Alta de comprador (TO-BE)

```mermaid
flowchart TD
  A[Persona se registra como comprador] --> B{¿Existe User con ese email?}
  B -- No --> C[TX: crea User + Comprador unido] --> D[Envía verificación de email]
  B -- Sí --> E[No crea nada nuevo]
  E --> F[Pantalla: «Ya tenés cuenta en Wapsell. Entrá con ella o confirmá por email»]
  F --> G[Flujo Login por rol existente: contraseña, link o Google]
  G --> H[Comprador creado y unido a ese User]
```

### 4.2 Migración de los existentes

```mermaid
flowchart TD
  S[Comprador sin userId] --> T{¿Anonimizado?}
  T -- Sí --> X[C5: se deja así]
  T -- No --> U{¿Activo y email verificado?}
  U -- No --> V[C4: espera verificación; se une al verificar]
  U -- Sí --> W{¿User con el mismo email?}
  W -- No --> Y[C2: backfill crea User y une — sin contraseña copiada]
  W -- Sí --> Z[C3: NO se une; aviso en la App para confirmar]
```

- **C2 (backfill)**: el `User` se crea con email, nombre y foto del comprador, **sin** `passwordHash`. La persona sigue entrando con su sesión de comprador. El `User` es el ancla de la Red; no es todavía una credencial nueva.
- **C3**: no se toca. Al entrar, la App muestra el aviso de BR-IAM2-004, que lleva al flujo de unión existente.
- El backfill es **idempotente**: se puede correr varias veces y solo procesa C2.

## 5. Estados

```mermaid
stateDiagram-v2
  [*] --> SinUnir: alta antes de IAM-002
  [*] --> Unido: alta después de IAM-002 (BR-IAM2-001)
  SinUnir --> Unido: backfill C2 / unión con prueba C3 / verificación C4
  SinUnir --> Anonimizado: borra su cuenta
  Unido --> Anonimizado: borra su cuenta
  Anonimizado --> [*]
```

| Transición | Actor | Condición | Efecto | Evento (D-RED-14) |
|---|---|---|---|---|
| SinUnir → Unido (backfill) | Sistema | C2 | Crea User, fija userId | `identity.BuyerLinked` (source: worker) |
| SinUnir → Unido (prueba) | Comprador | C3 + prueba válida | Fija userId | `identity.BuyerLinked` (source: api) |
| Alta → Unido | Comprador | BR-IAM2-001 | Crea User + Comprador | `identity.BuyerRegistered` |
| * → Anonimizado | Comprador | Pedidos cerrados | Patrón PR #416 | `identity.BuyerDeleted` |

## 6. APIs y contratos

| Método y ruta | Cambio | Contrato |
|---|---|---|
| `POST /comprador/registro` (existente) | Crea User + Comprador; si el email ya existe como User, responde `409 CUENTA_EXISTENTE` con `{ unir: true }` | No cambia el cuerpo de la petición |
| `GET /comprador/yo` (existente) | Agrega `identidad: 'UNIDA' \| 'SIN_UNIR'` | Campo nuevo y opcional: compatible |
| Flujo «Login por rol» (existente) | Se habilita también desde la sesión de **comprador** (hoy arranca desde la de trabajo) | Endpoints nuevos espejo: `POST /comprador/unir/{password,email,token}`. Detalle en el §13, D-IAM2-02 |
| Endpoints de la Red | Resuelven la persona con `Comprador.userId` | `409 IDENTIDAD_SIN_UNIR` si falta |

Validaciones:
- email normalizado a minúsculas;
- los mismos límites de intentos del flujo actual (5 cada 15 min por cuenta);
- link de unión de uso único y 30 minutos.

**Verificar las rutas exactas** en `comprador.controller.ts` antes de implementar. Los nombres de esta tabla son descriptivos.

## 7. Frontend (App de la persona)

| Vista | Qué cambia |
|---|---|
| Registro (`_customer` / `entrar`) | Si responde `CUENTA_EXISTENTE`, muestra «Ya tenés una cuenta con este email» con dos botones: «Entrar con esa cuenta» y «Confirmar por email» |
| Cuenta (`_customer.cuenta`) | Si `identidad = SIN_UNIR`, muestra una tarjeta «Confirmá que esta cuenta es tuya para usar tu perfil en Wapsell» que abre el flujo de unión |
| Panel del negocio | Sin cambios: el «Login por rol» actual sigue igual |

Estados: cargando, error de prueba («La contraseña no coincide», «El link venció») y éxito («Listo, tus cuentas quedaron unidas»). Accesibilidad: mensajes en `aria-live="polite"`, nunca `role="status"`.

## 8. Seguridad

- **Antisecuestro (núcleo de este SSD)**: el backfill **solo** une cuando no existe otro `User` con ese email (C2). Cualquier coincidencia exige prueba (BR-IAM2-003). Test obligatorio: un atacante registra un comprador con el email de un dueño de negocio y **no** obtiene el `User` del dueño.
- **Sin copiar hashes** entre tablas (BR-IAM2-002).
- **Sesiones separadas**: un token de comprador sigue sin servir como sesión de staff (`JwtStrategy`, sin cambios).
- **RLS de persona (D-RED-05)**: no se aplica en este SSD. Se agrega cuando nazcan las tablas de persona en SSD-PRF-001; acá solo se prepara el `User` como ancla.
- **Auditoría**: `AuditLog` con acciones `IDENTIDAD_UNIDA` (con el método: backfill, contraseña, email o Google) y `IDENTIDAD_CREADA`. Sin emails en el detalle.

## 9. Process Intelligence

Event log `identity` con estas actividades: BuyerRegistered, BuyerLinkRequested, BuyerLinked, BuyerLinkFailed y BuyerDeleted.

Preguntas de análisis:
- ¿cuántos C3 confirman y en cuánto tiempo?
- ¿cuántos abandonan la unión?
- ¿hay picos de intentos fallidos, que podrían indicar abuso? Se miran sobre el proceso, nunca como puntaje de una persona.

## 10. Migración

### 10.1 Medición previa en producción (solo lectura, requiere OK del Owner)

```sql
BEGIN TRANSACTION READ ONLY;
SELECT
  count(*) FILTER (WHERE c."userId" IS NOT NULL)                                   AS c1_unidos,
  count(*) FILTER (WHERE c."userId" IS NULL AND c.activo AND c."emailVerificadoAt" IS NOT NULL
                   AND u.id IS NULL)                                                AS c2_backfill,
  count(*) FILTER (WHERE c."userId" IS NULL AND c.activo AND c."emailVerificadoAt" IS NOT NULL
                   AND u.id IS NOT NULL)                                            AS c3_requiere_prueba,
  count(*) FILTER (WHERE c."userId" IS NULL AND (NOT c.activo OR c."emailVerificadoAt" IS NULL)) AS c4_c5
FROM "Comprador" c
LEFT JOIN "User" u ON lower(u.email) = lower(c.email);
ROLLBACK;
```

**Resultado (prod, solo lectura, 2026-12-17):** 3 compradores en total → C1 = 0, C2 = 0, **C3 = 3**, C4 = 0, C5 = 0; `User` = 5. Consecuencia: el backfill (PR 2) no tiene filas → **se omite**; el trabajo real es el flujo de unión C3 (PR 3). Volver a medir antes del PR 4.

### 10.2 Pasos

1. **PR 1: alta nueva unida** (BR-IAM2-001 y 003). Sin migración de esquema. Desde acá ya no nacen compradores sin unir.
2. ~~**PR 2: backfill C2**~~ (omitido: C2 = 0 en prod; queda como comando solo si la medición cambia), como comando idempotente (`cli`) y no como migración SQL, para poder correrlo, verificarlo y repetirlo. Primero en seco (`--dry-run`), con el conteo.
3. **PR 3: aviso C3** en la App y unión desde la sesión de comprador.
4. **PR 4: CHECK BR-IAM2-008**, solo cuando la consulta de §10.1 dé C2 = C3 = C4 = 0 (o el Owner acepte el remanente).

Rollback:
- PR 1 y PR 3 se revierten con el código.
- PR 2 deja `User` sin contraseña, que no son credenciales usables. Revertirlo consiste en vaciar `userId` de los unidos por backfill, identificados en el `AuditLog`.
- PR 4 se revierte quitando el CHECK.

## 11. Testing

| Nivel | Casos |
|---|---|
| Unit | Clasificación C1–C5; normalización de email; idempotencia del backfill |
| Integración (DB tipo CI, `shadow` + `enforce`) | Alta nueva crea los dos registros; alta con email de un User existente → 409 sin crear; backfill une solo C2; **antisecuestro**; unión C3 con contraseña, link y token vencido; endpoint de la Red con comprador sin unir → 409; borrar la cuenta anonimiza |
| Frontend (vitest) | Tarjeta SIN_UNIR; mensajes de error; registro con `CUENTA_EXISTENTE` |
| E2E | Registrarse, comprar en una tienda y ver `identidad: UNIDA` |

## 12. Criterios de aceptación y UAT

- [ ] Ningún comprador nuevo queda sin `userId`.
- [ ] El backfill en seco informa los mismos números que la consulta de §10.1.
- [ ] Ninguna cuenta se une sin prueba cuando hay coincidencia de email (test antisecuestro en verde).
- [ ] Los compradores existentes siguen entrando y comprando sin hacer nada (UAT con una cuenta C2 y otra C3).
- [ ] La sesión de comprador sigue sin servir para el panel.

## 13. Decisiones (APROBADAS 2026-12-17, opción recomendada)

| ID | Pregunta | Opciones | Recomendación |
|---|---|---|---|
| D-IAM2-01 | ¿Dónde vive la contraseña cuando la persona está unida? | A) Cada tabla conserva la suya durante la transición; se unifica después · B) Se mueve todo a `User` ya · C) Solo `Comprador` | **A** (menos riesgo: no se tocan logins que hoy funcionan) |
| D-IAM2-02 | ¿Se puede iniciar la unión desde la sesión de comprador? | A) Sí, espejo del flujo actual · B) Solo desde la cuenta de trabajo, como hoy · C) Solo por email | **A** (lo necesita C3) |
| D-IAM2-03 | ¿Qué pasa con los C3 que nunca confirman? | A) Siguen comprando sin Red, indefinidamente · B) Plazo y aviso por email · C) Unión forzada | **A** (C es inseguro) |
| D-IAM2-04 | Al borrar la cuenta, ¿qué pasa con el perfil de la Red? | A) Se anonimiza junto con el comprador · B) Queda el perfil · C) Se borra todo | **A** (coherente con PR #416 y Play Store) |
| D-IAM2-05 | ¿Medir en prod con la consulta de §10.1 (solo lectura)? | A) Sí, antes del PR 2 · B) No medir | **A** |
| D-IAM2-06 | Alta de negocio e invitaciones con un comprador que ya tiene `User` | **A) Reutilizar el `User` de solo-persona** · B) Crear el `User` del comprador recién al usar la Red · C) No consolidar | **A** (aprobada 2026-12-17) |

## 14. Riesgos

| Riesgo | Mitigación |
|---|---|
| Secuestro de cuenta por email coincidente | BR-IAM2-003 + test obligatorio |
| Romper logins de compradores | La sesión no cambia; no se copian hashes |
| Backfill parcial | Idempotente, en seco primero, auditado |
| Conflicto con las sesiones de otra sesión de trabajo en auth | Coordinar: `auth/` es zona sensible; PRs chicos desde `origin/main` |

## 15. Hallazgos al implementar (2026-12-17, PR #585)

1. **El registro no puede responder «ya tenés cuenta».** El registro del comprador da la misma respuesta exista o no el email, para no revelar qué emails usa cada persona (`comprador.service.ts`, `register`). Por eso `409 CUENTA_EXISTENTE` (§6, BR-IAM2-001) **no se implementa**. El `User` se crea cuando el email queda probado: al verificar el link, al iniciar sesión con una cuenta verificada o al entrar con Google.
2. **El alta de negocio y las invitaciones creaban siempre un `User` nuevo.** Con compradores que ya tienen `User`, abrir un negocio daba «ya hay una cuenta con ese email» (`signup.service.ts`, `assertFree`) y aceptar una invitación chocaba por email duplicado (`invitations.service.ts`). Decisión del Owner (2026-12-17, **D-IAM2-06 = A**): esos flujos y el alta desde plataforma **reutilizan el `User` de solo-persona** (sin `usuarioId` ni `Membership`). Un email que ya es de personal sigue sin poder registrar otro negocio.
3. **Unión al iniciar sesión.** Los compradores verificados de antes reciben su `User` la próxima vez que entran, siempre que nadie tenga ya ese email. Esto reemplaza al backfill del PR 2.
4. El personal inicia sesión por `Usuario`, nunca por `User`: un `User` de solo-persona no da acceso al panel.
5. **Unión C3 desde la sesión de comprador (PR #586, D-IAM2-02 = A).** Endpoints `GET /auth/comprador/unir` y `POST unir/{clave,mail,confirmar}` (en vez de `/comprador/unir/{password,email,token}` del §6). Agrega la regla **BR-IAM2-011**: solo se une una cuenta de trabajo **con el email probado**, es decir, con la contraseña creada desde el mail o con Google. El alta de negocio crea la cuenta de trabajo antes de probar el email, así que un negocio registrado con un email ajeno nunca puede quedar unido al comprador dueño de ese email. Si la cuenta de trabajo tiene contraseña, se pide esa contraseña; si solo usa Google, se manda un enlace nuevo por mail (30 min, un uso), que se abre con la misma sesión de comprador.

## 16. Trazabilidad

| Regla | Origen | Test |
|---|---|---|
| BR-IAM2-001 | D-RED-03 | Alta crea User + Comprador |
| BR-IAM2-003 | PR #459 (pre-hijack), R-RED-002 | Antisecuestro |
| BR-IAM2-004/007 | R-RED-002 | Red → 409 sin unir |
| BR-IAM2-008 | D-RED-03 | CHECK solo con remanente 0 |
| BR-IAM2-009 | PR #416, D-IAM2-04 | Borrado anonimiza |
