# Fase 0 — Auditoría de seguridad y continuidad

**Fecha:** 2026-12-03  
**Estado:** BASELINE DE EVIDENCIA — IMPLEMENTACIÓN OPERATIVA PENDIENTE  
**Repositorio:** `fmonfasani/otrarondamas`  
**Rama inspeccionada:** `main`  
**Commit inspeccionado:** `99c6727f857389d9981a9913d76624b5fbb81cee`  
**Alcance:** inspección de código, configuración versionada, documentación y ejecuciones de GitHub Actions. No se accedió al VPS, a sus volúmenes, a secretos de producción ni a la base de datos productiva.

> Este documento registra evidencia verificable. La existencia de scripts o workflows no demuestra que un backup se haya ejecutado, que el archivo esté disponible fuera del VPS ni que una restauración real haya sido exitosa.

---

## 1. Resumen ejecutivo

La Fase 0 no parte de cero. En `main` ya existen un workflow de backup de PostgreSQL y una implementación MFA integrada con el login. Sin embargo, la evidencia del repositorio no permite declarar cumplida la continuidad operativa ni confirmar que el Owner de producción tenga MFA activado.

| ID | Control | Estado al inspeccionar `main` | Evaluación |
|---|---|---|---|
| F0-01 | Backup PostgreSQL automatizado | Workflow activo, diario y con restore drill semanal | IMPLEMENTADO EN CÓDIGO; ejecución productiva no verificada |
| F0-02 | Backup de archivos y volúmenes | No cubierto por el workflow PostgreSQL | BRECHA |
| F0-03 | Copia fuera del VPS | El workflow escribe en `/opt/wapsell/backups/production` en el host | BRECHA / NO EVIDENCIADO |
| F0-04 | Restauración | El workflow contiene restauración aislada; no se obtuvo evidencia de una ejecución programada satisfactoria | NO VERIFICADO |
| F0-05 | MFA Owner/Admin | TOTP, tickets, recovery codes, política de sesión y pruebas presentes | IMPLEMENTADO EN CÓDIGO; estado de cuentas productivas no verificado |
| F0-06 | Bloqueo de segundo Business sin MFA | Gate de plataforma y bloqueo del script CLI presentes | IMPLEMENTADO EN CÓDIGO; comportamiento productivo no verificado |
| F0-07 | Clave criptográfica MFA independiente | `MFA_SECRET_KEY` no aparece en el Compose ni en los ejemplos de entorno inspeccionados; el servicio tiene fallback a `JWT_SECRET` | BRECHA DE CONFIGURACIÓN |
| F0-08 | Persistencia de documentos de legajo | El Compose inspeccionado no declara volumen para `LEGAJO_STORAGE_DIR` | BRECHA DE CONFIGURACIÓN A VALIDAR EN HOST |

## 2. Backup y recuperación

### 2.1 Lo que ya existe

Archivo: `.github/workflows/backup.yml`

- Workflow activo: **Production PostgreSQL Backup**.
- Ejecución programada diaria a las 02:00 UTC.
- Restore drill semanal, domingo a las 04:00 UTC.
- Ejecución manual mediante `workflow_dispatch`, con `verify_restore` habilitado por defecto.
- Conexión SSH al host de producción.
- Dump PostgreSQL en formato custom.
- Escritura temporal `.part` y renombrado tras validaciones.
- Validación del catálogo con `pg_restore --list`.
- Archivo SHA-256 y comprobación del checksum.
- Restore en contenedor PostgreSQL temporal sin red.
- Retención de 30 días para archivos generados por este workflow.
- Limpieza del contenedor temporal y su volumen al finalizar.

El workflow guarda los archivos en:

```text
/opt/wapsell/backups/production
```

Esto constituye una protección local del host, no una copia independiente ante pérdida, corrupción o indisponibilidad del VPS.

### 2.2 Brechas verificadas en configuración versionada

El workflow cubre PostgreSQL, pero no contiene pasos de backup/restauración de archivos o volúmenes de aplicación.

`docker-compose.wapsell.yml` declara estos volúmenes:

