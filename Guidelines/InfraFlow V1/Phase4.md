# InfraFlow — Phase 4: Network Connectivity Testing

**Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow  
**Prerequisites:** Phase 0, Phase 1, Phase 2, and Phase 3

---

# 1. Phase Overview

## 1.1 Objective

Phase 4 introduces on-demand network connectivity testing to InfraFlow.

The objective is to allow users to verify whether documented infrastructure connections are reachable and to record the results of those tests.

InfraFlow will support two execution methods:

1. **Local Testing** — Execute network connectivity tests through the InfraFlow backend, using the machine hosting the backend.
2. **PAM Testing** — Execute tests externally through the user's existing PAM environment, then manually record the results in InfraFlow.

InfraFlow will not integrate with PAM or execute commands remotely.

## 1.2 Core Philosophy

InfraFlow is a connectivity verification workbench, not a continuous monitoring platform.

Therefore:

- Tests are initiated manually by users.
- No automatic or scheduled tests.
- No background network monitoring.
- No SSH integration.
- No remote command execution.
- No credential storage.
- No PAM integration.
- No replacement for Grafana or Prometheus.

The system must preserve a clear distinction between documented infrastructure relationships and verified network connectivity.

## 1.3 Scope

**Included:**

- On-demand ICMP Ping.
- On-demand TCP port connectivity testing.
- Local test execution through FastAPI.
- Manual PAM test result recording.
- Test result classification.
- Server availability testing.
- Connection-specific testing.
- Immutable test history.
- Latest test result calculation.
- Test history visualization.
- Connection and server testing UI.
- Test execution timeout and error handling.

**Excluded:**

- SSH.
- PAM API integration.
- Remote command execution.
- UDP connectivity verification.
- Continuous monitoring.
- Scheduled testing.
- Automatic network discovery.
- Packet capture.
- Deep packet inspection.
- Firewall rule inspection.
- Automatic retry loops.

---

# 2. Important Network Testing Architecture

Before implementation, one technical distinction must be preserved.

## 2.1 Local Testing Execution Point

Local tests run from the machine hosting the InfraFlow backend.

For example:

```text
User's Computer
      |
      | InfraFlow Backend
      |
      | TCP / ICMP Test
      v
Target IP Address
```

This means Local Testing verifies connectivity from the InfraFlow host to the target.

It does not automatically verify connectivity from an arbitrary infrastructure server.

For example, if the documented connection is:

```text
APP-SERVER-01 → DB-SERVER-01
```

but InfraFlow is running on the user's laptop, a local TCP test from that laptop to the database does not prove that APP-SERVER-01 can reach DB-SERVER-01.

The test execution location must therefore be explicit.

### Required Rule

A Local test must never be presented as proof of a documented source-to-destination connection unless the actual execution host is confirmed to represent the documented source endpoint.

For the initial implementation:

- Local tests represent connectivity from the InfraFlow backend host.
- PAM tests can represent connectivity executed from the actual source server.
- The application must display the execution context clearly.

This avoids misleading test results.

## 2.2 Test Source vs Test Execution Method

These are two different concepts.

**Execution Method** identifies how the test was performed:

- Local
- PAM

**Execution Origin** identifies where the test was executed.

Examples:

| Execution Method | Execution Origin |
|---|---|
| Local | InfraFlow Host |
| PAM | APP-SERVER-01 |
| PAM | WEB-SERVER-01 |
| PAM | DB-SERVER-01 |

The application must not assume that PAM always means the test succeeded.

A PAM test can have either a successful or failed result.

---

# 3. Testing Types

InfraFlow supports two primary network testing types in this phase.

## 3.1 ICMP Ping

Purpose:

Determine whether a target IP address responds to ICMP Echo Requests.

Example:

```bash
ping 10.10.10.20
```

The test should capture:

- Target IP.
- Whether a response was received.
- Packet loss, where measurable.
- Response time, where measurable.
- Execution duration.
- Result.
- Error details, if applicable.

