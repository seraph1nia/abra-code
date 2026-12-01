# AX protocol descriptor

`ax.pb` is the standard protobuf FileDescriptorSet, including imports, for
AX `v0.4.0-rc.2`, commit `f4fe6429d4c07442cfefda27ce0d1d9f9aed5868`.
It is generated protocol data, not a handwritten wire implementation.
The included Substrate protobuf dependency is AX's pinned v1.0.0 ABI; native
qualification uses Substrate v1.0.1.

Regenerate from a clean checkout of that AX commit and its Go module cache:

```sh
protoc -I /PATH/TO/ax -I /PATH/TO/go.ate.dev/substrate@v1.0.0 -I /usr/include \
  --include_imports --descriptor_set_out=packages/runtime/src/sandbox/ax-api/ax.pb \
  /PATH/TO/ax/pkg/apis/v1alpha1/ax.proto
```

The runtime uses the standard Connect Node gRPC transport and Protobuf-ES
reflection/JSON conversion. Installation and operator commands continue to use
the upstream AX CLI. Keep generated protocol data separate from authored-source
counts in the architecture comparison.

The shared [release contract](../ax-release.json) records these versions and the
descriptor SHA-256. Runtime loading verifies that checksum before API use.
