# Wapsell — Plan de cut-over de autorización

**Versión:** 0.2 | **Estado:** APROBADO — Owner Ruling OR-B4-026 (2026-11-11) | **Fecha:** 2026-11-11

> Requisito de `OR-B4-025`: el Owner autorizó que el motor canónico (matriz por rol) reemplace a los permisos por
> usuario **sujeto a un plan previo** que apruebe antes de activar. Spec: `05-AUTHORIZATION-SPEC.md` v0.3 (#161).
> Este plan no activa nada por sí mismo.

---

## 1. Evidencia (2026-11-11)

| Fuente | Resultado |
|---|---|
| Base `wapsell_prod` (consulta `BEGIN READ ONLY`, solo conteos) | 0 `Empresa`, 0 `Usuario`, 0 `Membership`, 0 `Permiso`, 0 `UsuarioPermiso`, 0 `RoleGrant`, 0 `CapabilityGrant`, 0 `Cliente` |
| Logs del contenedor `api` (48 h) | 0 eventos `authz.shadow.divergence` (sin tráfico autenticado) |
| Cobertura de políticas | 149 rutas no públicas con `@CanonicalPermission`; `endpoint-policy-coverage.spec.ts` |
| Tests de integración (B4) | 4 de 56 suites crean asignaciones `UsuarioPermiso`; 111 aserciones de 403 en total |

**Conclusión:** en producción ningún usuario real cambia de acceso, porque no hay ninguno. El riesgo del cut-over está en
el código y en los tests, no en los datos. Por eso conviene activarlo **ahora, antes de cargar usuarios reales**.

## 2. Qué cambia al activar

| Hoy (legacy) | Con el motor canónico |
|---|---|
| `@RequirePermission`: el usuario necesita la fila `UsuarioPermiso` | El rol necesita el permiso declarado en `@CanonicalPermission` (matriz §4) |
| `@Authorize`: `RoleTemplate` + `CapabilityGrant` (overrides por Membership) | Matriz fija; los overrides se ignoran (`AUTH-04`) |
| Endpoints sin decorador: cualquier staff autenticado | Necesitan el permiso declarado; lo no declarado se rechaza (`AUTH-10`) |
| Owner sin asignaciones: rechazado | Owner: todo el Business |

Efectos a tener en cuenta:

1. **`PROVEEDOR` y `REPARTIDOR`** (las invitaciones los siguen creando) no son roles de Membership: pierden todo
   endpoint de staff y conservan solo los `AUTHENTICATED`. Coherente con `OR-B4-006`; hoy no hay ninguno en producción.
2. **`ADMIN` y `GESTOR_DE_STOCK`** todavía no existen en `RolUsuario` (#160). Hasta entonces el motor solo ve `OWNER`
   y `ASISTENTE_LOCAL → VENDEDOR`.
3. Las tablas legacy (`UsuarioPermiso`, `Permiso`, `RoleTemplate`, `CapabilityGrant`) **no se borran**: dejan de
   decidir. Retirarlas es la etapa 5 y requiere otra decisión del Owner.

## 3. Mecanismo

- Variable `AUTHZ_ENGINE_MODE` = `shadow` | `enforce`. El código toma `shadow` por defecto.
- En `enforce`, los dos guards deciden con el motor y registran la decisión legacy como divergencia (al revés que
  hoy), así la paridad se sigue midiendo. En los endpoints que hoy solo piden autenticación, el rol se lee de la base
  (`Usuario.rol` o `Membership.role`), no del JWT.
- La activación se hace con un PR que cambia el **default del código** a `enforce`. No se toca el compose de
  `/opt/wapsell`, que no se modifica.

## 4. Pasos (cada uno es un PR con CI completo)

| # | Paso | Cambia comportamiento |
|---|---|---|
| 1 | Implementar el modo `enforce` detrás de la variable (default `shadow`), con tests unitarios de ambos modos | No |
| 2 | Agregar un job de CI que corra B4 completo en `enforce` y alinear los tests que verifican la regla vieja (asignación por usuario) con la matriz aprobada, justificando cada cambio con `OR-B4-024/025`. Los tests de aislamiento entre Businesses (B3) no se tocan | No |
| 3 | **Activación:** default `enforce`; deploy con aprobación del environment `production` | **Sí** |
| 4 | Observación: revisar los logs `authz.*` después de la activación y otra vez a las 24 h | No |

## 5. Rollback

- **Inmediato (~2 min):** volver a la imagen anterior (`wapsell-api:previous`, la deja el deploy) o revertir el PR del
  paso 3. No hay migraciones ni datos involucrados, así que el rollback es completo.
- **Criterio para revertir:** cualquier 403 inesperado para el Owner, o un error en los guards.

## 6. Qué aprueba el Owner

1. Activar ahora, con la base vacía, en lugar de esperar a cargar usuarios.
2. Que `PROVEEDOR` y `REPARTIDOR` pierdan acceso de staff (§2.1).
3. Los pasos 1–4 y el rollback de §5.

## 7. Aprobación

`OR-B4-026` (2026-11-11): el Owner aprobó el plan completo, que incluye activar ahora, la pérdida de acceso de staff
de `PROVEEDOR` y `REPARTIDOR`, los pasos 1–4 y el rollback. Respuesta textual a "¿Aprobás el plan (activar ahora,
PROVEEDOR/REPARTIDOR sin acceso de staff, pasos 1–4 y rollback)?": "Si".

## 8. Estado de los pasos

| Paso | Estado | Evidencia |
|---|---|---|
| 1 | Hecho: `AUTHZ_ENGINE_MODE` (`shadow` por defecto) en `authorization-engine.ts` (`authzEngineMode`, `decide`, `capabilitiesForRole`); los dos guards deciden con el motor en `enforce`. En `enforce` el `AuthorizationGuard` no exige `RoleGrant` y expone en `request.capabilities` los códigos que satisface el rol | `authorization-engine.spec.ts`, `permissions.guard.spec.ts`, `authorization.guard.spec.ts` (bloques "enforce mode") |
| 2 | Hecho: B4 corre con matriz `shadow` / `enforce`; el job `shadow` conserva el nombre requerido `api-verification`. En `enforce` fallaban 12 tests (de 648) que verificaban la regla legacy por usuario. Los HTTP ahora quitan además el rol con acceso de staff en la base (`PROVEEDOR`, OR-B4-006); SV7-H-22 tiene una variante por rol; SBC-20 y OBC-12 fijan `shadow`, porque prueban la regla legacy. Las rutas antes abiertas pasan a 403 en `enforce` para un rol sin permisos de staff (AUTH-10). Los tests de aislamiento entre Businesses no se tocaron | `.github/workflows/b4-verification.yml`, `test/integration/helpers/usuario-permissions.fixture.ts` |
| 3 | Hecho (2026-11-11): `DEFAULT_AUTHZ_ENGINE_MODE = 'enforce'`. Sin la variable, la matriz decide; con `AUTHZ_ENGINE_MODE=shadow` vuelven a decidir los guards legacy. B4 sigue verificando los dos modos | `authorization-engine.ts`, `authorization-engine.spec.ts` |
| 4 | En curso: revisar `authz.enforce.divergence` y los 403 después del deploy y a las 24 h | logs del contenedor `api` |

## 9. Después del cut-over: retiro del código legacy (2026-12-29)

`OR-B4-068`: el Owner aprobó retirar solo el código. El modo `shadow` y la variable `AUTHZ_ENGINE_MODE` ya no existen, así
que el rollback de §5 queda solo como «volver a la imagen anterior». Las tablas legacy quedan en la base, sin leerse. B4 corre
una sola vez, bajo el nombre requerido `api-verification`; el check `api-verification (enforce)` desaparece. Detalle en
`05-AUTHORIZATION-SPEC.md` §5.4 (etapa 5).
