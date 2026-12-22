# InfraFlow — Phase 2: Infrastructure Inventory Management

**Phase:** 2  
**Phase Name:** Infrastructure Inventory Management  
**Document Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow  
**Prerequisite:** Phase 0 — Project Foundation & Environment Setup; Phase 1 — Topology Engine

---

# 1. Objective

Implement the Infrastructure Inventory module and integrate it with the existing Topology Engine.

Phase 2 introduces real infrastructure entities into InfraFlow.

Users must be able to register, manage, inspect, search, and organize infrastructure components independently from their visual representations.

The topology canvas must support linking visual nodes to registered infrastructure components.

At the end of this phase, users must be able to:

- Create infrastructure component records.
- Manage infrastructure information and specifications.
- Register multiple IP addresses for one component.
- Browse and search infrastructure inventory.
- Edit and archive infrastructure components.
- Add infrastructure components directly from the topology canvas.
- Link existing infrastructure components to visual nodes.
- Display infrastructure information through the topology properties panel.
- Navigate between inventory records and their diagram representations.
- Preserve infrastructure identity when visual nodes are moved or rearranged.
- Maintain consistent data between inventory and topology.

**Phase 2 connects the visual topology engine to actual infrastructure inventory. It does not implement network connection management or network testing.**

---

# 2. Scope

## 2.1 Included

1. Infrastructure Component data model.
2. Infrastructure component type definitions.
3. Infrastructure component CRUD operations.
4. Infrastructure inventory interface.
5. Infrastructure detail view.
6. Infrastructure specifications management.
7. Multiple IP address management.
8. Environment classification.
9. Infrastructure component search and filtering.
10. Component archival and restoration.
11. Diagram Node and Infrastructure Component association.
12. Add Component to Diagram workflow.
13. Existing Component selection workflow.
14. Context-sensitive infrastructure properties panel.
15. Inventory and topology synchronization.
16. Database migrations.
17. Backend APIs.
18. Validation and integration testing.

## 2.2 Explicitly Excluded

Do not implement:

- Infrastructure Zone Management.
- Network Connection Management.
- Protocol and Port Management.
- ICMP Ping.
- TCP Connectivity Testing.
- PAM manual test recording.
- Test History.
- Server Availability Status.
- Connection Verification Status.
- Infrastructure Discovery.
- Automatic Network Scanning.
- Multiple Visualization Modes.
- Cloud Synchronization.
- Multi-user Collaboration.
- Authentication.

These features belong to subsequent phases.

---

# 3. Core Architectural Principles

## 3.1 Infrastructure Component vs Diagram Node

This distinction is mandatory.

An Infrastructure Component represents a real infrastructure asset or service.

A Diagram Node represents the visual placement of an element inside a particular diagram.

Example:

```text
Infrastructure Inventory
|
+-- APP-SERVER-01
|   +-- Hostname
|   +-- IP Addresses
|   +-- Operating System
|   +-- CPU
|   +-- Memory
|   +-- Storage
|   +-- Environment
|
+-- DB-SERVER-01
    +-- Hostname
    +-- IP Addresses
    +-- Operating System
    +-- CPU
    +-- Memory
    +-- Storage


Topology Diagram A
|
+-- Diagram Node A
|   +-- component_id -> APP-SERVER-01
|
+-- Diagram Node B
    +-- component_id -> DB-SERVER-01


Topology Diagram B
|
+-- Diagram Node C
    +-- component_id -> APP-SERVER-01
```

The same Infrastructure Component may be represented in multiple diagrams.

Editing the infrastructure information must update the information displayed in every linked diagram.

Moving a Diagram Node must not change the Infrastructure Component itself.

## 3.2 Single Source of Truth

Infrastructure information must be stored in the Infrastructure Inventory.

Do not duplicate authoritative infrastructure attributes inside DiagramNode.

For example:

