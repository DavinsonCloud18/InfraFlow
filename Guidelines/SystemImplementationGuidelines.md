# InfraFlow — System Implementation Guidelines

**Document Version:** 1.0  
**Status:** Baseline — Development Standard  
**Project Type:** Local-First Infrastructure Visualization & Connectivity Testing Workbench

---

## 1. Project Overview

### 1.1 Purpose

InfraFlow is a local-first desktop-oriented web application designed to help infrastructure engineers and performance testers visualize, document, organize, and verify infrastructure environments.

The application provides a centralized workspace for:

- Visualizing infrastructure topology.
- Managing infrastructure components and their specifications.
- Defining network zones and infrastructure relationships.
- Documenting directional network connections.
- Performing on-demand connectivity tests.
- Maintaining historical test records.
- Exporting infrastructure diagrams and documentation.

### 1.2 Core Philosophy

All implementation decisions must follow these principles:

1. **Visual First:** Infrastructure topology is the primary interface, not a secondary visualization.
2. **Documentation First:** Infrastructure information must remain useful even when no connectivity test has been performed.
3. **On-Demand Testing:** Network testing only occurs when explicitly initiated by the user.
4. **Historical Integrity:** Historical test records must never be silently overwritten.
5. **Separation of Concerns:** Infrastructure definitions, visual layouts, and test results must remain logically independent.
6. **Local-First:** The application must work without cloud services, mandatory authentication, or internet connectivity.
7. **Security by Design:** Every feature that interacts with the operating system or network must be designed with security restrictions.
8. **Maintainability:** Code must be modular, readable, testable, and consistent.
9. **Progressive Extensibility:** New capabilities must be added without unnecessarily restructuring existing modules.

---

## 2. Implementation Governance

### 2.1 Source of Truth

The following documents define the project's implementation authority:

- System Implementation Guidelines.
- Tech Stack & Architecture Specification.
- Approved feature specifications and implementation phases.

When implementation requirements conflict:

1. Explicitly approved requirements take precedence over assumptions.
2. System Implementation Guidelines take precedence over individual implementation preferences.
3. Architecture decisions must remain consistent with both documents.
4. Any proposed deviation must be explained and approved before implementation.

### 2.2 Implementation Rules

- Do not implement features outside the approved scope.
- Do not silently change established business rules.
- Do not introduce new dependencies without explaining their purpose.
- Do not replace an existing technology without evaluating the impact.
- Do not duplicate existing functionality.
- Do not create unnecessary abstractions or premature optimization.
- Do not modify unrelated modules when implementing a feature.
- Do not remove existing functionality to simplify implementation.
- Do not assume an implementation is complete merely because the UI appears functional.

### 2.3 Change Management

For every significant feature or architectural change:

1. Inspect the existing implementation.
2. Identify affected modules and dependencies.
3. Review compatibility with existing data.
4. Define expected behavior and edge cases.
5. Implement the change.
6. Run relevant tests.
7. Verify that existing functionality remains intact.
8. Update technical documentation when necessary.

Database migrations must be used for schema changes. Existing user data must not be discarded during upgrades.

---

## 3. Security Standards

Security must be considered part of every feature, not an optional final step.

### 3.1 Local Application Security

- The backend must bind to `127.0.0.1` by default.
- Do not expose the backend to external network interfaces by default.
- Restrict API access to the intended local frontend origin.
- Validate incoming requests on the backend.
- Never trust frontend validation as the only security control.
- Avoid exposing internal filesystem paths or sensitive runtime information in API responses.
- Do not enable unrestricted remote access without an explicit security design.

### 3.2 Network Testing Security

Network testing is a sensitive capability because it interacts with real infrastructure.

The following rules are mandatory:

- Tests must only be initiated by explicit user action.
- No background scanning, automatic discovery loops, or periodic testing.
- Do not execute arbitrary shell commands supplied by users.
- Do not use `shell=True` when executing operating-system commands.
- Validate IP addresses, hostnames, ports, and timeout values.
- Restrict testing to supported ICMP and TCP connectivity operations.
- Apply reasonable timeout and concurrency limits.
- Prevent unbounded requests or excessive resource consumption.
- Do not implement arbitrary port scanning.
- Do not execute remote commands.
- Do not store credentials for SSH, PAM, or other remote access systems.

