# application-branding Specification

## Purpose

Present AbraCode as a coherent application powered by OpenCode, with Abra as its recognizable central agent and a clear boundary for fresh installations and upstream-owned interfaces.

## Requirements

### Requirement: Use AbraCode across application-owned public surfaces

Application-owned README, package metadata, launch/help messages, configuration examples, operational guides, skills, command labels, sidebar and work views SHALL consistently identify the project as AbraCode. The central conversational agent SHALL be named Abra. Documentation SHALL distinguish AbraCode from its OpenCode host and retain accurate dependency and upstream attribution. Upstream product names, package identifiers, license notices and historical records MUST NOT be rewritten as if AbraCode authored them.

#### Scenario: User follows the public quick start

- **WHEN** the user reads installation instructions, launches the app and opens the work view
- **THEN** the product is consistently named AbraCode and the user is directed to talk to Abra

### Requirement: Add branding through supported plugin contributions

The terminal integration SHALL present AbraCode identity in its owned work surface and a supported footer or composer-adjacent contribution while respecting host themes, narrow layouts, focus and input behavior. Branding SHALL use the pinned host's public plugin interfaces without patching its executable. Documentation MUST NOT promise replacement of the host's entire name/logo or brand graphical clients where no integration has been verified.

#### Scenario: Terminal is narrow or a dialog owns focus

- **WHEN** branding is rendered in a constrained terminal or while the user interacts with a native dialog
- **THEN** it remains bounded and does not hide required controls or intercept ordinary input

#### Scenario: Host retains its own identity

- **WHEN** upstream-owned interface chrome still displays OpenCode
- **THEN** AbraCode documentation accurately describes the application as powered by OpenCode

### Requirement: Start fresh without adopting or deleting OpenCrew installations

The first AbraCode release SHALL use its own documented configuration and `.abracode/` runtime layout. It SHALL NOT automatically import old OpenCrew registrations, sessions or work databases, reuse a legacy running service, or delete legacy files and resources. Operator instructions SHALL explain the fresh-install boundary and the need to stop an old service separately before operating on the same resources. Old environment/configuration names MUST NOT silently select legacy state.

#### Scenario: Legacy files remain beside the new installation

- **WHEN** an installation root contains `.opencrew/` or `projects.yaml`
- **THEN** AbraCode reads its own configured files, leaves legacy contents untouched and does not claim that old work was migrated

#### Scenario: A legacy service still owns overlapping resources

- **WHEN** detected legacy ownership conflicts with the requested AbraCode resources
- **THEN** startup reports the conflict and requires the operator to resolve it instead of attaching to or terminating the old service automatically

### Requirement: Preserve owned typography across presentation hosts

Owned workspace, generated view and portable report content SHALL use the documented type hierarchy and available font stack. Vendor styling MUST NOT silently reset owned heading size, weight or font family. Supported app portals SHALL inherit the same resolved presentation tokens as their invoking surface.

#### Scenario: Workspace mounts beneath vendor styling

- **WHEN** the default workspace renders the Abra heading and owned section headings
- **THEN** their computed size, weight and font family match the owned design rules rather than vendor resets
- **AND** the default Abra heading is 25px with weight 550

#### Scenario: Reader opens a portalled control

- **WHEN** a reader opens an inspector sheet or tooltip in light or dark mode
- **THEN** its text, background, borders and focus indication follow the active theme without acquiring a different font stack

#### Scenario: Fonts are unavailable from the network

- **WHEN** the workspace or portable report renders offline
- **THEN** the documented system font stack remains usable without a missing custom-font promise or remote font request

### Requirement: Resolve web theme before first visible presentation

The web entry SHALL apply a valid saved light/dark preference or the current system preference before visible application presentation. Theme selection SHALL remain usable when browser storage is unavailable, and system mode SHALL respond to operating-system changes. Theme preference MUST NOT change native session or workflow state.

#### Scenario: Saved dark preference is restored

- **WHEN** the page opens with a saved dark preference while the system prefers light
- **THEN** the first visible application background and native color scheme are dark without an intervening light application frame

#### Scenario: System preference changes

- **WHEN** system mode is selected and the operating-system color preference changes
- **THEN** mounted ordinary and portalled content uses the new resolved theme without reloading or losing edits

