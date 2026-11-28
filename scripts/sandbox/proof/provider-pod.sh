"${k[@]}" create namespace "$name"
touch "$records/ns-created"
"${k[@]}" -n "$name" create configmap fixture --from-file=provider.mjs="$provider_source"
"${k[@]}" -n "$name" apply -f - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: provider
  labels: {app: provider}
spec:
  automountServiceAccountToken: false
  containers:
    - name: provider
      image: node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68
      command: [node, /fixture/provider.mjs]
      volumeMounts: [{name: fixture, mountPath: /fixture, readOnly: true}]
  volumes: [{name: fixture, configMap: {name: fixture}}]
---
apiVersion: v1
kind: Service
metadata:
  name: provider
spec:
  selector: {app: provider}
  ports: [{port: 80, targetPort: 8080}]
YAML
"${k[@]}" -n "$name" wait --for=condition=Ready pod/provider --timeout=90s