- `postgres_data`
- `redis_data`
- `elasticsearch_data`
- `logs_api`
- `assets_data`

No debe respaldarse indiscriminadamente todo el contenido: primero hay que clasificar qué datos son fuente de verdad, qué datos pueden reconstruirse y qué política de consistencia necesita cada servicio.

El código de legajos (`DossierService`) guarda documentos sensibles en disco mediante `LEGAJO_STORAGE_DIR`. El Compose inspeccionado no declara un volumen ni un bind mount para esa ruta. Además, el contenedor API tiene filesystem `read_only: true`. Debe comprobarse el valor efectivo de la variable y el montaje real en el host antes de afirmar que los documentos persisten.

La configuración también muestra integración con AWS S3 para assets. No se ha verificado si los archivos productivos se guardan efectivamente allí ni si existe versionado, retención o política de recuperación.

### 2.3 Script legacy

Existe `postgres/backup.sh`, montado en el contenedor PostgreSQL. El workflow actual no invoca ese script: ejecuta su propio `pg_dump` desde SSH.

El script legacy usa formato SQL comprimido y retiene siete archivos locales. Debe documentarse su condición de herramienta manual/legacy o retirarse en un cambio separado, evitando mantener dos mecanismos operativos ambiguos.

### 2.4 Evidencia de ejecución

En el commit inspeccionado se recuperaron ejecuciones exitosas de:

- B4 Verification Infrastructure — todos los jobs recuperados en estado `success`.
- Deploy to Hetzner — build, calidad, security scan, tests y deploy en estado `success`.
- B3 Tenant Isolation Candidate — job en estado `success`.

Estas ejecuciones no son evidencia de que el workflow de backup haya corrido ni de que se haya restaurado un backup productivo. No se recuperó una ejecución programada del workflow de backup asociada al HEAD inspeccionado.

**Resultado:** F0-01 está implementado en el repositorio, pero F0-02, F0-03 y F0-04 siguen abiertos hasta obtener evidencia de producción.

## 3. MFA y protección de alta de negocios

### 3.1 Implementación existente

Se verificaron en el código:

- TOTP compatible con aplicaciones autenticadoras.
- Ticket de MFA de corta duración luego de validar contraseña.
- Secretos cifrados con AES-256-GCM.
- Diez códigos de recuperación de un solo uso, almacenados como hashes.
- Prevención de reutilización de un mismo paso TOTP.
- Bloqueo tras cinco intentos fallidos durante quince minutos.
- Dispositivo recordado durante treinta días, vinculado a la versión del factor.
- Auditoría de activación, recuperación, bloqueo, desactivación y reset.
- Política de MFA para Owner/Admin y administradores de plataforma.
- Validación del segundo factor en `JwtStrategy`, incluso para sesiones emitidas por otros flujos.
- Flujo Google que emite ticket de segundo factor cuando corresponde.
- Pruebas unitarias TOTP y pruebas de integración MFA.

Archivos principales:

- `apps/api/src/auth/mfa/mfa-policy.service.ts`
- `apps/api/src/auth/mfa/mfa.service.ts`
- `apps/api/src/auth/mfa/mfa.controller.ts`
- `apps/api/src/auth/mfa/totp.ts`
- `apps/api/src/auth/jwt.strategy.ts`
- `apps/api/test/integration/p17-1-mfa.integration-spec.ts`
- `apps/wapsell-remix/app/routes/$lang.auth.activar-mfa.tsx`

### 3.2 Alta de segundo Business

Se verificó el gate de creación:

- `business:create` rechaza crear un segundo Business en producción desde el script CLI.
- La creación desde la plataforma consulta si el administrador tiene MFA activo.
- `PlatformAdminService.createBusiness()` llama a `assertBusinessCreationAllowed()`.
- El endpoint de creación requiere el permiso canónico `PLATFORM_BUSINESSES_MANAGE`.
- El estado de disponibilidad se expone mediante `GET /platform-admin/businesses/creation-status`.

Esto es consistente con OR-B4-042, OR-B4-044 y OR-B4-009.

### 3.3 Brecha de configuración criptográfica

