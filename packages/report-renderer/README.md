# Report renderer

Private workspace for portable rendering shared by report preparation and runtime
export.

- `/preparation` prepares diagram batches and their compiler identity.
- `/diagrams` creates the diagram renderer and reads prepared engine inputs.
- `/browser` owns browser discovery and launch.
- `/renderer-cache` reads bounded, verified renderer bundles and manifests.

`apps/report` owns browser entries, styles and its exported `/build` declaration.
Runtime consumes that declaration and retains document receipts and export policy.
The renderer package does not import either owner.
