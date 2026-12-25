# Las dos apps de Android

«Wapsell» (`com.wapsell.app`) y «Wapsell Negocios» (`com.wapsell.negocios`). Las dos muestran
https://app.wapsell.com a pantalla completa (Trusted Web Activity): lo que se publica en la web
les llega sin subir una versión nueva. Los nombres internos no se pueden cambiar después de la
primera subida (aprobados por el Owner el 2026-12-24).

- **Probar:** cada PR que toca esta carpeta arma las de prueba (`.prueba`), las abre en un teléfono
  simulado y deja los archivos en «apps-de-prueba».
- **Subir a Google Play:** cada merge a `main` que cambia esta carpeta las firma con la clave guardada en
  el entorno `google-play` de GitHub, las deja en «apps-para-google-play» y las sube a la **prueba
  interna** de las dos apps (`subir-a-google-play.py`). Pasarlas a producción sigue siendo a mano, en
  Play Console. Actions › «Android apps» › Run workflow, sobre `main`, hace lo mismo sin un cambio.
- **La llave para subir** es la de una cuenta de servicio de Google Cloud con permiso de publicar en
  pruebas en las dos apps, guardada como `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` en el entorno `google-play`.
  Sin ella, la subida se saltea con un aviso y los archivos se suben a mano.
- **La clave** la crea el dueño una sola vez con `crear-clave.ps1`. Nunca va en el repositorio, que es público.
- **La huella** que muestra ese script, y la de Google después de la primera subida (Play Console), van en
  `apps/wapsell-remix/app/utils/android-apps.ts`.
- **Nueva versión:** solo hace falta si cambia algo de esta carpeta (ícono, nombre, permisos) o si
  Google pide una versión de Android más nueva (`targetSdk`).

Sin `/.well-known/assetlinks.json` en la web, Android muestra la barra con la dirección arriba.
