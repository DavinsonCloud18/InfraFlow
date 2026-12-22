# InfraFlow — Phase 3: Zone & Connection Management

**Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow  
**Prerequisite:** Phase 0, Phase 1, and Phase 2

---

# 1. Phase Overview

## 1.1 Objective

Phase 3 introduces two core infrastructure entities:

1. **Zone Management** — Define and manage logical infrastructure zones such as DMZ, Internal Server Farm, Database Zone, and Monitoring Zone.
2. **Connection Management** — Define directional network relationships between infrastructure components, including protocols, ports, purposes, and connection descriptions.

Both entities must integrate with the existing Infrastructure Inventory and Topology Designer.

The objective is to make InfraFlow capable of documenting infrastructure relationships accurately, rather than simply drawing visual connections between servers.

## 1.2 Core Principles

The implementation must follow these principles:

- Infrastructure data and canvas visualization are separate concerns.
- A Zone is an infrastructure entity, not merely a colored rectangle.
- A Connection is an infrastructure relationship, not merely a visual line.
- Connections are directional: Source → Destination.
- One Connection can define multiple protocol/port combinations.
- One Infrastructure Component can appear in multiple diagrams.
- A Connection can be visualized in multiple diagrams without duplicating its underlying data.
- Existing Phase 1 generic nodes and edges must remain functional.
- No network tests are executed or scheduled in this phase.

## 1.3 Scope

**Included:**

- Zone CRUD and lifecycle management.
- Zone assignment to infrastructure components.
- Zone visualization on the topology canvas.
- Connection CRUD and lifecycle management.
- Directional connection definitions.
- Multiple ports and protocols per connection.
- Connection visualization on the topology canvas.
- Linking existing visual edges to infrastructure connections.
- Connection and zone properties panels.
- Inventory and topology integration.
- Database migrations and API implementation.

**Excluded:**

- ICMP Ping.
- TCP connectivity testing.
- PAM result recording.
- SSH integration.
- Automatic network discovery.
- Connection status verification.
- Test history.
- Continuous monitoring.
- Advanced security policy validation.
- Firewall rule synchronization.

These belong to later phases.

---

# 2. Zone Management

## 2.1 Zone Concept

A Zone represents a logical infrastructure boundary or grouping.

Examples:

- Internet Zone
- DMZ
- Web Server Zone
- Application Server Zone
- Database Zone
- Monitoring Zone
- External Services Zone

Zones help users understand where infrastructure components belong and how different parts of the infrastructure are organized.

**Important:** A Zone is a documentation and visualization concept. It does not configure actual network segmentation, firewall policies, VLANs, or routing.

## 2.2 Zone Types

Provide predefined zone types:

| Zone Type | Description |
|---|---|
| Internet | Public internet-facing infrastructure |
| DMZ | Demilitarized zone |
| Web | Web server infrastructure |
| Application | Application server infrastructure |
| Database | Database infrastructure |
| Internal | Internal infrastructure |
| Monitoring | Monitoring and observability infrastructure |
| External | Third-party or external infrastructure |
| Custom | User-defined zone |

Users must also be able to define custom zone names.

Zone type and zone name must be separate fields. For example, a user may create a zone named `Production Database Cluster` with type `Database`.

## 2.3 Zone Data Model

Create a dedicated `Zone` entity.

| Field | Type | Required | Description |
|---|---|---|---|
| id | UUID | Yes | Primary identifier |
| name | String | Yes | Zone name |
| zone_type | Enum | Yes | Predefined or Custom |
| environment | Enum | Yes | Infrastructure environment |
| description | Text | No | Zone description |
| color | String | No | Preferred visualization color |
| status | Enum | Yes | Active / Archived |
| created_at | Timestamp | Yes | Creation timestamp |
| updated_at | Timestamp | Yes | Last modification |
| archived_at | Timestamp | No | Archive timestamp |

Environment values must follow Phase 2:

