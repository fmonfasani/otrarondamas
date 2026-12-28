# SSD-IAM-003 — Una app, una sesión: Wapsell (clientes) y Wapsell Negocios separadas (v0.1)

| Campo | Valor |
|---|---|
| Estado | **DRAFT** — decisiones D-IAM3-01..04 **APROBADAS por el Owner 2026-12-28** |
| Fecha | 2026-12-28 |
| Tipo | Adenda de SPEC-IAM-001 (Identity & Access) |
| Reemplaza | La parte de «Login por rol» (Owner 2026-11-26) que dejaba entrar con una sola clave a las dos cosas, y el ingreso único de ADR-IDN-008 |
| Mantiene | SSD-IAM-002: toda persona es un `User`; `Comprador` unido con prueba (BR-IAM-017/018) |
| Base de código | `origin/main` `643040e` |

---

## 1. Resumen

El Owner reportó (2026-12-28) que en la app **Wapsell Negocios**:

- con el mail de un cliente se abre la parte de clientes; y
- con una cuenta que solo es de negocio, el ingreso se queda pensando.

Decisión del Owner: **un dueño o colaborador no entra por la app de clientes, y un cliente no entra por la app de negocios**. Cada app tiene su propio ingreso y su propia sesión. La misma persona puede ser las dos cosas, pero entra a cada app por separado.

## 2. AS-IS (verificado en el código)

| # | Hecho | Evidencia |
|---|---|---|
| H1 | Las dos apps de Android abren el **mismo sitio**; solo cambia la página de inicio (`/inicio` y `/panel`) | `apps/android/app/build.gradle`: `def site = 'app.wapsell.com'`, `start_url` por flavor |
| H2 | Las apps son TWA: usan el Chrome del teléfono y sus cookies. Las tres sesiones son cookies del mismo sitio, así que **una sesión abierta en una app vale en la otra** | `__session` (`services/auth.server.ts`), `__wapsell_buyer` (`services/buyer-session.server.ts`), `__wapsell_customer` (`services/customer-session.server.ts`); ninguna fija `domain` (son del host) |
| H3 | El login con email y clave **prueba la cuenta de trabajo y, si no existe, la de comprador** | `routes/$lang.auth.login.tsx`, `action`: «ADR-IDN-008: the same entry signs in the universal buyer» |
| H4 | «Ingresar con Google» sin cuenta de trabajo **sigue como comprador** | `api/src/auth/auth.controller.ts`, `staffGoogle` → `back('/registro/google')` |
| H5 | Después del ingreso de trabajo, `/entrar` ofrece «Comprar en Wapsell», y desde la sesión de trabajo crea o abre la sesión de comprador | `routes/entrar.tsx`; `POST /auth/comprador/vinculo/entrar` |
| H6 | Recuperar la contraseña busca primero la cuenta de trabajo y si no, la de comprador, con un mismo link | `api/src/auth/password-reset.service.ts` |
| H7 | El sitio no sabe en qué app está: `?source=android` no lo lee nadie | búsqueda en `apps/wapsell-remix/app` sin resultados |
| H8 | La API ya **rechaza** un token de comprador como sesión del personal | `jwt.strategy.ts:33`; BR-IAM-007 |
| H9 | Un solo servidor web (`wapsell-web`, 127.0.0.1:3050) detrás de nginx, que pasa el `Host` | `infra/nginx/app.wapsell.com.conf` |
| H10 | La API arma unos 20 links al sitio con `WEB_APP_URL` / `FRONTEND_URL` (invitaciones, recuperar clave, avisos, MercadoPago, Google) | `grep WEB_APP_URL apps/api/src` |

**No verificado:** por qué el ingreso se queda pensando con una cuenta solo de negocio. Hipótesis sin confirmar: el ingreso con Google pasa por `api.wapsell.com` y Google, fuera del sitio de la app, y Android lo abre en una pestaña aparte; o el paso de MFA. Se confirma con los logs del VPS y la prueba en el teléfono.

## 3. Decisiones (Owner 2026-12-28)

