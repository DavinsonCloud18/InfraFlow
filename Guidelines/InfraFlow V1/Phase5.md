# InfraFlow — Phase 5: Infrastructure Discovery

**Version:** 1.0  
**Status:** Ready for Implementation  
**Module:** Infrastructure Discovery  
**Depends On:** Phase 0 — Foundation, Phase 1 — Topology Engine, Phase 2 — Infrastructure Inventory Management, Phase 3 — Zone & Connection Management, Phase 4 — Network Connectivity Testing

---

## 1. Objective

Phase 5 introduces an on-demand Infrastructure Discovery capability to InfraFlow.

The purpose is to help users discover potentially existing infrastructure components within an explicitly defined network scope, review the discovery results, and selectively import approved components into the Infrastructure Inventory.

Infrastructure Discovery should reduce manual inventory creation while maintaining user control over which infrastructure information becomes part of the official InfraFlow inventory.

### Core Principles

1. **On-demand only:** Discovery runs only when explicitly initiated by the user.
2. **Explicit authorization:** Users must confirm that they are authorized to scan the specified network scope.
3. **Scope-limited:** Discovery must operate only within explicitly defined targets.
4. **Review before import:** Discovery results must never automatically become inventory records.
5. **Non-destructive:** Existing inventory records must never be silently overwritten.
6. **Auditable:** Every discovery session and its results must be retained.
7. **Conservative:** Discovery should prioritize minimal network impact over scan speed or broad detection capabilities.

---

## 2. Scope

### 2.1 Included Features

- Create and manage discovery sessions.
- Define discovery targets using individual IP addresses or explicitly specified CIDR ranges.
- Perform basic host availability discovery.
- Perform TCP connectivity checks against user-selected ports.
- Classify discovered hosts based on observed responses.
- Display discovery progress and results.
- Review, edit, exclude, and selectively import discovered components.
- Detect potential matches with existing Infrastructure Inventory records.
- Retain discovery session history.
- Cancel an active discovery session.

### 2.2 Explicitly Excluded Features

The following capabilities are outside the scope of Phase 5:

- Continuous network monitoring.
- Scheduled or recurring discovery.
- Automatic background scanning.
- Unrestricted network scanning.
- Automatic scanning of an entire corporate network.
- Vulnerability scanning.
- Exploit testing.
- Password or credential-based discovery.
- SSH integration.
- Remote command execution.
- PAM integration.
- OS fingerprinting or aggressive device fingerprinting.
- Stealth scanning or firewall evasion.
- Packet capture and deep packet inspection.
- Automatic modification of existing inventory records.
- Automatic creation of Connections based solely on discovered hosts.
- Automatic creation of Zones.
- Automatic network topology inference presented as verified fact.

---

## 3. Discovery Workflow

The discovery process must follow this sequence:

1. User opens Infrastructure Discovery.
2. User creates a new Discovery Session.
3. User defines the target scope.
4. User selects discovery methods and permitted TCP ports.
5. InfraFlow validates the scope and displays a scan summary.
6. User explicitly confirms authorization and starts discovery.
7. Backend executes the discovery process.
8. InfraFlow collects and classifies the results.
9. User reviews discovered hosts and potential inventory matches.
10. User selects which results should be imported.
11. InfraFlow creates approved Infrastructure Inventory records.
12. Discovery session and its results remain available in history.

**Important:** Starting a discovery session must never implicitly authorize a larger scope than the user explicitly defined.

---

## 4. Discovery Configuration

### 4.1 Target Scope

Users can specify targets using:

- Individual IPv4 addresses.
- Individual IPv6 addresses.
- Explicit CIDR network ranges, subject to validation and configured limits.

Examples:

- `192.168.1.10`
- `192.168.1.20`
- `10.10.10.0/24`

The system must validate every target before execution.

### 4.2 Scope Restrictions

The application must enforce configurable limits:

- Maximum number of target addresses per session.
- Maximum number of TCP ports per target.
- Maximum concurrent network operations.
- Maximum session duration.
- Per-operation timeout.
- Maximum number of active discovery sessions.

These limits must be configurable through application settings, with conservative defaults.

Do not silently expand CIDR ranges or accept excessively broad ranges.

