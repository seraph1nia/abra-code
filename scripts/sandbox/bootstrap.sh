#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=$(cd "$(dirname "$0")" && pwd)
name=${1:?usage: bootstrap.sh CLUSTER_NAME STATE_DIRECTORY}
[[ $name =~ ^[a-z][a-z0-9-]{0,30}$ ]] || { echo "Invalid cluster name" >&2; exit 2; }
mkdir -p "${2:?supply a private state directory}"
state=$(cd "$2" && pwd)
mkdir -p "$state"/{admin,client,publisher,bin}
exec 9>"$state/admin/bootstrap.lock"
flock -x 9
export KUBECONFIG="$state/admin/kubeconfig"
pin=20778a6dbb01f13024642851bb592bf67c9fec05
if [[ ! -d "$state/admin/substrate" ]]; then
  git clone --quiet --depth=1 --branch v1.0.1 https://github.com/agent-substrate/substrate.git "$state/admin/substrate"
fi
cd "$state/admin/substrate"
[[ $(git rev-parse HEAD) == "$pin" ]]
git diff --quiet HEAD --
go build -o "$state/bin/" ./cmd/ate-setup ./cmd/kubectl-ate
ate="$state/bin/kubectl-ate"

if [[ -s "$KUBECONFIG" ]]; then
  [[ $(kubectl config current-context) == "k3d-$name" ]]
else
  if k3d cluster list --no-headers | awk '{print $1}' | grep -Fxq "$name"; then
    echo "Cluster $name already exists outside this state directory" >&2
    exit 1
  fi
  gates=ClusterTrustBundle=true,ClusterTrustBundleProjection=true,PodCertificateRequest=true
  k3d cluster create "$name" --servers 1 --agents 0 --no-lb --api-port 127.0.0.1:0 \
    --kubeconfig-update-default=false --kubeconfig-switch-context=false \
    --volume "abra-$name-ate:/var/lib/ate@server:0" \
    --image rancher/k3s:v1.36.6-k3s1 --timeout 3m \
    --k3s-arg '--disable=traefik,servicelb,metrics-server@server:*' \
    --k3s-arg "--kube-apiserver-arg=feature-gates=$gates@server:*" \
    --k3s-arg '--kube-apiserver-arg=runtime-config=certificates.k8s.io/v1beta1=true@server:*' \
    --k3s-arg "--kube-controller-manager-arg=feature-gates=$gates@server:*" \
    --k3s-arg "--kubelet-arg=feature-gates=$gates@server:*"
  k3d kubeconfig get "$name" > "$KUBECONFIG.tmp"
  # k3d records port zero when Docker allocates the host port.
  kubectl --kubeconfig "$KUBECONFIG.tmp" config set-cluster "k3d-$name" \
    --server="https://$(docker port "k3d-$name-server-0" 6443/tcp)"
  mv "$KUBECONFIG.tmp" "$KUBECONFIG"
fi
kubectl wait --for=condition=Ready node/"k3d-$name-server-0" --timeout=2m
docker exec "k3d-$name-server-0" sysctl net.ipv4.conf.all.proxy_arp=1

# Upstream's installer refuses to redeploy over active workers. Install once
# per cluster UID, then check the live components on every subsequent run.
uid=$(kubectl get namespace kube-system -o jsonpath='{.metadata.uid}')
if [[ ! -f "$state/admin/platform" ]]; then
  "$state/bin/ate-setup" deploy ate-system --kind --context "k3d-$name" \
    --image-repo ghcr.io/agent-substrate/substrate --image-tag v1.0.1 \
    --sandbox-classes=gvisor --credential-provider='{"enabled":false}' \
    --ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/abra-client/sa/controller \
    --record-dir="$state/admin/records" --rollout-timeout=5m
  echo "$uid $pin" > "$state/admin/platform"
fi
[[ $(cat "$state/admin/platform") == "$uid $pin" ]]
kubectl -n ate-system rollout status statefulset/postgres --timeout=2m
kubectl -n ate-system wait --for=condition=complete job/rustfs-bucket-init --timeout=3m
kubectl -n ate-system rollout status deployment/ate-api-server --timeout=2m
kubectl apply -f "$dir/worker-pool.yaml" -f "$dir/client.yaml" -f "$dir/registry.yaml" -f "$dir/deployer.yaml"
kubectl -n abra-workers wait --for=jsonpath='{.status.readyReplicas}'=1 workerpool/lightweight --timeout=3m
kubectl -n abra-client wait --for=condition=Ready pod/controller-tunnel --timeout=2m

if ! "$ate" get atespaces -o json | jq -e 'any(.atespaces[]?; .metadata.name == "abra-lightweight")' >/dev/null; then
  "$ate" create atespace abra-lightweight
fi
policy=$("$ate" get access-policy -a abra-lightweight -o json)
if ! jq -e '.bindings == [{"members":["user:system:serviceaccount:abra-client:controller"],"role":"editor"}]' <<<"$policy" >/dev/null 2>&1; then
  "$ate" create access-policy -a abra-lightweight -f "$dir/access-policy.yaml"
fi
# Retain only the public cluster connection data in the runtime kubeconfig.
write_kubeconfig() {
  local directory=$1 account=$2
  kubectl config view --raw --minify -o json |
    jq --arg path "$state/$directory/kube.token" --arg account "$account" \
      '.users=[{"name":$account,"user":{"tokenFile":$path}}] | .contexts[0].context.user=$account' \
      > "$state/$directory/kubeconfig.tmp"
  mv "$state/$directory/kubeconfig.tmp" "$state/$directory/kubeconfig"
}
if [[ ! -s "$state/client/actor.key" ]]; then
  openssl rand 32 > "$state/client/actor.key.tmp"
  mv "$state/client/actor.key.tmp" "$state/client/actor.key"
fi
write_kubeconfig client controller
write_kubeconfig publisher worker-publisher
kubectl -n abra-client create token worker-publisher --duration=8h > "$state/publisher/kube.token.tmp"
mv "$state/publisher/kube.token.tmp" "$state/publisher/kube.token"
for audience in kube api; do
  args=()
  if [[ $audience == api ]]; then args+=(--audience=api.ate-system.svc); fi
  kubectl -n abra-client create token controller --duration=8h "${args[@]}" > "$state/client/$audience.token.tmp"
  mv "$state/client/$audience.token.tmp" "$state/client/$audience.token"
done
for file in client.pem ca.pem; do
  kubectl -n abra-client exec controller-tunnel -- cat "/identity/$file" > "$state/client/$file.tmp"
  mv "$state/client/$file.tmp" "$state/client/$file"
done
kubectl -n ate-system rollout status statefulset/abra-registry --timeout=2m
for ((attempt=0; attempt<60; attempt++)); do
  if "$ate" get workers -n abra-workers -l workload=abra-lightweight -o json |
    jq -e '(.workers | length) == 1 and (.workers[0].status | .state == "WORKER_STATE_ACTIVE" and any(.sandboxClasses[]?; .sandboxClass == "gvisor" and .defaultRuntime.version != null))' >/dev/null; then
    echo "The gVisor worker is active"
    exit 0
  fi
  sleep 2
done
echo "Timed out waiting for one registered, active gVisor worker" >&2
exit 1
