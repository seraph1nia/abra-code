## MODIFIED Requirements

### Requirement: PR content describes intent and evidence

Created PRs SHALL identify the issue title, requested outcome, relevant planning/report references and actual verification and Review results for the candidate. A reviewer SHALL be able to read the outcome, check status and Review finding above the command details. The controller SHALL render supplied text literally. Retrying delivery SHALL rediscover the same owned PR and preserve human-authored text outside its summary.

#### Scenario: Draft or ready publication

- **WHEN** a candidate is published
- **THEN** the summary distinguishes completed verification and independent Review from pending delivery steps and discloses missing evidence.

#### Scenario: Review designates a screenshot

- **WHEN** independent Review selects one retained PNG for this candidate and the target repository
- **THEN** the controller verifies its receipt and bytes before attaching it to the owned open PR. Its caption distinguishes worker-reported revision provenance. A replacement head cannot inherit the prior selection.

#### Scenario: The attachment reply is lost

- **WHEN** the upload fails or the caller loses its result
- **THEN** the publisher observes the exact PR before retrying and reuses an existing image for that selection. Temporary references cannot rewrite human text. A missing image leaves the text summary usable with a visible diagnostic.

#### Scenario: PR content is generated

- **WHEN** delivery creates a PR for a verified change
- **THEN** its title and body describe the requested change and recorded evidence rather than only the issue identifier

#### Scenario: User edits the description

- **WHEN** a subsequent delivery round updates the controller-owned evidence section
- **THEN** manually authored content outside that section remains unchanged
