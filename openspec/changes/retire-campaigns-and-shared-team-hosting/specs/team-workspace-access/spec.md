# Spec Delta

## REMOVED Requirements

### Requirement: Opt in to a local two-team installation

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Authenticate an individual through the configured issuer

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Accept only the intended browser return from Dex

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Isolate team data and actions at the service boundary

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Authorize preview traffic throughout the session

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Bound session lifetime and revoke browser access

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Enforce ownership of the running controller’s data

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Provide a usable team-private Basic Memory directory

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Give each team session store one web listener

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Preserve guest application cookies on authorized previews

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

### Requirement: Preserve authorized destinations when opening a fresh tab

**Reason**: Shared multi-team hosting and its cell pilot are retired.

**Migration**: Use one private local installation per trusted team.

## ADDED Requirements

### Requirement: Open only the selected private installation

Local web startup SHALL select one installation and preserve its access and preview restrictions. Obsolete team startup selectors SHALL refuse before bootstrap or serving data.

#### Scenario: Old configuration is supplied or implied

- **WHEN** the shared manifest option is supplied or the selected home still bears the shared-host marker with that option unset
- **THEN** the invocation fails before binding a listener or bootstrapping a local controller.

#### Scenario: Another installation is referenced

- **WHEN** a browser presents a foreign origin, cookie, retired callback or preview identity
- **THEN** it cannot select the other controller or retrieve its data through this installation.