| ID | Pregunta | Decisión |
|---|---|---|
| D-IAM3-01 | ¿Cuentas separadas o separar por app? | **A: separar por app**, con una persona = un `User` (SSD-IAM-002 sigue vigente) |
| D-IAM3-02 | ¿Dónde vive la app de negocios? | **`negocios.wapsell.com`**. La de clientes sigue en `app.wapsell.com` |
| D-IAM3-03 | ¿El panel en la computadora también se muda? | **Sí**: el panel se usa solo desde `negocios.wapsell.com`; `app.wapsell.com/panel` lleva allá |
| D-IAM3-04 | ¿Y quien es dueño y también compra con el mismo mail? | **Entra a cada app por separado**, con una sesión en cada una; la misma persona por detrás |

## 4. TO-BE

### 4.1 Reglas

| ID | Regla |
|---|---|
| BR-IAM3-001 | Cada sitio tiene sus propias sesiones: las cookies son del host, así que la de un sitio nunca llega al otro |
| BR-IAM3-002 | `negocios.wapsell.com` solo acepta cuentas de trabajo (`__session`). Un mail que solo es de cliente recibe «Esa cuenta es de cliente: entrá en la app Wapsell» y **no** se abre sesión de comprador |
| BR-IAM3-003 | `app.wapsell.com` solo acepta cuentas de comprador (`__wapsell_buyer`) y de cliente por tienda. Una cuenta que solo es de trabajo recibe «Esa cuenta es de un negocio: entrá en Wapsell Negocios» y **no** se abre el panel |
| BR-IAM3-004 | En `negocios.wapsell.com` no existe «Comprar en Wapsell» (`/entrar` solo ofrece el negocio) ni las páginas de las tiendas. En `app.wapsell.com` no existen `/panel`, `/platform-admin` ni el ingreso del personal: se redirige al otro sitio, sin sesión |
| BR-IAM3-005 | Google: el ingreso del personal (`/auth/google`, sin `state`) nunca sigue como comprador; el del comprador (`state` de tipo `buyer`) nunca abre el panel |
| BR-IAM3-006 | Recuperar la contraseña dice para qué app es: el link de Negocios solo cambia la clave de trabajo y el de Wapsell solo la de comprador |
| BR-IAM3-007 | Los links que arma la API van al sitio de quien los recibe: equipo → Negocios, cliente → Wapsell |
| BR-IAM3-008 | Mientras `BUSINESS_SITE_URL` no esté configurado, todo sigue como hoy (la separación se enciende con el sitio nuevo listo) |

### 4.2 Qué va en cada sitio

| `negocios.wapsell.com` | `app.wapsell.com` |
|---|---|
| `/panel/**` (`_business`), `/platform-admin/**` (`_platform`), `/es/auth/*` del personal (login, MFA, activar invitación, recuperar), `/auth/google*`, `/entrar` (solo negocio), `/vender*` | `/inicio`, `/explorar`, tiendas (`_customer`), `/chats`, `/compras`, `/carrito`, `/cuenta*`, `/registro*`, `/@alias`, login y recuperar del comprador |
| Comunes: `/.well-known/assetlinks.json` (con la app de ese sitio), `/privacidad`, `/terminos`, `/api/health`, archivos estáticos | ídem |

### 4.3 Qué cambia fuera del código

| Qué | Quién |
|---|---|
| DNS: registro A de `negocios.wapsell.com` al VPS | Owner |
| Certificado (certbot) y `infra/nginx/negocios.wapsell.com.conf` instalado en el VPS | Owner, con los pasos del PR |
| Variable `BUSINESS_WEB_URL=https://negocios.wapsell.com` en `wapsell-api` (y el origen agregado a `CORS_ORIGINS`). Es el único interruptor: `scripts/deploy-web.sh` la copia a `wapsell-web` como `BUSINESS_SITE_URL` | Owner |
| App Negocios: variable del repositorio `WAPSELL_NEGOCIOS_SITE=negocios.wapsell.com` (GitHub › Settings › Variables); el próximo build de `android.yml` la usa y sube la versión nueva a Play | Owner pone la variable; CI arma |
| Avisos del equipo: el navegador los activa de nuevo en el sitio nuevo (otro service worker) | Cada persona, con la tarjeta «Activá los avisos» |

## 5. Plan por PRs

