#!/usr/bin/env bash
# Wapsell's console (platform.wapsell.com) opens only on computers that hold a certificate signed
# by Wapsell's own authority (Owner, 2026-12-29). This script keeps that authority: it creates it,
# signs one certificate per computer, revokes one, and lists them. Only openssl; nothing to pay.
#
# Run it on YOUR computer, not on the server: the authority's key (ca.key) never leaves it. The
# server only gets ca.crt and crl.pem (see infra/platform-access/README.md).
#
#   ./platform-access.sh init                 create the authority (once)
#   ./platform-access.sh device <name>        certificate for one computer → <name>.p12
#   ./platform-access.sh revoke <name>        that computer stops entering → new crl.pem
#   ./platform-access.sh list                 the certificates and whether they are valid
#   ./platform-access.sh crl                  a fresh crl.pem (same revocations, new dates)
#
# The authority lives in $WAPSELL_CA_DIR (default ~/wapsell-platform-ca).
set -euo pipefail

CA_DIR="${WAPSELL_CA_DIR:-$HOME/wapsell-platform-ca}"

# Windows (Git Bash): openssl there is a Windows program. Give it C:/... paths, and keep Git Bash
# from turning a subject such as /O=Wapsell/CN=... into a file path.
if command -v cygpath >/dev/null 2>&1; then
  CA_DIR="$(cygpath -m "$CA_DIR")"
  export MSYS_NO_PATHCONV=1
fi
DEVICE_DAYS="${WAPSELL_DEVICE_DAYS:-730}"
CRL_DAYS=3650

die() { echo "platform-access: $*" >&2; exit 1; }

# Private folders. Windows does not take Unix permissions: there the folder stays the user's own.
private_dir() {
  mkdir -p "$@"
  chmod 700 "$@" 2>/dev/null || true
}
need_ca() { [[ -f "$CA_DIR/ca.key" ]] || die "no authority in $CA_DIR (run: $0 init)"; }

# Lowercase letters, digits and dashes: it becomes a file name and the certificate's name.
valid_name() {
  local name="$1"
  [[ "$name" =~ ^[a-z0-9][a-z0-9-]{1,40}$ ]] || die "name: lowercase letters, digits and dashes (e.g. notebook-casa)"
}

write_config() {
  cat > "$CA_DIR/openssl.cnf" <<CNF
[ ca ]
default_ca = wapsell

[ wapsell ]
dir              = $CA_DIR
database         = \$dir/index.txt
serial           = \$dir/serial
crlnumber        = \$dir/crlnumber
new_certs_dir    = \$dir/issued
certificate      = \$dir/ca.crt
private_key      = \$dir/ca.key
default_md       = sha256
default_crl_days = $CRL_DAYS
policy           = only_name
unique_subject   = no
copy_extensions  = none

[ only_name ]
commonName = supplied

[ device ]
basicConstraints       = critical, CA:FALSE
keyUsage               = critical, digitalSignature
extendedKeyUsage       = clientAuth
subjectKeyIdentifier   = hash
authorityKeyIdentifier = keyid
CNF
}

crl() {
  openssl ca -config "$CA_DIR/openssl.cnf" -gencrl -out "$CA_DIR/crl.pem" 2>/dev/null
  echo "Updated $CA_DIR/crl.pem: copy it to the server (README, step «Revocar»)."
}

cmd_init() {
  [[ -e "$CA_DIR/ca.key" ]] && die "there is already an authority in $CA_DIR"
  private_dir "$CA_DIR" "$CA_DIR/issued" "$CA_DIR/devices"
  : > "$CA_DIR/index.txt"
  echo 1000 > "$CA_DIR/serial"
  echo 1000 > "$CA_DIR/crlnumber"
  write_config
  (umask 077 && openssl genrsa -out "$CA_DIR/ca.key" 4096 2>/dev/null)
  openssl req -x509 -new -key "$CA_DIR/ca.key" -sha256 -days 3650 \
    -subj "/O=Wapsell/CN=Wapsell Platform Access" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -out "$CA_DIR/ca.crt"
  crl
  echo "Authority created in $CA_DIR. Keep ca.key there and back it up somewhere offline."
}

cmd_device() {
  need_ca
  local name="${1:-}"; valid_name "$name"
  local dir="$CA_DIR/devices/$name"
  [[ -e "$dir" ]] && die "there is already a certificate called $name (revoke it or pick another name)"
  private_dir "$dir"
  (umask 077 && openssl genrsa -out "$dir/device.key" 2048 2>/dev/null)
  openssl req -new -key "$dir/device.key" -subj "/O=Wapsell/CN=$name" -out "$dir/device.csr"
  openssl ca -batch -config "$CA_DIR/openssl.cnf" -extensions device -days "$DEVICE_DAYS" \
    -in "$dir/device.csr" -out "$dir/device.crt" 2>/dev/null
  # SHA1-3DES and a SHA1 MAC: what macOS Keychain and Windows import (OpenSSL 3's default does not
  # open there). The password protects the file while it travels to that computer.
  local pass=()
  if [[ -n "${WAPSELL_P12_PASS:-}" ]]; then pass=(-passout env:WAPSELL_P12_PASS); else
    echo "Choose a password for $name.p12 (asked again when you install it):"; fi
  openssl pkcs12 -export -inkey "$dir/device.key" -in "$dir/device.crt" -certfile "$CA_DIR/ca.crt" \
    -certpbe PBE-SHA1-3DES -keypbe PBE-SHA1-3DES -macalg sha1 "${pass[@]}" \
    -name "Wapsell - $name" -out "$dir/$name.p12"
  echo "Ready: $dir/$name.p12 — install it on that computer (README, step «Instalar»)."
}

cmd_revoke() {
  need_ca
  local name="${1:-}"; valid_name "$name"
  local cert="$CA_DIR/devices/$name/device.crt"
  [[ -f "$cert" ]] || die "no certificate called $name"
  openssl ca -config "$CA_DIR/openssl.cnf" -revoke "$cert" 2>/dev/null
  mv "$CA_DIR/devices/$name" "$CA_DIR/devices/.revoked-$name-$(date +%Y%m%d%H%M%S)"
  crl
}

cmd_list() {
  need_ca
  # index.txt: V (valid) or R (revoked), expiry, [revocation], serial, unknown, subject.
  awk -F'\t' '{ state = ($1 == "V") ? "válido " : ($1 == "R" ? "revocado" : $1);
                sub(/.*CN=/, "", $6); printf "%s  %s  vence %s\n", state, $6, $2 }' "$CA_DIR/index.txt"
}

case "${1:-}" in
  init) cmd_init ;;
  device) cmd_device "${2:-}" ;;
  revoke) cmd_revoke "${2:-}" ;;
  list) cmd_list ;;
  crl) need_ca; crl ;;
  *) awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; exit 1 ;;
esac
