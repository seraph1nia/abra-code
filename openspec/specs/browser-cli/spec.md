# browser-cli Specification

## Purpose

Give managed OpenCrew workers a shared browser CLI and portable usage guidance so they can investigate websites and check application behavior from independent worktree sessions.

## Requirements

### Requirement: Install the browser CLI once for the managed service

OpenCrew SHALL supply a version-pinned agent-browser executable from its central dependency installation and make it available to worker shell commands from assigned worktrees. Setup SHALL support installing a browser once for the service user or selecting an existing compatible executable. Global CLI installation and installation in managed repositories MUST NOT be prerequisites. Worker admission MUST NOT install packages, download a browser or change host system packages automatically.

#### Scenario: Worker runs from a foreign repository

- **WHEN** a worker invokes agent-browser from a managed repository with no local agent-browser dependency
- **THEN** the command resolves to OpenCrew's centrally installed executable
- **AND** the target repository's manifests and configuration remain unchanged

#### Scenario: Browser runtime needs setup

- **WHEN** browser use fails because no usable browser or required browser library is available
- **THEN** the worker reports the concrete setup failure and the documented clearing action
- **AND** the failure does not authorize automatic system package installation

### Requirement: Browser guidance is available in every worker location

Explore, Apply, Review and Research SHALL have one portable OpenCrew browser skill available through the native skill tool in their assigned worktrees for all supported workflows. The skill SHALL load the installed CLI's upstream workflow instructions and describe OpenCrew's browser session, screenshot and scope conventions. Ordinary admission MUST NOT require browser guidance or browser-only shell tools. A worker profile explicitly requiring the browser skill SHALL validate its availability through the existing worker-location capability validation and require its effective native shell tool. Apply SHALL retain its development-shell prerequisite independently of browser use. Workers SHALL load browser guidance when browser work is needed and report unavailable prerequisites for that work. Skill loading MUST NOT install tools or overwrite managed repository instructions. The shipped isolated actor SHALL expose the same installed portable browser skill identity and content as the supported worker registration route, without exposing Supervisor-only procedures or gaining tools from skill availability.

#### Scenario: Repository supplies no browser skill

- **WHEN** a Research, Explore, Apply or Review worker starts in a repository without browser-specific instruction files
- **THEN** its native inventory contains the shared OpenCrew browser skill with usable content
- **AND** existing local skills and instructions remain intact

#### Scenario: Explicitly required shared skill is unavailable

- **WHEN** a worker profile explicitly requires the shared browser skill and it is absent or unusable in the worker's native inventory
- **THEN** new admission reports the existing location-specific capability blocker instead of assuming central-only discovery is sufficient

#### Scenario: Ordinary work does not need browser prerequisites

- **WHEN** a worker profile does not explicitly require browser guidance and the assignment does not use a browser
- **THEN** admission succeeds without browser guidance or a browser-only shell tool when its other role and workflow prerequisites are met
- **AND** Apply still requires its development-shell capability

#### Scenario: Shipped actor satisfies an explicit browser requirement

- **WHEN** a compatible new worker assignment explicitly requires the browser skill in an isolated actor built from the installed worker image
- **THEN** the actor's actual native inventory resolves the portable browser identity and usable installed content
- **AND** role permissions and unrelated capability requirements remain enforced

### Requirement: Workers use the CLI through native shell tooling

All four worker roles SHALL be able to invoke agent-browser directly through an effective native shell tool. Fresh Explore, Review and Research admissions SHALL receive general sandbox shell command permissions rather than a browser-only command exception, subject to explicit authored denials. Apply SHALL retain its existing development shell access. The browser skill SHALL NOT be treated as a permission grant, and browser capability MUST NOT grant lifecycle management or native repository editing authority beyond the assigned role. Browser sessions, scratch evidence and external effects SHALL remain subject to their existing authority and isolation rules.

#### Scenario: Research invokes the installed CLI