- IP addresses belong to InfrastructureComponent and its IP address records.
- Operating system belongs to InfrastructureComponent.
- CPU and memory belong to InfrastructureComponent.
- Visual position belongs to DiagramNode.
- Visual dimensions belong to DiagramNode.

DiagramNode may contain cached or derived display information only if there is a clear invalidation and synchronization strategy. The initial implementation should prefer retrieving the current component information through the appropriate data layer.

## 3.3 Component Identity

Every Infrastructure Component must have a stable unique identifier.

The following fields must never be used as primary identifiers:

- Component name.
- Hostname.
- IP address.
- Environment.

These values may change without changing the component's identity.

## 3.4 Component Lifecycle

Infrastructure Components must support:

1. Active.
2. Archived.

Archiving is the preferred way to remove an existing component from active inventory without destroying historical references.

An archived component must not be silently removed from existing diagrams.

---

# 4. Infrastructure Component Types

Implement an extensible component classification system.

Initial supported types:

| Component Type | Description |
|---|---|
| Application Server | Hosts application workloads |
| Web Server | Hosts web services |
| Database Server | Hosts database workloads |
| Load Balancer | Distributes incoming traffic |
| Firewall | Represents a network security device |
| Router | Represents a network routing device |
| Switch | Represents a network switching device |
| Reverse Proxy | Handles reverse proxy functionality |
| Cache Server | Hosts caching services |
| Monitoring Server | Hosts monitoring-related services |
| External Service | Represents an external dependency |
| Custom | Represents other infrastructure assets |

Requirements:

- Component type must be selected from supported values.
- Type labels and visual representations must be consistent.
- Component types must be centrally defined.
- Adding a future component type must not require rewriting unrelated modules.
- Custom component type should allow a user-defined display label where appropriate.

Do not implement separate database tables for every component type.

Use a common InfrastructureComponent model with type-specific optional attributes.

---

# 5. Infrastructure Component Data Model

## 5.1 Core Attributes

Every component should support the following information.

| Field | Description | Requirement |
|---|---|---|
| id | Stable unique identifier | Required |
| name | Component display name | Required |
| component_type | Component classification | Required |
| hostname | Hostname or DNS name | Optional |
| description | General description | Optional |
| purpose | Business or technical purpose | Optional |
| environment | Environment classification | Optional |
| operating_system | Operating system information | Optional |
| owner | Responsible team or person | Optional |
| status | Active or Archived | Required |
| created_at | Creation timestamp | Required |
| updated_at | Last modification timestamp | Required |
| archived_at | Archival timestamp | Optional |

Names must be trimmed and validated.

The application must prevent empty or whitespace-only component names.

## 5.2 Environment Classification

Initial environment values:

- Production.
- Staging.
- UAT.
- Development.
- Testing.
- DR.
- Other.
- Unspecified.

Environment must be centrally defined and validated.

Users must not be able to introduce inconsistent spellings for standard environment values.

An optional custom environment label may be supported for the Other category.

Do not implement environment-specific access control.

## 5.3 Infrastructure Specifications

Support the following optional specifications:

| Field | Description |
|---|---|
| CPU | Processor specification |
| Memory | Memory capacity |
| Storage | Storage capacity or description |
| Operating System | OS name and version |
| Additional Specifications | Other relevant technical information |

Specifications must not be mandatory for every component type.

For example, a firewall or external service may not have meaningful CPU and memory information.

Use appropriate data types and validation.

For numeric capacity values, avoid storing formatted display strings as the authoritative value.

Use numeric values with explicit units where appropriate.

## 5.4 IP Address Management

One Infrastructure Component may have multiple IP addresses.

Do not store multiple IP addresses in one comma-separated string.

Introduce a dedicated related entity.

### ComponentIPAddress

Suggested fields:

| Field | Description |
|---|---|
| id | Unique identifier |
| component_id | Parent infrastructure component |
| address | IPv4 or IPv6 address |
| address_type | IPv4 or IPv6 |
| label | Optional interface or network label |
| is_primary | Indicates primary address |
| created_at | Creation timestamp |
| updated_at | Last modification timestamp |

