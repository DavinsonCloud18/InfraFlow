# InfraFlow — Phase 6: Visualization Modes

**Version:** 1.0  
**Status:** Ready for Implementation  
**Module:** Visualization Modes  
**Depends On:** Phase 0 — Foundation, Phase 1 — Topology Engine, Phase 2 — Infrastructure Inventory Management, Phase 3 — Zone & Connection Management, Phase 4 — Network Connectivity Testing, Phase 5 — Infrastructure Discovery

---

## 1. Objective

Phase 6 introduces multiple visualization modes to the existing InfraFlow Topology Designer.

The objective is to allow users to inspect the same infrastructure topology from different perspectives without duplicating infrastructure data or creating separate diagrams for each perspective.

InfraFlow must support three primary visualization modes:

1. Infrastructure View
2. Network Flow View
3. Testing View

Each mode presents different information and visual emphasis while sharing the same underlying infrastructure entities, diagram structure, and relationships.

### Core Principles

1. **One source of truth:** All modes use the same infrastructure data.
2. **Presentation separation:** Visualization modes must not modify infrastructure entities.
3. **Consistent identity:** The same component, zone, and connection must retain the same identity across modes.
4. **Contextual information:** Each mode emphasizes information relevant to its purpose.
5. **Non-destructive:** Switching modes must never change saved topology data.
6. **User control:** Users can change visibility and filtering without altering the underlying infrastructure.
7. **Clear status semantics:** Visual indicators must not imply more certainty than the underlying data supports.

---

## 2. Visualization Modes

### 2.1 Infrastructure View

**Purpose:** Understand the overall infrastructure structure and component placement.

This is the default topology visualization mode.

It focuses on:

- Infrastructure Zones.
- Infrastructure Components.
- Component types.
- Environment.
- Logical grouping.
- Component identity.
- Documented infrastructure relationships.

#### Visual Representation

Components should use distinct visual styles or icons based on their component type.

Examples:

| Component Type | Suggested Visual Representation |
|---|---|
| Application Server | Application/server icon |
| Web Server | Web/server icon |
| Database Server | Database icon |
| Load Balancer | Load balancer icon |
| Firewall | Firewall icon |
| Router | Router icon |
| Switch | Network switch icon |
| Reverse Proxy | Proxy icon |
| Cache Server | Cache icon |
| Monitoring Server | Monitoring icon |
| External Service | External service icon |
| Custom | Generic component icon |

Zones should be represented as visual containers with their configured names and colors.

Examples:

- Internet
- DMZ
- Web Zone
- Application Zone
- Database Zone
- Internal Zone
- Monitoring Zone
- External Zone

The visual layout should communicate infrastructure organization without implying that visual grouping is equivalent to a real network security boundary.

#### Component Display Information

The component node should support configurable display fields:

- Component name.
- Hostname.
- Primary IP address.
- Component type.
- Environment.

Not every field needs to be visible simultaneously. Provide a display configuration to manage information density.

#### Connection Representation

Connections are displayed as directional relationships between components.

The Infrastructure View should prioritize overall structure rather than detailed network testing information.

Connection labels should remain compact and should not overwhelm the diagram.

Detailed connection information remains available through the connection properties panel.

---

### 2.2 Network Flow View

**Purpose:** Understand documented communication paths between infrastructure components.

This mode emphasizes directional connections, protocols, and ports.

It should help users answer questions such as:

- Which application server connects to which database?
- Which components communicate with external services?
- Which ports are documented between two components?
- What are the documented inbound and outbound communication paths?

#### Visual Representation

Connections should become the primary visual element.

Each connection must clearly communicate:

- Source component.
- Destination component.
- Direction.
- Protocol.
- Port information.

Example:

`APP-SERVER-01 ─────▶ DB-SERVER-01`

Connection label:

`TCP : 5432`

The arrow direction must always represent the documented source-to-destination relationship.

#### Multiple Ports

A single Connection may contain multiple ConnectionPorts.

When multiple ports exist, avoid displaying every port as a separate overlapping label.

Use a compact representation, such as:

`TCP : 443, 8443`

For a larger number of ports, display a summarized label:

`TCP · 4 ports`

The full port list must remain accessible through the connection detail panel.

#### Flow Filters

Users should be able to filter the topology by:

- Protocol.
- Port.
- Source component.
- Destination component.
- Source Zone.
- Destination Zone.
- Environment.
- Connection status.

Filtering should affect only the current visualization.

It must not delete, archive, or modify Connection records.

#### Directional Clarity

The Network Flow View must distinguish:

- Inbound connections.
- Outbound connections.
- Bidirectional communication documented as two directional Connections.