### Result Interpretation

| Result | Meaning |
|---|---|
| Success | ICMP response received |
| Failed | No response received within the configured test window |
| Error | Test could not be executed correctly |
| Cancelled | User cancelled the test |

Important:

ICMP failure does not necessarily mean the server is offline.

Possible causes include:

- ICMP blocked by firewall.
- Network filtering.
- Routing problems.
- Target server unavailable.
- ICMP disabled on the target.

Therefore, the UI must use wording such as `No ICMP Response`, rather than automatically declaring the server offline.

## 3.2 TCP Port Connectivity

Purpose:

Determine whether a TCP connection can be established to a specific target IP and port.

Example:

```text
Target: 10.10.10.20
Protocol: TCP
Port: 5432
```

The backend should implement TCP connectivity using Python's standard `socket` library.

Recommended implementation:

- `socket.create_connection()` or equivalent socket connection logic.
- Explicit timeout.
- Proper socket cleanup.
- Connection result classification.
- No shell command construction using user input.

### Result Interpretation

| Result | Meaning |
|---|---|
| Success | TCP connection established |
| Failed | Connection attempt failed or timed out |
| Error | Test could not be executed correctly |
| Cancelled | User cancelled the test |

The system may record the connection duration when a TCP handshake succeeds.

A successful TCP connection does not prove that:

- The application is healthy.
- Authentication works.
- The service processes requests correctly.
- The application protocol is functioning correctly.

It proves only that the TCP connection was established.

---

# 4. Test Execution Methods

## 4.1 Local Testing

Local Testing executes through the InfraFlow backend.

The frontend must never execute ping or TCP socket tests directly through browser JavaScript.

### Architecture

```text
Frontend
   |
   | HTTP Request
   v
FastAPI Backend
   |
   | Network Test Service
   |
   +------ ICMP Adapter
   |
   +------ TCP Adapter
   |
   v
Network Target
```

### ICMP Implementation

Python's standard library does not provide a complete cross-platform ICMP Echo implementation.

For the initial version, use the operating system's native ping executable through Python `subprocess`.

Requirements:

- Use argument lists, not shell command strings.
- Never use `shell=True`.
- Validate target IP addresses before execution.
- Use platform-specific argument handling.
- Set a strict process timeout.
- Capture standard output and standard error safely.
- Do not allow arbitrary executable paths or user-provided command arguments.
- Terminate the process if the timeout is exceeded.

The implementation must support Windows initially, with a clear adapter structure for future operating systems.

### TCP Implementation

Use Python's standard `socket` library.

Requirements:

- Validate IP addresses.
- Validate TCP port range.
- Apply a configurable timeout.
- Handle socket cleanup.
- Classify timeout, refusal, unreachable network, and other socket errors.
- Avoid blocking the FastAPI event loop.

Network testing must run in a controlled execution context so that one slow test does not block unrelated API requests.

### Local Test Configuration

Provide reasonable initial defaults:

| Setting | Initial Value |
|---|---:|
| ICMP attempts | 4 |
| ICMP timeout per attempt | 1 second |
| TCP timeout | 3 seconds |
| Maximum concurrent tests | 5 |
| Maximum test duration | 15 seconds |

These values must be configurable through application settings.

Do not allow users to create unlimited simultaneous network tests.

The application must not automatically retry a test beyond its configured ICMP attempts.

## 4.2 PAM Testing

PAM testing is external to InfraFlow.

The user performs the test in their existing PAM environment and records the result manually.

Example:

```text
Source: APP-SERVER-01
Destination: DB-SERVER-01
Protocol: TCP
Port: 5432

Execution Method: PAM
Result: Success
```

InfraFlow must not:

- Connect to PAM.
- Store PAM credentials.
- Execute commands through PAM.
- Retrieve PAM sessions.
- Automatically validate the entered result.

### PAM Recording Form

Required fields:

