# Las dos apps de Android

«Wapsell» (`com.wapsell.app`) y «Wapsell Negocios» (`com.wapsell.negocios`). Las dos muestran
https://app.wapsell.com a pantalla completa (Trusted Web Activity): lo que se publica en la web
les llega sin subir una versión nueva. Los nombres internos no se pueden cambiar después de la
primera subida (aprobados por el Owner el 2026-12-24).

- **Probar:** cada PR que toca esta carpeta arma las de prueba (`.prueba`), las abre en un teléfono
  simulado y deja los archivos en «apps-de-prueba».
- **Subir a Google Play:** Actions › «Android apps» › Run workflow, sobre `main`. Las firma con la
  clave guardada en el entorno `google-play` de GitHub y las deja en «apps-para-google-play».
- **La clave** la crea el dueño una sola vez con `crear-clave.ps1`. Nunca va en el repositorio, que es público.
- **La huella** que muestra ese script, y la de Google después de la primera subida (Play Console), van en
  `apps/wapsell-remix/app/utils/android-apps.ts`.
- **Nueva versión:** solo hace falta si cambia algo de esta carpeta (ícono, nombre, permisos) o si
  Google pide una versión de Android más nueva (`targetSdk`).

Sin `/.well-known/assetlinks.json` en la web, Android muestra la barra con la dirección arriba.
