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

`generated/` contains the committed Protobuf-ES message schemas and AX service
definition. Generate them locally from the complete descriptor (including its
pinned imports), with no registry account or network access after frozen install:

```sh
pnpm ax:generate
pnpm ax:generate:check
```

The root `buf.gen.yaml` selects the AX service and its imports. Buf 1.75.0 and
Protobuf-ES 2.17.0 are exact development dependencies. Well-known types use
Protobuf-ES's standard implementations. Buf's optional platform binary must be
installed; its redundant postinstall check is disabled. Generation checks use a
temporary tree, verify the descriptor checksum, and report edited, missing or
extra files without changing committed output.

The runtime uses the standard Connect Node gRPC transport. Installation and
operator commands continue to use the upstream AX CLI. Keep generated protocol
data separate from authored-source counts in architecture comparisons.

The shared [release contract](../ax-release.json) records these versions and the
descriptor SHA-256. Runtime loading verifies that checksum before API use.
