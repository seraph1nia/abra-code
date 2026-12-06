# report-template Specification

## Purpose

Let agents quickly author interactive reports that users can read in an existing HTML preview or open as a standalone local page, using one portable build output.

## Requirements

### Requirement: Provide a directly editable report template

The project SHALL provide a report template with a documented primary authoring file, a complete example, and commands for development, type checking and building. An author MUST be able to change report content and add ordinary local interactions without configuring a new application, installing a UI component library or defining a separate report protocol.

#### Scenario: Author customizes the example

- **WHEN** an author edits the documented report file and runs the report check and build commands after the repository's normal dependency installation
- **THEN** those commands validate and build the customized report without requiring per-report scaffolding or installation

#### Scenario: Reader uses the example on a narrow screen

- **WHEN** a reader views the example at a 375-pixel-wide viewport
- **THEN** headings, findings, evidence and controls remain readable and reachable without page-wide horizontal overflow

### Requirement: Produce a portable interactive HTML artifact

The report build SHALL produce one HTML artifact containing the application code, styles and supported local assets needed by the report. The shipped example SHALL render and retain its local filtering and evidence-expansion interactions without sibling files, a running development server, network access, host credentials or same-origin storage privileges. The authoring documentation MUST identify asset patterns outside this supported portable format.

#### Scenario: Native viewer loads a built report

- **WHEN** the built HTML is opened in an existing sandboxed viewer that permits scripts and withholds same-origin privileges
- **THEN** the report content, filtering and evidence expansion work without loading sibling application bundles or obtaining privileges from the host

#### Scenario: Reader moves the artifact

- **WHEN** a reader copies the built HTML to another directory and opens it directly in a browser with network access unavailable
- **THEN** the report content, styling and local interactions remain usable

### Requirement: Hand off to the existing native HTML preview

The report workflow SHALL document a chat handoff containing a file link to the completed HTML artifact that the pinned OpenCode client can resolve and open in its existing HTML preview. The workflow MUST distinguish this preview from HTML embedded directly inside a message and MUST NOT require a custom chat renderer or messaging bridge.

#### Scenario: User opens a report from chat

- **WHEN** the agent returns the documented file link for an existing built report and the user opens it in the pinned OpenCode graphical client
- **THEN** the client opens its existing HTML preview beside the conversation or its native desktop HTML browser pane

#### Scenario: Chat client cannot preview HTML

- **WHEN** the report is shared in a client without an HTML viewer
- **THEN** the handoff still identifies the built file and documents opening it in a browser without claiming that inline rendering is available

### Requirement: Offer an explicit local page preview

The project SHALL provide an explicit command to serve the completed report locally and expose its actual browser URL. The default listener MUST be loopback-only. A handoff MUST present the HTTP URL as available only while the preview process is running and MUST identify that it is local to the machine serving it. Starting a build or opening the HTML artifact MUST NOT implicitly start a detached server or publish the report externally.

#### Scenario: User requests a browser page link

- **WHEN** the local preview command is running successfully
- **THEN** its output identifies the listening URL and the agent can return that URL alongside the native file-preview link

#### Scenario: Preview port is occupied

- **WHEN** the configured preview port is unavailable
- **THEN** the command fails clearly rather than advertising a different process's page at that URL

#### Scenario: Preview process is stopped

- **WHEN** the local preview process ends
- **THEN** the built HTML remains available for native preview and direct browser opening independently of the stopped HTTP URL

### Requirement: Keep report presentation independent of orchestration authority

The template and its local preview SHALL run without connecting to OpenCrew's controller or an agent session. Report interactions MUST NOT submit agent prompts, approve work, change issue status or replace the retained research-report contract. Documentation MUST make clear that the template grants no additional authoring or shell permissions to managed research or Supervisor sessions.

#### Scenario: Reader interacts with a report

- **WHEN** the reader filters findings or expands evidence
- **THEN** only the page's local presentation changes and no controller or native chat mutation occurs

#### Scenario: Agent is assigned read-only research

- **WHEN** a read-only research worker needs to communicate findings
- **THEN** its existing retained-report submission path and permissions remain authoritative and the template does not authorize editing files or running a build

### Requirement: Reuse small report primitives with accessible local interactions

