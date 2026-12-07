# report-template Specification

## Purpose

Let agents quickly author interactive reports that users can read in an existing HTML preview or open as a standalone local page, using one portable build output.

## Requirements

### Requirement: Produce a portable interactive HTML artifact

The report workflow SHALL offer explicit self-contained HTML export from a saved snapshot. The export SHALL embed the exact captured document, compatible renderer, styles, supported assets and notices. Filtering and evidence expansion SHALL work without sibling files, a development server, network, credentials or same-origin privileges. Export failure MUST preserve the canonical snapshot. Documentation SHALL identify unsupported portable assets.

#### Scenario: Native viewer loads a built report

- **WHEN** exported HTML is opened in an existing sandboxed viewer that permits scripts and withholds same-origin privileges
- **THEN** report content, filtering and evidence expansion work without sibling bundles or host privileges

#### Scenario: Reader moves the artifact

- **WHEN** a reader copies exported HTML to another directory and opens it with network access unavailable
- **THEN** captured content, styling and local interactions remain usable

#### Scenario: Live work changes before export

- **WHEN** the user exports a saved report after its source tasks have changed
- **THEN** the HTML contains the report's captured values rather than newly queried work

### Requirement: Hand off to the existing native HTML preview

New report publication SHALL expose an artifact reference in the producing Abra conversation and task report history. The app SHALL open the saved document in its shared viewer, with optional inline preview and JSON download. Existing or explicitly exported HTML SHALL retain native file-preview/browser handoff and attachment download. Handoffs MUST distinguish app rendering, exported HTML and unavailable preview capabilities.

#### Scenario: User opens a report from chat

- **WHEN** an agent returns a file link to retained/exported HTML and the user opens it in the supported OpenCode graphical client
- **THEN** the client can use its existing HTML preview beside the conversation or native HTML browser pane

#### Scenario: Chat client cannot preview HTML

- **WHEN** an HTML report is shared in a client without an HTML viewer
- **THEN** the handoff identifies the built file and ordinary browser opening without claiming inline rendering

#### Scenario: New JSON report is published

- **WHEN** an authorized new report snapshot finishes publication
- **THEN** its chat artifact card opens the exact saved revision in the app and HTML compilation is not required for successful publication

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

Snapshot viewing and portable exports SHALL require no controller or agent connection to render captured evidence. Local report interactions MUST NOT submit prompts, approve work, change issue status or replace research acceptance. Explicit app drill-down SHALL remain read-only and separate from frozen evidence. Report generation/viewing MUST NOT grant new worker authoring or shell permissions.

#### Scenario: Reader interacts with a report

- **WHEN** the reader filters findings or expands captured evidence
- **THEN** only local presentation changes and no controller/native chat mutation occurs

#### Scenario: Agent is assigned read-only research

- **WHEN** a read-only Research worker communicates findings or requests optional report presentation
- **THEN** its retained research submission and acceptance contract remain authoritative without template/source editing or build permission

### Requirement: Reuse small report primitives with accessible local interactions

Report snapshots SHALL use the same supported presentation catalog as in-app generated views. Exercised components SHALL support section navigation, filtering, evidence disclosure, code/diff excerpts, observed status/timelines and prepared diagrams. Keyboard access and a 375-pixel viewport SHALL remain usable. Portable exports MUST NOT fetch external framework/diagram runtimes or require an application backend.

#### Scenario: Author composes a report

- **WHEN** Abra composes a validated report surface with local interactions and prepared diagrams
- **THEN** the app and optional export render those components from the same captured document and catalog semantics

#### Scenario: Diagram is invalid

- **WHEN** supplied diagram data cannot be parsed or prepared safely
- **THEN** publication/export fails with a bounded source diagnostic instead of advertising a partially successful artifact

### Requirement: Generate read-only evidence snapshots safely

Report generation SHALL capture validated bounded issue/execution evidence, observation time, provenance, source references, checks, findings and limitations in a data-plus-A2UI document. Status SHALL be labeled a snapshot. Missing evidence MUST remain unavailable. Repository text/code/diffs SHALL be inert text and links validated. Generation MUST NOT mutate workflow truth or grant additional worker permissions.

#### Scenario: Report includes hostile repository text

- **WHEN** a finding or source excerpt contains markup, script delimiters or an unsafe URL
- **THEN** it renders as inert text or a refused link without executing supplied code or contacting an agent