Requirements:

- Support IPv4.
- Support IPv6.
- Validate addresses using appropriate IP address validation.
- Allow multiple addresses per component.
- Allow one primary address per component when addresses exist.
- A component may have no IP address.
- Prevent duplicate addresses for the same component where appropriate.
- Do not assume an IP address is globally unique across the entire inventory.
- Allow an IP address to be updated without changing the component ID.

The application must clearly distinguish the primary address from additional addresses.

---

# 6. Database Architecture

Introduce the following entity:

## 6.1 InfrastructureComponent

Stores the authoritative infrastructure information.

## 6.2 ComponentIPAddress

Stores one or more IP addresses associated with an infrastructure component.

## 6.3 DiagramNode Integration

The existing DiagramNode entity must support:

```text
component_id: nullable foreign key
```

This field links a visual node to an Infrastructure Component.

Requirements:

- Existing visual nodes created in Phase 1 must remain valid.
- Existing nodes may remain unlinked.
- Linking a component must not generate a new visual node automatically unless the user explicitly requests it.
- One component may appear in multiple diagrams.
- One diagram node may reference at most one infrastructure component.
- Do not enforce a global one-to-one relationship between components and diagram nodes.

## 6.4 Relationship Model

```text
InfrastructureComponent
       |
       | 1-to-many
       v
ComponentIPAddress


InfrastructureComponent
       |
       | 1-to-many
       v
DiagramNode
       |
       | many-to-one
       v
Diagram
```

The relationship between InfrastructureComponent and DiagramNode must support the same component appearing in different diagrams.

## 6.5 Database Integrity

- Use foreign-key constraints.
- Enforce appropriate uniqueness rules.
- Prevent orphaned IP address records.
- Prevent invalid component references.
- Use transactions for related operations.
- Implement all schema changes through Alembic migrations.

## 6.6 Archival and Deletion

Do not hard-delete infrastructure components through the normal inventory workflow.

Archiving must:

- Change the component status to Archived.
- Set `archived_at`.
- Preserve its IP address records.
- Preserve diagram references.
- Preserve its historical identity.

Restoring a component must return it to Active status and clear the archival timestamp.

Archived components must remain identifiable in diagrams that reference them.

Do not silently unlink archived components from existing diagrams.

If a component is permanently removed in a future maintenance operation, that operation must have a separately defined data-retention and dependency policy.

---

# 7. Infrastructure Inventory UI

## 7.1 Main Inventory Page

Implement a dedicated Infrastructure Inventory page.

Suggested layout:

```text
+---------------------------------------------------------------+
| InfraFlow                                                    |
+---------------------------------------------------------------+
| Infrastructure Inventory                  [+ Add Component] |
+---------------------------------------------------------------+
| Search components...                                          |
|                                                               |
| Type         Environment        Status                        |
| [All]        [All]              [Active]                      |
+---------------------------------------------------------------+
| Name             Type          Environment       IP           |
|                                                               |
| APP-SERVER-01    App Server    Production        10.x.x.10    |
| DB-SERVER-01     Database      Production        10.x.x.20    |
| WEB-SERVER-01    Web Server    Staging           10.x.x.30    |
|                                                               |
+---------------------------------------------------------------+
```

The exact layout may be improved, but the inventory must be easy to scan and navigate.

## 7.2 Inventory Information

The list should display relevant summary fields:

- Component name.
- Component type.
- Environment.
- Primary IP address.
- Additional IP indicator where applicable.
- Active or Archived status.

Do not display every specification in the inventory table.

Detailed information belongs in the component detail view.

## 7.3 Search

Implement search by:

- Component name.
- Hostname.
- IP address.
- Description where appropriate.

Search must work across the supported inventory data.

Use database queries rather than loading the entire inventory into the frontend for filtering.

## 7.4 Filters

Support:

- Component type.
- Environment.
- Status.
- Optional combinations of filters.

Filters must work together.

For example:

Production + Database Server + Active.

