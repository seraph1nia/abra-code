# Spec Delta

## ADDED Requirements

### Requirement: Credential renewal retains ownership until subprocess termination

On supported POSIX hosts, cancellation or timeout of credential issuer work SHALL terminate and await its owned process group and pipe holders before renewal settles or releases its lock. Graceful termination SHALL have bounded escalation. While the controller remains alive, unconfirmed termination MUST NOT count as completed cleanup or permit a competing issuer under the same renewal ownership.

#### Scenario: An issuer ignores graceful termination

- **WHEN** renewal is canceled while an owned issuer process ignores graceful termination
- **THEN** termination escalates and renewal settles only after its owned process work has stopped and its pipes are released

#### Scenario: Another renewal competes during cancellation

- **WHEN** a second controller attempts renewal while the canceled first renewal is still cleaning up live issuer work
- **THEN** the second issuer cannot begin until the first has confirmed termination and released its renewal lock

#### Scenario: A descendant holds an issuer pipe

- **WHEN** the issuer's direct child exits but an owned same-group descendant remains alive or retains an output pipe during cancellation
- **THEN** direct-child exit alone does not count as complete cleanup and renewal retains ownership until the descendant and pipe are released

#### Scenario: Cancellation precedes credential publication

- **WHEN** cancellation occurs during issuer work before a candidate is published
- **THEN** cleanup preserves the committed private credential generation and cancellation remains distinguishable from successful renewal

#### Scenario: Termination cannot be confirmed

- **WHEN** process termination or pipe cleanup cannot be confirmed
- **THEN** the system exposes bounded safe uncertainty without claiming stopped work or admitting an overlapping issuer while live work remains

### Requirement: Private issuer command handling survives lifecycle cleanup

Private issuer commands SHALL retain supported stdin, binary output and output-limit behavior during normal execution and cleanup. Public failures MUST NOT disclose submitted credentials, command environments or private response bodies. Cleanup failures SHALL remain distinguishable from confirmed successful termination.

#### Scenario: Private command succeeds

- **WHEN** a supported issuer command consumes private stdin and produces bounded binary output
- **THEN** its caller receives the original successful output after the owned process completes

#### Scenario: Cancellation or output overflow fails a private command

- **WHEN** cancellation, timeout or excessive output stops a private issuer command
- **THEN** the command follows the same owned cleanup ordering and reports only its bounded safe failure classification