- Production
- Staging
- UAT
- Development
- Testing
- DR
- Other
- Unspecified

### Zone Rules

1. Zone names must not be empty.
2. Zone names must be unique within the same environment.
3. A Zone must belong to exactly one environment.
4. Archived zones cannot receive new component assignments through the normal workflow.
5. Existing historical references must be preserved.
6. A Zone cannot be permanently deleted if it still has component or diagram references.

For Phase 3, nested zones are out of scope. A zone cannot contain another zone.

## 2.4 Component-to-Zone Relationship

An Infrastructure Component can be assigned to one primary Zone.

The assignment must respect environment consistency.

Example:

- Component: `APP-SERVER-01`
- Environment: Production
- Zone: Application Zone
- Zone Environment: Production

A Production component cannot be assigned to a Development zone.

Components without a Zone assignment must remain valid. This is important because not every infrastructure component has a clearly defined zone.

### Database Relationship

Add an optional `zone_id` foreign key to `InfrastructureComponent`.

```text
Zone
  |
  | 1
  |
  | N
InfrastructureComponent
```

This relationship means:

- One Zone can contain multiple components.
- One component belongs to zero or one Zone.
- Changing a component's Zone must not affect its identity.
- Changing a Zone's visual appearance must not modify component properties.

If Phase 2 has a different existing relationship structure, inspect and migrate the existing schema rather than rebuilding the Inventory module.

## 2.5 Zone Management UI

Provide a dedicated Zone Management page.

Required features:

- List all zones.
- Create a zone.
- Edit zone details.
- Archive a zone.
- Restore an archived zone.
- Search by zone name.
- Filter by environment.
- Filter by zone type.
- Filter by status.
- View components assigned to a zone.

Suggested columns:

| Column | Description |
|---|---|
| Zone Name | Name of the zone |
| Zone Type | Type of infrastructure zone |
| Environment | Production, Staging, etc. |
| Components | Number of assigned components |
| Status | Active / Archived |
| Updated At | Last modification |

The Zone detail view should display its assigned components.

Do not introduce unnecessary dashboard complexity in this phase.

## 2.6 Zone Visualization

Zones must be represented as grouping containers on the topology canvas.

A Zone should visually contain its assigned infrastructure nodes when those nodes are included in the diagram.

Recommended visual characteristics:

- Colored background.
- Subtle border.
- Zone title.
- Optional description.
- Resizable container.
- Collapsible or expandable presentation, if supported without compromising canvas usability.

The visual representation must be consistent with the Zone's configured color.

### Important Separation

Zone data and Zone canvas layout must be stored separately.

For example:

- Zone name and environment belong to the `Zone` entity.
- Zone position and dimensions belong to the diagram-specific representation.

Moving or resizing a Zone on one diagram must not move or resize it on another diagram.

### Diagram Integration

Introduce a `DiagramZone` entity to represent a Zone within an individual diagram.

Suggested fields:

| Field | Description |
|---|---|
| id | Primary identifier |
| diagram_id | Associated diagram |
| zone_id | Referenced infrastructure Zone |
| position_x | Canvas X coordinate |
| position_y | Canvas Y coordinate |
| width | Container width |
| height | Container height |
| visual_settings | Diagram-specific visual configuration |
| created_at | Creation timestamp |
| updated_at | Last modification |

Add an optional `diagram_zone_id` reference to `DiagramNode`.

This allows nodes to be visually grouped inside a Zone container without making the canvas layout the source of truth for infrastructure membership.

A component's actual Zone assignment remains defined by `InfrastructureComponent.zone_id`.

If a diagram includes a component but does not include its assigned Zone, the component must still be displayed. Do not silently hide components because their Zone container is missing.

The UI should provide a clear way to add the relevant Zone container or display the component outside a Zone.

---

# 3. Connection Management

## 3.1 Connection Concept

A Connection represents a documented directional network relationship between two Infrastructure Components.

Example:

```text
APP-SERVER-01
      |
      | TCP : 5432
      v
DB-SERVER-01
```

