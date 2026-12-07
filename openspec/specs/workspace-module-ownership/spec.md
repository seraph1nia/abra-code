# workspace-module-ownership Specification

## Purpose

Define which workspace interfaces callers can depend on for AX execution, portable rendering, captured messages and agent authoring.

## Requirements

### Requirement: Share AX operations across execution and qualification

Runtime execution and operator qualification SHALL consume the same supported AX operations and identity checks. An AX package consumer MUST be able to load its interface independently of controller storage, workflow policy, operator administration and app assets. Client acquisition SHALL own descriptor validation, transport errors and resource release.

#### Scenario: An independent consumer imports the AX package

- **WHEN** a caller imports the public package entry before supplying an installation
- **THEN** import performs no descriptor IO, credential discovery, network call or process launch
- **AND** explicit acquisition reports invalid release evidence through a typed failure before connecting

### Requirement: Consume report rendering through a reusable interface

Report preparation and export SHALL share one interpretation of the renderer inputs, verified bundle and portable document format. The runtime consumer SHALL be independent of browser app source filenames and Vite configuration. Existing artifact integrity checks and supported retained artifacts SHALL survive package relocation.

#### Scenario: The report app moves its browser entry

- **WHEN** the app updates its build declaration and produces a new verified renderer
- **THEN** runtime can prepare and export a portable report without changes to its source, and tampered bundles are rejected

### Requirement: Preserve authoring and captured-message compatibility

The gateway, browser and memory reader SHALL agree on the captured-text representation. Agent authors SHALL retain the existing registration and preparation behavior through explicit package exports. App-only callers SHALL be able to exercise form, URL and observation behavior within the web workspace.

#### Scenario: Current clients read retained submissions

- **WHEN** readers receive plain text or a previously retained selection, thought or combined message
- **THEN** each consumer preserves its supported user text, structured evidence and existing handling of malformed suffixes

#### Scenario: A caller registers an agent or replays a captured profile

- **WHEN** an existing author registers a custom tool or replays a captured profile through supported imports
- **THEN** validation, authority checks, output decoding and replay retain their current behavior

#### Scenario: Browser-owned behavior is tested in the app

- **WHEN** a form, bookmark or observation cancellation case runs through its browser entry
- **THEN** it can run without controller setup, while cross-workspace ownership and integration checks remain independently exercised
