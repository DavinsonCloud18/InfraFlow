# InfraFlow — Phase 9: Environment Isolation & Infrastructure Hosting Hierarchy

**Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow  
**Phase Type:** Architecture Enhancement & Feature Extension  
**Prerequisites:** Phases 0–8

---

# 1. Objective

Phase 9 introduces two major capabilities to InfraFlow:

1. **Environment Isolation** — Every topology represents exactly one environment. Only infrastructure resources belonging to that environment can be viewed, selected, connected, and managed within that topology.
2. **Infrastructure Hosting Hierarchy** — InfraFlow can represent physical and virtual infrastructure relationships, including multiple logical components running on the same Physical Machine or Virtual Machine.

The objective is to make infrastructure diagrams more accurate, prevent accidental mixing of environments, and provide visibility into shared underlying infrastructure.

This phase must extend the existing InfraFlow architecture without rebuilding the topology engine or replacing existing infrastructure entities.

# 2. Core Design Principles

The implementation must follow these principles:

1. One Topology, One Environment.
2. Environment assignment determines component availability within a topology.
3. A component may be assigned to multiple environments when the real infrastructure uses the same resource across environments.
4. Separate logical instances must remain separate Infrastructure Components.
5. Physical and virtual hosting relationships must be explicitly documented.
6. Hosting hierarchy must not bypass environment isolation.
7. Frontend filtering must always be backed by backend validation.
8. Existing topology layouts, infrastructure records, connections, and historical network tests must be preserved.
9. Environment changes must never silently invalidate existing relationships.
10. No automatic infrastructure discovery or network testing is triggered by these features.

# 3. Environment Isolation

## 3.1 Topology Environment

Every topology must have exactly one environment.

Supported environments follow the existing Phase 2 and Phase 3 definitions:

- Production
- Staging
- UAT
- Development
- Testing
- DR
- Other
- Unspecified

The selected environment becomes a permanent context for the topology.

### Create Topology

When creating a topology:

- Topology name is required.
- Environment selection is mandatory.
- The selected environment must be stored in the topology record.
- The environment must be visible in topology details and the Topology Designer interface.
- A topology cannot be created without an environment.

### Existing Topologies

Existing topologies must be handled through a migration strategy.

The migration must:

1. Preserve existing diagrams and their contents.
2. Identify diagrams that can be associated with an environment based on existing component and zone relationships.
3. Avoid automatically assigning an environment when existing records are ambiguous.
4. Provide a migration or review workflow for ambiguous diagrams.
5. Prevent the application from silently treating mixed-environment diagrams as valid.

If a topology contains components from multiple environments, it must be flagged for review before normal environment isolation enforcement is applied.

## 3.2 Environment Lock

Once a topology is created, its environment cannot be changed through an ordinary edit operation.

Changing the environment must be an explicit operation.

Before accepting a change, the backend must validate:

- All linked components.
- All linked Zones.
- All linked Connections.
- All relevant component environment assignments.
- All other environment-dependent relationships.

If any existing relationship becomes invalid, the operation must be rejected with a clear explanation.

Do not automatically remove or replace infrastructure components to make an environment change succeed.

## 3.3 Environment-Based Component Visibility

When a user opens a Production topology, only components assigned to Production are available for normal selection.

The same principle applies to every other environment.

This behavior must apply to:

- Inventory selectors.
- Add Component dialogs.
- Component search.
- Component selection from canvas.
- Zone selection.
- Connection creation.
- Connection endpoint selection.
- Component linking.
- Topology context menus.
- Any other component selection workflow.

The environment restriction must be enforced by the backend, not only by frontend filters.

A component from another environment must not be attachable to the topology by manually constructing an API request.

## 3.4 Environment-Based Zone Visibility

Zones must follow the topology environment.

A Production topology can only use Production Zones.

A component may belong to different Zones in different environments if the same component is assigned to multiple environments.

Zone membership must therefore be evaluated in the context of the relevant environment assignment.

## 3.5 Environment-Based Connection Rules

Connections must belong to a single environment context.

A connection must not connect components from different environments.

For example:

- APP-PROD-01 → DB-PROD-01: Allowed in Production.
- APP-STG-01 → DB-STG-01: Allowed in Staging.
- APP-PROD-01 → DB-STG-01: Rejected.

