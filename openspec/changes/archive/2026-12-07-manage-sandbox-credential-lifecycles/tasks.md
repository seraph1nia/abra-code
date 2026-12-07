# Tasks

- [x] 1. Refresh the existing scoped controller/publisher tokens and native router files on demand, preserving enrollment identity and handling concurrency without a daemon.
- [x] 2. Make new and reopened controller, event, preview and forwarding connections read current authentication instead of retaining expired bytes.
- [x] 3. Verify expiry, invalid candidates, issuer outage, interrupted publication and identity mismatch without leaking secrets or changing execution authority.
- [x] 4. Verify the reduced helper against the native sandbox with stale local credentials and read-only observations; clean up only task-owned resources.
- [x] 5. Document the small refresh path and pass focused regressions, `pnpm check` and `pnpm test:all`.

Scope was explicitly reduced by the user to routine controller credential refresh
and reconnection. The egress migration, grant system, custom gateway OAuth/TLS
wrappers, background daemon and cluster-CA recovery tooling were removed.