Local connectivity tests must run through the backend, not directly through browser JavaScript.

### 3.3 ICMP Testing

- Use a controlled operating-system-specific implementation.
- Avoid constructing shell commands from untrusted input.
- Validate the target before execution.
- Apply a configurable but bounded timeout.
- Normalize operating-system-specific results into a consistent application response.

### 3.4 TCP Connectivity Testing

- Use Python socket functionality.
- Use explicit connection timeouts.
- Close sockets and release resources after every test.
- Validate destination IP/hostname and port.
- Distinguish connection refusal, timeout, DNS resolution failure, and other execution errors.

### 3.5 Data Security

- Never store passwords, SSH credentials, PAM credentials, private keys, or authentication tokens.
- Avoid storing sensitive information in application logs.
- Protect database writes against partial or inconsistent updates.
- Use parameterized SQL queries through the ORM.
- Validate imported JSON files before modifying application data.
- Do not deserialize untrusted data using unsafe mechanisms such as unrestricted pickle deserialization.

### 3.6 Import and Export Security

- Validate imported file structure, data types, IDs, and relationships.
- Reject malformed or unsupported project files.
- Apply reasonable file-size and resource limits.
- Preview imported changes before applying them.
- Do not silently overwrite existing project data.
- Allow users to hide sensitive information such as IP addresses when exporting diagrams.

---

## 4. Data Integrity and Consistency

### 4.1 Database as the Source of Truth

SQLite is the authoritative persistent data store.

All persistent infrastructure data must be stored through the backend and database layer.

Do not maintain separate JSON files as competing sources of truth.

JSON may be used for:

- Project import/export.
- Temporary interchange.
- Configuration where appropriate.
- Data transfer between modules.

### 4.2 Entity Separation

Maintain clear separation between:

- Infrastructure components.
- Infrastructure zones.
- Network connections.
- Network test executions.
- Diagram layouts.
- Drawing annotations.
- Application settings.

Visual representation must not become the only place where infrastructure information exists.

### 4.3 Stable Identification

- Every persistent entity must have a stable unique identifier.
- IP addresses must never be used as primary identifiers.
- Component names and IP addresses may change without changing the entity identity.
- Connections must reference component IDs.
- Historical test records must preserve the identity and relevant target information used during execution.

### 4.4 Historical Integrity

- Every test execution creates a new historical record.
- Existing test records must never be silently overwritten.
- Editing a connection must not modify previous test results.
- Editing a historical record must not change its original execution timestamp.
- `Tested At` and `Updated At` must be separate fields.
- Test source must be recorded independently from test result.

### 4.5 Transaction Management

- Use database transactions for logically related changes.
- A failed multi-step operation must not leave partially updated data.
- Enable SQLite foreign-key enforcement.
- Define appropriate deletion and archival policies.
- Use migrations for all database schema modifications.

### 4.6 Data Deletion

Deleting an infrastructure component must not silently destroy its historical test records.

The implementation must define how dependent connections and historical records are handled.

Prefer explicit archival, soft deletion, or controlled dependency handling over uncontrolled cascading deletion.

---

## 5. Infrastructure Management Rules

### 5.1 Infrastructure Components

Supported component types may include:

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
- Custom Component

Each component should support relevant attributes, including:

- Name
- Hostname
- IP address or addresses
- Operating system
- CPU
- Memory
- Storage
- Environment
- Infrastructure zone
- Function or purpose
- Owner
- Description

Not every attribute must be mandatory.

The data model must allow component types to evolve without requiring unrelated structural changes.

### 5.2 Infrastructure Zones

Zones are logical groupings used to organize infrastructure topology.

Examples:

- Internet
- DMZ
- Internal Server Farm
- Database Zone
- Monitoring Zone
- External Services
- Custom Zones

Zones are visualization and documentation constructs. They do not enforce actual network security boundaries.

### 5.3 Connections

A network connection represents a documented directional relationship between two infrastructure components.

