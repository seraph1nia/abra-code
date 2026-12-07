# Spec Delta

## MODIFIED Requirements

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