| Field | Required | Description |
|---|---|---|
| Connection | Yes | Documented Connection |
| Connection Port | Conditional | Selected TCP port |
| Test Type | Yes | ICMP / TCP |
| Execution Method | Yes | PAM |
| Execution Origin | Yes | Server or execution location |
| Result | Yes | Success / Failed |
| Tested At | Yes | Actual test execution time |
| Response Time | No | Measured duration, if available |
| Notes | No | Additional information |

For ICMP, no Connection Port is required.

For TCP, the selected port must correspond to a port defined in the Connection.

### PAM Execution Origin

The user must identify the actual machine from which the test was executed.

Examples:

- APP-SERVER-01
- WEB-SERVER-01
- DB-SERVER-01
- Other documented execution host

The execution origin should default to the documented Connection's source component, but the user must be able to correct it.

If the execution origin does not match the Connection source, show a clear warning that the test may not verify the documented direction.

### PAM Result Recording

PAM results must remain manually entered.

The user is responsible for ensuring that:

- The correct source was used.
- The correct destination was tested.
- The correct protocol and port were used.
- The recorded result reflects the actual command output.

InfraFlow must not imply that manually recorded results were independently verified by the application.

---

# 5. Test Data Architecture

Testing must be implemented as a separate domain from Connection Management.

A Connection describes an intended network relationship.

A Network Test represents one specific test execution or manually recorded observation.

These must not be merged.

## 5.1 NetworkTest Entity

Create a dedicated `NetworkTest` entity.

| Field | Type | Required | Description |
|---|---|---|---|
| id | UUID | Yes | Primary identifier |
| test_type | Enum | Yes | ICMP / TCP |
| execution_method | Enum | Yes | Local / PAM |
| execution_origin | String | Yes | Actual execution location |
| execution_component_id | UUID | No | Optional documented component reference |
| connection_id | UUID | No | Associated Connection |
| connection_port_id | UUID | No | Associated ConnectionPort |
| source_ip_snapshot | String | No | Source IP when known |
| destination_ip | String | Yes | Actual target IP |
| protocol | Enum | Yes | ICMP / TCP |
| destination_port | Integer | No | TCP port |
| result | Enum | Yes | Success / Failed / Error / Cancelled |
| response_time_ms | Float | No | Measured response time |
| packet_loss_percent | Float | No | ICMP packet loss |
| attempts | Integer | No | Number of attempts |
| error_code | String | No | Classified error |
| error_message | Text | No | Safe error description |
| notes | Text | No | User notes |
| tested_at | Timestamp | Yes | Actual execution or observation time |
| created_at | Timestamp | Yes | Record creation time |
| updated_at | Timestamp | Yes | Last record modification |

### Important Relationship Rules

- `connection_id` is optional to allow standalone server availability tests.
- `connection_port_id` is optional for ICMP tests.
- TCP tests associated with a Connection must reference an appropriate ConnectionPort.
- PAM and Local records must use the same historical data model.
- A test record must preserve the target IP used at execution time.
- A test record must preserve the execution origin at execution time.

Do not rely exclusively on current InfrastructureComponent values to reconstruct historical test context.

For example, if a server's IP changes next month, the previous test must still show the IP that was actually tested.

## 5.2 Test Record Immutability

Network test records represent historical observations.

Once a test has completed or been manually recorded:

- Its result must not be overwritten by a later test.
- Its `tested_at` value must not be replaced.
- Its original target IP must remain intact.
- Its execution method must remain intact.

For manually recorded PAM results, corrections must create a new record or a clearly traceable superseding record.

Do not silently edit old test results.

### Updated At vs Tested At

These fields must remain separate.

- `tested_at`: When the actual network test was performed.
- `created_at`: When InfraFlow received or created the test record.
- `updated_at`: When the record itself was last modified.

Changing notes or other metadata must never make an old test appear to have been performed recently.

---

# 6. Server Availability vs Connection Testing

This distinction is mandatory.

InfraFlow must support two different testing contexts.

## 6.1 Server Availability Test

Purpose:

Determine whether a particular server or target IP responds to a selected availability check.