## 7.5 Sorting

Support useful sorting options:

- Name.
- Component type.
- Environment.
- Created date.
- Updated date.

Use predictable sorting behavior.

## 7.6 Empty States

Provide clear empty states for:

- No components registered.
- No search results.
- No results matching selected filters.
- No archived components.

---

# 8. Component Creation and Editing

## 8.1 Add Component

Users must be able to create a new infrastructure component through a form.

Organize the form into logical sections:

**Basic Information**
- Name.
- Component type.
- Hostname.
- Description.
- Purpose.

**Environment and Ownership**
- Environment.
- Owner.

**Technical Specifications**
- Operating system.
- CPU.
- Memory.
- Storage.
- Additional specifications.

**Network Information**
- One or more IP addresses.
- IP labels.
- Primary IP selection.

Do not make optional fields mandatory without a clear business reason.

## 8.2 Form Validation

Frontend validation may use React Hook Form and Zod.

Backend validation must use Pydantic and domain-level validation.

Requirements:

- Validate required fields.
- Trim text inputs.
- Validate IP addresses.
- Validate numeric specifications.
- Validate supported component types.
- Validate environment values.
- Prevent multiple primary IP addresses.
- Provide clear validation messages.

The backend remains authoritative.

## 8.3 Editing

Users must be able to edit component information.

Editing must update the Infrastructure Component record without changing its identity.

Editing must not modify DiagramNode positions or unrelated diagram attributes.

Changing an IP address must not silently create a new infrastructure component.

## 8.4 Detail View

Provide a component detail view containing:

- Basic information.
- Network information.
- Technical specifications.
- Environment.
- Ownership.
- Lifecycle status.
- Created timestamp.
- Updated timestamp.
- Diagrams where the component is currently represented.

The detail view must clearly identify archived components.

---

# 9. Topology Integration

This is the most important integration scope of Phase 2.

## 9.1 Add Component to Diagram

Users must be able to add a registered infrastructure component directly to the topology canvas.

Expected workflow:

1. Open a diagram.
2. Select Add Component.
3. Search or browse the infrastructure inventory.
4. Select an existing component.
5. Add it to the canvas.
6. Create a DiagramNode referencing the selected component.
7. Persist the new visual node.

The new node must inherit its initial visual type and display name from the component classification and name.

Its position should be determined by the current canvas placement or a reasonable default placement strategy.

Adding a component to a diagram must not duplicate the underlying InfrastructureComponent record.

## 9.2 Create Component from Canvas

Users must also be able to create an infrastructure component while working on the topology canvas.

Expected workflow:

1. Select Add Component.
2. Choose Create New Component.
3. Enter component information.
4. Save the component.
5. Create a DiagramNode referencing the newly created component.
6. Place the node on the canvas.

The component creation and diagram-node association must be handled reliably.

If the second operation fails, the application must not leave the user with a misleading success state.

Where possible, use a backend operation that creates or associates the component and node transactionally.

## 9.3 Link Existing Visual Node

Phase 1 allows generic visual nodes.

Phase 2 must support linking an existing visual node to an infrastructure component.

Expected workflow:

1. Select an unlinked visual node.
2. Open its properties panel.
3. Select Link Infrastructure Component.
4. Search inventory.
5. Select a component.
6. Associate the component with the selected DiagramNode.
7. Refresh its displayed infrastructure information.

## 9.4 Unlink Component

Users must be able to unlink an infrastructure component from a visual node.

Unlinking must:

- Remove the component reference from DiagramNode.
- Preserve the visual node.
- Preserve its position.
- Preserve its visual dimensions.
- Preserve the InfrastructureComponent record.
- Avoid deleting unrelated infrastructure data.

The node should return to a generic visual representation.

## 9.5 Linked Node Behavior

For linked nodes:

- The component name should be the default display label.
- The visual type should reflect the component type.
- Current component information must be shown in the properties panel.
- Changes to component data must be reflected in all linked diagrams.
- Visual customization must remain possible without changing authoritative infrastructure data.