#### Scenario: Research worker requests a visual report

- **WHEN** an authorized read-only Research worker submits retained findings
- **THEN** the authorized report owner can publish a validated presentation without granting the worker source editing rights or replacing accepted research Markdown

### Requirement: Publish concurrent reports with retained immutable identity

Each report SHALL retain issue/execution-bound request/revision identity, captured inputs and verified document digest/bytes/path. Concurrent publication/export SHALL use isolated owned destinations. Validation SHALL precede atomic publication. Retry/restart SHALL reconcile existing bytes before rebuilding. Conflicting requests or failures MUST preserve earlier artifacts; scratch cleanup MUST preserve retained reports and unrelated resources.

#### Scenario: Two workers request reports concurrently

- **WHEN** two authorized report requests publish concurrently
- **THEN** each retains its own captured document and revision without shared mutable source, cache or output collisions

#### Scenario: Publication response is lost

- **WHEN** a report document was published before a service interruption
- **THEN** recovery verifies its retained request/revision and digest and returns the same artifact without overwriting or recapturing it

#### Scenario: Later build fails

- **WHEN** a new document or optional HTML export fails validation or is interrupted
- **THEN** previous valid artifacts remain readable and a partial result is not advertised as published

#### Scenario: Request identity is reused with different inputs

- **WHEN** a retry changes the captured document or source surface revision under the same request identity
- **THEN** publication rejects the conflict without rebinding the original receipt

### Requirement: Preserve portable native preview and offline feedback export

Optional HTML exports SHALL remain one offline file including supported assets and notices, usable after relocation and in the native opaque sandbox. Local feedback controls SHALL display/export Markdown or JSON without network, storage privileges or a service. Feedback SHALL be labeled review input and MUST NOT authorize work, change controller state or silently submit a prompt.

#### Scenario: Artifact is moved and opened offline

- **WHEN** exported HTML is relocated and opened with network and same-origin privileges unavailable
- **THEN** diagrams, styling, local navigation/filtering, evidence disclosure and feedback export remain usable without sibling assets

#### Scenario: Reviewer exports feedback

- **WHEN** a reader records comments/findings and exports feedback
- **THEN** the result is local review data and no session, approval or workflow mutation occurs

### Requirement: Reuse prepared renderer assets across documents

Explicit exports SHALL consume a complete installed renderer built at release or explicit preparation time. Runtime export SHALL work with the compiler and build checkout unavailable. Each export SHALL embed its exact captured document and prepared diagrams as inert data. Renderer preparation or export failure MUST preserve canonical JSON and previous artifacts.

#### Scenario: Two documents use the same renderer

- **WHEN** two distinct saved documents are exported under the same installed renderer identity
- **THEN** they share one prepared renderer and exporting the second document performs no additional application compilation
- **AND** each HTML artifact contains only its own captured document and matching prepared diagram data

#### Scenario: Concurrent exports need an unprepared renderer

- **WHEN** concurrent exports request a renderer that has not been installed or explicitly prepared
- **THEN** both report that installation or explicit preparation is required. Neither starts a compiler, alters a saved document or advertises partial output

#### Scenario: Renderer preparation is interrupted

- **WHEN** preparation stops before a complete verified renderer is available
- **THEN** no partial export is advertised and retry preserves existing documents and publication evidence

#### Scenario: Preparation completes during an export

- **WHEN** an export pins one bundle and another successful preparation activates a new bundle before export completes
- **THEN** the in-flight export can finish with the verified assets and original identity it pinned, and subsequent exports select the newly active bundle

#### Scenario: Prepared assets are damaged

- **WHEN** required prepared bytes fail integrity validation
- **THEN** export reports the problem before using those bytes and preserves the affected evidence, saved JSON and existing valid exports

### Requirement: Export cache identity follows rendering inputs

Exporter identity SHALL bind the complete installed bundle including its format, executable assets, styles, diagram assets and notices. Only changes to those bytes or their interpretation SHALL change the identity. Exports verify the installed digest before use.

#### Scenario: Unrelated controller source changes

- **WHEN** a backend-only source file changes while all rendering inputs remain unchanged
- **THEN** the same saved document reuses the existing exporter identity and verified cached artifact

#### Scenario: Unrelated dependency resolution changes

- **WHEN** only a dependency outside the renderer's resolved inputs changes
- **THEN** exporter identity remains unchanged

