#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=$(cd "$(dirname "$0")" && pwd)
state=$(cd "${1:?supply the bootstrap state directory}" && pwd)
revision=${2:?supply the ready worker template name}
records=$(mktemp -d)
name=abra-proof-$(openssl rand -hex 8)
k=(kubectl --kubeconfig "$state/admin/kubeconfig")
ate=("$state/bin/kubectl-ate" --kubeconfig "$state/client/kubeconfig" --token-file "$state/client/api.token" --endpoint "127.0.0.1:${ABRA_API_PORT:-18443}")
cleanup() {
  local status=$?
  set +e
  if [[ -f "$records/actor-created" ]]; then "${ate[@]}" delete actor "$name" -a abra-lightweight >&2 || status=1; fi
  if [[ -f "$records/template-created" ]]; then "${ate[@]}" delete actor-template "$name" -a abra-lightweight >&2 || status=1; fi
  if [[ -f "$records/ns-created" ]]; then "${k[@]}" delete namespace "$name" --timeout=90s >&2 || status=1; fi
  rm -rf "$records"
  exit "$status"
}
trap cleanup EXIT
provider_source="$dir/provider.mjs"
source "$dir/provider-pod.sh"
openssl rand -hex 32 > "$records/password"
host="provider.$name.svc.cluster.local"
jq -n --arg url "http://$host/v1" '{model:"fixture/parser",providers:{fixture:{package:"@opencode/ai/providers/openai-compatible",settings:{baseURL:$url,apiKey:"fixture"},models:{parser:{capabilities:{tools:true}}}}}}' > "$records/config"
"${ate[@]}" get actor-template "$revision" -a abra-lightweight -o json | jq -e \
  --arg name "$name" --rawfile pass "$records/password" --rawfile config "$records/config" '
  select(.status.goldenSnapshotStatus.goldenTag.name) |
  del(.status) | .metadata={atespace:"abra-lightweight",name:$name} |
  .snapshotConfig.goldenSnapshotConfig.mode="GOLDEN_SNAPSHOT_MODE_DISABLED" |
  .containers[0].command=["/bin/sh","-ec","printf %s \"$FIXTURE_CONFIG\" > /workspace/opencode.json; exec opencode serve --hostname 0.0.0.0 --port 80"] |
  .containers[0].env=[{name:"OPENCODE_SERVER_PASSWORD",value:($pass|rtrimstr("\n"))},{name:"FIXTURE_CONFIG",value:$config},{name:"OPENCODE_CONFIG",value:"/workspace/opencode.json"}]' |
  "${ate[@]}" create actor-template -f -
touch "$records/template-created"
"${ate[@]}" create actor "$name" -a abra-lightweight --template "$name"
touch "$records/actor-created"
jq -n --arg host "$host" '{rules:[{http:{hostnames:[$host]}}]}' | "${ate[@]}" create egress-policy "$name" -a abra-lightweight -f -
"${ate[@]}" resume actor "$name" -a abra-lightweight -o json > "$records/actor.json"
node "$dir/client.mjs" submit "$state/client" "$records"
node "$dir/client.mjs" observe "$state/client" "$records"
"${ate[@]}" suspend actor "$name" -a abra-lightweight -o json | jq -e '.status.state=="ACTOR_STATE_SUSPENDED"'
"${ate[@]}" resume actor "$name" -a abra-lightweight -o json > "$records/actor.json"
node "$dir/client.mjs" recover "$state/client" "$records"
"${k[@]}" -n "$name" logs provider | jq -se 'map(select(.assigned)) | map(.continuation) == [false,true]'