A user may customize the displayed label independently if the architecture supports a clear distinction between the component name and diagram-specific display label.

Do not allow diagram-specific visual edits to overwrite the inventory component's name accidentally.

## 9.6 Archived Components in Diagrams

If a linked component is archived:

- Existing diagram nodes must remain visible.
- The properties panel must indicate Archived status.
- The component must not disappear silently.
- The component must not be available for new diagram placement through the normal active inventory selection workflow.
- Existing references must remain valid.

---

# 10. Properties Panel Integration

Update the existing Phase 1 context-sensitive properties panel.

## 10.1 Unlinked Node

Display:

- Visual label.
- Visual type.
- Position.
- Dimensions.
- Link Infrastructure Component action.

## 10.2 Linked Node

Display:

**Infrastructure Information**
- Component name.
- Component type.
- Hostname.
- Environment.
- Primary IP.
- Additional IP addresses.
- Operating system.
- Owner.
- Lifecycle status.

**Visual Information**
- Diagram-specific label where supported.
- Position.
- Dimensions.
- Visual appearance.

Provide navigation to the full Infrastructure Component detail view.

## 10.3 Editing Boundaries

Editing infrastructure information from the properties panel must update the InfrastructureComponent entity.

Editing visual information must update DiagramNode.

These actions must remain distinguishable in both implementation and UI.

---

# 11. Backend Architecture and APIs

Use the existing layered architecture.

Introduce:

- ComponentService.
- ComponentRepository.
- ComponentIPAddressService or equivalent domain operations.
- Component schemas.
- Inventory API routes.

Do not place inventory business logic directly inside API route handlers.

## 11.1 Component Endpoints

Suggested API:

```http
GET    /api/v1/components
POST   /api/v1/components
GET    /api/v1/components/{id}
PATCH  /api/v1/components/{id}
POST   /api/v1/components/{id}/archive
POST   /api/v1/components/{id}/restore
```

## 11.2 IP Address Endpoints

Suggested API:

```http
POST   /api/v1/components/{id}/ip-addresses
PATCH  /api/v1/components/{id}/ip-addresses/{ip_id}
DELETE /api/v1/components/{id}/ip-addresses/{ip_id}
```

The API must enforce that an IP address belongs to the component referenced in the URL.

## 11.3 Inventory Search

The component list endpoint should support:

- Search query.
- Component type.
- Environment.
- Status.
- Sorting.
- Pagination.

Example:

```http
GET /api/v1/components?search=APP&type=application_server&environment=production&status=active&page=1&page_size=20
```

Use stable pagination behavior and validate page sizes.

## 11.4 Diagram Integration

Extend the existing diagram API to support component references.

The backend must validate:

- The referenced component exists.
- The component is eligible for the requested operation.
- The component and diagram node are associated correctly.
- The referenced node belongs to the intended diagram.
- The operation does not create duplicate or invalid associations.

Suggested operation:

```http
POST /api/v1/diagrams/{diagram_id}/nodes
```

The request may reference an existing component or a newly created component through a clearly defined service operation.

Do not expose internal database models directly.

---

# 12. Frontend Architecture

Introduce an inventory module:

```text
frontend/src/modules/
    inventory/
        components/
        pages/
        hooks/
        services/
        schemas/
        types/
```

Extend the topology module:

```text
frontend/src/modules/topology/
    components/
    hooks/
    services/
    types/
```

Requirements:

- Inventory data must be fetched through TanStack Query.
- Use centralized API services.
- Use Zod for frontend form schemas.
- Use Zustand only for interactive canvas state.
- Avoid storing a second independent copy of persistent inventory data inside the topology store.
- Invalidate or refresh relevant queries after component changes.
- Ensure linked node displays reflect updated inventory information.

---

# 13. Consistency and Synchronization Rules

The following behaviors are mandatory.