Do not automatically convert two opposite directional Connections into one bidirectional Connection.

Each direction must remain independently documented and testable.

---

### 2.3 Testing View

**Purpose:** Understand the latest applicable connectivity testing observations across the topology.

This mode emphasizes the testing state of documented Connections and their individual ports.

It should help users identify:

- Which connections have been tested.
- Which connections are verified.
- Which connections have failed.
- Which connections have not been tested.
- Which results are indirect or inconclusive.
- When the last applicable test was executed.

#### Connection Status

The Testing View must use the testing logic established in Phase 4.

Supported visual states:

| State | Visual Indicator | Meaning |
|---|---|---|
| Verified | Green solid line | Latest applicable test succeeded. |
| Failed | Red dashed line | Latest applicable test failed. |
| Untested | Grey dashed line | No applicable test exists. |
| Error / Unknown | Amber line or marker | Test result is inconclusive or execution encountered an error. |
| Indirect Observation | Blue secondary marker | A test exists but its execution origin does not establish the documented source-to-destination path. |

These indicators must be derived from backend testing summaries rather than independently calculated by the frontend.

#### Testing Status Rules

The visualization must respect Phase 4 applicability rules.

Examples:

**Scenario A — Direct Success**

- Documented Connection: APP → DB
- Execution Origin: APP
- Result: Success

Display: Verified.

**Scenario B — Direct Failure**

- Documented Connection: APP → DB
- Execution Origin: APP
- Result: Failed

Display: Failed.

**Scenario C — Indirect Success**

- Documented Connection: APP → DB
- Execution Origin: InfraFlow Host
- Result: Success

Display: Indirect Observation, not Verified.

**Scenario D — No Test History**

- Documented Connection: APP → DB
- No applicable test exists.

Display: Untested.

A successful test from an unrelated execution origin must never turn a Connection green.

#### Multiple Ports

Testing status must be evaluated per ConnectionPort.

For example:

| Connection | Port | Latest Applicable Result |
|---|---:|---|
| APP → DB | TCP 5432 | Success |
| APP → DB | TCP 5433 | Failed |
| APP → DB | TCP 6432 | No Test |

The Connection summary should display:

**Partially Verified**

The connection must not be displayed as fully verified merely because one of its ports succeeded.

The summary must follow the authoritative Phase 4 testing-summary rules.

#### Testing Information

Selecting a Connection should display:

- Source component.
- Destination component.
- Protocol and port.
- Testing status.
- Latest applicable result.
- Execution method: Local or PAM.
- Execution origin.
- Actual Tested At timestamp.
- Response time, if available.
- Test history.
- Action to initiate another test.

The `Updated At` timestamp must never be presented as the test execution timestamp.

---

## 3. Shared Topology Data

All visualization modes must use the existing topology and infrastructure data.

The following entities remain shared:

- Diagram
- DiagramNode
- DiagramEdge
- DiagramAnnotation
- DiagramZone
- InfrastructureComponent
- ComponentIPAddress
- Zone
- Connection
- ConnectionPort
- NetworkTest

### Data Relationship

Visualization modes must not create separate copies of:

- Infrastructure Components.
- Zones.
- Connections.
- Connection Ports.
- Network Test records.

A single Connection must be represented consistently in all applicable modes.

A single InfrastructureComponent must retain the same identity regardless of the selected mode.

### Important Separation

The following distinction must be preserved:

| Data | Responsibility |
|---|---|
| Infrastructure entities | Describe real or documented infrastructure. |
| Diagram entities | Describe how infrastructure is arranged in a particular diagram. |
| Network test records | Describe actual testing observations. |
| Visualization mode | Controls how existing information is presented. |

Switching modes must not update the underlying entities or testing records.

---

## 4. Mode Switching Behavior

The main topology workspace must provide a clear mode selector.

Suggested UI:

- Infrastructure
- Network Flow
- Testing

Switching between modes should be immediate and must not require a page reload.

### 4.1 Preserve Diagram Layout

Switching modes must preserve:

- Node positions.
- Node dimensions.
- Zone positions.
- Zone dimensions.
- Connection relationships.
- Diagram annotations.
- Component associations.

The mode selector must not create another diagram or another set of node positions.

### 4.2 Preserve Selection

If the selected component or connection is visible in the new mode, preserve its selection where practical.

If the selected object is hidden by the new mode or active filters, clear its selection and explain why the object is no longer visible when necessary.

### 4.3 Preserve Filters Appropriately

Each mode may maintain its own temporary filters.

For example:

- Infrastructure View: component type and environment.
- Network Flow View: protocol, port, and direction.
- Testing View: testing status and execution method.

Changing modes should not unexpectedly apply filters from another mode.