The report toolkit SHALL retain ordinary manual TSX authoring and provide only reusable primitives exercised by shipped example reports. Examples SHALL include section navigation, local text filtering, collapsible evidence, readable code/diff excerpts, status/timeline views and multiple build-time Mermaid diagrams. Keyboard operation and a 375-pixel viewport SHALL remain usable. Reports MUST NOT load a diagram runtime, CDN, component framework or backend to support basic viewing.

#### Scenario: Author composes a report

- **WHEN** an author customizes the manual example and adds local interactions or multiple diagrams
- **THEN** type checking, diagram validation and the single-file build continue to work using the documented template

#### Scenario: Diagram is invalid

- **WHEN** an authored diagram cannot be parsed or rendered
- **THEN** validation/build fails with the offending source identified instead of publishing a partial successful report

### Requirement: Generate read-only evidence snapshots safely

An optional report-generation path SHALL accept validated, bounded evidence snapshots identifying issue/execution, observed time, provenance, source references, available checks, findings and limitations. Status SHALL be explicitly labelled a snapshot. Missing evidence MUST remain unavailable rather than fabricated. Repository strings, code, diffs, URLs and report data SHALL render as inert text or validated links, never as repository-supplied executable HTML/JavaScript. Snapshot generation SHALL neither mutate workflow truth nor grant additional worker shell/write permissions.

#### Scenario: Report includes hostile repository text

- **WHEN** a finding or source excerpt contains markup, script delimiters or an unsafe URL
- **THEN** it renders as inert text or a refused link without executing code or contacting an agent

#### Scenario: Research worker requests a visual report

- **WHEN** an authorized read-only Research worker submits retained findings
- **THEN** an authorized controller build route can render validated data without granting that worker central-template or source editing rights

### Requirement: Publish concurrent reports with retained immutable identity

Each generated report SHALL have an execution/issue-bound stable request and revision identity, captured inputs and a retained validated artifact digest/path. Independent builds SHALL use isolated source/output locations without modifying the shared installation template. Finished outputs SHALL be validated before atomic publication to an exclusively owned revision destination. Retry/restart SHALL reconcile an already published digest before rebuilding or replacing anything. Invalid/interrupted builds or identity conflicts MUST preserve earlier artifacts. Cleanup SHALL remove only the build's own scratch resources and MUST NOT erase retained reports or unrelated files.

#### Scenario: Two workers request reports concurrently

- **WHEN** two authorized report builds run at the same time
- **THEN** each produces its own portable artifact without sharing mutable authoring files, build caches or output paths

#### Scenario: Publication response is lost

- **WHEN** a report was published before the service crashed
- **THEN** recovery verifies the retained request/revision and artifact digest and returns the same artifact without overwriting it

#### Scenario: Later build fails

- **WHEN** a new report revision is invalid or interrupted
- **THEN** the previous validated revision remains readable and no partial new artifact is advertised

### Requirement: Preserve portable native preview and offline feedback export

Generated reports SHALL remain one offline HTML file with assets and applicable license notices included, usable after relocation in an ordinary browser and the existing native sandboxed HTML preview. Optional local feedback controls SHALL export or display structured Markdown/JSON without requiring network, storage privileges or a service. Feedback MUST be labelled review input and MUST NOT approve work, change controller state or silently submit a prompt.

#### Scenario: Artifact is moved and opened offline

- **WHEN** the HTML is moved to another directory and opened with network access and same-origin privileges unavailable
- **THEN** diagrams, styling, navigation, filtering, evidence disclosures and local feedback export remain usable without sibling assets

#### Scenario: Reviewer exports feedback

- **WHEN** the reader records section comments or findings and exports the feedback
- **THEN** the result is local review data and no session, approval or workflow mutation occurs

### Requirement: Reuse prepared renderer assets across documents

Explicit exports using the same compatible renderer identity SHALL reuse prepared application code and styles without compiling a new application for each document. Each export SHALL embed its exact captured document and prepared diagrams as inert data. Renderer preparation or export failure MUST preserve canonical JSON and previous artifacts.

#### Scenario: Two documents use the same renderer