#### Scenario: Browser storage cannot be read or written

- **WHEN** theme persistence is unavailable
- **THEN** the system default and mounted theme controls still work without crashing the app or report

### Requirement: Present consistent semantic colors and active controls

Ordinary status indicators, attention accents, errors and selected navigation SHALL use shared semantic light/dark styling with visible text and keyboard focus. Active navigation MUST follow its actual selected state. A verified light diagram canvas SHALL remain an explicit readable exception with themed surrounding controls.

#### Scenario: Inspector tab is selected

- **WHEN** an inspector or nested activity tab becomes selected by pointer, keyboard or restored URL
- **THEN** the selected label and indicator receive the documented active styling while unselected tabs remain distinguishable

#### Scenario: Theme changes with attention and errors visible

- **WHEN** the reader changes theme with status indicators, an attention form and an error displayed
- **THEN** all remain readable with their semantic colors and textual meaning intact

#### Scenario: Diagram appears in a dark report

- **WHEN** a prepared diagram is viewed in dark mode
- **THEN** its light canvas retains readable labels and edges while its frame, source disclosure and controls match the surrounding theme
- **AND** theme changes do not modify the captured diagram source

### Requirement: Reuse consistent accessible controls and icons

Owned actions and preferences SHALL use consistent shared control styling and a consistent icon set across web and portable views. Icon-only actions SHALL retain accessible names and visible focus; decorative icons SHALL be hidden from assistive technology. Replacing an icon MUST NOT remove meaningful action or status text.

#### Scenario: Reader uses workspace actions

- **WHEN** refresh, close, send, stop, add, attachment or external-navigation indicators appear
- **THEN** their icons have consistent geometry and alignment rather than platform-dependent text-symbol presentation
- **AND** keyboard and assistive-technology users can identify and operate the actions

#### Scenario: Reader toggles an offline report theme

- **WHEN** the reader toggles the report's labeled theme control by pointer or keyboard
- **THEN** its appearance follows the same shared control conventions and local theme changes require no storage privileges or network

### Requirement: Resolve generated components to one shared source

The supported component-generation command SHALL resolve reusable controls and utilities to the shared presentation owner. Application configuration MUST NOT recreate an independent primitive library or refer to nonexistent utility files. Generated reusable output SHALL remain consumable by both applications through declared package exports.

#### Scenario: Contributor adds a reusable control

- **WHEN** the documented generation command runs in a disposable checkout
- **THEN** reusable component and utility imports resolve to the shared package and package checks succeed
- **AND** no duplicate reusable control tree is created under the web application

### Requirement: Keep workspace controls in one compact header

The web workspace SHALL present one compact header with the Abra identity, work finder, connection or working state, pending attention, and access to appearance and Settings. Changing between light, dark, and system appearance SHALL be possible in place while composing or reviewing.

#### Scenario: Change appearance during a review

- **WHEN** a developer changes appearance with a canvas selection, a partially answered form, and an unsent message
- **THEN** the appearance updates across the open workspace, focus can return to the menu trigger, and the selection, reading position, form values, and message remain available

#### Scenario: Use the header on a phone

- **WHEN** the workspace is opened at a width of 375 or 390 pixels and the connection is interrupted
- **THEN** the connection state has an accessible text description, the work finder and pending attention remain reachable, and the header fits without page-wide horizontal scrolling

### Requirement: Give conversation prose a readable measure

The transcript SHALL give prose a comfortable reading width and render a short user message in a bubble sized to its content. Code, tables, and diagrams SHALL be able to use the available reading pane. Shared controls in the composer, canvas, and generated views SHALL follow the active palette and expose legible labels and keyboard focus.

#### Scenario: Read a short question and a long answer

- **WHEN** a wide desktop shows a short user question followed by several paragraphs and a wide code example
- **THEN** the short question occupies only the space it needs, the paragraphs have a bounded line length, and the example can use extra width independently of the prose

#### Scenario: Review evidence beside chat or in a sheet

- **WHEN** the reader resizes the desktop canvas or opens and dismisses the narrow-screen viewer
- **THEN** prose wraps in the available space, wide evidence can be inspected locally, and the anchored message and composer remain reachable