This means that the application server is documented as initiating a connection toward the database server using TCP port 5432.

The connection definition does not prove that the network path is operational.

Testing will be implemented in Phase 4.

## 3.2 Connection Direction

Every Connection must have:

- Source Component.
- Destination Component.

Direction is mandatory.

Example:

```text
APP → DB
```

and:

```text
DB → APP
```

must be treated as two different Connection definitions.

A successful connection in one direction must never imply that the reverse direction is successful.

The UI must always make direction visually clear through arrows.

## 3.3 Connection Data Model

Create a dedicated `Connection` entity.

| Field | Type | Required | Description |
|---|---|---|---|
| id | UUID | Yes | Primary identifier |
| name | String | No | Optional connection name |
| source_component_id | UUID | Yes | Source component |
| destination_component_id | UUID | Yes | Destination component |
| purpose | String | No | Business or technical purpose |
| description | Text | No | Additional information |
| status | Enum | Yes | Active / Archived |
| created_at | Timestamp | Yes | Creation timestamp |
| updated_at | Timestamp | Yes | Last modification |
| archived_at | Timestamp | No | Archive timestamp |

The Source and Destination must reference existing Infrastructure Components.

### Connection Rules

1. Source and Destination cannot be empty.
2. Source and Destination cannot reference the same component in the initial implementation.
3. Both components must belong to the same environment.
4. Archived components cannot be selected for new active connections.
5. Existing connections must remain visible if a referenced component is archived.
6. Multiple connections between the same pair of components are allowed.
7. The system must not assume that a connection exists simply because two components are visually close or belong to the same Zone.

Do not enforce uniqueness using only the source and destination component IDs. One pair of components may legitimately have several documented relationships.

## 3.4 Connection Protocol and Ports

One Connection may contain multiple protocol/port definitions.

For example:

```text
APP-SERVER-01 → DB-SERVER-01

TCP : 5432
TCP : 6432
```

These port definitions belong to the same documented directional relationship when they share the same purpose and logical connection.

Create a separate `ConnectionPort` entity.

| Field | Type | Required | Description |
|---|---|---|---|
| id | UUID | Yes | Primary identifier |
| connection_id | UUID | Yes | Parent Connection |
| protocol | Enum | Yes | TCP / UDP / ICMP / Other |
| port | Integer | Conditional | Port number |
| description | String | No | Port-specific purpose |
| created_at | Timestamp | Yes | Creation timestamp |
| updated_at | Timestamp | Yes | Last modification |

### Port Validation

- TCP and UDP require a valid port number from 1 to 65535.
- ICMP does not require a port number.
- Other protocol types may use an optional port number.
- Duplicate protocol/port combinations within the same Connection should be prevented.
- Multiple different ports under one Connection must be supported.

Example:

| Protocol | Port | Description |
|---|---:|---|
| TCP | 5432 | PostgreSQL |
| TCP | 6432 | Connection Pooler |
| TCP | 9100 | Custom Service |

Do not hardcode protocol names or port descriptions to specific applications. Users must be able to enter custom descriptions.

## 3.5 Connection Management UI

Provide a dedicated Connection Management page.

Required features:

- List connections.
- Create a connection.
- Edit a connection.
- Archive a connection.
- Restore an archived connection.
- Search by component name, hostname, IP, or connection name.
- Filter by environment.
- Filter by source component.
- Filter by destination component.
- Filter by protocol.
- Filter by port.
- View connection details.

Suggested columns:

| Column | Description |
|---|---|
| Connection | Optional name or source → destination |
| Source | Source component |
| Destination | Destination component |
| Protocol / Ports | Configured protocol and port definitions |
| Environment | Infrastructure environment |
| Status | Active / Archived |
| Updated At | Last modification |

### Connection Detail View

The detail view must display:

**General Information**
- Connection name.
- Purpose.
- Description.
- Environment.
- Status.

