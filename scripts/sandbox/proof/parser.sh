#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=$(cd "$(dirname "$0")" && pwd)
state=$(cd "${1:?supply disposable bootstrap state}" && pwd)
export ABRA_SANDBOX_STATE="$state" ABRA_WORKER_TEMPLATE=${2:?supply ready worker template}
name=abra-parser-$(openssl rand -hex 6)
records=$(mktemp -d)
k=(kubectl --kubeconfig "$state/admin/kubeconfig")
config="$state/client/provider.json"
cleanup(){
  local status=$?
  if [[ -f "$records/provider-owned" ]]; then rm -- "$config"; fi
  if [[ -f "$records/ns-created" ]]; then "${k[@]}" delete namespace "$name" --timeout=90s >&2 || status=1; fi
  rm -r -- "$records"
  exit "$status"
}
trap cleanup EXIT
provider_source="$dir/parser-provider.mjs"
source "$dir/provider-pod.sh"
host="provider.$name.svc.cluster.local"
jq -n --arg host "$host" '{hostnames:[$host],providers:{fixture:{package:"@opencode/ai/providers/openai-compatible",settings:{baseURL:("http://"+$host+"/v1"),apiKey:"fixture"},models:{"gpt-fixture":{capabilities:{tools:true}},"gpt-specialist":{capabilities:{tools:true}}}}}}' > "$records/provider.json"
ln "$records/provider.json" "$config"
touch "$records/provider-owned"
cd "$dir/../../.."
ABRACODE_TEST_JOURNEY=sandbox pnpm test:one packages/runtime/tests/extended/native.test.ts
"${k[@]}" -n "$name" logs provider | jq -se '(map(select(.first))|length)==1 and (map(select(.edit))|length)==1 and all(.[];.denied)'
