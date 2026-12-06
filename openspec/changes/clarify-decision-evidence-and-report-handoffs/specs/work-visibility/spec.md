# Spec Delta

## ADDED Requirements

### Requirement: Attribute decision evidence to the revision under approval

For plan and merge approvals, the shared decision reader SHALL identify the bound target, its recorded predecessor when available, the consequence of answering, and the applicability of the evidence it cites. A comparison SHALL identify both revisions and distinguish a recorded description from an independently verified result. An unknown comparison or evidence match MUST be explicit.

#### Scenario: A plan changes after feedback

- **WHEN** a revised plan replaces an immediate rollout with a canary and its brief records both the change and its significance
- **THEN** the reader identifies the two plan fingerprints, shows the recorded change and significance, and gives access to the current plan beside the bound answer. Any independent proposal review is labeled with the revision and status it covers.

#### Scenario: A replacement merge candidate has an earlier pass

- **WHEN** the current merge decision targets B, the recorded predecessor is A, and the only verification and Review receipts cover A
- **THEN** the reader identifies B as the target and A as its predecessor, makes the A-to-B change evidence accessible when retained, labels both receipts as earlier, and states that coverage for B is unconfirmed. A later receipt for B updates only the evidence it proves.

#### Scenario: Comparison evidence is missing or incomplete

- **WHEN** the operator sees an initial approval, a revised target whose predecessor is unavailable, or a known pair whose change details cannot be read
- **THEN** the reader distinguishes a first target from an unavailable predecessor when the record supports that distinction. For a known pair it identifies both revisions and explains the missing detail. No case presents an inferred change or an unproved match as fact.

#### Scenario: Two plan revisions have identical captured excerpts

- **WHEN** plan fingerprints differ and the retained excerpts and change description establish no specific difference
- **THEN** the reader reports the identity change and the limit of the available comparison. It does not claim the proposals are equivalent.

#### Scenario: The target changes while the evidence is open

- **WHEN** B replaces A while the operator is reading A, including after reconnect
- **THEN** a view of A remains identifiable as historical or offers the current decision. A's comparison and receipts cannot be presented as current evidence for B. Inspection leaves the pending decision and the operator's draft intact, and only the current native form can submit an answer for B.
