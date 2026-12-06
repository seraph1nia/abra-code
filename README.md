# AbraCode

AbraCode is a local coding orchestrator powered by **OpenCode 2.3.0** and **OpenSpec 2.0.0**. Talk to **Abra**, your persistent supervisor. Abra coordinates independent workers, while a deterministic controller owns claims, approvals, checks, delivery and recovery.

OpenSpec workflows use one shared skill tree; see [instruction ownership and refresh behavior](docs/openspec.md).

Each issue gets an AX Task with an independent workspace with one checkout at `/workspace` and one OpenCode server. Explore and Apply use separate sessions on that server. Independent checks and Review each start on a fresh AX Task at the submitted commit. Abra retains Git objects, approvals and delivery receipts on the controller. The central Abra session survives suspension and retirement of task actors.

Use stock `ax local start`, then `pnpm ax:enroll` and `pnpm ax:qualify` to prepare persistent access. AX owns its bundled platform; the primary subscription gateway runs inside the same cluster. Configure the repository’s qualified AX Workspace and authenticated controller route before starting an issue. The Diff tab shows live workspace edits, the last observation while paused, the submitted candidate during review and the delivered revision after publication. [AX setup and acceptance](docs/verification/ax-native-execution.md) · [Reset disposable task state](docs/verification/actor-work-reset.md)

## Requirements

AbraCode targets **Linux and macOS**. The tested environment is Linux x86-64 with glibc, Node **26.13.0**, pnpm **12.21.0**, Git **2.56.0** and `fs-ext` **2.1.1**. OpenTUI requires Node 26.4 or newer. Full macOS acceptance and other Linux combinations remain unverified; Windows is unsupported.

| Capability                    | Requirements                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core application              | Linux or macOS, supported Node, pinned pnpm, Git, native build tools for `fs-ext`, an authenticated model provider with tool-capable models              |
| Commits and repository access | Git user name/email and credentials/access for the selected remotes                                                                                      |
| GitHub PR delivery            | GitHub CLI (`gh`, tested 2.102.0), `gh auth login`, repository/PR permissions; CI/review permissions as applicable                                       |
| Browser assignments           | Chrome for Testing via `mise run setup`, or explicit browser setup; Linux browser libraries                                                              |
| Managed AX execution          | Stock AX v0.4.0-rc.2 with bundled Substrate v1.0.0, rootful Docker on supported Linux, explicit enrollment/qualification; Studio v0.4.0-rc.2 is optional |
| Managed project checks        | That project's own languages, package managers and verification tools                                                                                    |

`fs-ext` builds during dependency installation through `node-gyp`. Install Python and a C/C++ toolchain (`make` and a compiler on Linux; Xcode Command Line Tools on macOS). Node callers lock directly; the embedded OpenCode runtime uses a scoped Node holder for native-addon compatibility. No `flock` executable is required. After changing Node versions, reinstall or rebuild `fs-ext` for the new native ABI.

The frozen install supplies local OpenCode, OpenSpec and agent-browser executables and application skills. No global OpenCode, OpenSpec, Bun, Rust build or author-local agent wrapper is required. This source distribution uses development dependencies at runtime: install with `--prod=false`.

## Install and launch

Clone this repository into a dedicated installation directory, then run from its root:

```sh
pnpm install --frozen-lockfile --prod=false
cp abracode.example.yaml abracode.yaml
# Edit models.default to a model supported by your provider.
pnpm config:validate
pnpm service:start
pnpm auth
pnpm doctor
pnpm start
```

`pnpm start` starts/discovers the dedicated service and opens **Abra** in an interactive terminal. Repeated launches reuse that service and conversation. `pnpm service:start` starts only the background service and bootstraps Abra, which allows authentication before the first model request. Existing native provider credentials can make `pnpm auth` unnecessary. Model provider credentials belong in native auth storage or environment variables.