For unusually large ranges, reject the request and explain that the target scope exceeds the configured limit.

### 4.3 Authorization Confirmation

Before starting discovery, display a confirmation containing:

- Target IP addresses or CIDR ranges.
- Number of target addresses.
- Selected discovery methods.
- Selected TCP ports.
- Estimated maximum operation count.
- Relevant network-impact warning.

Require an explicit confirmation:

"I confirm that I am authorized to perform discovery against the selected network targets."

The confirmation must be recorded in the discovery session.

A confirmation is an application-level safeguard, not a substitute for the user's actual network authorization.

---

## 5. Discovery Methods

Phase 5 supports two basic discovery methods.

### 5.1 Host Availability Discovery

Purpose:

Identify whether a target IP address responds to a basic availability probe.

Supported method:

- ICMP Echo Request.

The implementation may reuse the platform-specific ICMP execution approach established in Phase 4.

Possible results:

| Result | Meaning |
|---|---|
| Responsive | Target responded to the ICMP probe. |
| No Response | No response was received within the configured timeout. |
| Error | The probe could not be executed or encountered an execution error. |
| Not Tested | Host availability discovery was not selected. |

**Important limitation:**

A host that does not respond to ICMP must not automatically be classified as offline.

ICMP may be blocked by firewalls or network policies.

### 5.2 TCP Port Discovery

Purpose:

Identify whether selected TCP ports accept a connection from the InfraFlow backend execution host.

The implementation should use Python's standard socket library.

Supported behavior:

- TCP connection attempt.
- Configurable timeout.
- Proper socket cleanup.
- Classification of connection results.

Example:

| Target | Port | Result |
|---|---:|---|
| 10.10.10.20 | 443 | Open |
| 10.10.10.20 | 5432 | Closed |
| 10.10.10.20 | 8080 | Filtered / No Response |

Result classification:

| Result | Meaning |
|---|---|
| Open | TCP connection was successfully established. |
| Closed | Target explicitly rejected the connection. |
| Filtered / No Response | No conclusive TCP response was received before timeout. |
| Error | The operation could not be executed. |

Do not claim that an open port identifies a specific application or service.

A successful TCP connection only establishes that the target accepted a connection attempt from the InfraFlow execution host.

### 5.3 Port Selection

Users must explicitly select which TCP ports to test.

Provide:

- Common port presets.
- Custom individual port entry.
- Multiple selected ports.

Common presets may include:

| Service Label | TCP Port |
|---|---:|
| HTTP | 80 |
| HTTPS | 443 |
| SSH | 22 |
| FTP | 21 |
| SMTP | 25 |
| DNS over TCP | 53 |
| MySQL | 3306 |
| PostgreSQL | 5432 |
| Microsoft SQL Server | 1433 |
| Redis | 6379 |
| MongoDB | 27017 |

These labels are suggestions only. An open port must not be treated as proof that the named service is running.

No arbitrary full-port-range scanning should be provided in Phase 5.

---

## 6. Execution Architecture

All discovery operations must execute through the InfraFlow backend.

### 6.1 Execution Origin

Discovery is performed from the machine hosting the InfraFlow backend.

The UI must clearly display:

**Execution Origin: InfraFlow Host**

This is important because network reachability depends on the location and network permissions of the execution host.

For example:

A successful connection from a developer laptop to a database server does not prove that an application server can connect to the same database server.

### 6.2 Backend Responsibilities

The backend must:

- Validate discovery configuration.
- Validate target addresses and CIDR ranges.
- Enforce configured scope limits.
- Create and manage discovery sessions.
- Execute ICMP and TCP checks.
- Control concurrency and timeouts.
- Track execution progress.
- Handle cancellation.
- Store discovery results.
- Identify potential inventory matches.
- Process approved inventory imports.

### 6.3 Concurrency and Network Impact

Implement conservative execution controls:

- Limited concurrency.
- Configurable connection timeouts.
- No aggressive retry loops.
- No high-frequency probing.
- No stealth or evasion mechanisms.
- Immediate cancellation of operations where technically possible.

The initial implementation should prioritize predictable behavior over maximum scanning throughput.

---

## 7. Discovery Data Model