The backend must validate the environment context of both endpoints when creating or updating a Connection.

Historical Network Tests must remain associated with their original Connection and must not be reinterpreted as belonging to another environment.

# 4. Multi-Environment Infrastructure Component

## 4.1 Purpose

An Infrastructure Component represents an actual infrastructure resource or logical infrastructure instance.

A single component may be used by multiple environments when that accurately represents the real infrastructure.

However, separate logical instances must remain separate Infrastructure Components.

Example:

- APP-PROD-01 and APP-STG-01 are separate components.
- They may be hosted by the same Physical Machine.
- They must not be merged into one component merely because they share underlying hardware.

## 4.2 Component Environment Assignment

Introduce a new entity:

**ComponentEnvironmentAssignment**

This entity represents the relationship between an Infrastructure Component and an environment.

Suggested fields:

| Field | Description |
|---|---|
| id | Unique assignment ID |
| component_id | Infrastructure Component reference |
| environment | Assigned environment |
| status | Active / Archived |
| created_at | Assignment creation timestamp |
| updated_at | Last update timestamp |

Rules:

- One component may have multiple environment assignments.
- A component cannot have duplicate active assignments for the same environment.
- Each assignment is independent.
- Archiving an assignment must not automatically archive the underlying Infrastructure Component.
- A component with multiple assignments remains one identifiable infrastructure resource.
- A component without an active assignment must not appear in normal topology selection.

The existing single `environment` field on InfrastructureComponent must be migrated carefully.

Do not remove the existing field or change its meaning until the migration and compatibility strategy is verified.

## 4.3 Environment-Specific Properties

Properties that may differ between environments must be associated with the appropriate environment assignment.

Examples include:

- IP Addresses.
- Zone membership.
- Environment-specific descriptions or configuration metadata, where needed.
- Environment-specific ownership or operational details, where applicable.

The implementation must not assume that a shared component has identical network configuration in every environment.

A single IP address may also legitimately be shared across environments in certain architectures. The model must not introduce an unconditional global IP uniqueness constraint.

## 4.4 Inventory UI

The Inventory interface must make multi-environment assignments understandable.

For each component, show:

- Component name.
- Component type.
- Assigned environments.
- Hosting information, when available.
- Active / Archived status.

The component detail page must provide a dedicated Environment Assignments section.

Users must be able to add, review, and archive assignments without duplicating the underlying component.

# 5. Infrastructure Hosting Hierarchy

## 5.1 Objective

InfraFlow must be able to represent infrastructure hosting relationships across physical and virtual layers.

The terminology used throughout the application must be:

- Physical Machine
- Virtual Machine
- Hosting Relationship
- Hosted Component

Do not use Physical Host as the primary terminology.

## 5.2 Infrastructure Component Types

Extend the existing component types with:

- Physical Machine
- Virtual Machine

These types must integrate with the existing InfrastructureComponent entity.

Do not create an unrelated inventory system exclusively for physical and virtual machines.

Existing component types remain supported:

- Application Server
- Web Server
- Database Server
- Load Balancer
- Firewall
- Router
- Switch
- Reverse Proxy
- Cache Server
- Monitoring Server
- External Service
- Custom

## 5.3 Hosting Relationship Entity

Introduce a new entity:

**HostingRelationship**

Suggested fields:

| Field | Description |
|---|---|
| id | Unique relationship ID |
| host_component_id | Component acting as the host |
| hosted_component_id | Component running on the host |
| relationship_type | Physical / Virtual / Logical / Other |
| description | Optional relationship description |
| status | Active / Archived |
| created_at | Creation timestamp |
| updated_at | Last update timestamp |

The relationship direction must be clear:

**Host → Hosted Component**

Example:

- PM-01 → VM-01
- PM-01 → VM-02
- VM-01 → APP-PROD-01
- VM-01 → APP-STG-01

A Virtual Machine can therefore act as a host for multiple logical infrastructure components.

The model must not assume that only Physical Machines can host other components.

## 5.4 Hosting Relationship Rules

The backend must enforce:

1. A component cannot host itself.
2. A component cannot be hosted by itself.
3. Circular hosting relationships are prohibited.
4. A component must not have multiple conflicting active primary hosts unless a future explicitly supported hosting model allows it.
5. One host may have multiple hosted components.
6. A Virtual Machine may act as a host for multiple logical components.
7. Archived relationships must not be treated as active hosting relationships.
8. Deleting or archiving a component must not silently delete historical hosting relationships.
9. Hosting relationships must not automatically create Network Connections.
10. Hosting relationships must not imply network reachability.

The system must validate hierarchy cycles across the entire active hosting graph, not merely within one diagram.

## 5.5 Environment Compatibility

Hosting relationships must support infrastructure shared across environments.

Example:

- PM-01 is a Physical Machine.
- VM-01 runs on PM-01.
- APP-PROD-01 and APP-STG-01 both run on VM-01.

The Production topology may show APP-PROD-01 and its hosting context without exposing the Staging component as a normal selectable topology element.

The Staging component must remain a separate inventory record with its own environment assignment.

A hosting relationship must not automatically make its hosted component visible in every environment.

The implementation must distinguish:

- The identity of the host.
- The environment assignment of the hosted component.
- The environment context in which the relationship is relevant.

Where hosting information is shared across environments, the system must retain the relationship without leaking unrelated component details into a topology.

## 5.6 Hosting UI

The Infrastructure Component detail page must contain a Hosting Information section.

It should display:

- Hosted On.
- Hosting Type.
- Direct Hosted Components.
- Parent Machine, where applicable.
- Hosting Hierarchy.

The UI must support navigating through the hierarchy.

Example:

Physical Machine PM-01
→ Virtual Machine VM-01
→ APP-PROD-01

The interface must distinguish direct hosting relationships from higher-level ancestors.

# 6. Topology Designer Integration

## 6.1 Environment Indicator

The Topology Designer must always show the selected topology environment.

Example:

Topology: Production Infrastructure

Environment: Production

The environment indicator should be visible without requiring users to open topology settings.

## 6.2 Component Selection

The Add Component dialog must only return active components assigned to the topology environment.

A component assigned to multiple environments may appear in multiple environment-specific topologies.

The same Infrastructure Component identity must be reused rather than duplicated.

## 6.3 Shared Infrastructure Visual Clues

When multiple logical components share a Physical Machine or Virtual Machine, the Topology Designer should provide a clear visual indication.

Possible indicators:

- Shared Machine badge.
- Hosting relationship icon.
- Machine identifier displayed in the component details.
- Optional hosting hierarchy grouping.
- Contextual tooltip showing the shared machine relationship.

The visual indicator must not expose components belonging to other environments.

For example, a Production topology may show:

APP-PROD-01

Hosted on: VM-01

Shared infrastructure: Yes

It must not automatically show APP-STG-01 inside the Production topology.

The UI may communicate that the underlying machine is shared across environments without revealing unrelated component details.

## 6.4 Hosting Visualization

Hosting relationships must be visually distinguishable from network Connections.

Recommended visual conventions:

- Network Connection: Directional solid or dashed edge based on existing Phase 3 and Phase 6 rules.
- Hosting Relationship: Different edge style or dedicated containment/grouping representation.
- Hosting hierarchy must never be mistaken for network communication.

Hosting visualization must be optional and must not clutter the existing topology.

The user must be able to inspect hosting information from a selected component even when hosting relationships are not displayed as explicit canvas edges.

## 6.5 Existing Visualization Modes

All existing modes must respect topology environment isolation.

### Infrastructure View

- Show components assigned to the selected environment.
- Show relevant Zones.
- Display hosting information when enabled.
- Distinguish Physical Machines and Virtual Machines from application-level components.

### Network Flow View

- Show only Connections belonging to the selected environment.
- Preserve directional connection semantics.
- Do not display hosting relationships as network traffic.

### Testing View

- Show only Network Tests associated with relevant environment-specific Connections.
- Preserve existing Phase 4 applicability and status rules.
- Hosting relationships must not be treated as connectivity test results.

# 7. Data Model and Migration

This phase introduces or extends the following entities:

- Topology / Diagram: add required environment context.
- ComponentEnvironmentAssignment: environment membership.
- InfrastructureComponent: add Physical Machine and Virtual Machine types.
- HostingRelationship: hosting hierarchy.
- ComponentIPAddress: support environment-specific association.
- Zone assignment: support environment-specific component-to-Zone membership.
- Connection: explicitly associate source and destination with the correct environment context.
- DiagramNode: retain component identity and, where required, the relevant environment assignment.
- DiagramEdge: retain its Connection reference and environment integrity.

The exact schema must be reconciled with the existing Phase 0–8 implementation before migrations are written.

Important migration requirements:

1. Preserve all existing component IDs.
2. Preserve all existing diagram IDs and layouts.
3. Preserve all existing Connection IDs.
4. Preserve Network Test history and original IP snapshots.
5. Preserve existing annotations, nodes, and edges.
6. Do not reset or recreate the SQLite database.
7. Use Alembic migrations.
8. Use transactions where supported for data migration.
9. Provide migration validation and rollback planning.
10. Do not silently discard ambiguous or inconsistent historical data.

The implementation must verify foreign keys, indexes, unique constraints, and query performance.

# 8. API Requirements

All endpoints must follow the existing `/api/v1` structure and conventions.

Required API capabilities include:

### Topology

- Create topology with mandatory environment.
- Retrieve topology environment.
- Validate topology environment changes.
- Reject incompatible component, Zone, or Connection references.

### Component Environment Assignments

- List assignments for a component.
- Create an environment assignment.
- Archive an assignment.
- Retrieve environment-specific component information.
- Search components within a selected environment.

### Hosting Relationships

- Create hosting relationship.
- Update hosting relationship.
- Archive hosting relationship.
- List direct hosted components.
- Retrieve hosting hierarchy.
- Validate hosting cycles and hierarchy constraints.

### Connections

- Validate endpoint environment assignments.
- Prevent cross-environment Connections.
- Retrieve environment-specific Connection information.

Backend validation must remain authoritative. The frontend must not be treated as a security or integrity boundary.

# 9. Frontend Architecture

Extend the existing modules rather than creating a parallel application.

Suggested areas:

- `topology/` — environment context and filtered component selection.
- `inventory/` — environment assignment management.
- `hosting/` — hosting hierarchy and relationship management.
- `zones/` — environment-specific membership.
- `connections/` — environment-aware endpoint validation.
- `shared/` — environment indicators, badges, and reusable UI components.

Use existing state management and data-fetching conventions.

TanStack Query should manage server data and query invalidation.

Zustand should remain responsible for appropriate client-side canvas state.

The implementation must avoid unnecessary duplication of environment data in frontend state.

# 10. Security and Data Integrity

The following requirements are mandatory:

- Validate environment membership on the backend.
- Reject cross-environment component references.
- Prevent unauthorized or invalid environment changes.
- Validate hosting hierarchy cycles.
- Validate component and assignment references.
- Prevent duplicate active assignments.
- Preserve archived records and historical references.
- Avoid exposing unrelated environment component information through search, detail, or hosting APIs.
- Do not expose internal component information merely because two components share a machine.
- Do not automatically execute network tests when creating or changing hosting relationships.

Environment isolation is an application-level data integrity boundary. It must not be presented as a replacement for network segmentation, access control, or infrastructure security controls.

# 11. Testing Requirements

The implementation must include automated tests for:

### Environment Isolation

- Creating a topology without an environment is rejected.
- Production topology only returns Production assignments.
- Staging components cannot be added to Production topology.
- Cross-environment Connections are rejected.
- Cross-environment Zones are rejected.
- Direct API requests cannot bypass environment filtering.
- Environment changes are rejected when existing relationships become incompatible.
- Existing ambiguous topologies are flagged for review.

### Multi-Environment Components

- One component can have multiple environment assignments.
- Duplicate active assignments are rejected.
- Archiving one assignment does not archive the component.
- IP addresses can differ between assignments.
- The same component identity can be reused across multiple environment topologies.
- Environment-specific properties do not leak into other environments.

### Hosting Hierarchy