#### Scenario: Renderer dependency or notices change

- **WHEN** building a changed renderer, catalog, style, format or required notice changes the installed artifact
- **THEN** a new exporter identity selects a separate destination and previous valid exports remain readable under their original receipts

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

### Requirement: Save frozen data with the A2UI document

The canonical format for new generated report artifacts SHALL be one versioned JSON document containing title, captured time, provenance, catalog compatibility, complete A2UI layout and all data required by its bindings. Reopening MUST use captured values without filling gaps from live work. Coverage, unavailable evidence and truncation SHALL be explicit.

#### Scenario: Source work is retired

- **WHEN** a saved report is opened after service restart and source worktree removal
- **THEN** its captured content and included evidence remain readable with original observation/provenance and no live substitution

#### Scenario: Snapshot lacks a transcript

- **WHEN** a report references a session but did not capture its transcript
- **THEN** the report states that limitation while a separately labeled app action can inspect currently available evidence

### Requirement: Freeze an observed view explicitly

An explicit Save snapshot action SHALL validate a retained source surface/revision and freeze its resolved data under a stable publication request. Authorized Abra SHALL also be able to compose a saved report from captured evidence. A changed source revision MUST produce a conflict rather than silently saving different content. Saving MUST NOT require a model turn or advance workflow state.

#### Scenario: User saves a live work view

- **WHEN** the user saves an observed surface revision while its work data is available
- **THEN** the owner publishes an immutable data-plus-A2UI snapshot and returns its artifact reference without submitting a prompt

#### Scenario: Surface changed before save

- **WHEN** the submitted surface revision has been replaced before the save is validated
- **THEN** the save reports a stale selection and neither saves a different layout nor overwrites an earlier report

### Requirement: Preserve catalog and document compatibility

Saved documents SHALL declare their format and catalog/renderer compatibility. Supported versions SHALL remain renderable through explicit readers. Unsupported or malformed records SHALL remain preserved and individually unavailable without hiding valid reports. Verified canonical JSON SHALL be downloadable independently of presentation; unknown content MUST NOT be executed.

#### Scenario: Newer catalog is unsupported

- **WHEN** a saved document requires an unsupported catalog or format version
- **THEN** the app shows that report as unavailable for rendering and retains a safe download of its verified bytes without changing the document

#### Scenario: One report is corrupt

- **WHEN** a report's bytes no longer match its retained digest or valid document contract
- **THEN** the affected artifact returns a concrete integrity/resource error while unrelated reports remain usable

### Requirement: Preserve legacy reports without conversion

Published legacy HTML and accepted research Markdown SHALL remain readable under their original identities and integrity checks. Upgrade MUST NOT rewrite their bytes or treat a retry as a new-format request. Unfinished legacy builds that cannot resume SHALL retain their evidence and explicit unavailable state. New-format reports SHALL use new publication identities.

#### Scenario: Existing HTML is opened after upgrade

- **WHEN** a valid retained HTML report is selected after the new document format is introduced
- **THEN** its original verified bytes open in the isolated viewer and remain downloadable without regeneration

#### Scenario: Old report request is retried

- **WHEN** a previously published legacy request is repeated after upgrade
- **THEN** it returns its original legacy artifact rather than recapturing current work or converting the stored result

#### Scenario: Old pending compiler is no longer supported

- **WHEN** a retained unfinished legacy build cannot resume with a supported compiler
- **THEN** its pending evidence is preserved with a concrete unavailable/recovery diagnostic and no replacement publication identity is invented

### Requirement: Verify immutable report files before use

Report file reads and publication SHALL validate owned destination containment, regular-file identity, byte bounds and expected content digest/size. JSON documents and derived HTML exports SHALL obey the same physical-file guarantees while retaining their distinct format and receipt rules. Invalid files MUST remain preserved and unavailable for successful use.

#### Scenario: JSON or HTML bytes no longer match their receipt

- **WHEN** a retained JSON document or derived HTML export differs from its expected digest or byte count
- **THEN** the operation reports an integrity failure without accepting, overwriting or regenerating the conflicting file

#### Scenario: Destination escapes its owned location

- **WHEN** a selected report or staging path resolves outside its permitted destination or is a symlink or non-regular file
- **THEN** the operation refuses it without following the path for publication or deleting the conflicting resource

#### Scenario: File exceeds the supported size

