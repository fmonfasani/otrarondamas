# Acceso a la plataforma solo desde tus computadoras

Decisión del Owner (2026-12-29): la consola de Wapsell vive en **`https://platform.wapsell.com`**,
y la página solo abre en las computadoras que tienen un **certificado firmado por la autoridad de
Wapsell**. Sin certificado, nginx corta la conexión antes de mostrar nada, ni siquiera el login.
Después siguen las barreras de siempre: email en `PLATFORM_ADMIN_EMAILS` y código MFA.

No cuesta nada: todo se hace con `openssl`.

| Pieza | Dónde vive |
|---|---|
| La autoridad (`ca.key`, `ca.crt`, el registro de certificados) | **En tu computadora**, en `~/wapsell-platform-ca`. Nunca en el servidor. |
| Un certificado por computadora (`<nombre>.p12`) | Instalado en esa computadora |
| `ca.crt` y `crl.pem` (lista de revocados) | En el servidor: `/etc/nginx/wapsell-platform-ca/` |
| El sitio | `infra/nginx/platform.wapsell.com.conf` |

El script es `infra/platform-access/platform-access.sh`. Corre en Linux, macOS o Windows con
Git Bash / WSL; necesita `openssl` 1.1 o 3.

En **Windows**, desde Git Bash, no hace falta configurar nada: el script les pasa a openssl las
rutas al estilo `C:/...`, y la autoridad queda en `C:\Users\<usuario>\wapsell-platform-ca`. No
exportes `MSYS_NO_PATHCONV` en la terminal: con eso, `git clone ~/carpeta` termina en `C:\c\...`.
Si git dejó el script con finales de línea de Windows, corregilo con
`sed -i 's/\r$//' infra/platform-access/platform-access.sh`.

---

## 1. Crear la autoridad (una sola vez, en tu computadora)

```bash
./infra/platform-access/platform-access.sh init
```

Crea `~/wapsell-platform-ca/`. **Hacé una copia de esa carpeta en un pendrive que guardes aparte.**
Si perdés `ca.key` no podés emitir ni revocar certificados: tendrías que crear una autoridad nueva y
reinstalar todos.

## 2. Un certificado por computadora

Un nombre por equipo, con minúsculas, números y guiones:

```bash
./infra/platform-access/platform-access.sh device notebook-casa
```

Te pide una contraseña para el archivo y deja
`~/wapsell-platform-ca/devices/notebook-casa/notebook-casa.p12`. El certificado dura 2 años.

### Instalarlo en esa computadora

Llevá el `.p12` a la computadora (pendrive; no por mail ni chat) y:

- **Windows:** doble clic en el `.p12` → «Usuario actual» → escribir la contraseña → dejar que
  elija el almacén automáticamente. Chrome y Edge lo usan directamente.
- **macOS:** doble clic en el `.p12` → se abre Llavero → elegir «inicio de sesión» → contraseña.
  Safari y Chrome lo usan directamente.
- **Firefox (cualquier sistema):** Ajustes → Privacidad y seguridad → Certificados → Ver
  certificados → Sus certificados → Importar → el `.p12`.
- **Linux con Chrome:** `chrome://settings/certificates` → Sus certificados → Importar.

La primera vez que abras `https://platform.wapsell.com`, el navegador pregunta qué certificado usar:
elegí «Wapsell · notebook-casa». Después borrá el `.p12` del pendrive.

## 3. Preparar el servidor (una sola vez)

1. **DNS** (Namecheap): un registro `A` `platform` → la IP del servidor (la misma de
   `negocios.wapsell.com`).
2. **Certificado del sitio** (Let's Encrypt). Primero un sitio solo en el puerto 80, para que
   certbot pueda validar:
   ```bash
   sudo tee /etc/nginx/sites-available/platform.wapsell.com >/dev/null <<'CONF'
   server {
       listen 80;
       listen [::]:80;
       server_name platform.wapsell.com;
       location /.well-known/acme-challenge/ { root /var/www/certbot; }
       location / { return 404; }
   }
   CONF
   sudo ln -s /etc/nginx/sites-available/platform.wapsell.com /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot certonly --webroot -w /var/www/certbot -d platform.wapsell.com
   ```
3. **La autoridad en nginx**, solo la parte pública. Desde tu computadora:
   ```bash
   scp ~/wapsell-platform-ca/ca.crt ~/wapsell-platform-ca/crl.pem root@SERVIDOR:/tmp/
   ```
   En el servidor:
   ```bash
   sudo install -d -m 755 /etc/nginx/wapsell-platform-ca
   sudo install -m 644 /tmp/ca.crt /tmp/crl.pem /etc/nginx/wapsell-platform-ca/
   ```
4. **El sitio completo:**
   ```bash
   sudo cp infra/nginx/platform.wapsell.com.conf /etc/nginx/sites-available/platform.wapsell.com
   sudo nginx -t && sudo systemctl reload nginx
   ```
5. **Avisarle a la web.** En el mismo lugar donde está `BUSINESS_WEB_URL` de la API (el `.env`
   de `/opt/wapsell`), agregar:
   ```
   PLATFORM_WEB_URL=https://platform.wapsell.com
   ```
   Recrear el contenedor de la API para que la tome, y comprobar:
   ```bash
   docker exec wapsell-api printenv PLATFORM_WEB_URL
   ```
   Después, el deploy de la web (`scripts/deploy-web.sh`) la pasa como `PLATFORM_SITE_URL`.

## 4. Comprobar

- Desde una computadora **sin** certificado: `https://platform.wapsell.com` da error 400 («No
  required SSL certificate was sent»). No aparece el login.
- Desde una computadora **con** certificado: aparece el login → contraseña → código MFA → la consola.
- `https://negocios.wapsell.com/es/platform-admin` te lleva a `platform.wapsell.com`.
- En `platform.wapsell.com`, cualquier página que no sea de la consola te lleva a su sitio
  (`/panel` a negocios, las tiendas a app).

## Revocar una computadora (perdida, robada, vendida)

En tu computadora:

```bash
./infra/platform-access/platform-access.sh revoke notebook-casa
scp ~/wapsell-platform-ca/crl.pem root@SERVIDOR:/tmp/
```

En el servidor:

```bash
sudo install -m 644 /tmp/crl.pem /etc/nginx/wapsell-platform-ca/crl.pem
sudo nginx -t && sudo systemctl reload nginx
```

Desde ese momento esa computadora no entra; las demás siguen igual. Para ver todos:

```bash
./infra/platform-access/platform-access.sh list
```

## Vencimientos

- Cada certificado de computadora: **2 años**. Antes de que venza, emití uno nuevo con otro nombre
  (`notebook-casa-2028`), instalalo y revocá el viejo.
- La lista de revocados (`crl.pem`): 10 años. Si nginx la encuentra vencida, rechaza a todos:
  regenerala con `./infra/platform-access/platform-access.sh crl` y copiala al servidor como en
  «Revocar».
- La autoridad: 10 años.

## Celulares

Se puede instalar el `.p12` en Android (Ajustes → Seguridad → Instalar certificado) o iPhone (perfil),
pero la recomendación es **solo computadoras**: un teléfono se pierde más fácil.
