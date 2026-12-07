# Browser CLI delta

## MODIFIED Requirements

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
