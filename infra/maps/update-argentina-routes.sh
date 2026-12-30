#!/usr/bin/env bash
# SSD-FUL-001 D-FUL-07 B — Wapsell's own street routes: OSRM over OpenStreetMap's Argentina (ODbL).
# Prepares the streets, checks a real route and starts the engine next to the API, reachable only
# inside its Docker network. Run on the server as root, only with the Owner's OK.
#   infra/maps/update-argentina-routes.sh --check   # free memory and disk; changes nothing
#   infra/maps/update-argentina-routes.sh           # download, prepare, check, publish (12 min)
#   infra/maps/update-argentina-routes.sh --use 202612300537   # check and publish streets already
#                                                   # prepared: how to go back to the previous ones
#
# Afterwards the API needs ROUTES_URL=http://wapsell-rutas:5000. Without it, or with the engine
# stopped, the screens draw a straight line: `docker stop wapsell-rutas` is always safe.
set -euo pipefail

IMAGE=ghcr.io/project-osrm/osrm-backend:v26.10.0-debian@sha256:55dbfd47d984c2cacd64e32901b4321c86b5ec761438e69aa053dc78698a786f
SOURCE=https://download.geofabrik.de/south-america/argentina/argentina-latest.osm.pbf
API_CONTAINER="${API_CONTAINER:-wapsell-api}"
NAME=wapsell-rutas
# A fixed address away from the ones docker-compose gives by hand (172.25.0.10...): with any free
# one, after a reboot the engine could take the API's and keep it from starting.
ROUTES_IP="${ROUTES_IP:-172.25.0.200}"
HOME_DIR=/opt/wapsell-routes
# Preparing is capped so it can never take the memory of the database or the API: if this is not
# enough it fails and nothing changes. Measured 2026-12-30: 5.9 GB at most, 3.2 GB of disk.
PREPARE_MEMORY="${PREPARE_MEMORY:-8g}"
SERVE_MEMORY="${SERVE_MEMORY:-2g}"

free -h
df -h /opt
[[ "${1:-}" == "--check" ]] && exit 0

NETWORK="$(docker inspect "$API_CONTAINER" --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')"
CHECK="$NAME-check"
trap 'docker rm -f "$CHECK" >/dev/null 2>&1 || true' EXIT

prepare() {
  mkdir -p "$NEW"
  # HTTPS only, also after a redirect; an incomplete download fails here.
  curl --proto '=https' --proto-redir '=https' -fsSL -o "$NEW/argentina.osm.pbf" "$SOURCE"
  osrm osrm-extract -t 2 -p /opt/car.lua /data/argentina.osm.pbf
  osrm osrm-partition -t 2 /data/argentina.osrm
  osrm osrm-customize -t 2 /data/argentina.osrm
  rm -f "$NEW/argentina.osm.pbf"
}

osrm() { # one step, with its memory capped and no swap
  docker run --rm --memory "$PREPARE_MEMORY" --memory-swap "$PREPARE_MEMORY" --cpus 2 -v "$NEW:/data" "$IMAGE" "$@"
}
if [[ "${1:-}" == "--use" ]]; then
  NEW="$HOME_DIR/${2:?usage: --use YYYYMMDDHHMM}"
  [[ -f "$NEW/argentina.osrm.mldgr" ]] || { echo "No prepared streets in $NEW" >&2; exit 2; }
else
  NEW="$HOME_DIR/$(date +%Y%m%d%H%M)"
  prepare
fi

serve() { # name, extra docker options...
  local name="$1"
  shift
  docker run -d --name "$name" --network "$NETWORK" --memory "$SERVE_MEMORY" "$@" \
    -v "$NEW:/data:ro" "$IMAGE" osrm-routed --algorithm mld --mmap 1 /data/argentina.osrm >/dev/null
}
# A real route across Rosario must come back before anything is replaced.
serve "$CHECK"
for _ in $(seq 30); do
  answer="$(docker exec "$API_CONTAINER" node -e "fetch('http://$CHECK:5000/route/v1/driving/-60.6499,-32.9497;-60.6655,-32.942?overview=false').then(r=>r.json()).then(j=>console.log(j.code)).catch(()=>{})" || true)"
  [[ "$answer" == "Ok" ]] && break
  sleep 2
done
[[ "$answer" == "Ok" ]] || { docker logs --tail 5 "$CHECK"; echo "The new streets do not answer; nothing was replaced" >&2; exit 1; }
docker rm -f "$CHECK" >/dev/null

docker rm -f "$NAME" >/dev/null 2>&1 || true
serve "$NAME" --restart unless-stopped --ip "$ROUTES_IP"
docker stats --no-stream "$NAME"
# Keep these streets and the ones before them; older ones go.
ls -1d "$HOME_DIR"/*/ | sort -r | { grep -v "/$(basename "$NEW")/" || true; } | tail -n +2 | xargs -r rm -rf --