- One Physical Machine can host multiple Virtual Machines.
- One Virtual Machine can host multiple logical components.
- Nested hosting relationships are supported.
- Self-hosting is rejected.
- Circular hosting relationships are rejected.
- Conflicting active primary hosts are rejected.
- Archived relationships are excluded from active hierarchy.
- Hosting relationships do not create Network Connections.
- Hosting relationships do not imply connectivity success.

### Topology Integration

- All visualization modes respect environment isolation.
- Hosting information is visually distinct from network Connections.
- Shared Machine indicators do not reveal unrelated environment components.
- Existing canvas layout and topology persistence remain intact.

### Migration and Regression

- Existing database records are preserved.
- Existing diagrams remain accessible.
- Historical Network Tests remain intact.
- Existing Phase 0–8 functionality continues to work.
- Application restart does not lose migrated data.

# 12. Acceptance Criteria

Phase 9 is considered complete only when:

1. Every topology has exactly one environment.
2. Topology Designer displays the active environment clearly.
3. Component selection is restricted to the selected environment.
4. Zone and Connection selection follow the same environment boundary.
5. Backend APIs enforce environment integrity.
6. A component can be assigned to multiple environments without duplicating its identity.
7. Environment-specific IP and Zone information can be maintained correctly.
8. Physical Machine and Virtual Machine are supported component types.
9. Hosting relationships can represent multiple levels of infrastructure hierarchy.
10. A Virtual Machine can host multiple logical infrastructure components.
11. Shared Machine relationships are visually understandable.
12. Hosting relationships remain distinct from network Connections.
13. Existing Phases 0–8 functionality and historical data are preserved.
14. SQLite migrations complete without database reset.
15. Automated tests cover the required integrity and regression scenarios.

# 13. Explicitly Out of Scope

Phase 9 does not include:

- Automatic hypervisor discovery.
- VMware, Hyper-V, Proxmox, or cloud provider integration.
- Automatic VM provisioning.
- Automatic physical hardware discovery.
- SSH integration.
- Remote command execution.
- PAM integration.
- Cloud synchronization.
- Multi-user collaboration.
- Automatic network topology discovery.
- Continuous monitoring.
- Automatic hosting relationship inference.
- Automatic creation of Network Connections from hosting relationships.
- Automatic changes to component environments based on hosting hierarchy.

These may be considered in future phases if there is a clear operational requirement.

# 14. Implementation Instructions for AI Coding Agent

Before implementing Phase 9:

1. Inspect the actual repository and current application state.
2. Read the existing System Implementation Guidelines and Technology Stack Specification.
3. Inspect Phase 0 through Phase 8 implementation and relevant migration files.
4. Verify the actual SQLite schema and existing data.
5. Identify the existing environment model and all places where environment is currently stored or referenced.
6. Identify all relationships affected by multi-environment assignments.
7. Review the existing topology, inventory, Zone, Connection, and Network Test implementations.
8. Prepare a schema impact analysis before implementing migrations.
9. Identify backward compatibility requirements.
10. Present any unavoidable architectural conflicts before making destructive or breaking changes.

Implementation rules:

- Extend the existing codebase.
- Do not rebuild the application from scratch.
- Do not replace React Flow or existing topology components without a demonstrated technical reason.
- Do not reset the SQLite database.
- Do not silently delete, merge, or duplicate Infrastructure Components.
- Do not silently change historical Network Test records.
- Do not implement environment isolation only through frontend filters.
- Do not expose unrelated environment data through hosting relationships.
- Do not treat hosting relationships as network Connections.
- Do not implement out-of-scope integrations.

If the existing architecture conflicts with this specification, document the conflict and propose a migration-safe solution before proceeding.

Implementation must follow the existing project conventions and maintain all previously accepted business rules.

# 15. Final Product Definition

After Phase 9, InfraFlow will support environment-specific infrastructure topologies while maintaining a unified infrastructure inventory.

A single logical infrastructure component may be associated with multiple environments when appropriate. Separate logical instances remain separate records, even when they share the same underlying Physical Machine or Virtual Machine.

InfraFlow will also be able to represent multi-level hosting relationships, allowing users to understand how physical and virtual infrastructure supports their application infrastructure.

The result is a topology system that is more accurate, environment-aware, and capable of representing shared infrastructure without compromising environment isolation.

**End of Phase 9 Specification.**