Provide a clear action to reset filters.

---

## 5. Visibility and Display Configuration

Users should be able to customize the amount of information displayed.

### 5.1 Component Labels

Configurable display options:

- Component name.
- Hostname.
- IP address.
- Component type.
- Environment.

### 5.2 Connection Labels

Configurable display options:

- Connection name.
- Protocol.
- Port.
- Connection status.

### 5.3 Zone Display

Configurable options:

- Zone name.
- Zone type.
- Environment.
- Zone color.
- Zone boundary visibility.

### 5.4 Display Configuration Scope

Display configuration should be treated as presentation state.

The initial implementation may maintain mode-specific display preferences locally or as diagram-level preferences, following the existing application persistence architecture.

Do not introduce a separate visualization database.

Display preferences must not overwrite InfrastructureComponent or Connection information.

---

## 6. Filtering and Search

Each visualization mode should support contextual filtering.

### Infrastructure View

- Component type.
- Environment.
- Zone.
- Active or archived status.

### Network Flow View

- Protocol.
- Port.
- Source component.
- Destination component.
- Source Zone.
- Destination Zone.
- Connection status.

### Testing View

- Verified.
- Failed.
- Untested.
- Error / Unknown.
- Indirect Observation.
- Execution method.
- Tested date range.

### Search

The topology search should support:

- Component name.
- Hostname.
- IP address.
- Zone name.
- Connection name.

Search should highlight matching objects and provide a way to navigate to the selected object.

Search and filtering must not modify saved infrastructure records.

---

## 7. Context-Sensitive Properties Panel

The existing right-side properties panel should adapt to the selected object and active visualization mode.

The panel must continue to use the same underlying entities.

### Infrastructure View

Prioritize:

- Component identity.
- Component type.
- IP addresses.
- Environment.
- Zone.
- Technical specifications.
- Ownership and description.

### Network Flow View

Prioritize:

- Source.
- Destination.
- Direction.
- Protocol.
- Ports.
- Connection description.

### Testing View

Prioritize:

- Latest applicable testing status.
- Individual port results.
- Execution method.
- Execution origin.
- Tested At.
- Historical test records.
- Run Test action.

The properties panel must not duplicate the underlying data or introduce conflicting representations.

---

## 8. Topology Visual Consistency

All modes must maintain consistent visual identity.

### 8.1 Components

A component must retain its identifying icon and name across modes.

Its visual emphasis may change, but its identity must remain recognizable.

### 8.2 Zones

Zone boundaries and colors should remain consistent across modes unless the user explicitly changes the display configuration.

### 8.3 Connections

Connection direction must remain consistent across modes.

Only the visual style, labels, and information density may change.

### 8.4 Color Semantics

Use consistent color semantics throughout the application.

In particular:

- Green: successful applicable test.
- Red: failed applicable test.
- Grey: untested.
- Amber: error or unknown.
- Blue: indirect observation.

Do not reuse these testing colors to represent unrelated infrastructure categories in a way that causes ambiguity.

Component types should primarily use icons and neutral styling rather than competing with testing-status colors.

---

## 9. Discovery Results and Visualization

Phase 5 Discovery results must remain distinct from official infrastructure topology.

The initial implementation should not automatically display every discovered host as an InfrastructureComponent.

Only imported or linked inventory records should appear as official infrastructure components.

If discovery-related information is shown in the topology workspace, it must be clearly identified as a discovery observation rather than an established infrastructure relationship.

A future discovery overlay may be considered, but it is not required for Phase 6.

---

## 10. Export Compatibility

Phase 6 must prepare visualization modes for the upcoming Export & Printing phase.

The architecture must allow an export operation to specify:

- Diagram.
- Visualization mode.
- Active filters.
- Display configuration.

The export renderer must use the same visual semantics as the interactive topology.

However, actual PNG, JPEG, and PDF export implementation remains outside Phase 6 and belongs to Phase 7.

Do not implement a separate export renderer in this phase unless a small internal abstraction is necessary to prevent architectural rework.

---

## 11. Backend and Frontend Responsibilities

### Frontend

The frontend is responsible for:

- Mode selection.
- Visual presentation.
- Mode-specific labels.
- Filtering and search interactions.
- Display preferences.
- Context-sensitive properties panels.
- Highlighting and selection behavior.

### Backend

The backend remains responsible for:

- Providing infrastructure data.
- Providing connection and port data.
- Providing authoritative testing summaries.
- Applying Phase 4 applicability rules.
- Providing filtered or aggregated data where necessary.

The frontend must not independently reconstruct the authoritative testing state from raw historical records.

### Suggested API Integration