- **WHEN** an active Research worker invokes an allowed agent-browser command through the native shell tool
- **THEN** the command executes without a custom browser tool or permission widening from a skill

#### Scenario: Worker uses investigation and browser commands together

- **WHEN** a freshly admitted Explore, Review or Research worker runs an in-scope diagnostic command and an agent-browser command through its native shell
- **THEN** both commands are permitted without a browser-only parser or wrapper
- **AND** direct native editing and controller management calls remain subject to the role's restrictions

#### Scenario: Browser-only role invokes an unrelated command

- **WHEN** Explore, Review or Research invokes an unrelated shell command under a retained browser-only admission
- **THEN** its original command permissions reject the command rather than silently adopting broader permissions
- **AND** direct native editing and controller management calls remain subject to the original role restrictions until an authorized fresh admission captures the new policy

#### Scenario: Browser guidance cannot override an authored denial

- **WHEN** a worker profile explicitly denies a shell capability used by browser instructions
- **THEN** loading the skill does not override that denial and the existing capability or permission diagnostic gives the clearing action
- **AND** no replacement role, host browser or broader external directory grant is silently substituted

### Requirement: New worker context directs relevant browser use

New worker context SHALL name the shared browser skill, recommend agent-browser for website interaction and application behavior checks, and supply the worker's browser session and screenshot directory conventions. Workers SHALL load the shared skill before browser use and report relevant observed behavior and limitations. Browser use SHALL remain driven by the assignment; it MUST NOT replace required repository checks or authorize starting unrelated services. Existing uncertain admissions SHALL retain their captured context and admission identity.

#### Scenario: Assignment requires an application behavior check

- **WHEN** a worker receives a browser-relevant assignment with a reachable application URL
- **THEN** its supplied guidance directs it to load the shared skill and use agent-browser for the check
- **AND** it reports observed results separately from required repository verification

#### Scenario: Application is not reachable

- **WHEN** a browser check depends on an application that is unavailable and the worker cannot start it within its existing authority
- **THEN** the worker reports the missing URL or application prerequisite through the existing worker reporting protocol
- **AND** browser availability alone does not grant arbitrary server-start commands

#### Scenario: Old admission is recovered after rollout

- **WHEN** recovery encounters a previously captured worker prompt
- **THEN** it preserves that prompt and checks the existing policy-compatibility rules rather than silently inserting browser guidance or permissions under the old admission identity

### Requirement: Browser sessions and screenshots are separated by worker session

OpenCrew SHALL supply a distinct valid browser session name and screenshot directory for each native worker session. The shared skill SHALL instruct workers to use that name on every browser invocation, retain it when continuing the same native session, and close only that named browser when finished. It SHALL instruct workers to use fresh isolated browser state and their assigned screenshot directory unless the user explicitly supplies another authorized state source. Native screenshot read access SHALL be limited to the assigned evidence directory rather than a blanket external directory grant. Screenshot paths SHALL be identified as scratch evidence without a guarantee of durable report attachment. New isolated-actor screenshot directories SHALL be outside the repository checkout, agree across supplied guidance, permitted reading and evidence capture, and leave unrelated repository files subject to normal content checks.

#### Scenario: Concurrent worktree workers follow the supplied browser guidance

- **WHEN** two native worker sessions open browsers with their assigned names
- **THEN** they use separate browser instances, navigation and authentication state
- **AND** closing one named browser leaves the other's browser active

#### Scenario: Worker captures browser evidence

- **WHEN** a worker saves a screenshot using its supplied evidence directory
- **THEN** native file reading can inspect that screenshot
- **AND** the screenshot does not dirty the managed repository or expand native repository editing permissions

#### Scenario: Explore captures a screenshot in an unrelated repository

- **WHEN** a new isolated Explore assignment captures a screenshot in a repository with no AbraCode ignore rules and submits only permitted planning edits
- **THEN** the screenshot does not invalidate planning content checks and the submitted planning tree contains only the permitted repository edits

#### Scenario: Apply submits a browser-assisted candidate