Every connection must define:

- Source component.
- Destination component.
- Protocol.
- One or more destination ports where applicable.
- Description.
- Optional purpose or business context.

Direction is important.

A successful APP → DB test does not imply DB → APP connectivity.

A documented connection may exist without having any test history.

---

## 6. Network Testing Rules

### 6.1 Supported Test Types

Initial implementation:

- ICMP Ping.
- TCP Port Connectivity.

Do not implement SSH, remote command execution, packet capture, or deep packet inspection.

### 6.2 Execution Sources

InfraFlow supports two ways of recording test results:

**Local Test**

- Executed by the InfraFlow backend.
- Runs from the machine hosting the backend.
- Supports ICMP and TCP connectivity tests.

**PAM / External Test**

- Executed manually outside InfraFlow.
- User accesses the external testing environment independently.
- User manually records the result in InfraFlow.
- InfraFlow does not connect to PAM or store PAM credentials.

Execution source and result must remain separate fields.

### 6.3 Test Result Classification

The application must distinguish:

- Success.
- Failed.
- Timeout.
- Execution Error.
- Manually Recorded Result.

A test execution error must not automatically be interpreted as proof that a server is offline.

### 6.4 Server Availability vs Connection Status

These are different concepts.

**Server Availability**

Indicates whether a particular server responds to its selected availability check.

**Connection Status**

Indicates whether a particular directional connection was successfully tested.

A server can be available while a specific connection to another server fails.

### 6.5 Connection States

A connection may have these states:

1. **Documented / Untested:** No applicable test history exists.
2. **Verified:** The latest applicable test succeeded.
3. **Failed:** The latest applicable test failed.

Execution errors and incomplete tests must be handled separately rather than incorrectly classified as successful or failed connectivity.

The UI must clearly distinguish the absence of test evidence from a failed test.

---

## 7. Visualization and Interaction Standards

### 7.1 Primary Interface

The topology canvas is the primary application workspace.

It must support:

- Drag and drop.
- Component selection.
- Multi-selection.
- Move and resize where appropriate.
- Create and edit connections.
- Directional arrows.
- Pan and zoom.
- Grid and alignment assistance.
- Undo and redo.
- Duplicate and delete.
- Text annotations.
- Shapes and freehand drawing.
- Minimap for large topologies.

### 7.2 Visualization Modes

All modes must use the same underlying infrastructure data.

**Infrastructure View**

Focuses on zones, devices, components, and hierarchy.

**Network Flow View**

Focuses on directional connections, protocols, and ports.

**Testing View**

Focuses on test results, test source, and last-tested information.

Switching visualization modes must not duplicate or modify infrastructure records.

### 7.3 Visual Consistency

Use consistent colors, icons, spacing, typography, and interaction behavior.

Initial connection visual conventions:

- Green solid: Latest applicable test successful.
- Red dashed: Latest applicable test failed.
- Grey dashed: Documented but untested.
- Neutral indicator: No conclusive latest test result, such as an execution error.

Never communicate status through color alone. Use labels, icons, or tooltips as well.

### 7.4 Contextual Properties

Selecting a component, zone, or connection must display the relevant properties in a context-sensitive panel.

Users should not need to navigate away from the topology canvas for routine inspection or editing.

### 7.5 Visual Layout vs Infrastructure Data

Canvas position, dimensions, visual grouping, and annotation coordinates must be stored separately from the underlying infrastructure entity definitions.

Moving a component on the canvas must not change its IP address, infrastructure identity, or network relationships.

---

## 8. Export and Documentation Standards

The application must support:

- PNG.
- JPEG/JPG.
- PDF.
- JSON project export/import.

Export options should include:

- Entire topology.
- Selected zones.
- Selected components and their connections.
- Current visualization mode.
- Optional title and environment.
- Optional IP visibility.
- Optional legend and connection labels.

Exported diagrams must:

- Preserve node positions and dimensions.
- Preserve directional arrows.
- Preserve zone boundaries.
- Avoid clipping labels and components.
- Maintain readable text at the selected output size.
- Use appropriate scaling and margins.

Export must render the actual topology, not simply capture the entire application interface.