**Source**
- Component name.
- Hostname.
- IP addresses.
- Zone.

**Destination**
- Component name.
- Hostname.
- IP addresses.
- Zone.

**Protocol and Ports**
- Protocol.
- Port.
- Description.

**Metadata**
- Created At.
- Updated At.

Do not display a successful/failed network status in this phase. There is no testing data yet.

---

# 4. Topology Canvas Integration

This is one of the most important parts of Phase 3.

Zone and Connection Management must integrate with the existing Phase 1 canvas and Phase 2 inventory.

## 4.1 Add Zone to Canvas

Users must be able to:

1. Select an existing Zone.
2. Add it to the current diagram.
3. Position it on the canvas.
4. Resize it.
5. Move it.
6. Assign existing infrastructure nodes to it visually.

The canvas must not automatically create duplicate Zone entities when adding the same Zone to another diagram.

One Zone may appear in multiple diagrams.

Each diagram maintains its own Zone layout.

## 4.2 Add Connection to Canvas

Users must be able to:

1. Select an existing Connection.
2. Add it to the current diagram.
3. Display its directional relationship.
4. View its protocol and port labels.
5. Open its detail panel by selecting the connection edge.

A Connection should only be added as a visual edge when both endpoint components are represented in the diagram.

If one or both endpoint nodes are missing, display a clear validation message and offer the appropriate action to add the missing components.

Do not silently create duplicate infrastructure components.

## 4.3 Create Connection Directly from Canvas

Users should also be able to create a Connection through the canvas:

1. Select the Connect tool.
2. Select the source component node.
3. Select the destination component node.
4. Open the Connection creation panel.
5. Enter the connection information.
6. Add one or more protocol/port definitions.
7. Save.

After successful creation:

- Create the Connection entity.
- Link the corresponding DiagramEdge to the new Connection.
- Update the topology visualization.
- Invalidate relevant inventory and connection queries.

The canvas must not create a database Connection merely because a user draws a generic visual edge.

Users must explicitly confirm the creation of an infrastructure Connection.

## 4.4 Existing Generic Edges

Phase 1 introduced generic visual edges.

These must continue working.

Add an optional `connection_id` reference to `DiagramEdge`.

```text
DiagramEdge
    |
    | optional
    v
Connection
```

This creates two possible edge types:

**Generic Visual Edge**
- Represents a visual relationship only.
- Has no infrastructure Connection reference.
- Does not imply a documented network relationship.

**Linked Infrastructure Connection**
- References an existing Connection.
- Displays the actual source and destination relationship.
- Can show protocol and port information.
- Can later display network testing results in Phase 4.

Existing generic edges must not be automatically converted into Connections.

## 4.5 Connection Labels

Connection labels must remain readable without cluttering the topology.

Recommended display:

```text
TCP : 5432
```

For multiple ports:

```text
TCP : 5432, 6432
```

If there are too many port definitions, show a compact summary:

```text
TCP : 3 ports
```

The full list must be accessible through the connection detail panel.

The user should be able to configure whether port labels are visible in the current visualization.

---

# 5. Connection and Zone Lifecycle

## 5.1 Zone Archiving

Archiving a Zone must:

- Preserve the Zone record.
- Preserve its component references.
- Preserve its diagram representations.
- Prevent new assignments to the archived Zone.
- Allow restoration.

When restoring a Zone, existing assignments must remain intact.

## 5.2 Connection Archiving

Archiving a Connection must:

- Preserve its Connection record.
- Preserve all ConnectionPort records.
- Preserve diagram references.
- Remove it from normal active-connection selection.
- Allow restoration.

An archived Connection must not be silently deleted from historical diagrams.

The UI should distinguish archived connections from active connections.

## 5.3 Component Archiving

When a referenced component is archived:

- Do not delete its Zone assignment.
- Do not delete Connections referencing it.
- Do not delete DiagramNode references.
- Preserve existing topology visualization.
- Prevent creation of new active Connections using that archived component.