For development, run `pnpm dev` when workers are idle and open `http://127.0.0.1:5173`. Each launch requires Docker Compose, starts or recreates the Memos container from the root `compose.yaml`, and restarts the native OpenCode service using the existing Abra session. The notebook runs at `http://127.0.0.1:5230` and keeps its data in a named volume. On a fresh notebook Abra connects automatically. The local login is **abra** with password **abra-local-dev**. See [personal notebook setup](docs/configuration.md#personal-memos-notebook) for an existing notebook. Vite provides React Fast Refresh and `tsx watch` reloads the Effect HTTP backend.

For browser access, run `pnpm web:build` and `pnpm web`. The CopilotKit v2 workspace opens at `http://127.0.0.1:4097` and shares the existing Abra session, work graph and native approvals. It includes work navigation, an inspector and bounded A2UI v1 work views. Use `pnpm web --port 4098 --no-open` to print another local URL. Closing the frontend leaves native work running. See [workspace operation and architecture](docs/web-workspace.md).

[mise](https://mise.jdx.dev/walkthrough.html) installs the pinned Node, pnpm and
[Agent Package Manager (APM)](https://github.com/microsoft/apm) versions: run
`mise trust` and `mise run setup`. Setup installs the pnpm-pinned agent-browser
CLI and its Chrome for Testing binary, then restores the upstream agent-browser, A2UI,
AG-UI A2UI integration, CopilotKit, Effect, React best practices, web design guidelines,
frontend design and Matt Pocock's retro, architecture and codebase design skills
into `.agents/skills/`, shared by Codex and OpenCode. The required
`writing-for-agents` and `grilling` companion skills are included.
APM uses a native binary; uv and Python are not required.
Mise is an alternative toolchain installer, not
an additional application runtime requirement. Create/configure `abracode.yaml`
before diagnostics. See [configuration](docs/configuration.md) and
[operations](docs/operations.md).

Project skill dependencies and their exact revisions live in `apm.yml` and
`apm.lock.yaml`. Run `mise run skills:install` to restore them independently.
Downloaded APM packages and their installed skills are ignored by Git; existing
project-owned and OpenSpec skills stay tracked. Matt Pocock's upstream
`codebase-design` installs under `mattpocock-codebase-design/`; the local worker
adaptation keeps its existing path and uses the discovery name
`abra-codebase-design`, matching its native worker ID.
OpenSpec 2's six workflows are
managed by the pinned OpenSpec CLI and refreshed with `pnpm exec openspec update`.
To upgrade an APM skill, change its commit in `apm.yml`, run
`mise exec -- apm install`, and review both manifest and lockfile changes.
Downloaded tools and skills retain their upstream licenses; A2UI uses
[Apache-2.0](https://github.com/a2ui-project/a2ui/blob/main/LICENSE).

## Configuration

One ignored personal file selects models, repositories and policies. The tracked [example](abracode.example.yaml) and [schema](abracode.schema.json) document it.

```yaml
version: 1
models:
  default: { providerID: your-provider, id: your-model }
  overrides:
    apply: { providerID: your-provider, id: your-implementation-model, variant: high }
repositories: []
```

Overrides are complete selections. The five override keys are `supervisor`, `explore`, `apply`, `review` and `research`; Supervisor is **Abra**. A variant is the selected model's native reasoning-effort option, not a universal setting. Omit it for that model's default. Models and variants are validated against native inventory before work; there is no silent provider/model fallback.

| Path                                                                 | Ownership                                                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `abracode.example.yaml`, `abracode.schema.json`, skills and defaults | Tracked application assets                                                                                                  |
| `abracode.yaml`                                                      | Ignored personal models, repository declarations and policies                                                               |
| `.abracode/`                                                         | Ignored database, service registration, generated host config, repository caches, retained Git objects and scratch evidence |
| Native provider auth storage / environment                           | Credentials                                                                                                                 |

`ABRACODE_HOME` selects the installation root; `ABRACODE_CONFIG` selects another personal YAML path. Protect alternate personal files yourself. `pnpm config:validate` and `pnpm config:show` (also `--json`) work offline without creating state, starting services or calling a provider. `pnpm doctor` inspects the environment separately; an unverified capability is not proof of readiness.

Apply manual repository edits with `pnpm config:apply` while the service is running and Abra is idle; inspect outcomes with `pnpm config:status`. Restart with `pnpm service:restart` after changing process/model settings. Active executions keep captured selections and policies; new work receives the new applied settings.

## Talk to Abra

Ask Abra to add a repository URL or supported existing checkout. Abra saves the declaration in the same YAML and inspects/registers it. You do not need to clone managed remote repositories yourself. A saved declaration can still need registration, OpenSpec setup or verification commands; the tools expose those blockers. No project checks or initialization run just because an entry exists in YAML.

Then ask for a goal. Abra can record several related tasks together, preserve their dependencies and schedule independent work within global and repository capacity. For example:

> Investigate intermittent API tests, improve error handling, and research authentication regressions. Keep the investigations independent and forward relevant findings to the implementation worker.

> With attended automatic supervision configured, keep working within the accepted scopes and bring me decisions that require my authority.

> Register a backend project lead for the API repository. Ask it to inspect the queued work and propose routine follow-ups.

Full OpenSpec work follows Explore, plan approval, Apply, verification, independent Review, OpenSpec archive and controller-owned delivery. Required CI/review and a bound human merge form precede merge and safe retirement. Worker completion messages do not replace those gates.

| Role                 | Responsibility                                                        | Boundary                                             |
| -------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- |
| **Supervisor: Abra** | Discuss goals, manage work, present questions and checkpoint forms    | No direct implementation or development shell        |
| **Explore**          | Investigate and prepare the assigned OpenSpec change                  | Edits only that planning change                      |
| **Apply**            | Implement accepted work and use project tooling                       | Edits the issue actor checkout under its role policy |
| **Review**           | Independently assess implementation and report findings               | Read-only repository scope                           |
| **Research**         | Investigate a question and submit a retained report                   | Read-only repository scope; no code-delivery PR      |
| **Controller**       | Enforce ownership, capacity, approvals, checks, delivery and recovery | Deterministic code; no model selection               |

Workers operate behind Abra. Inspect their activity, model, recent evidence and reports in **Workers**; they have no conversational entry point in AbraCode. Managed worker prompts require a matching retained controller intent. Ask questions and give instructions through Abra; required approvals still use native human forms.

Full OpenSpec is the shipped default. Explicit `research-only` retains findings without implementation; explicit `lightweight-fix` uses a short accepted scope with verification and independent Review. Automatic scheduling and automatic repair are disabled by default. See [work policies](docs/architecture.md), [configuration](docs/configuration.md) and the shipped [operational skills](packages/agents/assets/skills/orchestration/SKILL.md).

Set `supervision_mode` in the personal YAML to `manual`, `attended-automatic` or
`unattended`, then restart the dedicated service while workers are idle. Abra can
explain the resolved posture and its current blockers.
Explicit automatic modes enable scheduling within the existing admission rules;
manual mode disables new automatic dispatch. When no posture is selected, the
legacy `auto_schedule` setting applies (default false). Contradictory settings are
rejected. Unattended operation continues authorized work while
retaining human-owned questions and approvals. Project leads keep scoped native
context across tasks; registration alone authorizes proposals and eligible routine
answers. Work creation still requires Abra's acceptance. See
[postures and scheduling](docs/operations.md#operational-supervision-modes) and
[project leads](docs/operations.md#optional-project-leads).

Agents exchange controller-correlated requests, explicit acknowledgements,
answers and findings through native OpenCode queues. Native admission and worker
acknowledgement are separate. A verified missing required response permits one
response-only reminder within the existing diagnostic budget, followed by a
durable escalation. Ambiguous native state preserves the obligation. Inspect the
original identity through Abra; see [messaging](docs/verification/features/messaging.md).

For different task needs, ask Abra to select a dispatch profile or explicit
per-task models before admission. Active workers retain their captured selections;
changing defaults does not silently change running work. See
[model configuration](docs/configuration.md#model-selection-and-authentication).

For first use, open Chat and ask a question. A general question needs only the
running service and a working supervisor model. If Chat is unavailable, run
`pnpm doctor` in the AbraCode installation. Start an offline service with
`pnpm service:start` and use `pnpm auth` if the provider needs sign-in.
When you want managed work, register one project and ask Abra to check readiness. Open Work home to inspect progress,
answer retained questions through Abra's forms, read reports and authorize delivery
when requested. Browser use, project leads and visual reporting are optional.

## Work views and optional browser use

Use the browser Work finder for fleet/project counts, attention, retained tasks and scoped leads. The inspector shows Overview, Plan, Diff, Activity and Reports. Session/communication/review evidence remains read-only; conversational work requests return to Abra and approvals use current native forms. `pnpm attach` still opens the native Abra conversation using OpenCode’s own terminal UI.

`mise run setup` provisions the browser as part of installation. With a pnpm-only install, run `pnpm browser:install` as the service user, or select a compatible existing Chrome/Chromium through `AGENT_BROWSER_EXECUTABLE_PATH`. Install required Linux system libraries separately. Routine diagnostics do not provision or launch a browser, and non-browser work does not require Chrome. For interactive UI verification and evidence, use the APM-installed `agent-browser` skill and project-local CLI. See [browser setup](docs/operations.md#browser-cli).

[Saved reports](docs/reports.md) use immutable JSON and the shared React/A2UI catalog. Run `pnpm report:prepare` or `pnpm build` before the first offline HTML export and after renderer edits. Then choose **Export offline HTML** on a saved report. Existing native graphical clients may preview linked HTML files.

If work stops progressing, ask Abra to inspect the original issue and retained
request before retrying. Use the runbooks for
[missing replies and uncertain admission](docs/recovery.md#worker-communication-recovery),
[interrupted workers](docs/recovery.md#owned-operations-and-stop-confirmation),
[unavailable leads](docs/operations.md#optional-project-leads),
[scheduler admission](docs/operations.md#batch-intake),
[model availability](docs/configuration.md#model-selection-and-authentication),
[pending approvals](docs/operations.md#reading-approval-and-finish-outcomes),
[report builds](docs/operations.md#portable-visual-reports) and
[actor lifecycle and recovery](docs/verification/sandbox-lightweight.md).

## Updates and fresh-install boundary

This release starts fresh: it does not import OpenCrew state, reuse its service or delete `.opencrew/`, `projects.yaml`, sessions or worktrees. Use a new clone and stop an old service separately before operating on overlapping resources. Old `OPENCREW_*` configuration names do not select the AbraCode installation.

For subsequent AbraCode updates, stop the service, preserve `abracode.yaml` and `.abracode/`, update the checkout, reinstall with the frozen lockfile and `--prod=false`, validate configuration, and restart. Back up retained state before updates; database downgrades are not guaranteed. See [recovery](docs/recovery.md).

## Contributing and license

Read [CONTRIBUTING.md](CONTRIBUTING.md), [API evidence](docs/supported-apis.md) and [testing](docs/testing.md). Required checks are `pnpm check`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm config:schema` and `pnpm licenses:check`. Tests use temporary repositories, local bare remotes and a deterministic local provider; they never push to user remotes. Recorded results and verification limits are in [release acceptance](docs/release-acceptance.md).

AbraCode-owned material is [MIT licensed](LICENSE). Third-party dependencies and adapted upstream instructions retain their own terms. Read [third-party notices](THIRD_PARTY_NOTICES.md) and [licensing evidence](docs/licensing.md) before redistributing bundled tools or modifying upstream material. This source release is installed from a clone; npm publication and standalone binaries are deferred.