PDF output must support appropriate paper orientation and scaling for documentation and printing.

---

## 9. Performance and Scalability

### 9.1 General Performance

- Avoid unnecessary frontend re-rendering.
- Avoid unnecessary database queries.
- Use pagination or controlled loading for large historical datasets.
- Use database indexes for frequently queried fields.
- Avoid loading all historical test records when only the latest result is required.
- Keep long-running network operations bounded by timeouts.
- Avoid blocking the main frontend interaction thread.

### 9.2 Canvas Performance

- Use efficient rendering strategies.
- Avoid excessive DOM elements for visual effects.
- Consider rendering optimization when topology size increases.
- Keep annotations and infrastructure entities logically separated.
- Do not impose arbitrary low component limits without performance testing.

### 9.3 Database Performance

- Use SQLite indexes where justified.
- Keep database transactions short.
- Avoid unnecessary writes during canvas interactions.
- Do not save every pointer movement directly to the database.
- Persist meaningful layout changes using controlled updates.
- Use WAL mode where appropriate and validate its operational behavior for the local application.

### 9.4 Extensibility

The application architecture should allow future additions such as:

- Additional network test types.
- Infrastructure discovery.
- Additional export formats.
- More visualization modes.
- Larger infrastructure inventories.
- Optional project management capabilities.

These capabilities must not be implemented until explicitly approved.

---

## 10. Error Handling and Logging

- Every backend operation must handle expected errors.
- API responses must use consistent error structures.
- Frontend errors must be understandable to users.
- Technical logs must provide enough context for troubleshooting.
- Never expose stack traces or internal implementation details directly to ordinary users.
- Avoid logging sensitive information.
- Distinguish validation errors, network errors, database errors, and unexpected application errors.

A failed operation must not silently appear successful.

---

## 11. Testing and Quality Assurance

Every implementation phase must include relevant testing.

### Frontend

- Component tests.
- Interaction tests.
- Form validation tests.
- State-management tests.
- Visualization and layout tests.

### Backend

- API tests.
- Service-layer tests.
- Database tests.
- Network-testing tests.
- Input-validation tests.
- Error-handling tests.

### Integration

Verify that:

- Infrastructure data persists correctly.
- Connections reference valid components.
- Historical tests remain unchanged after editing connections.
- Visualization modes use consistent underlying data.
- Exported diagrams match the intended topology.
- Imported projects preserve valid relationships.
- Network testing does not block unrelated application operations.

### Regression Testing

Every meaningful change must be checked against previously working functionality.

Do not consider a phase complete until its acceptance criteria and regression checks pass.

---

## 12. User Experience Standards

- Prefer clear and predictable interactions.
- Avoid unnecessary confirmation dialogs.
- Require confirmation for destructive or potentially irreversible actions.
- Use consistent terminology throughout the application.
- Provide clear loading, empty, success, and error states.
- Keep the topology canvas as the primary workspace.
- Avoid overwhelming users with excessive information at once.
- Use contextual details and expandable panels when appropriate.

---

## 13. Explicitly Excluded Features

The following are outside the initial project scope:

- SSH integration.
- PAM integration.
- Remote command execution.
- Credential management.
- Continuous network monitoring.
- Periodic automatic testing.
- Automatic unrestricted port scanning.
- Packet capture.
- Deep packet inspection.
- Traffic interception.
- Replacing Grafana or Prometheus.
- Mandatory login.
- Cloud synchronization.
- Multi-user collaboration.
- Automatic infrastructure changes.

Any future inclusion requires explicit scope approval and security review.

---

## 14. Definition of Done

A feature is considered complete only when:

1. It satisfies its approved requirements.
2. It follows the established architecture.
3. It preserves existing data integrity.
4. It has appropriate validation and error handling.
5. It passes relevant tests.
6. It does not introduce known regressions.
7. It follows the security requirements.
8. Its user-facing behavior is consistent.
9. Its documentation is updated when necessary.

**Final Principle:** Build InfraFlow as a secure, maintainable, local-first infrastructure workbench. Prioritize correctness, clarity, data integrity, and practical usability over unnecessary complexity.