If a Connection references an archived component, mark it as requiring attention in the management UI.

Do not automatically archive all related Connections. This would destroy useful infrastructure documentation.

## 5.4 Deletion Policy

Use archive/restore as the normal lifecycle.

Permanent deletion should only be permitted when the entity has no dependent references, or through a deliberate dependency-aware operation with explicit confirmation.

Do not use cascading deletes for infrastructure records or their historical references.

---

# 6. Visualization Modes Compatibility

Phase 3 must prepare the topology data for the visualization modes defined in the System Implementation Guidelines.

The three modes remain:

### Infrastructure View

Focus:
- Zones.
- Infrastructure components.
- Component hierarchy.
- Environment boundaries.

### Network Flow View

Focus:
- Source and destination.
- Directional arrows.
- Protocols.
- Ports.
- Connection purpose.

### Testing View

Testing View is not implemented in Phase 3.

However, the Connection data model must support future testing information without requiring a redesign.

For now, do not display fabricated test statuses or success/failure colors.

---

# 7. Database Architecture

## 7.1 Required Entities

Phase 3 introduces:

- `Zone`
- `Connection`
- `ConnectionPort`
- `DiagramZone`

Phase 3 modifies:

- `InfrastructureComponent`
- `DiagramNode`
- `DiagramEdge`

## 7.2 Relationship Overview

```text
Zone
 |
 | 1:N
 |
InfrastructureComponent
 |
 | 1:N
 |
DiagramNode
 |
 | N:1
 |
Diagram
```

A Zone can also be represented in multiple diagrams:

```text
Zone
 |
 | 1:N
 |
DiagramZone
 |
 | N:1
 |
Diagram
```

Directional Connections:

```text
InfrastructureComponent
       |
       | Source
       |
       v
   Connection
       |
       | Destination
       v
InfrastructureComponent
       |
       |
       v
 ConnectionPort
       |
       | 1:N
       v
 Protocol / Port Definitions
```

Diagram representation:

```text
Connection
     |
     | 1:N
     |
DiagramEdge
     |
     | N:1
     |
Diagram
```

The relationship between Connection and DiagramEdge must support the same Connection appearing in multiple diagrams.

## 7.3 Data Integrity

Implement:

- Foreign key constraints.
- Database transactions.
- Backend validation.
- Appropriate indexes.
- Environment consistency validation.
- Referential integrity.
- Archive-aware queries.

Suggested indexes:

- `Zone.environment`
- `Zone.status`
- `InfrastructureComponent.zone_id`
- `Connection.source_component_id`
- `Connection.destination_component_id`
- `Connection.status`
- `ConnectionPort.connection_id`
- `ConnectionPort.protocol`
- `ConnectionPort.port`
- `DiagramZone.diagram_id`
- `DiagramZone.zone_id`
- `DiagramEdge.connection_id`

Use Alembic migrations.

Do not recreate the SQLite database to apply Phase 3 changes.

---

# 8. Backend API Specification

Follow the existing FastAPI structure and conventions.

All endpoints should remain under `/api/v1`.

## 8.1 Zone Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/zones` | List zones |
| POST | `/zones` | Create zone |
| GET | `/zones/{id}` | Get zone details |
| PUT | `/zones/{id}` | Update zone |
| POST | `/zones/{id}/archive` | Archive zone |
| POST | `/zones/{id}/restore` | Restore zone |
| GET | `/zones/{id}/components` | List assigned components |

Support filtering, searching, pagination, and sorting where appropriate.

## 8.2 Connection Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/connections` | List connections |
| POST | `/connections` | Create connection |
| GET | `/connections/{id}` | Get connection details |
| PUT | `/connections/{id}` | Update connection |
| POST | `/connections/{id}/archive` | Archive connection |
| POST | `/connections/{id}/restore` | Restore connection |

## 8.3 ConnectionPort Endpoints

Prefer managing ports through the parent Connection API.

Example:

```text
POST /connections
PUT  /connections/{id}
GET  /connections/{id}
```