- **WHEN** a new isolated Apply assignment captures screenshots and submits its implementation
- **THEN** the candidate contains the intended repository changes and no browser scratch files
- **AND** repository files unrelated to the assigned scratch location are not silently excluded from validation or submission

#### Scenario: Capture attempts to escape its owned directory

- **WHEN** screenshot reading or retention targets another session, an escaping path or a symlink outside the assigned evidence directory
- **THEN** the operation is refused without granting a broader external-directory permission

### Requirement: Setup diagnostics describe browser prerequisites without provisioning them

The normal setup diagnostics SHALL report whether the pinned CLI can execute and give actionable browser setup instructions. Routine diagnostics and worker capability checks MUST NOT launch a browser, repair other browser sessions or change host packages. Missing browser installation SHALL NOT block assignments that do not use the browser. Browser download and live smoke checks SHALL be explicit setup or validation commands.

#### Scenario: CLI native executable is missing

- **WHEN** dependency installation leaves agent-browser's native executable unavailable
- **THEN** setup diagnostics fail with a clearing action for the central package's installation or build permission
- **AND** a global executable is not silently substituted

#### Scenario: Non-browser work runs before browser installation

- **WHEN** the CLI and shared skill are available but Chrome has not been installed
- **THEN** a non-browser assignment can still be admitted and execute its normal workflow
- **AND** routine diagnostics do not download Chrome or open a browser to probe it

### Requirement: Retain a selected screenshot as verification evidence

An authorized worker SHALL be able to promote a specific bounded image from its assigned screenshot directory into immutable evidence with its issue, native session, execution generation, description and observed source identity. Capture SHALL preserve original bytes and report an unverified source when revision provenance cannot be established.

#### Scenario: A worker designates a screenshot from its own session

- **WHEN** capture succeeds and the scratch directory and worktree are later removed
- **THEN** Review and the developer can open the same retained image and its provenance from the issue
- **AND** unrelated scratch images remain ordinary scratch files

#### Scenario: A capture is retried or rebound

- **WHEN** the same capture request is retried after response loss
- **THEN** it resolves to the original evidence, and conflicting inputs under that identity cannot replace the captured image

#### Scenario: A file is outside the capture contract

- **WHEN** a worker requests another session's file, an escaping link, an unsupported or oversized file, or capture under an obsolete assignment
- **THEN** the request fails without publishing evidence or widening file access

#### Scenario: The screenshot cannot prove the implementation revision

- **WHEN** the worker supplies an observed browser outcome without a verifiable association to the tested code revision
- **THEN** that limitation is visible on the image and the image alone does not establish check success, independent review or delivery readiness

### Requirement: Scratch-location upgrades preserve captured assignment meaning

An upgrade SHALL preserve retained prompt and assignment identities and readable published evidence. A supported legacy screenshot location SHALL remain explicitly bound to its original assignment and capture rules; it MUST NOT become a general fallback search or be presented as a newly captured location. Existing files MUST NOT be moved, deleted or silently hidden from repository validation to repair a legacy layout.

#### Scenario: Retained admission uses the earlier screenshot layout

- **WHEN** recovery encounters a supported retained assignment whose supplied screenshot location predates the external scratch layout
- **THEN** it preserves that captured identity and restricts any supported legacy read to the original assignment's evidence location
- **AND** inability to recover the evidence is reported explicitly without rewriting the original prompt or probing unrelated directories

#### Scenario: New turn follows an upgraded installation

- **WHEN** the controller authorizes a fresh worker turn after the scratch-location upgrade
- **THEN** the new captured guidance, native read permission and retention path all identify the new session-owned location outside the checkout

#### Scenario: Legacy files already dirty the checkout

- **WHEN** an earlier captured screenshot remains inside a retained repository checkout and conflicts with content checks
- **THEN** the conflict is reported with a supported recovery action while its files and captured provenance remain preserved
- **AND** the upgrade does not silently ignore arbitrary repository paths or submit those scratch bytes as newly approved implementation content