Examples:

- ICMP Ping to APP-SERVER-01.
- ICMP Ping to DB-SERVER-01.

A server may respond to ICMP while its application ports are unavailable.

Likewise, a server may block ICMP while its application services remain accessible.

Therefore, server availability must not be represented by a single absolute online/offline status.

Recommended display:

- ICMP Responding
- No ICMP Response
- Not Tested

These labels describe the ICMP observation, not the complete health of the server.

## 6.2 Connection Testing

Purpose:

Determine whether a specific documented Connection can be reached using the defined protocol and port.

Example:

```text
APP-SERVER-01
      |
      | TCP : 5432
      v
DB-SERVER-01
```

A successful TCP test is meaningful for this documented relationship only if the test execution origin matches the source endpoint.

### Connection Test Applicability

Every test associated with a Connection must indicate whether it actually verifies the documented source-to-destination relationship.

Recommended values:

| Applicability | Meaning |
|---|---|
| Direct | Execution origin matches the documented source |
| Indirect | Execution origin differs from the documented source |
| Unknown | Execution origin cannot be reliably identified |

A Local test from the InfraFlow host to a database is normally an indirect observation if the Connection source is an application server.

An indirect test must never update the Connection's verified/failed status.

A PAM test executed from the actual source server can be classified as Direct when the user confirms the execution origin.

---

# 7. Connection Test Status

The Connection's displayed status must be calculated from its applicable test history.

Do not store a manually maintained status field that can become inconsistent with historical records.

## 7.1 Connection Status

Use the following states:

| Status | Meaning |
|---|---|
| Untested | No applicable test exists |
| Verified | Latest applicable test succeeded |
| Failed | Latest applicable test failed |
| Error | Latest applicable test could not be executed or classified |
| Unknown | No reliable applicable test result can be established |

A failed test does not prove that the server is offline.

An Error result must not be treated as a network failure.

### Latest Applicable Test

For a particular Connection and ConnectionPort:

1. Retrieve applicable tests.
2. Exclude indirect observations.
3. Order by `tested_at`.
4. Use the latest valid observation.
5. Display its result and execution method.

A newer indirect Local test must not override an older direct PAM test.

### Staleness

For Phase 4, display the age of the latest test, such as:

- Tested just now.
- Tested 2 hours ago.
- Tested 3 days ago.

Do not automatically turn a previously successful test into Failed or Offline just because it is old.

A future stale indicator can be added as a visual warning, but it must not trigger testing or change the historical result.

## 7.2 Multiple Ports

Each ConnectionPort must have its own latest test status.

Example:

<escape>
APP-SERVER-01 → DB-SERVER-01

TCP : 5432  | Verified
TCP : 6432  | Failed
TCP : 9100  | Untested
</escape>

The Connection summary must not hide these differences.

Recommended summary:

- All Verified.
- Partially Verified.
- Failed.
- Untested.
- Error / Unknown.

The summary is derived from the individual port statuses.

A successful test on port 5432 must never imply that port 6432 is working.

---

# 8. Test Execution Workflow

## 8.1 Local Test Workflow

```text
User selects a target
        |
        v
Choose ICMP or TCP
        |
        v
Validate target and parameters
        |
        v
Send request to FastAPI
        |
        v
Execute network test
        |
        v
Classify the result
        |
        v
Persist NetworkTest record
        |
        v
Return result to frontend
        |
        v
Update test history and UI
```

### User Interface

When a user initiates a Local test, show:

- Test type.
- Execution method.
- Execution origin.
- Destination IP.
- TCP port, when applicable.
- Timeout configuration.

The execution origin must be visible before the test begins.

After completion, display:

- Result.
- Destination.
- Execution origin.
- Response time, when available.
- Error details, if applicable.
- Tested At.

Do not display a fabricated progress percentage.

A simple testing indicator such as `Testing...` is sufficient.

## 8.2 PAM Test Workflow

