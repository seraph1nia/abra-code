## MODIFIED Requirements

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

## ADDED Requirements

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