Discovery data must be stored separately from official Infrastructure Inventory records.

### 7.1 DiscoverySession

Represents one discovery execution.

Suggested fields:

| Field | Description |
|---|---|
| id | Unique session ID |
| name | User-defined session name |
| description | Optional description |
| target_scope | Original target configuration |
| target_count | Number of target IP addresses |
| discovery_methods | Selected discovery methods |
| selected_ports | Selected TCP ports |
| execution_origin | InfraFlow Host |
| authorization_confirmed | User authorization confirmation |
| status | Session execution status |
| started_at | Execution start timestamp |
| completed_at | Execution completion timestamp |
| created_at | Record creation timestamp |
| updated_at | Last record update timestamp |

Session statuses:

- Draft
- Pending
- Running
- Completed
- Completed with Errors
- Failed
- Cancelled

### 7.2 DiscoveryHost

Represents one discovered target.

Suggested fields:

| Field | Description |
|---|---|
| id | Unique record ID |
| session_id | Parent DiscoverySession |
| ip_address | Discovered IP address |
| address_type | IPv4 or IPv6 |
| hostname | Optional hostname, if safely obtained |
| host_availability | Responsive, No Response, Error, Not Tested |
| inventory_match_id | Optional matched InfrastructureComponent |
| import_status | Not Imported, Imported, Excluded |
| discovered_at | Discovery timestamp |

Hostname resolution, if implemented, must be explicitly enabled and must not be treated as proof of host identity.

### 7.3 DiscoveryPortResult

Represents one TCP port observation for a discovered host.

Suggested fields:

| Field | Description |
|---|---|
| id | Unique record ID |
| discovery_host_id | Parent DiscoveryHost |
| port | TCP port number |
| protocol | TCP |
| result | Open, Closed, Filtered / No Response, Error |
| response_time_ms | Optional response time |
| error_code | Optional execution error |
| tested_at | Actual test execution timestamp |

Each host can have multiple port results.

Historical results must not be overwritten.

### 7.4 DiscoveryImportRecord

Records the result of importing a discovery result into Infrastructure Inventory.

Suggested fields:

| Field | Description |
|---|---|
| id | Unique record ID |
| discovery_host_id | Source DiscoveryHost |
| component_id | Created InfrastructureComponent |
| import_action | Created or Linked |
| imported_at | Import timestamp |

This record ensures traceability between discovery results and inventory records.

---

## 8. Inventory Matching and Import

### 8.1 Existing Inventory Matching

Before importing a discovered host, InfraFlow must check whether its IP address matches an existing InfrastructureComponent IP address.

Possible outcomes:

- No Match
- Exact IP Match
- Multiple Potential Matches

Do not assume that one IP address always represents one infrastructure component.

Infrastructure components may have multiple IP addresses, and IP addresses may be reused or reassigned over time.

### 8.2 Review Interface

The discovery results page must display:

- IP address.
- Host availability.
- Responsive TCP ports.
- Unresponsive or inconclusive ports.
- Potential hostname.
- Existing inventory match.
- Import eligibility.
- Import status.

Users must be able to:

- Select one or multiple discovered hosts.
- Exclude individual hosts.
- Edit proposed component details.
- Link a discovered host to an existing component.
- Create a new component.
- Review potential IP conflicts.

### 8.3 Import Behavior

When creating a new component:

- Create an InfrastructureComponent.
- Add the discovered IP address as a ComponentIPAddress.
- Allow the user to select component type.
- Allow the user to provide name, environment, zone, owner, and description.
- Preserve the discovery session reference.

When linking an existing component:

- Do not overwrite its existing details.
- Do not silently add or replace IP addresses.
- Require explicit confirmation before adding a newly discovered IP address.
- Record the relationship between the discovery result and the existing component.

### 8.4 Import Restrictions

Discovery must never automatically:

- Create Connections.
- Assign Zones.
- Change existing component types.
- Replace hostnames or descriptions.
- Change environment assignments.
- Archive or delete inventory records.

These actions remain under explicit user control.

---

## 9. User Interface

### 9.1 Discovery Dashboard

Provide an overview of:

- Total discovery sessions.
- Recently completed sessions.
- Running sessions.
- Discovered hosts.
- Hosts awaiting review.
- Successfully imported hosts.

### 9.2 New Discovery Session

Provide a guided configuration interface:

**Step 1 — Define Scope**
- Session name.
- Description.
- Individual IP addresses.
- CIDR ranges.
- Scope validation.

**Step 2 — Select Methods**
- ICMP host availability.
- TCP port discovery.
- TCP port presets.
- Custom TCP ports.

**Step 3 — Review and Confirm**
- Target summary.
- Number of targets.
- Selected ports.
- Maximum operation count.
- Execution origin.
- Authorization confirmation.

**Step 4 — Execute**
- Progress indicator.
- Current execution status.
- Completed target count.
- Error count.
- Cancel action.

### 9.3 Discovery Results

Provide a table-based result view with:

- IP address.
- Host availability.
- Open TCP ports.
- Discovery errors.
- Existing inventory match.
- Import status.

Include filtering and sorting.

Selecting a discovered host should open a detail panel showing its individual discovery observations.

### 9.4 Discovery Session History

Users must be able to revisit completed or cancelled sessions.

The session detail page should preserve:

- Original target scope.
- Discovery configuration.
- Execution origin.
- Authorization confirmation.
- Execution timestamps.
- Results.
- Import history.
- Errors.

Reopening an old session must not automatically execute discovery again.

---

## 10. API Design

Suggested endpoints:

### Discovery Sessions

- `POST /api/v1/discovery/sessions`
- `GET /api/v1/discovery/sessions`
- `GET /api/v1/discovery/sessions/{id}`
- `PATCH /api/v1/discovery/sessions/{id}`
- `POST /api/v1/discovery/sessions/{id}/validate`
- `POST /api/v1/discovery/sessions/{id}/start`
- `POST /api/v1/discovery/sessions/{id}/cancel`

### Discovery Results

- `GET /api/v1/discovery/sessions/{id}/hosts`
- `GET /api/v1/discovery/hosts/{id}`
- `GET /api/v1/discovery/hosts/{id}/port-results`

### Inventory Import

- `POST /api/v1/discovery/hosts/{id}/import`
- `POST /api/v1/discovery/hosts/bulk-import`
- `POST /api/v1/discovery/hosts/{id}/exclude`

Use backend service-layer validation and transactional database operations.

Exact request and response schemas should follow the existing Phase 0–4 API conventions.

---

## 11. Frontend Architecture

Suggested module structure:

`frontend/src/features/discovery/`

- `components/`
- `pages/`
- `hooks/`
- `services/`
- `schemas/`
- `types/`

Responsibilities:

- Discovery configuration.
- Scope validation feedback.
- Session execution interface.
- Results display.
- Inventory matching.
- Import review.
- Session history.

Use TanStack Query for server-side discovery data and Zustand only where shared client-side state is genuinely needed.

Do not introduce a second application-wide state management system.

---

## 12. Backend Architecture

Suggested module structure:

`backend/app/modules/discovery/`

- `models/`
- `schemas/`
- `repositories/`
- `services/`
- `api/`
- `executors/`

Separate discovery execution from inventory import logic.

Suggested services:

- `DiscoverySessionService`
- `DiscoveryScopeValidator`
- `HostDiscoveryService`
- `TcpPortDiscoveryService`
- `DiscoveryResultService`
- `InventoryMatchingService`
- `DiscoveryImportService`

The execution layer should be reusable and independently testable.

Use the existing database and migration architecture. Do not introduce another database.

---

## 13. Security and Safety Requirements

Infrastructure Discovery must be designed with network safety as a first-class requirement.

### Mandatory Requirements

1. Require explicit user authorization confirmation.
2. Validate all target addresses and network ranges.
3. Enforce maximum target and port limits on the backend.
4. Restrict execution to the confirmed scope.
5. Prevent arbitrary command execution.
6. Never use `shell=True` for subprocess operations.
7. Do not accept arbitrary shell commands from the frontend.
8. Apply execution timeouts and concurrency limits.
9. Support cancellation.
10. Keep an auditable record of discovery sessions.
11. Do not automatically import results.
12. Do not expose internal error details or sensitive system information unnecessarily.