```text
User accesses PAM externally
        |
        v
User executes network command
        |
        v
User returns to InfraFlow
        |
        v
Select documented Connection
        |
        v
Enter test details
        |
        v
Select execution origin
        |
        v
Record actual result
        |
        v
Persist NetworkTest record
        |
        v
Update test history and UI
```

PAM recording must be clearly identified as manually recorded.

## 8.3 Test Cancellation

Local tests should support cancellation where technically practical.

When a user cancels:

- Terminate the running subprocess or socket operation safely.
- Record the result as Cancelled if execution had already started.
- Do not treat cancellation as Failed.
- Release execution resources.

Do not create a successful or failed result when the operation was simply cancelled.

---

# 9. Testing UI

## 9.1 Testing Entry Points

Users must be able to initiate testing from:

1. Infrastructure Component detail.
2. Connection detail.
3. Topology Connection properties panel.
4. Network Testing page.

Each entry point should open the same reusable test execution interface.

Avoid implementing separate testing logic in different frontend modules.

## 9.2 Network Testing Page

Create a dedicated Network Testing page.

The page should provide:

**Test Summary**
- Total recorded tests.
- Successful tests.
- Failed tests.
- Error results.
- Untested active Connections.

**Recent Test Results**
- Target.
- Source / execution origin.
- Test type.
- Protocol / port.
- Execution method.
- Result.
- Tested At.

**Filters**
- Environment.
- Component.
- Connection.
- Test type.
- Execution method.
- Result.
- Date range.

The summary must be derived from persisted test records and current infrastructure data.

Do not introduce continuous monitoring indicators.

## 9.3 Connection Detail Panel

When a user selects a Connection, display:

**Connection Information**
- Source.
- Destination.
- Direction.
- Protocols and ports.
- Purpose.

**Testing Summary**
- Latest applicable result per port.
- Execution method.
- Execution origin.
- Tested At.
- Applicability.

**Actions**
- Run Local Test.
- Record PAM Test.
- View Test History.

Local tests that are indirect must be visually distinguished and must not update the verified status.

## 9.4 Component Detail Panel

Display:

- Component information.
- IP addresses.
- Latest ICMP observation, if available.
- Latest relevant TCP observations.
- Test history.
- Run ICMP test.

Do not show a single `Online` badge based solely on a previous successful test.

## 9.5 Topology Testing Visualization

Phase 4 introduces the Testing View.

It should visualize the latest applicable status for each ConnectionPort.

Suggested visual conventions:

| Visual | Meaning |
|---|---|
| Green solid | Latest applicable test succeeded |
| Red dashed | Latest applicable test failed |
| Grey dashed | No applicable test |
| Amber | Error / Unknown |
| Blue outline or secondary marker | Indirect observation exists |

The exact colors may be refined for accessibility, but their meanings must remain consistent.

Important:

- Testing View must not use an indirect Local test to color a documented Connection as verified.
- A Connection with multiple ports must preserve individual port statuses.
- Selecting an edge must expose the full details.
- Visual status must always be traceable to a real NetworkTest record.

---

# 10. Backend Architecture

Follow the existing FastAPI structure.

Suggested module:

```text
backend/
  app/
    features/
      network_testing/
        models/
          network_test.py

        schemas/
          network_test.py

        services/
          test_service.py
          icmp_service.py
          tcp_service.py
          result_classifier.py

        repositories/
          test_repository.py

        api/
          network_test_routes.py
```

Use:

- Python standard library for socket operations.
- Python subprocess for OS-native ICMP Ping.
- SQLAlchemy 2.x.
- Pydantic.
- Alembic.
- Pytest.

Keep ICMP and TCP execution logic separate from API route handlers.

The API layer should coordinate requests, validation, execution, and persistence through the service layer.

## 10.1 API Endpoints