| Operation | Expected Behavior |
|---|---|
| Rename component | All linked diagram representations reflect the updated component name unless a separate display override exists |
| Change IP address | Inventory and linked component details show the updated address |
| Change component type | Linked node classification reflects the updated type |
| Move diagram node | Only visual position changes |
| Resize diagram node | Only visual dimensions change |
| Unlink component | Component remains in inventory |
| Archive component | Existing diagram references remain valid |
| Restore component | Component becomes active again |
| Delete diagram | Infrastructure components remain unaffected |
| Add component to another diagram | Reuse existing component identity |

Do not synchronize unrelated attributes through duplicated database fields.

Use query invalidation or equivalent data refresh behavior rather than uncontrolled frontend state copying.

---

# 14. Security Requirements

Apply the System Implementation Guidelines.

Specific Phase 2 requirements:

- Validate all component inputs on the backend.
- Validate IP addresses using standard IP parsing libraries.
- Prevent SQL injection through ORM-based data access.
- Validate component IDs and IP address ownership.
- Enforce appropriate foreign-key constraints.
- Restrict component updates to supported fields.
- Prevent arbitrary metadata or executable content from being stored as trusted application configuration.
- Escape or safely render user-provided descriptions and labels.
- Validate imported or future external data before persistence.
- Preserve audit-relevant timestamps.
- Avoid exposing internal database paths or exception details.

Component inventory is documentation data, not authorization to perform network operations.

Registering an IP address must never automatically initiate a network test.

---

# 15. Performance Requirements

- Use database-backed filtering and searching.
- Avoid loading the entire inventory unnecessarily.
- Implement pagination for larger inventories.
- Use indexes for commonly queried fields where justified.
- Fetch detailed component information only when required.
- Avoid re-rendering the entire topology when unrelated inventory records change.
- Reuse component data across diagram nodes through query caching.
- Avoid unnecessary database writes during canvas interactions.

Do not impose arbitrary inventory limits without performance testing.

---

# 16. Testing Requirements

## 16.1 Backend Tests

Test:

- Component creation.
- Component retrieval.
- Component editing.
- Component archival.
- Component restoration.
- Component search.
- Component filtering.
- Pagination.
- IP address creation.
- IP address validation.
- Primary IP rules.
- Component and IP address relationships.
- Invalid component references.
- Diagram-node component association.
- Cross-diagram association validation.
- Archival behavior.
- Database transaction rollback.

## 16.2 Frontend Tests

Test:

- Inventory page rendering.
- Component creation form.
- Form validation.
- Component editing.
- Search and filters.
- Component detail view.
- Archive and restore actions.
- Add component to diagram.
- Create component from canvas.
- Link existing visual node.
- Unlink component.
- Linked node property rendering.
- Archived component indicators.

## 16.3 Integration Tests

Verify:

1. Create an infrastructure component.
2. Add multiple IP addresses.
3. Create a diagram.
4. Add the component to the diagram.
5. Open another diagram.
6. Add the same component again.
7. Update the component name.
8. Verify that both diagrams display the updated information.
9. Move one diagram node.
10. Verify that the other diagram's node position remains unchanged.
11. Archive the component.
12. Verify that existing diagram references remain valid.
13. Restore the component.
14. Verify that its active status is reflected correctly.

---

# 17. Acceptance Criteria

Phase 2 is complete only when all applicable criteria pass.

## A. Infrastructure Inventory

- [ ] InfrastructureComponent model implemented.
- [ ] Component types implemented.
- [ ] Environment classification implemented.
- [ ] Component CRUD works.
- [ ] Component detail view works.
- [ ] Component specifications can be managed.
- [ ] Multiple IP addresses are supported.
- [ ] IP validation works.
- [ ] Primary IP behavior works.
- [ ] Search works.
- [ ] Filters work.
- [ ] Sorting works.
- [ ] Pagination works.
- [ ] Archive and restore work.

## B. Topology Integration