### Network Scope Policy

The application should use an explicit target-scope policy.

Targets should be limited to network ranges and IP addresses the user is authorized to assess.

The implementation must not provide features designed to bypass firewalls, evade detection, or scan networks without defined authorization.

---

## 14. Testing Requirements

### Backend Tests

- IPv4 and IPv6 target validation.
- CIDR validation.
- Invalid and oversized scope rejection.
- TCP port validation.
- Scope enforcement.
- ICMP result classification.
- TCP result classification.
- Timeout handling.
- Cancellation behavior.
- Concurrency enforcement.
- Session state transitions.
- Discovery result persistence.
- Inventory matching.
- Duplicate IP handling.
- Import transaction handling.
- Historical result preservation.

### Frontend Tests

- Discovery session creation.
- Scope validation feedback.
- Method selection.
- Port selection.
- Authorization confirmation.
- Execution progress.
- Cancellation.
- Results filtering and sorting.
- Inventory matching display.
- Single and bulk import.
- Exclusion behavior.
- Session history display.

### Integration Tests

Verify that:

- Discovery results are stored independently from inventory.
- Import creates valid InfrastructureComponent records.
- Existing components are not overwritten.
- Existing diagram references remain intact.
- Failed imports do not leave partial inventory records.
- Reopening a session does not execute discovery again.
- Cancellation does not incorrectly mark unfinished targets as successfully discovered.

---

## 15. Acceptance Criteria

Phase 5 is considered complete when:

- [ ] Users can create a discovery session.
- [ ] Users can define individual IP targets and CIDR ranges.
- [ ] Backend validates and enforces discovery scope.
- [ ] Users can select ICMP host discovery.
- [ ] Users can select individual TCP ports.
- [ ] Discovery executes through the backend.
- [ ] Execution origin is clearly identified.
- [ ] Users can see execution progress.
- [ ] Users can cancel an active session.
- [ ] Discovery results are classified correctly.
- [ ] No-response results are not incorrectly classified as offline.
- [ ] Discovery results are stored separately from inventory.
- [ ] Existing inventory matches are identified.
- [ ] Users can review and selectively import results.
- [ ] Existing inventory data is never silently overwritten.
- [ ] Users can revisit discovery history.
- [ ] All discovery sessions preserve their original scope and configuration.
- [ ] No scheduled or background discovery exists.
- [ ] All security and scope enforcement tests pass.
- [ ] Existing Phase 0–4 functionality remains intact.

---

## 16. Implementation Instructions for the Coding Agent

Before modifying any code:

1. Inspect the existing repository and actual implementation state.
2. Read the System Implementation Guidelines.
3. Read the Phase 0–4 specifications.
4. Inspect existing database models and migrations.
5. Inspect Phase 4 network testing services and identify reusable code.
6. Confirm that the proposed Discovery models integrate with existing Infrastructure Inventory entities.
7. Identify any inconsistencies between the specification and the actual implementation.

### Important Implementation Rules

- Do not rebuild existing modules.
- Do not reset or recreate the SQLite database.
- Do not duplicate existing network testing logic unnecessarily.
- Do not introduce SSH, PAM, credentials, or remote command execution.
- Do not implement continuous monitoring.
- Do not automatically import discovery results.
- Do not create Connections based on discovery observations.
- Do not overwrite existing inventory data.
- Do not silently expand discovery scope.
- Preserve backward compatibility with existing diagrams and inventory references.
- Follow the established coding conventions, API patterns, and migration strategy.

If an existing architectural decision conflicts with this specification, document the conflict and propose a migration or compatibility solution before making destructive changes.

Implement only Phase 5. Do not proceed to the next phase automatically.

---

## 17. Final Product Definition

After Phase 5, InfraFlow will support:

1. Infrastructure topology visualization.
2. Infrastructure inventory management.
3. Zone and connection documentation.
4. On-demand connectivity testing.
5. On-demand, scope-limited infrastructure discovery.
6. Review-first import of discovered infrastructure into the official inventory.

**Infrastructure Discovery is an assistance mechanism for building and maintaining infrastructure documentation. It is not a network vulnerability scanner, continuous monitoring platform, or automated network mapper.**