The request and response schemas should include the associated port definitions.

If separate port endpoints are required by the existing architecture, they must still enforce parent Connection validation and transactional consistency.

## 8.4 Diagram Integration Endpoints

Implement appropriate operations for:

- Adding a Zone to a diagram.
- Removing a Zone representation from a diagram.
- Linking a DiagramNode to a DiagramZone.
- Adding a Connection to a diagram.
- Linking an existing DiagramEdge to a Connection.
- Unlinking a DiagramEdge from a Connection.

Removing a Zone or Connection from a diagram must remove only its diagram representation or reference.

It must not delete the underlying infrastructure entity.

---

# 9. Frontend Architecture

Follow the existing Phase 1 and Phase 2 folder structure.

Suggested modules:

```text
frontend/src/
  features/
    zones/
      components/
      hooks/
      services/
      schemas/
      types/

    connections/
      components/
      hooks/
      services/
      schemas/
      types/

    topology/
      components/
      hooks/
      services/
      types/
```

Use:

- TanStack Query for server-side data.
- Zustand for canvas interaction state.
- React Hook Form for forms.
- Zod for frontend validation.
- Backend validation as the final authority.

Do not store persistent Zone or Connection data exclusively in Zustand.

## 9.1 Properties Panel

The right-side properties panel must adapt to the selected object.

When a Zone is selected, display:
- Zone information.
- Environment.
- Assigned components.
- Visual settings.

When a Connection is selected, display:
- Source component.
- Destination component.
- Protocols and ports.
- Purpose.
- Description.
- Lifecycle status.

When a generic edge is selected, display only its visual properties.

Do not display infrastructure Connection fields for an unlinked generic edge.

---

# 10. Error Handling and Validation

The application must provide clear feedback for the following situations:

- Creating a Zone with a duplicate name in the same environment.
- Assigning a component to a Zone in a different environment.
- Creating a Connection with an archived component.
- Creating a Connection without source or destination.
- Creating a Connection with identical source and destination.
- Entering an invalid TCP/UDP port.
- Adding a Connection to a diagram without both endpoint components.
- Attempting to archive or delete an entity with dependent references.
- Restoring an entity whose related data requires attention.

Errors should explain the problem and, where possible, how to resolve it.

Do not expose raw SQL errors or stack traces to the frontend.

---

# 11. Testing Requirements

## 11.1 Backend Tests

Test at minimum:

**Zone**
- Create Zone.
- Update Zone.
- Archive Zone.
- Restore Zone.
- Duplicate name validation.
- Environment validation.
- Component assignment.
- Zone reference preservation.

**Connection**
- Create Connection.
- Update Connection.
- Archive Connection.
- Restore Connection.
- Source/destination validation.
- Same-environment validation.
- Archived component validation.
- Multiple connections between the same components.
- Multiple protocol/port definitions.
- Invalid port validation.
- Duplicate protocol/port validation.
- Referential integrity.

**Diagram Integration**
- Add Zone to multiple diagrams.
- Add Connection to multiple diagrams.
- Link existing DiagramNode.
- Link existing DiagramEdge.
- Unlink without deleting infrastructure data.
- Preserve existing generic nodes and edges.

## 11.2 Frontend Tests

Test:

- Zone creation and editing.
- Zone selection on canvas.
- Zone resizing and movement.
- Component grouping.
- Connection creation from management page.
- Connection creation from canvas.
- Connection direction rendering.
- Multiple port label rendering.
- Properties panel behavior.
- Archived entity visual distinction.
- Query invalidation and UI updates.

## 11.3 Regression Tests

Phase 0, Phase 1, and Phase 2 functionality must remain operational.

In particular:

- Existing diagrams must load.
- Existing generic nodes must remain editable.
- Existing generic edges must remain functional.
- Infrastructure components must remain accessible.
- Existing component IP addresses must remain intact.
- Existing diagram layouts must not be reset.

---