- **WHEN** a JSON, export or export receipt file exceeds its applicable byte bound
- **THEN** the read or publication fails within the bound without treating a partial read as verified content

### Requirement: Reconcile occupied report destinations without replacement

Immutable file publication SHALL reuse an occupied destination only when its validated bytes match the expected content identity. Conflicting destinations MUST be preserved. Interrupted publication and retries SHALL reconcile verified existing content before creating new output, preserving retained identity and the existing JSON/export recovery semantics.

#### Scenario: Same content is published concurrently

- **WHEN** concurrent or retried publications target the same owned destination with identical expected bytes
- **THEN** they reconcile the same verified file without replacing its content or allocating a different domain publication identity

#### Scenario: Different content already occupies the destination

- **WHEN** a publication finds different bytes at its intended immutable destination
- **THEN** it reports a conflict while preserving those bytes, previous receipts and unrelated files

#### Scenario: Export HTML exists before its receipt is committed

- **WHEN** an export is interrupted after HTML publication and before its matching receipt is committed
- **THEN** recovery validates the retained HTML against the original document/exporter identity and completes only the matching receipt without overwriting HTML or recapturing current work

### Requirement: Keep report file recovery subordinate to publication authority

Verified file facts MUST NOT authorize a report receipt, change execution generation or advance workflow state. Publication owners SHALL retain their locks, authorization and receipt rules. Staging cleanup SHALL remove only proven owned scratch resources and preserve evidence required by existing interrupted-publication recovery.

#### Scenario: File is valid but publication authority is stale

- **WHEN** expected file bytes exist but the publication owner's current generation or authority check fails
- **THEN** no successful domain receipt or workflow transition is created from the file's existence alone

#### Scenario: Cleanup finds changed or unrelated staging evidence

- **WHEN** an interrupted operation's staging path has been replaced or cannot be proven to hold its owned expected content
- **THEN** cleanup preserves it and unrelated resources rather than treating a matching filename as deletion authority

#### Scenario: Historical staged JSON is resumed after refactoring

- **WHEN** recovery encounters a supported pre-refactor pending document with retained staging identity
- **THEN** it preserves the original request, content and receipt semantics without converting the stored intent or erasing still-required staging evidence

### Requirement: Freeze generated binding selections independently

Saving a generated surface SHALL capture the current values required by its live bindings and preserve the original values required by its snapshot bindings. Each binding SHALL retain its own selection, mode and coverage. A task-specific sibling link MUST NOT narrow another widget. Saving MUST NOT submit a native prompt or mutate workflow state.

#### Scenario: Mixed selections are saved together

- **WHEN** an unfiltered snapshot table, a task-specific report link and an explicit live summary share a valid surface
- **THEN** the saved document retains the table's bounded captured population, the link target and the live summary's save-time values independently

#### Scenario: Live task is outside the loaded history page

- **WHEN** an explicit live binding references an authorized retained task outside the workspace's current history page
- **THEN** saving captures that task's resolved current summary without silently omitting it or substituting its old snapshot values

#### Scenario: Live and snapshot versions differ

- **WHEN** a surface's snapshot task has changed in current work before the user saves a document containing both modes
- **THEN** the saved snapshot widget retains the publication-time value and the saved live widget retains the separately observed save-time value

### Requirement: Refuse incomplete explicit captures and disclose bounded populations

A new saved document SHALL capture every required explicit task within its supported bounds or fail without publication. Unfiltered populations exceeding a bound SHALL retain explicit coverage limitations. Missing or failed observations MUST NOT become authoritative empty rows or zero counts. Capture failure MUST preserve existing documents and publication identities.

#### Scenario: Required live task becomes unavailable during save

- **WHEN** a new save cannot resolve a task explicitly required by a live binding
- **THEN** it fails with a bounded source diagnostic and creates no apparently complete replacement document or changed prior artifact

#### Scenario: Unfiltered capture is larger than its budget

- **WHEN** a new save observes an unfiltered population larger than its captured row budget
- **THEN** the document records its known coverage and truncation and labels subset counts as partial

#### Scenario: Publication succeeded before its response was lost

- **WHEN** a previously published save request is retried after its live tasks have changed or become unavailable
- **THEN** reconciliation returns the original verified document without recapturing data, changing its coverage or allocating another revision

### Requirement: Preserve binding evidence across document compatibility paths