All endpoints remain under `/api/v1`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/network-tests/local` | Execute a Local test |
| POST | `/network-tests/pam` | Record a manual PAM test |
| GET | `/network-tests` | List test history |
| GET | `/network-tests/{id}` | Get test details |
| GET | `/components/{id}/network-tests` | Component test history |
| GET | `/connections/{id}/network-tests` | Connection test history |
| GET | `/connections/{id}/testing-summary` | Derived Connection test summary |

Support appropriate filtering, sorting, and pagination.

### Local Test Request

Example TCP request:

```json
{
  "test_type": "TCP",
  "execution_origin": "InfraFlow Host",
  "destination_ip": "10.10.10.20",
  "destination_port": 5432,
  "connection_id": "connection-uuid",
  "connection_port_id": "connection-port-uuid"
}
```

The backend must independently validate the Connection, port, destination, and execution applicability.

The frontend must not be trusted to declare a Local test as Direct.

### PAM Test Request

Example:

```json
{
  "test_type": "TCP",
  "execution_method": "PAM",
  "execution_origin": "APP-SERVER-01",
  "execution_component_id": "component-uuid",
  "connection_id": "connection-uuid",
  "connection_port_id": "connection-port-uuid",
  "destination_ip": "10.10.10.20",
  "destination_port": 5432,
  "result": "SUCCESS",
  "response_time_ms": 12.5,
  "tested_at": "2026-12-22T09:00:00Z",
  "notes": "Executed manually through PAM."
}
```

These examples illustrate the data contract. Use actual UUIDs and ISO 8601 timestamps in implementation.

The backend must validate that the selected ConnectionPort belongs to the specified Connection.

## 10.2 Result Classification

Implement a dedicated result classifier.

Possible Local TCP outcomes:

- SUCCESS
- CONNECTION_REFUSED
- TIMEOUT
- NETWORK_UNREACHABLE
- HOST_UNREACHABLE
- ERROR
- CANCELLED

The user-facing result can be simplified into:

- Success
- Failed
- Error
- Cancelled

Keep the detailed error code for troubleshooting.

Do not expose raw Python stack traces to users.

---

# 11. Security and Network Safety

Network testing introduces the ability to send traffic to network destinations.

This requires strict validation.

## 11.1 Target Validation

- Accept valid IPv4 and IPv6 addresses.
- Validate ports.
- Reject malformed input.
- Do not accept arbitrary shell command parameters.
- Do not accept arbitrary executable paths.
- Apply execution timeouts.
- Limit concurrent test execution.
- Restrict the backend to localhost by default.

## 11.2 Network Scope

InfraFlow is an infrastructure workbench, so private network targets are expected.

Do not blindly reject private, internal, or non-public IP addresses.

However:

- Validate targets against the configured testing policy.
- Make the intended destination visible to the user before execution.
- Prevent accidental testing of unintended public destinations where the configured policy prohibits them.
- Do not introduce arbitrary network scanning.

Testing must be initiated against a specific selected destination.

## 11.3 Logging

Log:

- Test ID.
- Test type.
- Execution method.
- Target.
- Start and completion time.
- Result.
- Execution duration.

Do not log:

- Credentials.
- PAM session data.
- Passwords.
- Unnecessary sensitive infrastructure details.

---

# 12. Database Architecture

Phase 4 introduces:

- `NetworkTest`

It may also introduce supporting fields or indexes for testing, but must not redesign existing Zone, Connection, ConnectionPort, or InfrastructureComponent entities without a clear migration requirement.

Suggested relationships:

```text
Connection
    |
    | 1:N
    |
ConnectionPort
    |
    | 1:N
    |
NetworkTest
```

Standalone availability tests may reference an InfrastructureComponent without a Connection.

```text
InfrastructureComponent
       |
       | 1:N
       |
  NetworkTest