| PR | Contenido | Cambia el comportamiento |
|---|---|---|
| 1 | Sitio de negocios: `utils/sitio.server.ts` (qué sitio es por `Host`), `assetlinks` por sitio, nginx de `negocios.wapsell.com`, `site` por flavor en Android, `BUSINESS_WEB_URL` en la API para los links del equipo, CORS | No, hasta configurar las variables (BR-IAM3-008) |
| 2 | Ingreso por app: login, Google, `/entrar`, recuperar contraseña y rutas por sitio, en la web y la API | Sí, con las variables configuradas |
| 3 | Limpieza: quitar «Comprar en Wapsell» del panel, el texto «Para comprar… o atender el tuyo» del login de cada sitio, y el ingreso cruzado que quede | Sí |

Pruebas por PR: unitarias de la API, integración con Postgres (ingreso cruzado rechazado), rutas de la web por `Host`, y en el teléfono con tres casos: cliente en Negocios (rechazado), dueño en Wapsell (rechazado) y una persona con las dos cuentas (entra a cada una por separado).

### 4.4 Cambios sobre reglas vigentes

- BR-IAM-027 (quien fue dado de baja sigue como comprador con Google): con los sitios separados, en Wapsell Negocios ve «baja» y entra como comprador desde la app Wapsell (BR-IAM3-005).
- IAM-V05 (`/entrar`, comprar o trabajar): con los sitios separados lleva directo al panel.
- El manifiesto PWA del login y de las páginas comunes sigue eligiéndose por ruta (`root.tsx` `appOf`): en PR 3 se elige por sitio.

## 6. Riesgos

| ID | Riesgo | Mitigación |
|---|---|---|
| R-IAM3-01 | Al mudar el panel, las sesiones del personal en `app.wapsell.com` dejan de servir y hay que entrar de nuevo | Aviso previo; es una sola vez |
| R-IAM3-02 | Links viejos (mails de invitación, avisos) apuntan a `app.wapsell.com/panel` | `app.wapsell.com/panel/**` redirige a `negocios.wapsell.com/panel/**` con el mismo camino |
| R-IAM3-03 | Avisos push del equipo suscritos en el sitio viejo | Siguen llegando; al tocarlos abren el sitio viejo, que redirige. Se renuevan con la tarjeta |
| R-IAM3-04 | El ingreso con Google sale del sitio de la app | Se mide en la prueba del teléfono; si molesta, D-IAM3 nueva |

## 7. Estado de implementación

| PR | Estado |
|---|---|
| 1 — sitio de negocios | En revisión (también acepta formularios de `negocios.wapsell.com`, `react-router.config.ts`). API: `common/web-sites.ts` (`businessWebUrl`) en Google del personal, invitaciones, clave del personal y bienvenida, avisos por mail del panel, vuelta de MercadoPago y reportes de la consola. Web: `services/sitio.server.ts`, `assetlinks` por sitio. Infra: `infra/nginx/negocios.wapsell.com.conf`, `deploy-web.sh`, `build.gradle` y `android.yml`. Sin las variables, nada cambia |
| 2 — ingreso por app | En revisión. Web: control por página en `root.tsx` (`middleware`, `wrongSiteRedirect`) para pedidos de página y de datos; login de cada sitio (`$lang.auth.login.tsx`, sin cruce y con aviso de dónde entrar); Google del comprador en Wapsell; sin Facebook en Negocios; `/entrar` lleva al panel; sin «Comprar en Wapsell» en el panel. API: el Google del personal no sigue como comprador (`error=cliente`); recuperar la clave con `app`. Sin las variables, todo igual |
| 3 — limpieza | En revisión. API: se borran las rutas `/auth/comprador/vinculo` y `vinculo/{entrar,clave,crear,mail,confirmar}` (la sesión de trabajo ya no abre ni une una sesión de comprador; prueba `iam3-sin-cruce-de-sesiones.integration-spec.ts`, todas 404). Unir cuentas queda solo desde la cuenta de comprador (`unir*`). Web: `entrar.tsx` y `entrar.unir.tsx` llevan al panel; sin «Comprar en Wapsell» en el panel; el login sin sitio separado ya no dice «o atender el tuyo»; después de la clave de trabajo siempre el panel (`utils/entrada.ts` `workDestination`); el manifiesto instalable se elige por sitio (`root.tsx` `appOf` y `loader`) |