`MfaService.key()` usa `MFA_SECRET_KEY` si está configurada. Si no, deriva la clave de `JWT_SECRET`, incluso en producción, y registra un warning.

En la configuración inspeccionada:

- `docker-compose.wapsell.yml` no inyecta `MFA_SECRET_KEY` al contenedor API.
- `scripts/.env.hetzner.example` no documenta `MFA_SECRET_KEY`.
- `.env.wapsell.example` tampoco la documenta.

Esto no demuestra cuál es el entorno efectivo del VPS, pero sí que el despliegue versionado no exige una clave MFA independiente.

**No se debe cambiar la clave ni activar un fail-fast en producción sin conocer el estado de los factores ya registrados.** Si existen secretos cifrados con la clave derivada de `JWT_SECRET`, reemplazarla sin un procedimiento de re-encriptación podría impedir que los usuarios validen TOTP y provocar un bloqueo de acceso.

### 3.4 Estado de las cuentas productivas

No se pudo consultar la base productiva. Por tanto, siguen sin verificarse:

- Que el factor del Owner esté confirmado (`MfaFactor.confirmedAt`).
- Que todos los administradores de plataforma tengan MFA activo.
- Que los códigos de recuperación estén disponibles y resguardados.
- Que el login de producción solicite segundo factor.
- Que el alta de un segundo Business sea rechazada sin MFA y aceptada con MFA.

La presencia de tests y código no reemplaza estas verificaciones.

## 4. Acciones de cierre

| ID | Acción | Evidencia exigida | Prioridad |
|---|---|---|---|
| F0-A | Ejecutar backup manual desde Actions con restore habilitado | Run exitoso, checksum y restore drill en logs | P0 |
| F0-B | Confirmar ubicación, permisos, espacio y retención en VPS | Inspección del host y archivos reales | P0 |
| F0-C | Definir destino off-site cifrado y política de retención | Copia independiente del VPS y prueba de lectura | P0 |
| F0-D | Clasificar los cinco volúmenes y los archivos de legajo | Inventario de persistencia por servicio | P0 |
| F0-E | Incorporar backup/restauración de datos persistentes necesarios | Prueba de restauración de DB + archivos | P0 |
| F0-F | Confirmar `LEGAJO_STORAGE_DIR` y su persistencia efectiva | Configuración real del contenedor y prueba controlada | P0 |
| F0-G | Confirmar MFA activo del Owner y administradores de plataforma | Estado MFA autenticado, sin exponer secretos | P0 |
| F0-H | Diseñar transición segura a `MFA_SECRET_KEY` independiente | Procedimiento de re-encriptación, rollback y validación | P0 |
| F0-I | Ejecutar pruebas negativas y positivas del gate de alta | Evidencia API: sin MFA bloquea; con MFA permite | P1 |
| F0-J | Verificar recuperación de cuenta y códigos de emergencia | Prueba controlada y evidencia de auditoría | P1 |

## 5. Criterios de aceptación de Fase 0

La fase no se declara cerrada hasta cumplir todo lo siguiente:

1. Backup diario de PostgreSQL ejecutado y verificable.
2. Restauración completa en entorno aislado documentada.
3. Copias cifradas fuera del VPS para todos los datos clasificados como persistentes y críticos.
4. Restauración conjunta de base de datos y documentos/archivos críticos.
5. RPO y RTO aprobados y medidos mediante una prueba.
6. MFA activo y probado para Owner y administradores de plataforma.
7. Clave MFA independiente configurada sin invalidar factores existentes.
8. Alta de segundo Business bloqueada sin MFA.
9. Evidencia de ejecución y auditoría almacenada.

## 6. Límites de esta ejecución

Esta revisión no accedió al VPS ni a la base productiva. Tampoco ejecutó un backup, una restauración, una rotación de claves o un cambio de configuración productiva.

No se modificaron tablas, datos, secretos, servicios ni despliegues. El siguiente trabajo debe comenzar por obtener evidencia operativa del host y del workflow; no por alterar la configuración de MFA o la persistencia en producción a ciegas.
