#!/usr/bin/env bash
set -euo pipefail
: "${ABRA_SANDBOX_STATE:?point to the bootstrap state directory}"
image=${1:-}
if [[ -z $image ]]; then
  image=$(kubectl -n abra-client get configmap abra-worker-build -o jsonpath='{.data.image}')
fi
if [[ ! $image =~ ^(127\.0\.0\.1|localhost):[0-9]+/abra-worker(:[[:alnum:]_.-]+)?@sha256:([0-9a-f]{64})$ ]]; then
  echo "Skaffold must publish an immutable image in the local registry: $image" >&2
  exit 1
fi
# Substrate resource IDs only fit a prefix. Verify the full digest and template on reuse.
digest=${BASH_REMATCH[3]}
name=worker-${digest:0:48}
# The node has one persistent registry. Its host port and build tag can change.
image="localhost/abra-worker@sha256:$digest"
client="$ABRA_SANDBOX_STATE/client"
ate=("$ABRA_SANDBOX_STATE/bin/kubectl-ate" --kubeconfig "$client/kubeconfig"
     --token-file "$client/api.token" --endpoint "127.0.0.1:${ABRA_API_PORT:-18443}")
manifest=$(jq -nc --arg name "$name" --arg image "$image" '{
  metadata:{atespace:"abra-lightweight",name:$name},
  workerSelector:{matchLabels:{workload:"abra-lightweight"}},
  containers:[{name:"opencode",image:$image}],
  resources:{limits:{cpuMillicores:"2000",memoryBytes:"1610612736"}},
  snapshotConfig:{goldenSnapshotConfig:{mode:"GOLDEN_SNAPSHOT_MODE_ENABLED"},preferredFidelity:"SNAPSHOT_FIDELITY_MEMORY"}
}')
if ! "${ate[@]}" get actor-templates -a abra-lightweight -o json | jq -e --arg n "$name" 'any(.actorTemplates[]?; .metadata.name==$n)' >/dev/null; then
  "${ate[@]}" create actor-template -f - <<<"$manifest"
fi
for ((attempt=0; attempt<150; attempt++)); do
  result=$("${ate[@]}" get actor-template "$name" -a abra-lightweight -o json)
  jq -e --argjson expected "$manifest" --arg digest "$digest" '
    select(.containers[0].image | test("^(localhost|127[.]0[.]0[.]1)(:[0-9]+)?/abra-worker(:[A-Za-z0-9_.-]+)?@sha256:" + $digest + "$")) |
    .containers[0].image=$expected.containers[0].image |
    del(.metadata,.status) == ($expected | del(.metadata))
  ' <<<"$result" >/dev/null || { echo "Existing template $name differs from requested worker" >&2; exit 1; }
  failure=$(jq -r '.status.goldenSnapshotStatus.errorMessage // empty' <<<"$result")
  if [[ -n $failure ]]; then echo "$failure" >&2; exit 1; fi
  if jq -e '.status.goldenSnapshotStatus.goldenTag.name' <<<"$result" >/dev/null; then
    printf '%s\n' "$result"
    exit 0
  fi
  sleep 2
done
echo "Timed out waiting for template $name" >&2
exit 1