```

A NetworkTest may reference both a Connection and a ConnectionPort, depending on its test type.

All relationships must be optional or required according to the actual testing context.

## 12.1 Indexes

Suggested indexes:

- `NetworkTest.connection_id`
- `NetworkTest.connection_port_id`
- `NetworkTest.execution_method`
- `NetworkTest.execution_origin`
- `NetworkTest.result`
- `NetworkTest.test_type`
- `NetworkTest.tested_at`
- `NetworkTest.destination_ip`

Use Alembic migrations.

Never reset the SQLite database to implement Phase 4.

---

# 13. Error Handling

The application must distinguish between a network failure and a test execution failure.

Examples:

| Situation | Classification |
|---|---|
| TCP connection established | Success |
| TCP connection refused | Failed |
| TCP timeout | Failed |
| Network unreachable | Failed |
| Invalid IP address | Error |
| Invalid port | Error |
| Ping executable missing | Error |
| Permission or execution problem | Error |
| User cancels test | Cancelled |

The UI should explain errors in understandable language.

Example:

- `Connection refused`: The target actively rejected the TCP connection.
- `Timeout`: No successful TCP connection was established within the configured timeout.
- `Network unreachable`: The operating system reported that the destination network could not be reached.
- `Execution error`: InfraFlow could not execute the test correctly.

Do not convert every exception into a Failed result.

---

# 14. Testing Requirements

## 14.1 Backend Tests

**ICMP**
- Valid IPv4 target.
- Valid IPv6 target where supported.
- Successful response.
- No response.
- Timeout.
- Missing ping executable.
- Invalid target.
- Cancellation.

**TCP**
- Successful connection.
- Connection refused.
- Timeout.
- Network unreachable.
- Invalid IP.
- Invalid port.
- Socket cleanup.
- Concurrent execution limits.

**PAM**
- Record successful result.
- Record failed result.
- Validate execution origin.
- Validate Connection.
- Validate ConnectionPort.
- Validate tested_at.
- Reject invalid test combinations.

**Applicability**
- Local test from InfraFlow host is not automatically Direct.
- Direct PAM test is recognized when the execution origin matches the documented source.
- Indirect test does not update Connection status.
- Unknown origin does not become Direct by assumption.

**History**
- New tests do not overwrite previous tests.
- Historical IP snapshots remain intact.
- `tested_at` remains separate from `updated_at`.
- Test results remain queryable after component IP changes.
- Archive operations do not destroy test history.

## 14.2 Frontend Tests

Test:

- Local test form.
- PAM recording form.
- Execution method labels.
- Execution origin display.
- Result display.
- Test history list.
- Connection testing summary.
- Per-port status.
- Direct vs indirect distinction.
- Testing View.
- Error and cancellation feedback.

## 14.3 Integration Tests

Test complete workflows:

**Workflow A: Local TCP Test**

1. Select a Connection.
2. Select a TCP port.
3. Initiate Local test.
4. Backend executes the test from the InfraFlow host.
5. Result is persisted.
6. UI displays the actual execution origin.
7. Connection status is updated only if applicability is Direct.

**Workflow B: PAM TCP Test**

1. Select a Connection.
2. Select a TCP port.
3. Execute the test externally through PAM.
4. Record the actual execution origin.
5. Enter the result.
6. Save the record.
7. Display the PAM source label.
8. Update the Connection status if the result is applicable.

**Workflow C: Server Availability**

1. Select an Infrastructure Component.
2. Select an IP address.
3. Initiate ICMP test.
4. Backend executes the test.
5. Persist the result.
6. Display the ICMP observation separately from Connection status.

**Workflow D: Historical Integrity**

1. Execute a test.
2. Record the result.
3. Modify component IP address.
4. Open the previous test record.
5. Verify that the original tested IP is still displayed.

---

# 15. Acceptance Criteria

Phase 4 is complete only when all of the following conditions are met.

### Local Testing

- [ ] Users can initiate ICMP Ping tests.
- [ ] Users can initiate TCP connectivity tests.
- [ ] Tests execute through FastAPI.
- [ ] Browser JavaScript does not execute network tests.
- [ ] Windows ICMP execution works.
- [ ] TCP testing uses Python socket operations.
- [ ] Timeout and error handling work.
- [ ] Concurrent test execution is controlled.
- [ ] Execution origin is visible.

### PAM Testing

- [ ] Users can manually record PAM test results.
- [ ] Execution method is clearly labeled PAM.
- [ ] Execution origin is recorded.
- [ ] Success and failure are both supported.
- [ ] Tested At is stored separately from Updated At.
- [ ] PAM recording does not trigger any remote operation.

### Test History

- [ ] Every completed test produces a persistent NetworkTest record.
- [ ] Previous test results are preserved.
- [ ] Historical IP snapshots are retained.
- [ ] Test details can be viewed.
- [ ] Test history can be filtered.
- [ ] Results are not overwritten by subsequent tests.

### Connectivity Status

- [ ] Server availability and Connection status are separate.
- [ ] TCP status is tracked per ConnectionPort.
- [ ] Direction is respected.
- [ ] Direct and indirect observations are distinguished.
- [ ] Indirect Local tests cannot mark a documented Connection as Verified.
- [ ] Errors are not treated as network failures.
- [ ] Old successful results do not automatically become Failed.

### Topology Integration

- [ ] Testing View is available.
- [ ] Connection status is visually represented.
- [ ] Per-port differences are accessible.
- [ ] Test details can be opened from a Connection.
- [ ] Every visual status can be traced to a real test record.

### Architecture

- [ ] Database migration works without resetting existing data.
- [ ] Phase 0–3 functionality remains operational.
- [ ] Backend tests pass.
- [ ] Frontend tests pass.
- [ ] Integration and regression tests pass.

---

# 16. Implementation Instructions for AI Coding Agent

Before making any changes:

1. Inspect the actual repository structure.
2. Read the System Implementation Guidelines.
3. Read the Phase 0–3 implementation specifications.
4. Inspect existing SQLAlchemy models and Alembic migrations.
5. Inspect the existing Connection and ConnectionPort implementation.
6. Inspect existing API and frontend conventions.
7. Identify how test history and timestamps should integrate with existing data structures.
8. Review the Local Testing execution-origin limitation described in Section 2.

Do not assume the repository perfectly matches the specifications.

## Implementation Constraints

- Extend the existing codebase.
- Do not rebuild previous phases.
- Do not replace SQLite.
- Do not reset the database.
- Do not introduce SSH.
- Do not introduce PAM integration.
- Do not introduce remote command execution.
- Do not introduce scheduled tests.
- Do not introduce background monitoring.
- Do not introduce UDP testing.
- Do not introduce automatic network scanning.
- Do not fabricate test results.
- Do not silently overwrite historical records.
- Do not mark a Connection as Verified based on an indirect test.

If an existing implementation conflicts with this specification, explain the conflict and propose the smallest safe migration before making changes.

## Suggested Implementation Order

1. Inspect existing Connection and ConnectionPort models.
2. Design NetworkTest schema.
3. Implement database migration.
4. Implement test result classification.
5. Implement TCP testing service.
6. Implement Windows ICMP testing service.
7. Implement Local test APIs.
8. Implement PAM manual-record API.
9. Implement test history APIs.
10. Implement applicability and latest-status calculation.
11. Implement Local Testing UI.
12. Implement PAM Recording UI.
13. Implement Connection and Component testing panels.
14. Implement Testing View.
15. Implement integration and regression tests.

Do not automatically continue to Phase 5 after completing this phase.

---

# 17. Phase Boundary

At the end of Phase 4, InfraFlow should be able to:

- Document infrastructure zones and components.
- Document directional network connections.
- Define protocols and ports.
- Execute on-demand ICMP and TCP tests from the InfraFlow host.
- Record externally executed PAM test results.
- Distinguish server availability from connection reachability.
- Preserve historical testing records.
- Display the latest applicable test result in the topology.

However, InfraFlow still does not provide:

- Continuous monitoring.
- Automated network discovery.
- SSH-based remote testing.
- PAM integration.
- Application-level health checks.
- UDP testing.
- Deep packet inspection.

**Phase 4 establishes network connectivity verification and its historical evidence. It does not turn InfraFlow into a monitoring platform.**