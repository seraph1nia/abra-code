# Spec Delta

## ADDED Requirements

### Requirement: Read a generated outcome with its evidence limits

A freshly composed report SHALL lead with the evidenced outcome or current state, the capture time, the covered revision when known, and material verification gaps. It SHALL distinguish worker conclusions, controller check results and independent Review. Supporting history and excerpts SHALL be available on demand. The in-app reader and portable HTML SHALL derive these claims from the same immutable capture.

#### Scenario: An offline recipient opens a report after the work changes

- **WHEN** a recipient opens the downloaded HTML offline after work advances beyond the captured revision
- **THEN** the opening summary identifies the captured result and its evidence limits. The recipient can inspect retained supporting details locally. Later changes do not alter any claim.

#### Scenario: Both passing receipts belong to an earlier revision

- **WHEN** a new report describes B, and captured verification and independent Review both passed on A
- **THEN** both readers identify the pass as applying to A where that link is proven and identify coverage of B as unconfirmed. Agreement between receipts alone cannot establish that B passed. Missing or unrun applicable checks remain visible in the opening account.

#### Scenario: Research completes without delivering code

- **WHEN** a research report with retained conclusions and limitations is composed for handoff
- **THEN** it leads with the attributed conclusion and material limitations. The wording distinguishes research acceptance from code verification and delivery. A task description alone cannot serve as a completed outcome.

#### Scenario: A reader opens an older saved report or saves an authored dashboard

- **WHEN** a reader opens or re-exports a supported historical snapshot, retries its published request, or explicitly saves a generated workspace view
- **THEN** the original capture and authored section order govern rendering, including any saved diagrams. Previously published JSON and HTML retain their bytes. The fresh composition default does not rearrange those documents or reinterpret accepted research Markdown.

## MODIFIED Requirements

### Requirement: Capture requested diagram collections without clipping

New report revisions SHALL preserve every selected diagram within the supported collection and enclosing bounds. An explicit list SHALL replace retained research diagrams, including when empty. Omitted input SHALL select retained research diagrams when present and otherwise yield no diagrams. Unsupported collections MUST fail explicitly rather than truncate or displace diagrams.

#### Scenario: User supplies a full collection

- **WHEN** an authorized report request supplies 32 valid diagrams within all supported bounds
- **THEN** the captured report contains those exact 32 sources and titles in their supplied order
- **AND** automatic work/authority diagrams are not appended in their place

#### Scenario: User explicitly supplies no diagrams

- **WHEN** a valid report request includes an empty diagram list, including when research supplied diagrams
- **THEN** the resulting report has no captured diagrams or empty diagram section

#### Scenario: Research supplied a larger collection

- **WHEN** report generation omits an override and retained research evidence contains a supported collection larger than eight
- **THEN** the complete retained collection is captured without truncation or default insertion

#### Scenario: No explicit or retained collection is available

- **WHEN** fresh report generation omits diagrams and no research diagram collection is present
- **THEN** the captured report contains no diagrams and presents no diagram section in either the in-app reader or offline HTML
