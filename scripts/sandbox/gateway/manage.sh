#!/usr/bin/env bash
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/../../.." && pwd)
export ABRA_GATEWAY_DIR=${ABRA_GATEWAY_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/abracode/llm-gateway}
port=${ABRA_GATEWAY_PORT:-14000}
project=abracode-llm
host=litellm.abra-client.svc.cluster.local
compose=(docker compose -p "$project" -f "$root/compose.yaml" --profile gateway)
if [[ ${1:-} == connect ]]; then
  state=$(realpath -e "${2:?supply the bootstrapped sandbox state directory}")
  exec python3 "$root/scripts/sandbox/gateway/connect.py" "$state"
fi
mkdir -p "$ABRA_GATEWAY_DIR"
# The proxy UID can read its bind-mounted TLS key. The enclosing host directory
# must restrict traversal to the operator even when it was created beforehand.
mode=$(stat -Lc %a "$ABRA_GATEWAY_DIR")
if [[ ! -O $ABRA_GATEWAY_DIR ]] || (( (8#$mode & 077) != 0 )); then
  echo "Select an operator-owned, mode-700 ABRA_GATEWAY_DIR for the private gateway state." >&2
  exit 1
fi
cd "$ABRA_GATEWAY_DIR"
init() (
  exec 9>setup.lock
  flock -x 9
  if [[ ! -f db.env ]]; then
    printf 'POSTGRES_USER=litellm\nPOSTGRES_DB=litellm\nPOSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 32)" >db.env.tmp
    mv db.env.tmp db.env
  fi
  if [[ ! -f proxy.env ]]; then
    model=${ABRA_CHATGPT_MODEL:-chatgpt/gpt-6.1-sol}
    [[ $model =~ ^chatgpt/[a-zA-Z0-9._-]+$ ]] || { echo 'Expected a chatgpt/ model ID.' >&2; exit 2; }
    password=$(sed -n 's/^POSTGRES_PASSWORD=//p' db.env)
    [[ $password =~ ^[0-9a-f]{64}$ ]]
    printf 'DATABASE_URL=postgresql://litellm:%s@litellm-db:5432/litellm\nLITELLM_MASTER_KEY=sk-%s\nABRA_CHATGPT_MODEL=%s\n' "$password" "$(openssl rand -hex 32)" "$model" >proxy.env.tmp
    mv proxy.env.tmp proxy.env
  fi
  if [[ ! -d tls ]]; then
    temp=$(mktemp -d ./tls.XXXXXXXX)
    trap 'rm -r -- "$temp"' EXIT
    openssl req -x509 -newkey rsa:3072 -nodes -sha256 -days 3650 -keyout "$temp/ca.key" -out "$temp/ca.pem" -subj '/CN=AbraCode local model gateway CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' 2>/dev/null
    openssl req -new -newkey rsa:2048 -nodes -keyout "$temp/server.key" -out "$temp/server.csr" -subj "/CN=$host" 2>/dev/null
    printf 'subjectAltName=DNS:%s,IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid,issuer\nsubjectKeyIdentifier=hash\nkeyUsage=critical,digitalSignature,keyEncipherment\n' "$host" >"$temp/extensions"
    openssl x509 -req -sha256 -days 825 -in "$temp/server.csr" -CA "$temp/ca.pem" -CAkey "$temp/ca.key" -set_serial "0x$(openssl rand -hex 16)" -extfile "$temp/extensions" -out "$temp/server.crt" 2>/dev/null
    rm "$temp/ca.key" "$temp/server.csr" "$temp/extensions"
    # Only this TLS directory is bound into the non-root proxy. Its parent is private.
    chmod 755 "$temp"
    chmod 444 "$temp/server.key" "$temp/server.crt" "$temp/ca.pem"
    mv "$temp" tls
    trap - EXIT
  fi
)
case ${1:-} in
  login)
    init
    "${compose[@]}" run --rm --no-deps -T --user 0 --entrypoint sh litellm-login -c 'chown 65532:65532 "$CHATGPT_TOKEN_DIR" && chmod 700 "$CHATGPT_TOKEN_DIR"'
    "${compose[@]}" run --rm --no-deps litellm-login
    ;;
  up)
    init
    "${compose[@]}" up -d litellm
    curl --silent --show-error --fail --retry 45 --retry-all-errors --retry-delay 2 --cacert tls/ca.pem "https://127.0.0.1:$port/health/liveliness" >/dev/null
    ;;
  *) echo "Usage: $0 {login|up|connect /absolute/sandbox/state}" >&2; exit 2 ;;
esac