- [ ] DiagramNode supports nullable component_id.
- [ ] Existing Phase 1 diagrams remain compatible.
- [ ] Existing visual nodes can be linked to components.
- [ ] Existing components can be added to diagrams.
- [ ] Components can be created from the canvas workflow.
- [ ] Components can be unlinked from visual nodes.
- [ ] One component can appear in multiple diagrams.
- [ ] Linked node properties show current component data.
- [ ] Archived components remain visible in existing diagrams.
- [ ] Moving a node does not modify inventory data.

## C. Data Integrity

- [ ] Stable component IDs are used.
- [ ] IP addresses are stored as separate records.
- [ ] Foreign-key relationships work.
- [ ] Invalid associations are rejected.
- [ ] Component updates propagate correctly to linked representations.
- [ ] Diagram deletion does not delete infrastructure components.
- [ ] Archiving preserves existing references.
- [ ] Database migrations work without losing existing Phase 1 data.

## D. Quality

- [ ] Frontend tests pass.
- [ ] Backend tests pass.
- [ ] Integration tests pass.
- [ ] Existing Phase 0 functionality remains intact.
- [ ] Existing Phase 1 functionality remains intact.
- [ ] No critical console errors remain.
- [ ] No critical backend errors remain.
- [ ] No features outside Phase 2 scope have been implemented.

---

# 18. Definition of Done

Phase 2 is complete when:

1. Infrastructure inventory is fully operational within the approved scope.
2. Infrastructure components can be created and maintained.
3. Multiple IP addresses are supported.
4. Inventory data is persisted reliably.
5. Diagram nodes can reference infrastructure components.
6. One component can be represented across multiple diagrams.
7. Component updates are reflected consistently.
8. Archival preserves existing references.
9. Existing topology functionality remains intact.
10. Security and validation requirements are satisfied.
11. Relevant tests pass.
12. Documentation and migrations are updated.

The developer must provide a completion report containing:

- Implemented inventory capabilities.
- Final database schema and migrations.
- Component and IP address API endpoints.
- Diagram integration behavior.
- Search and filtering implementation.
- Archival and restoration behavior.
- Test execution results.
- Known limitations.
- Any deviations from the approved architecture.

---

# 19. Important Implementation Instructions

Before implementation:

1. Read the System Implementation Guidelines.
2. Read the Tech Stack & Architecture Specification.
3. Read the approved Phase 0 specification.
4. Read the approved Phase 1 specification.
5. Inspect the actual repository implementation.
6. Inspect existing Diagram, DiagramNode, DiagramEdge, and DiagramAnnotation models.
7. Inspect existing migrations and database relationships.
8. Identify compatibility risks before modifying the schema.

During implementation:

- Extend the existing application.
- Do not rebuild the topology engine.
- Do not duplicate infrastructure information in diagram records.
- Do not create Zone Management prematurely.
- Do not implement NetworkConnection business logic.
- Do not implement network testing.
- Do not hard-delete archived components.
- Do not silently unlink components from diagrams.
- Preserve all existing Phase 1 capabilities.

After implementation:

- Run all relevant tests.
- Verify database migrations against an existing Phase 1 database.
- Verify component-to-diagram relationships.
- Verify cross-diagram consistency.
- Verify archival and restoration behavior.
- Verify Phase 0 and Phase 1 regression behavior.
- Report incomplete acceptance criteria honestly.

**Do not proceed to Phase 3 automatically. Wait for explicit approval after Phase 2 has been reviewed.**

---

# 20. Final Expected Result

At the end of Phase 2, InfraFlow should have a functional Infrastructure Inventory integrated with the existing topology editor.

Users should be able to register actual infrastructure components, manage their specifications and IP addresses, and represent the same infrastructure component in multiple diagrams.

The topology canvas will no longer contain only generic visual elements. It will be capable of representing actual registered infrastructure assets.

However, the application will still not manage network zones, documented network connections, or connectivity test results.

Those capabilities will be introduced in Phase 3 and subsequent phases.

**Phase 2 establishes infrastructure identity and inventory. Phase 3 will establish infrastructure zones and documented network relationships.**