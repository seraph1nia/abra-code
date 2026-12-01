# Reset disposable Abra work

Stop the Abra controller and its OpenCode service. Use the controller installation home, its configured work graph and that service's OpenCode database. Keep a backup of both databases before applying the reset. The preview lists the selected issues, execution IDs, actor UIDs, object repositories and number of plugin keys.

```sh
pnpm exec tsx packages/runtime/src/cli/reset-work.mts \
  --home "$ABRACODE_HOME" --graph "$ABRA_WORK_DB" --native "$ABRA_OPENCODE_DB"
```

After checking the inventory, repeat the command with `--apply`. The command retires recorded sandbox resources through their captured AX Task custody and quarantines each retained bare repository under `.abracode/retired-objects/`. It clears this graph's issue, dependency, event, batch and GitHub pickup-link records and the matching execution and worker routing keys. If AX or its authenticated native route is offline, restore the controller connection and rerun the command. Restart Abra after it exits successfully.

The original repository checkouts, project registrations, account and provider credentials, central conversation, notebook data, GitHub issues, branches and pull requests stay available. An earlier installation may also have task worktrees. Before resetting, inspect its execution records for their exact paths. Use `git worktree list --porcelain` in each recorded repository to confirm registration, branch and path. Remove only confirmed disposable worktrees with `git worktree remove <exact-path>`. Git will stop on dirty worktrees so their contents can be inspected.

This command accepts current validated AX records and retains uncertain verifier
custody until it can be reconciled. It cannot drain or migrate removed experimental
execution formats. For those, preserve old state, start a fresh supported installation
and have the administrator explicitly inspect/retire the original external resources.
See [AX recovery](ax-native-execution.md#recovery-and-compatibility).