Reopening or exporting a saved document SHALL use only its captured binding values and coverage. Supported older records without coverage SHALL retain their original bytes, hashes and identities with unknown coverage explicitly labeled. Missing historical rows MUST NOT be reconstructed from current work. Unknown formats SHALL remain preserved and individually unavailable.

#### Scenario: Saved report is reopened after native restart and retirement

- **WHEN** the native service restarts, source work is retired and the saved report is reopened
- **THEN** its mixed live/snapshot bindings retain their saved values and limitations without live summary reads

#### Scenario: Document is exported and moved offline

- **WHEN** a saved document is exported to HTML, relocated and opened without network access
- **THEN** its rows, counts and coverage labels match the saved document and no application or native connection is required

#### Scenario: Historical document predates coverage metadata

- **WHEN** a supported old document lacks explicit binding coverage or lacks rows now known to exist
- **THEN** viewing states unknown historical coverage without rewriting the document or inserting current task values

### Requirement: Save inline diagrams with their exact layout revision

Saving a generated surface SHALL capture every inline Mermaid component's exact source, title, description and layout position alongside its frozen bindings and captured diagram evidence. Source diagrams SHALL NOT become live references or compilation code in the canonical document. Invalid combined collections MUST be refused before a new successful publication.

#### Scenario: Dashboard is saved with diagrams between work widgets

- **WHEN** a user saves an exact valid dashboard revision containing standalone diagrams and mixed live/snapshot work widgets
- **THEN** the saved document preserves that diagram placement/source and each widget's separately captured values and coverage
- **AND** source retirement or later layout updates do not substitute different diagrams or data

#### Scenario: Inline and captured diagrams exceed the combined budget

- **WHEN** a selected layout and its displayed report evidence together exceed the supported diagram instance or aggregate source limit
- **THEN** saving fails with the combined limit identified without publishing a clipped document

#### Scenario: Same save request is retried after source changes

- **WHEN** a published save is retried after its source diagram or current work changes
- **THEN** it returns its original verified document without recapturing source or replacing its hash

### Requirement: Prepare all report diagram sources for portable export

Offline export SHALL prepare diagrams from both standalone catalog components and captured report evidence using the same validation rules as app viewing. The exported file SHALL embed only matching trusted prepared assets and inert captured data, with required notices. An unrenderable diagram MUST fail the export while preserving canonical JSON and earlier HTML artifacts.

#### Scenario: Report combines standalone and evidence diagrams

- **WHEN** a compatible saved document containing both diagram forms is exported
- **THEN** every displayed diagram has a corresponding prepared rendering at its captured layout position
- **AND** repeated identical sources display without SVG identifier collisions

#### Scenario: Diagram preparation fails during export

- **WHEN** any source fails parsing, rendering, safety checks or a preparation budget
- **THEN** export identifies the affected diagram and does not advertise partial HTML as successful
- **AND** the verified canonical document and previous exports remain available

#### Scenario: Export moves to an offline opaque viewer

- **WHEN** the generated HTML is relocated and opened offline without same-origin privileges
- **THEN** all prepared diagrams, source disclosure, scrolling and expanded zoom/reset interactions work without external requests, sibling assets or a diagram compiler runtime

### Requirement: Keep diagram preparation subordinate to report identity

Prepared report diagrams SHALL bind exact captured source to compiler/security/theme compatibility. Renderer identity SHALL cover the new preparation and presentation behavior. Reading, viewing or verifying diagrams MUST NOT alter canonical document bytes, research acceptance, publication ownership or lifecycle authority. Existing supported artifacts SHALL retain their original receipts and recovery behavior.

#### Scenario: Compiler or SVG safety policy changes

- **WHEN** a saved report is exported after a relevant rendering input changes
- **THEN** a distinct compatible exporter identity is used without overwriting the prior export or modifying the canonical document

#### Scenario: App prepares diagrams after service restart

- **WHEN** a supported saved report is opened after its derived diagram cache is lost
- **THEN** preparation uses its exact verified sources without live work substitution or another model turn

#### Scenario: Historical report predates the new collection contract

- **WHEN** a supported historical JSON, legacy HTML or accepted research Markdown report is opened after upgrade
- **THEN** its original bytes, digest and captured interpretation remain authoritative without automatic conversion

### Requirement: Render shared catalog layouts independently of the host shell

