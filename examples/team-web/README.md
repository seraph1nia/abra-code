# Two team workspaces on loopback

From the repository root, install the project's normal prerequisites and run

```sh
docker compose --profile team-web up -d dex
examples/team-web/controller.sh serve payments
examples/team-web/controller.sh serve search
pnpm web:build
ABRACODE_TEAM_CONFIG=examples/team-web/teams.json \
  ABRACODE_OIDC_CLIENT_SECRET=local-abra-demo-client pnpm web
```

Open `http://web.abra.localhost:4097`. Sign in with any account below using the development password `abra-demo`.

| Account            | Workspace |
| ------------------ | --------- |
| alice@example.test | Payments  |
| bob@example.test   | Payments  |
| carol@example.test | Search    |

Dex listens at `http://dex.localhost:5556/dex`. The browser and the Node process must both resolve the loopback names. Check discovery with `curl --fail http://dex.localhost:5556/dex/.well-known/openid-configuration`. The registered callback is `http://web.abra.localhost:4097/auth/callback`. Host-only cookies cross port boundaries, so keep Dex, Abra and guest previews on separate hosts. The browser must support Secure cookies on trustworthy localhost origins. The exact callback accepts same-site and cross-site top-level GET navigations. Every mutation requires the Abra Origin.

Each controller has its own persistent configuration, native account, SQLite work graph, chat, repository root and service registration under `.abracode/team-pilot/<team>`. The helper starts each service with a fresh environment and team-owned home and XDG directories. Model calls require configuring that controller's own `abracode.yaml` and provider account. Configure team repositories in that controller's YAML and apply them with its configuration tool. Team controllers expose structured work and search tools. Host file browsing and arbitrary path onboarding are disabled in team mode. Place local repository paths, local Git sources, work databases and file-backed notebook credentials under the team's controller home. Use a separate Memos instance per enabled team. Browsing and sign-in work without a model credential or AX installation.

Basic Memory is optional. To enable it, install Basic Memory 1.0.0 and set `memory.directory` to the canonical controller home with `.memory` appended. For a controller at `/srv/abra/payments`, use the following settings in its selected YAML.

```yaml
memory:
  enabled: true
  directory: /srv/abra/payments.memory
  executable: /absolute/path/to/venv/bin/bm
```

The first memory operation creates the directory with private permissions. An existing directory must also be private. Keep controller homes, checkouts, and the other team's memory outside that directory. Restart the controller after changing memory settings. The directory preserves the vault and publication receipts across restarts.

Edit the issuer, client ID and group-to-team mapping in `teams.json` for another provider. Register the exact callback there, set the corresponding client secret in the web process, and supply signed ID tokens with the groups claim. Remote issuers require HTTPS. Team mode requires both dedicated controller registrations. Plain `pnpm web` continues to use the local single-operator controller.

Sign out to revoke the current Abra session. Sessions also end 30 minutes after sign-in. Membership changes take effect at the next login. To apply demo membership changes, edit `dex.yaml` and restart the Dex service.

To stop, exit the web process, then run

```sh
examples/team-web/controller.sh stop payments
examples/team-web/controller.sh stop search
docker compose --profile team-web stop dex
```

The [three-account verification record](../../docs/verification/team-workspaces.md) includes the native collaboration steps and the repeatable browser and preview test.
