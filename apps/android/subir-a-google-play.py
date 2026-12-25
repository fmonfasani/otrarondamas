"""Uploads one signed app (.aab) to the internal testing track of Google Play.

Only the people on the internal testing list get it; production stays a manual step in Play Console.
Uses the Google Play Developer API with the service account key in GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
(GitHub environment «google-play»). The key is read from the environment, never printed.

    python subir-a-google-play.py com.wapsell.app app-cliente-release.aab "Notas de la versión"
"""

import json
import os
import sys
from pathlib import Path

API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications"
SCOPE = "https://www.googleapis.com/auth/androidpublisher"
TRACK = "internal"
PACKAGES = {"com.wapsell.app", "com.wapsell.negocios"}
# Only the bundles Gradle builds in this folder are uploaded.
BUNDLES = (Path(__file__).resolve().parent / "app" / "build" / "outputs" / "bundle").resolve()


def checked_bundle(raw: str) -> Path:
    """The .aab, only if it is one of the bundles built here (no other path is read)."""
    path = Path(raw).resolve()
    if path.suffix != ".aab" or not path.is_relative_to(BUNDLES) or not path.is_file():
        raise SystemExit(f"No es un .aab armado en {BUNDLES}: {raw}")
    return path


def release_body(version_code: int, notes: str) -> dict:
    """The internal track after this upload: only the new version, available to the testers."""
    return {
        "track": TRACK,
        "releases": [
            {
                "name": f"1.0.{version_code}",
                "versionCodes": [str(version_code)],
                "status": "completed",
                "releaseNotes": [{"language": "es-419", "text": notes[:500]}],
            }
        ],
    }


def check(response, what: str):
    if response.status_code >= 300:
        # Google's error message says what is wrong (permissions, version code already used…).
        try:
            detail = response.json().get("error", {}).get("message", "")
        except ValueError:
            detail = response.text[:300]
        raise SystemExit(f"Google Play rechazó «{what}» ({response.status_code}): {detail}")
    return response.json() if response.content else {}


def upload(session, package: str, aab_path: Path, notes: str) -> int:
    edit = check(session.post(f"{API}/{package}/edits"), "abrir la edición")["id"]
    base = f"{API}/{package}/edits/{edit}"
    try:
        with open(aab_path, "rb") as aab:
            bundle = check(
                session.post(
                    f"{UPLOAD}/{package}/edits/{edit}/bundles",
                    params={"uploadType": "media"},
                    data=aab,
                    headers={"Content-Type": "application/octet-stream"},
                    timeout=600,
                ),
                "subir el archivo",
            )
        version_code = int(bundle["versionCode"])
        check(
            session.put(f"{base}/tracks/{TRACK}", json=release_body(version_code, notes)),
            "armar la prueba interna",
        )
        check(session.post(f"{base}:commit"), "publicar")
    except BaseException:
        # Nothing half-done stays open in Play Console.
        session.delete(base)
        raise
    return version_code


def main(argv: list[str]) -> int:
    if len(argv) != 4:
        print(__doc__)
        return 2
    package, raw_path, notes = argv[1:]
    if package not in PACKAGES:
        raise SystemExit(f"Paquete desconocido: {package}")
    aab_path = checked_bundle(raw_path)
    key = os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", "").strip()
    if not key:
        print("::notice::La llave de Google Play no está cargada: subí los .aab a mano.")
        return 0
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession

    credentials = service_account.Credentials.from_service_account_info(json.loads(key), scopes=[SCOPE])
    version_code = upload(AuthorizedSession(credentials), package, aab_path, notes)
    print(f"{package}: versión {version_code} disponible en la prueba interna.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