Every supported work widget SHALL retain readable layout and semantic styling in live views, frozen app previews and portable exports without relying on web-shell CSS. Disabling app navigation SHALL preserve card content geometry. Host differences MUST NOT compress titles into decorative columns, remove metadata styling or make later controls unreachable.

#### Scenario: Kanban is exported without app navigation

- **WHEN** a saved Kanban containing a task titled "Frozen task title" is exported and opened offline
- **THEN** the title uses the card's available text width rather than a 7px decorative column
- **AND** ordinary title text remains readable without character-by-character wrapping

#### Scenario: Every widget is viewed in each supported host

- **WHEN** a fixture containing every supported work widget is opened as live app content, frozen app content and relocated portable HTML
- **THEN** cards, tables, metrics, decisions, dependencies, timelines, resource labels and diagram presentations retain their defined readable structure
- **AND** live links remain labeled as current navigation while portable navigation remains unavailable without changing captured evidence

#### Scenario: Layout is narrow or contains long text

- **WHEN** the same fixture includes long titles, identifiers and excerpts at 375px, 390px and desktop widths in light and dark themes
- **THEN** surrounding content stays within the viewport, wide tables/boards/code scroll within their containers and later controls remain reachable

#### Scenario: Reader prefers reduced motion

- **WHEN** a reader with reduced-motion preference opens a portable report and operates its shared controls
- **THEN** shared presentation honors that preference without depending on a web-shell stylesheet

### Requirement: Size isolated HTML previews to their reading surface

Legacy retained HTML and explicitly exported HTML previews SHALL have a defined usable reading area within chat attachments, the inspector and expanded viewing. Their width SHALL fit the available container and their height SHALL permit reading and local scrolling. Preview sizing MUST preserve script sandboxing and withheld same-origin privileges.

#### Scenario: Legacy HTML is opened from an attachment or inspector

- **WHEN** a reader opens a supported retained HTML report preview
- **THEN** the frame fills the available reading width with an explicit usable height rather than an unstyled 300px by 150px frame
- **AND** the outer page has no horizontal overflow at 375px or 390px

#### Scenario: Export preview is opened and expanded

- **WHEN** a reader opens an explicit offline export preview or expands a retained report
- **THEN** the reading area follows the selected surface size, its content can be scrolled and closing returns focus appropriately
- **AND** the preview retains its isolation without using parent-document access to measure or resize report content

### Requirement: Review saved reports through a live adjunct

The app SHALL present published interactive reviews beside their exact saved report. Review definitions, drafts, responses and previews SHALL remain independent of canonical report bytes. Offline HTML exports SHALL retain their existing local interactions without the live review controls or new network requirements.

#### Scenario: Submit feedback on a saved report

- **WHEN** the reader submits an in-app review of a saved report
- **THEN** Abra receives the exact report reference and choices while its canonical JSON and offline export remain unchanged

### Requirement: Preserve bounded diagram admission and deadlines

Diagram preparation SHALL admit at most two active batches and eight queued batches, returning an immediate classified busy result on overflow. Each accepted batch SHALL share one 60-second default budget across queue and render time. Expired or canceled queued work SHALL release its waiting capacity promptly and SHALL not later start rendering.

#### Scenario: Diagram admission is full

- **WHEN** two batches are active and eight more are queued
- **THEN** another batch receives a busy result without waiting for admission or allocating another renderer

#### Scenario: Queued work expires

- **WHEN** an accepted batch consumes its deadline while waiting
- **THEN** it returns its timeout result, releases its queued capacity and cannot launch a renderer when a slot becomes available

#### Scenario: Caller is canceled before admission

- **WHEN** a caller is canceled while prerequisites are being acquired
- **THEN** its eventual acquisition result cannot admit a new batch or launch a renderer for that canceled call

### Requirement: Shared compilation survives independent waiter cancellation

Concurrent eligible requests for the same compiler and source SHALL share in-flight compilation. Canceling one waiter SHALL detach that waiter while another remains eligible. When no eligible waiter remains, owned compilation resources SHALL be released. Cache reuse SHALL preserve the existing compiler/source identity and byte and entry limits.

#### Scenario: One of two compilation waiters leaves

- **WHEN** two callers share compilation and one cancels
- **THEN** the other can receive its verified diagram and cancellation does not trigger a duplicate compilation

#### Scenario: All compilation waiters leave

