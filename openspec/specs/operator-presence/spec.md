# operator-presence Specification

## Purpose

Let a single web operator explicitly quiet workspace interruptions and return to an evidenced account of a particular absence.

## Requirements

### Requirement: Explicit absence has durable boundaries

The single-operator workspace SHALL keep at most one open absence for its operator and SHALL make its state observable across tabs and controller restarts. Choosing Away starts an interval. Choosing Return ends that same interval. Opening, closing or reconnecting a tab SHALL NOT infer either choice.

#### Scenario: An operator returns from a fresh tab

- **WHEN** an operator marks themselves Away, closes their browser, the service restarts and the operator opens a fresh tab against the same installation
- **THEN** the Away state and original start remain visible. Explicit Return records a single end and makes a briefing for that interval accessible. Reopening the workspace while present leaves the ordinary catch-up available.

#### Scenario: Two tabs race or a response is lost

- **WHEN** a request is retried after response loss, or a stale tab tries to end an older interval after a new absence begins
- **THEN** an identical retry observes the original result, a conflicting stale action exposes the current state, and the newer interval retains its own boundaries.

### Requirement: Quiet web interruptions while retaining human obligations

While Away, the web workspace SHALL suppress unsolicited opening or focusing of decisions and proactive decision banners in the operator's tabs. The Inbox, its count, and explicitly opened current forms SHALL remain accessible. Entering or leaving Away SHALL NOT change configured dispatch, diagnostic or repair budgets, pauses, native attention processing, worker activity, or approval ownership.

#### Scenario: A decision arrives during an attention turn

- **WHEN** Away takes effect while Abra is handling an incident and a current human decision becomes available
- **THEN** the authorized turn can finish, the operator's draft and focus are preserved, and the obligation appears once in Inbox. Returning offers the briefing without replaying a series of banners or creating a second native question.

#### Scenario: Manual, paused and authorized work coexist

- **WHEN** the operator changes presence with manual dispatch configured or with an explicitly paused task
- **THEN** manual work stays subject to explicit start and the paused task stays paused. Under automatic dispatch, eligible work may continue and actions requiring human approval remain gated.

#### Scenario: Shared team workspace

- **WHEN** two people use a team workspace in this release
- **THEN** the single-operator absence control is unavailable there, including through direct requests. Neither person's activity suppresses the other's decisions, and local operator intervals cannot be read through the team workspace.