- **WHEN** two distinct saved documents are exported under the same installed renderer identity
- **THEN** they share one prepared renderer and exporting the second document performs no additional application compilation
- **AND** each HTML artifact contains only its own captured document and matching prepared diagram data

#### Scenario: Concurrent exports need an unprepared renderer

- **WHEN** concurrent exports first require the same renderer identity
- **THEN** renderer preparation is coordinated or safely reused without partial shared assets or cross-document data leakage

#### Scenario: Renderer preparation is interrupted

- **WHEN** preparation stops before a complete verified renderer is available
- **THEN** no partial export is advertised and retry preserves existing documents and publication evidence

### Requirement: Export cache identity follows rendering inputs

Exporter identity SHALL cover compatible renderer behavior, catalog, styles, resolved rendering dependencies, prepared-asset format and required notices. Unrelated backend source or dependency changes MUST NOT invalidate it. A relevant rendering change SHALL produce a distinct identity without modifying existing receipts or destinations.

#### Scenario: Unrelated controller source changes

- **WHEN** a backend-only source file changes while all rendering inputs remain unchanged
- **THEN** the same saved document reuses the existing exporter identity and verified cached artifact

#### Scenario: Unrelated dependency resolution changes

- **WHEN** only a dependency outside the renderer's resolved inputs changes
- **THEN** exporter identity remains unchanged

#### Scenario: Renderer dependency or notices change

- **WHEN** a resolved rendering dependency, catalog behavior, style, asset format or required notice changes
- **THEN** a new exporter identity selects a separate destination and previous valid exports remain readable under their original receipts

### Requirement: Reused exports preserve portability and publication integrity

Renderer reuse SHALL preserve the exact canonical document, supported version checks, byte bounds, required notices and isolated offline interaction. Publication SHALL remain exclusive, atomic and verifiable by retained identity, bytes and digest. Existing JSON, HTML and interrupted supported publication evidence MUST retain their compatible read and recovery semantics.

#### Scenario: Reused shell is opened offline

- **WHEN** a newly exported file is relocated and opened offline in an opaque sandbox
- **THEN** supported diagrams, filtering, disclosures, themes and feedback controls work without sibling files, network, same-origin storage or live application imports

#### Scenario: Document contains script delimiters

- **WHEN** captured text contains script-closing delimiters, markup or other executable-looking content
- **THEN** the exact captured data round-trips and renders inertly without escaping the embedded data boundary

#### Scenario: Export receipt write is interrupted

- **WHEN** verified HTML is published before its receipt is retained
- **THEN** same-identity recovery verifies existing bytes and repairs only missing publication metadata without recapturing live evidence or overwriting the artifact

#### Scenario: Old export is reopened after upgrade

- **WHEN** an operator opens a supported export created by the prior exporter
- **THEN** its original receipt, digest and destination remain authoritative and the new renderer does not rewrite it

#### Scenario: Input or output exceeds a bound

- **WHEN** a document exceeds 1 MiB or an HTML export exceeds 8 MiB
- **THEN** the affected operation fails with a bounded diagnostic while earlier valid documents and artifacts remain usable

### Requirement: Capture requested diagram collections without clipping

New report revisions SHALL preserve every selected diagram within the supported collection and enclosing bounds. An explicit list SHALL replace automatic fallback diagrams, including when empty. Omitted input SHALL select retained research diagrams when present and otherwise the documented defaults. Unsupported collections MUST fail explicitly rather than truncate or displace diagrams.

#### Scenario: User supplies a full collection

- **WHEN** an authorized report request supplies 32 valid diagrams within all supported bounds
- **THEN** the captured report contains those exact 32 sources and titles in their supplied order
- **AND** automatic work/authority diagrams are not appended in their place

#### Scenario: User explicitly supplies no diagrams

- **WHEN** a valid report request includes an empty diagram list
- **THEN** the resulting report has no captured fallback diagrams

#### Scenario: Research supplied a larger collection

- **WHEN** report generation omits an override and retained research evidence contains a supported collection larger than eight
- **THEN** the complete retained collection is captured without truncation or default insertion

#### Scenario: No explicit or retained collection is available

- **WHEN** report generation omits diagrams and no research diagram collection is present
- **THEN** the documented default explanatory diagrams remain available and are labeled as presentation context