- **WHEN** the final eligible waiter cancels or expires
- **THEN** abandoned work cannot publish a later success into its canceled batch and owned rendering resources are cleaned up

### Requirement: Renderer cleanup cannot leak scheduling capacity

Every accepted diagram batch SHALL release its scheduling capacity on success, failure, timeout and cancellation, including when renderer cleanup fails. Renderer initialization failures SHALL remain retryable after prerequisite repair. Portable report generation SHALL retain current resource blocking, exact data embedding and offline artifact validation.

#### Scenario: Renderer close fails

- **WHEN** a batch's renderer cleanup fails
- **THEN** later eligible batches can still use the released scheduling slot and the failure cannot be advertised as a verified diagram

#### Scenario: Repaired compiler is acquired again

- **WHEN** an initial renderer acquisition fails and its prerequisite is repaired
- **THEN** the same service instance can make a later successful acquisition without retaining the rejected attempt indefinitely

#### Scenario: Portable host uses the new scheduler

- **WHEN** a saved document is exported with the retained implementation
- **THEN** its isolated portable host enforces the same diagram bounds and renders offline without live application dependencies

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

### Requirement: Sanitize and verify embedded SVG diagrams in offline reports

Prepared SVG diagrams SHALL pass a strict tag and attribute allowlist sanitizer both during build-time diagram preparation and before client rendering, with styles isolated from the host document. Offline HTML report exports SHALL embed an integrity digest for the prepared diagram block and validate it alongside the canonical report document.

#### Scenario: Tampered or hostile SVG reaches the report viewer

- **WHEN** an embedded diagram payload contains script elements, event-handler attributes, foreign objects or unscoped global CSS
- **THEN** validation rejects tampered offline payloads and client sanitization strips disallowed markup before rendering

#### Scenario: Valid offline report with diagrams is exported

- **WHEN** a report containing Mermaid diagrams is exported to standalone HTML
- **THEN** both the document block and the prepared diagrams block carry verified integrity digests and render with isolated SVG styles

### Requirement: Bound diagram batch cancellation, timeouts and syntax diagnostics

Diagram batch preparation SHALL remove canceled queued callers before launching a renderer, prevent one caller's timeout from terminating a browser shared by another active caller, and emit only schema-valid one-based line numbers on syntax errors.

#### Scenario: Queued diagram caller cancels before a slot opens

- **WHEN** a waiting diagram preparation request is aborted while queued
- **THEN** it is removed from the queue and does not launch a renderer when a slot becomes available

#### Scenario: Syntax error reports line zero

- **WHEN** the diagram compiler reports a syntax failure at line 0
- **THEN** the batch omits the invalid zero line number and returns a valid typed syntax result rather than failing schema decoding

### Requirement: Export current v1 documents safely without legacy HTML fallbacks

Renderer reuse SHALL preserve the exact canonical version-1 document, UTF-8-safe text truncation, byte bounds, required notices and isolated offline interaction without legacy HTML or historical v1–v4 snapshot fallbacks. Offline document and diagram payloads MUST be injected at the closing document body boundary outside bundled scripts rather than matching inside inline JavaScript, and publication SHALL remain exclusive, atomic and digest-verified.

#### Scenario: Reused shell is opened offline

- **WHEN** a newly exported file is relocated and opened offline in an opaque sandbox
- **THEN** supported diagrams, filtering, disclosures, themes and feedback controls work without sibling files, network, same-origin storage or live application imports

#### Scenario: Bundled renderer script contains a body-closing substring

- **WHEN** the compiled renderer shell contains a literal `</body>` substring inside its inline JavaScript bundle
- **THEN** report export still injects the document and diagram payload blocks at the real closing HTML body tag without corrupting the script

#### Scenario: Document contains script delimiters

- **WHEN** captured text contains script-closing delimiters, markup or other executable-looking content
- **THEN** the exact captured data round-trips and renders inertly without escaping the embedded data boundary

#### Scenario: Export receipt write is interrupted

- **WHEN** verified HTML is published before its receipt is retained
- **THEN** same-identity recovery verifies existing bytes and repairs only missing publication metadata without recapturing live evidence or overwriting the artifact

#### Scenario: Input or output exceeds a bound

- **WHEN** a document exceeds 1 MiB or an HTML export exceeds 8 MiB
- **THEN** the affected operation fails with a bounded diagnostic while earlier valid documents and artifacts remain usable