# 12. Acceptance Criteria

Phase 3 is complete only when all the following conditions are met.

### Zone Management

- [ ] Users can create, view, update, archive, and restore Zones.
- [ ] Zones support all predefined types and custom names.
- [ ] Zones are associated with environments.
- [ ] Components can be assigned to Zones.
- [ ] Environment consistency is enforced.
- [ ] Zones can be represented in multiple diagrams.
- [ ] Zone layout is stored separately for each diagram.
- [ ] Zone membership is not determined by visual proximity.

### Connection Management

- [ ] Users can create, view, update, archive, and restore Connections.
- [ ] Every Connection has a Source and Destination.
- [ ] Direction is represented correctly.
- [ ] Connections support multiple protocol/port definitions.
- [ ] TCP/UDP port validation works.
- [ ] Multiple Connections between the same components are supported.
- [ ] Archived components cannot be used for new active Connections.
- [ ] Existing Connection references are preserved.

### Topology Integration

- [ ] Existing Zones can be added to diagrams.
- [ ] Existing Connections can be added to diagrams.
- [ ] Connections are visually directional.
- [ ] Connection labels display protocol/port information.
- [ ] Generic visual edges remain independent of infrastructure Connections.
- [ ] A Connection can be displayed in multiple diagrams.
- [ ] Removing a diagram representation does not delete its underlying infrastructure entity.
- [ ] Existing Phase 1 and Phase 2 functionality remains operational.

### Architecture

- [ ] Database migrations work without resetting the database.
- [ ] Foreign key constraints are enforced.
- [ ] API validation works.
- [ ] Frontend and backend tests pass.
- [ ] Regression tests pass.

---

# 13. Implementation Instructions for AI Coding Agent

Before making any changes:

1. Inspect the actual repository structure.
2. Read the existing System Implementation Guidelines.
3. Read the Phase 0, Phase 1, and Phase 2 implementation specifications.
4. Inspect existing SQLAlchemy models and Alembic migrations.
5. Inspect existing API conventions and frontend architecture.
6. Inspect how `DiagramNode`, `DiagramEdge`, and `InfrastructureComponent` are currently implemented.
7. Identify any mismatch between this specification and the existing implementation.

Do not assume the repository matches the specifications perfectly.

## Implementation Constraints

- Extend the existing codebase.
- Do not rebuild Phase 1 or Phase 2.
- Do not introduce an alternative frontend or backend architecture.
- Do not replace SQLite.
- Do not reset or recreate the database.
- Do not break existing diagrams.
- Do not introduce network testing functionality.
- Do not implement infrastructure discovery.
- Do not introduce SSH, PAM, or remote command execution.
- Do not silently modify existing infrastructure data.

If an existing design decision conflicts with this specification, explain the conflict and propose the smallest safe migration before implementing it.

## Suggested Implementation Order

1. Database models and migrations.
2. Backend Zone APIs and validation.
3. Zone Management frontend.
4. Infrastructure Component–Zone integration.
5. DiagramZone integration.
6. Backend Connection APIs and validation.
7. ConnectionPort implementation.
8. Connection Management frontend.
9. DiagramEdge–Connection integration.
10. Canvas Zone and Connection interactions.
11. Regression testing and acceptance verification.

Do not automatically continue to Phase 4 after completing this phase.

---

# 14. Phase Boundary

At the end of Phase 3, InfraFlow should be capable of documenting:

- Which infrastructure components exist.
- Which Zone each component belongs to.
- Which components are connected.
- Which direction each Connection represents.
- Which protocols and ports are documented.
- How the infrastructure is organized visually across diagrams.

However, InfraFlow still cannot determine whether those Connections actually work.

That distinction is intentional.

**Phase 3 documents the intended infrastructure relationships. Phase 4 will verify network connectivity.**

The next phase will introduce on-demand ICMP Ping, TCP connectivity testing, Local testing execution, and manual PAM result recording, following the existing System Implementation Guidelines.