Reuse existing endpoints wherever possible.

Potential additional read-only endpoints may include:

- `GET /api/v1/diagrams/{id}/visualization`
- `GET /api/v1/diagrams/{id}/visualization/testing-summary`

These are suggestions, not mandatory new endpoints.

Avoid introducing redundant API routes if the existing Phase 1–5 APIs already provide the required information.

---

## 12. Performance Requirements

Visualization modes must remain responsive for diagrams with a large number of nodes and connections.

Requirements:

- Avoid unnecessary React Flow rerenders.
- Avoid recalculating unchanged node and edge data.
- Use memoized selectors and derived data where appropriate.
- Load testing summaries efficiently.
- Avoid individual API calls for every connection when a batch summary is possible.
- Keep mode switching responsive.
- Do not perform network tests during rendering.
- Do not execute discovery during rendering.
- Avoid expensive layout recalculation when changing modes.

Performance targets should be validated against representative diagrams rather than relying on arbitrary node-count assumptions.

---

## 13. Testing Requirements

### Unit Tests

- Mode-specific node presentation.
- Mode-specific edge presentation.
- Connection label formatting.
- Multi-port label formatting.
- Testing status mapping.
- Indirect observation handling.
- Partial verification handling.
- Filter logic.
- Search matching.
- Display preference handling.

### Integration Tests

- All modes use the same infrastructure records.
- Switching modes preserves node positions.
- Switching modes preserves connections.
- Switching modes does not modify infrastructure entities.
- Testing View uses authoritative backend summaries.
- Indirect tests do not appear as verified.
- Multi-port testing status is correctly summarized.
- Discovery-only hosts are not displayed as official inventory components.
- Archived components and connections are handled consistently.

### Regression Tests

Verify that Phase 0–5 functionality remains intact:

- Diagram persistence.
- Component inventory.
- Zone management.
- Connection management.
- Network testing.
- Discovery sessions.
- Discovery import.
- Existing diagram relationships.

---

## 14. Acceptance Criteria

Phase 6 is complete when:

- [ ] Users can switch between Infrastructure View, Network Flow View, and Testing View.
- [ ] All modes use the same underlying infrastructure data.
- [ ] Switching modes does not create duplicate infrastructure records.
- [ ] Switching modes preserves diagram layout.
- [ ] Infrastructure View displays components and zones clearly.
- [ ] Network Flow View emphasizes directional connections.
- [ ] Network Flow View supports protocol and port labels.
- [ ] Testing View displays authoritative connection testing states.
- [ ] Multi-port connections display correct aggregate testing status.
- [ ] Indirect observations are visually distinguishable.
- [ ] Untested connections are clearly identified.
- [ ] Users can filter and search within each mode.
- [ ] Properties panels adapt to the selected mode.
- [ ] Visual color semantics remain consistent.
- [ ] Discovery-only results are not mistaken for official infrastructure.
- [ ] No testing or discovery operation is triggered by mode switching.
- [ ] Existing Phase 0–5 functionality remains intact.

---

## 15. Implementation Instructions for the Coding Agent

Before modifying code:

1. Inspect the actual repository state.
2. Read the System Implementation Guidelines.
3. Read Phase 0–5 specifications.
4. Inspect the existing React Flow implementation.
5. Inspect current node, edge, zone, and annotation models.
6. Inspect existing component and connection APIs.
7. Inspect Phase 4 testing-summary implementation.
8. Confirm that the frontend can consume authoritative testing summaries efficiently.
9. Identify existing display preferences and state-management conventions.

### Implementation Rules

- Do not rebuild the Topology Engine.
- Do not create separate diagrams for each visualization mode.
- Do not duplicate InfrastructureComponent or Connection records.
- Do not modify existing network testing semantics.
- Do not execute tests or discovery during visualization.
- Do not change persisted node positions when switching modes.
- Do not introduce a separate database.
- Do not implement PNG, JPEG, or PDF export in this phase.
- Do not implement a discovery overlay unless explicitly approved.
- Preserve backward compatibility with existing diagrams and data.

If an existing implementation conflicts with this specification, document the discrepancy and propose a compatible solution before making destructive changes.

Implement Phase 6 only. Do not automatically proceed to Phase 7.

---

## 16. Final Product Definition

After Phase 6, InfraFlow will provide three complementary perspectives of the same infrastructure topology:

**Infrastructure View** — Understand what infrastructure exists and how it is organized.

**Network Flow View** — Understand how infrastructure components are documented to communicate.

**Testing View** — Understand which documented communication paths have been tested and what the latest applicable observations indicate.

The central design principle is:

**One infrastructure model, multiple visualization perspectives, no duplicated source of truth.**