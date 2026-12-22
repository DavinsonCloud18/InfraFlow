# InfraFlow — Technology Stack & Architecture Specification

**Document Version:** 1.0  
**Status:** Proposed Technical Baseline  
**Architecture Style:** Modular Monolith  
**Deployment Model:** Local-First  
**Primary Runtime:** Windows 10/11

---

## 1. Architecture Overview

### 1.1 Architectural Decision

InfraFlow will use a **Modular Monolith Architecture**.

The application will consist of:

1. Frontend — User interface and topology visualization.
2. Backend — Business logic, API, network testing, and data processing.
3. Database — Persistent application data.
4. Local Operating System — Network testing execution environment.

These modules will be logically separated but deployed as one local application.

Microservices are not required.

### 1.2 High-Level Architecture

```text
+--------------------------------------------------+
|                  USER INTERFACE                  |
|                                                  |
|  React + TypeScript + Vite                       |
|                                                  |
|  +----------------+  +-------------------------+ |
|  | Application UI |  | Topology Visualization | |
|  |                |  | React Flow + SVG        | |
|  +----------------+  +-------------------------+ |
|                                                  |
|             Zustand / TanStack Query             |
+--------------------------+-----------------------+
                           |
                       HTTP API
                    localhost only
                           |
+--------------------------v-----------------------+
|                     BACKEND                      |
|                                                  |
|                  Python + FastAPI                |
|                                                  |
|  +-------------+  +---------------------------+  |
|  | API Layer   |  | Business / Service Layer  |  |
|  +-------------+  +---------------------------+  |
|                                                  |
|  +-------------+  +---------------------------+  |
|  | Data Access |  | Network Testing Services  |  |
|  | SQLAlchemy  |  | ICMP / TCP                |  |
|  +-------------+  +---------------------------+  |
|                                                  |
+--------------------------+-----------------------+
                           |
                      SQLAlchemy
                           |
+--------------------------v-----------------------+
|                    DATABASE                      |
|                                                  |
|                    SQLite                        |
|                                                  |
|  Infrastructure / Connections / Test History    |
|  Diagram Layouts / Settings                      |
+--------------------------------------------------+

                           |
                           v
+--------------------------------------------------+
|               LOCAL OPERATING SYSTEM            |
|                                                  |
|          Windows Network Capabilities            |
|             ICMP / TCP Connectivity              |
+--------------------------------------------------+
```

---

## 2. Technology Stack

### 2.1 Frontend

| Technology | Purpose |
|---|---|
| React 19+ | Frontend application framework |
| TypeScript | Static typing and maintainability |
| Vite | Development server and build tooling |
| Tailwind CSS | Utility-first styling |
| shadcn/ui | Reusable UI components |
| Lucide React | Icons |
| React Flow (`@xyflow/react`) | Interactive topology editor |
| SVG | Custom drawing and annotation layer |
| Zustand | Client-side application and canvas state |
| TanStack Query | API data fetching and caching |
| React Hook Form | Form management |
| Zod | Frontend schema validation |

### 2.2 Why React Flow?

React Flow provides the foundation for the topology editor.

It supports:

- Custom nodes.
- Custom edges.
- Directional connections.
- Drag and drop.
- Zoom and pan.
- Selection.
- Node grouping.
- Minimap.
- Viewport controls.

However, React Flow is not a complete general-purpose drawing application.

Therefore, InfraFlow will use an additional SVG layer for:

- Freehand drawing.
- Shapes.
- Text annotations.
- Visual markings.
- Additional diagram decorations.

This avoids building a graph editor from scratch while preserving drawing flexibility.

### 2.3 Backend

| Technology | Purpose |
|---|---|
| Python 3.12+ | Backend programming language |
| FastAPI | HTTP API framework |
| Pydantic | Request and response validation |
| SQLAlchemy 2.x | Database ORM |
| Alembic | Database schema migrations |
| Python socket | TCP connectivity testing |
| subprocess | Controlled OS-level ICMP testing |
| Pytest | Backend testing |

The backend is responsible for all authoritative business operations.

The frontend must never directly access SQLite or execute operating-system network commands.

### 2.4 Database

| Technology | Purpose |
|---|---|
| SQLite | Primary persistent database |
| SQLAlchemy | Database abstraction and ORM |
| Alembic | Database migrations |
| JSON | Project import/export format |

SQLite is selected because:

- It requires no database server.
- It stores data in a single local database file.
- It is lightweight.
- It supports transactions and relational constraints.
- It is suitable for a local-first application.
- Python provides built-in SQLite support.

JSON will be used as an interchange format, not as the primary persistent database.

### 2.5 Export and Printing

| Technology | Purpose |
|---|---|
| html-to-image | Initial PNG/JPEG rendering |
| jsPDF | Initial PDF generation |
| SVG | Diagram rendering and potential vector export foundation |

Export implementation must be validated with large diagrams.

Do not assume that a browser DOM-to-image library will handle every canvas size or complexity without limitations.

The export architecture should remain independent from the interactive workspace so that another rendering approach can be introduced later.

### 2.6 Testing

| Technology | Purpose |
|---|---|
| Vitest | Frontend unit tests |
| React Testing Library | Frontend component tests |
| Pytest | Backend unit and integration tests |
| HTTPX | FastAPI API testing |

### 2.7 Development Environment

| Component | Baseline |
|---|---|
| Operating System | Windows 10/11 |
| Browser | Chrome / Edge |
| Node.js | 22 LTS |
| Python | 3.12+ |
| Frontend Package Manager | npm |
| Python Package Manager | uv |
| Database | SQLite |
| Development IDE | VS Code or equivalent |

Use dependency lockfiles and consistent project setup instructions.

---

## 3. Backend Architecture

The backend must follow a layered architecture.

### 3.1 API Layer

Responsibilities:

- Receive HTTP requests.
- Validate request structure.
- Authenticate requests only if a future requirement introduces authentication.
- Invoke appropriate services.
- Return standardized responses.

The API layer must not contain complex business logic or direct network-testing implementation.

### 3.2 Service Layer

Responsibilities:

- Implement business rules.
- Coordinate operations between repositories and other services.
- Manage transactional workflows.
- Enforce infrastructure and connection rules.
- Coordinate network-testing operations.

Examples:

- ComponentService.
- ZoneService.
- ConnectionService.
- NetworkTestService.
- DiagramService.
- ExportService.

### 3.3 Data Access Layer

Responsibilities:

- Manage database queries.
- Perform CRUD operations.
- Enforce consistent persistence behavior.
- Handle entity relationships.

Repositories should provide a consistent interface between the service layer and SQLAlchemy models.

### 3.4 Network Testing Layer

Network testing must be isolated from general business logic.

Suggested internal structure:

```text
network_testing/
    base.py
    icmp_service.py
    tcp_service.py
    result_mapper.py
    validators.py
```

Responsibilities:

- Validate targets.
- Execute supported tests.
- Apply timeouts.
- Normalize platform-specific results.
- Return structured test outcomes.

This separation will make it easier to introduce additional testing methods later without restructuring unrelated modules.

---

## 4. Frontend Architecture

### 4.1 Application Modules

Suggested frontend modules:

```text
frontend/src/
    app/
        routes/
        providers/
        layouts/

    components/
        ui/
        common/

    modules/
        dashboard/
        topology/
        inventory/
        zones/
        connections/
        network-testing/
        test-history/
        documentation/
        export/

    services/
        api/
        query/

    stores/
        application-store/
        topology-store/

    hooks/
    schemas/
    types/
    utils/
```

Each feature module should own its related components, types, hooks, and business-specific UI behavior.

Avoid placing all application logic inside a single global component.

### 4.2 State Management

Use Zustand for client-side interactive state, particularly:

- Selected component.
- Selected connection.
- Current visualization mode.
- Active tool.
- Canvas selection.
- Temporary drawing state.
- Undo/redo history.
- Unsaved layout changes.

Use TanStack Query for backend-managed data:

- Inventory.
- Zones.
- Connections.
- Network test history.
- Application settings.

Do not store the same persistent server data independently in multiple state stores without a clear synchronization strategy.

### 4.3 Topology Engine

The topology editor must separate:

**Infrastructure Data**

Represents the actual logical infrastructure entities.

**Canvas Data**

Represents their visual arrangement.

For example:

```text
Infrastructure Component:
- id
- name
- hostname
- IP address
- zone_id

Canvas Node:
- id
- component_id
- position_x
- position_y
- width
- height
```

This separation allows users to move or rearrange visual components without modifying their infrastructure definitions.

### 4.4 Connection Rendering

A connection edge must reference persistent infrastructure connection data.

The visual edge should not become the only stored representation of a network connection.

For multiple ports between the same source and destination, the application must support multiple documented connection relationships without requiring duplicated infrastructure components.

---

## 5. Database Architecture

### 5.1 Initial Entity Model

The initial relational data model should include:

| Entity | Responsibility |
|---|---|
| InfrastructureComponent | Server, device, or external service information |
| InfrastructureZone | Logical infrastructure grouping |
| NetworkConnection | Directional documented relationship |
| ConnectionPort | Protocol and port information |
| NetworkTest | Immutable execution history |
| Diagram | Topology diagram definition |
| DiagramNode | Component visual placement |
| DiagramEdge | Visual connection reference |
| DiagramAnnotation | Shapes, text, and freehand annotations |
| ApplicationSetting | Local application configuration |

### 5.2 Entity Relationships

Conceptual relationship:

```text
InfrastructureZone
       |
       | 1-to-many
       v
InfrastructureComponent
       |
       | source / destination references
       v
NetworkConnection
       |
       | 1-to-many
       v
ConnectionPort
       |
       | 1-to-many
       v
NetworkTest

Diagram
  |
  +---- DiagramNode ---- InfrastructureComponent
  |
  +---- DiagramEdge ---- NetworkConnection
  |
  +---- DiagramAnnotation
```

A network test must reference the relevant connection or test target and preserve the information necessary to interpret the historical execution.

### 5.3 Historical Test Records

NetworkTest records must be append-only from the application's normal workflow.

Suggested fields:

- id
- connection_id, when applicable
- source_component_id, when applicable
- destination_component_id
- destination_address_snapshot
- protocol
- destination_port
- test_type
- execution_source
- result
- error_category
- latency_ms
- executed_at
- created_at
- notes

`executed_at` represents when the test actually happened.

`created_at` represents when the record was created in InfraFlow.

For manually recorded external/PAM tests, retain the actual reported execution time separately from the time the result was entered.

Historical records must remain interpretable if a component's IP address or connection definition changes later.

### 5.4 SQLite Configuration

Initial configuration:

- Enable foreign-key enforcement.
- Use SQLAlchemy-managed sessions.
- Use Alembic migrations.
- Apply indexes based on query requirements.
- Use transactions for logically related operations.
- Evaluate WAL mode for local concurrency.
- Keep database transactions short.
- Use a configurable database location.

SQLite must not be accessed directly from the frontend.

### 5.5 Database Scalability

SQLite is suitable for the initial local-first architecture.

If future requirements introduce substantial concurrent writers, remote access, or multi-user collaboration, the data access layer should make migration to a server-based relational database possible.

However, do not introduce PostgreSQL or another database server unless the actual requirements justify it.

---

## 6. API Architecture

### 6.1 API Principles

- Use REST-style APIs.
- Use consistent resource naming.
- Use Pydantic request and response schemas.
- Return predictable error structures.
- Validate all incoming data.
- Avoid exposing SQLAlchemy internal models directly.

### 6.2 Suggested API Structure

```text
/api/v1/

    /components
    /zones
    /connections
    /connection-ports

    /network-tests
    /test-history

    /diagrams
    /diagram-nodes
    /diagram-edges
    /diagram-annotations

    /settings
    /export
    /import
```

Examples:

```http
GET    /api/v1/components
POST   /api/v1/components
GET    /api/v1/components/{id}
PATCH  /api/v1/components/{id}
DELETE /api/v1/components/{id}
```

```http
GET    /api/v1/connections
POST   /api/v1/connections
GET    /api/v1/connections/{id}
PATCH  /api/v1/connections/{id}
DELETE /api/v1/connections/{id}
```

```http
POST   /api/v1/network-tests
GET    /api/v1/network-tests
GET    /api/v1/network-tests/{id}
```

The API must distinguish between initiating a new test and retrieving historical test records.

### 6.3 API Versioning

Use `/api/v1/` from the beginning.

Breaking API changes should be introduced through deliberate versioning rather than silently changing existing contracts.

---

## 7. Network Testing Architecture

### 7.1 Local Execution Flow

```text
User
 |
 | Initiates test
 v
Frontend
 |
 | POST /api/v1/network-tests
 v
FastAPI
 |
 v
NetworkTestService
 |
 +--------------------+
 |                    |
 v                    v
ICMP Service       TCP Service
 |                    |
 v                    v
Operating System   Python Socket
 |                    |
 +---------+----------+
           |
           v
     Result Mapper
           |
           v
   Persist Test Record
           |
           v
     API Response
           |
           v
    Frontend Update
```

### 7.2 ICMP Implementation

Use a platform-specific adapter for Windows and other supported operating systems.

Python subprocess may invoke the native ping utility, but:

- Never use `shell=True`.
- Never concatenate user-controlled command strings.
- Validate the target.
- Apply a strict timeout.
- Parse output carefully.
- Normalize results into a consistent internal representation.

### 7.3 TCP Implementation

Use Python socket functionality.

Expected behavior:

1. Validate destination and port.
2. Create a socket.
3. Apply a connection timeout.
4. Attempt connection.
5. Capture the result and elapsed time.
6. Close the socket.
7. Return a normalized result.

### 7.4 Test Execution Constraints

- Tests are always user-initiated.
- Apply bounded concurrency.
- Use bounded timeouts.
- Do not allow unlimited test queues.
- Do not perform periodic tests.
- Do not run network operations directly inside request-handling code in a way that blocks unrelated application work.

### 7.5 External/PAM Recording

External test results are submitted through a separate manual-recording workflow.

The user provides:

- Test execution source.
- Actual execution time.
- Test type.
- Destination details.
- Result.
- Optional notes.

The backend stores the record without pretending that InfraFlow executed the test itself.

---

## 8. Export Architecture

Export must be independent from the main interactive rendering lifecycle.

### 8.1 Export Flow

```text
User Export Request
        |
        v
Collect Diagram Data
        |
        v
Apply Export Options
        |
        v
Calculate Diagram Bounds
        |
        v
Render Export Representation
        |
        +----------------------+
        |          |           |
        v          v           v
       PNG       JPEG         PDF
```

### 8.2 Export Requirements

- Render only the requested diagram content.
- Support whole-diagram and selected-region exports.
- Preserve node and edge relationships.
- Preserve directional arrows.
- Include appropriate margins.
- Avoid clipped labels and annotations.
- Allow sensitive information to be hidden.
- Support high-resolution output.
- Provide a clear legend when status colors are used.

### 8.3 Export Technology

Start with `html-to-image` for PNG/JPEG and `jsPDF` for PDF.

Before considering the export implementation complete, test:

- Large topologies.
- Long labels.
- Multiple zones.
- Multiple connections between nodes.
- High-resolution output.
- Hidden IP addresses.
- PDF page scaling.

If DOM-to-image limitations become significant, introduce a dedicated SVG-based or other deterministic export renderer.

---

## 9. Local Application Runtime

### 9.1 Initial Runtime Model

InfraFlow will run locally.

The initial development runtime may consist of:

- Vite frontend development server.
- FastAPI backend server.
- Local SQLite database file.

The backend must bind to localhost.

### 9.2 Production Runtime

The eventual application should provide a simple startup experience.

A suitable future packaging approach may bundle the frontend build and backend runtime into one local application experience.

This decision should be evaluated after the core application works reliably.

Do not introduce desktop packaging complexity during the initial topology-engine implementation unless required.

### 9.3 Local Storage

Suggested data directory:

```text
InfraFlow/
    data/
        infraflow.db
        backups/
    logs/
    exports/
```

Actual user-data paths should be configurable and separated from source-code directories in the packaged application.

---

## 10. Suggested Project Structure

```text
InfraFlow/
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── database/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── services/
│   │   └── network_testing/
│   │
│   ├── migrations/
│   ├── tests/
│   └── pyproject.toml
│
├── data/
│
├── docs/
│
├── scripts/
│
├── .gitignore
└── README.md
```

Keep source code, persistent user data, generated exports, and logs separated.

Do not commit local databases, credentials, logs, or generated user exports to Git by default.

---

## 11. Scalability Strategy

InfraFlow should scale progressively.

### Stage 1 — Local-First Foundation

- Single local user.
- SQLite.
- One backend process.
- Local API.
- Interactive topology.
- On-demand connectivity testing.

### Stage 2 — Feature Expansion

- Larger topology diagrams.
- Better historical test querying.
- Improved export engine.
- Infrastructure discovery with explicit scope and user approval.
- Additional diagram capabilities.

### Stage 3 — Architectural Expansion

Only if justified by real requirements:

- Alternative database backend.
- Remote application access.
- Multi-user access.
- Authentication and authorization.
- Concurrent test execution management.
- More advanced deployment models.

The architecture should avoid unnecessary coupling so these changes remain possible.

---

## 12. Technical Proof of Concept

Before implementing the full application, validate the highest-risk technical assumptions.

### Proof of Concept Scope

Build a small topology with:

- Three zones.
- Five infrastructure components.
- Three directional connections.
- Drag and drop.
- Zoom and pan.
- One custom node.
- One freehand annotation.
- PNG export.
- One local ICMP test.
- One local TCP connectivity test.

### Validation Criteria

The proof of concept must establish that:

1. React Flow can support the intended topology interaction.
2. SVG annotations work alongside the graph editor.
3. Component movement does not corrupt infrastructure data.
4. Connections can reference persistent entities.
5. PNG export produces a readable diagram.
6. Windows ICMP testing works reliably in the intended runtime.
7. TCP testing returns consistent and useful results.
8. Backend operations do not block unrelated frontend interactions.

Do not commit to a large-scale implementation before these risks are tested.

---

## 13. Proposed Implementation Roadmap

| Phase | Scope |
|---|---|
| Phase 0 | Project foundation and environment setup |
| Phase 1 | Topology engine and canvas |
| Phase 2 | Infrastructure inventory |
| Phase 3 | Zones and connection management |
| Phase 4 | Network testing engine |
| Phase 5 | Test history and status management |
| Phase 6 | Visualization modes |
| Phase 7 | Export and printing |
| Phase 8 | Dashboard, usability, and application polish |

Each phase must have its own detailed requirements, acceptance criteria, and implementation checklist.

A phase must not silently absorb requirements from a later phase.

---

## 14. Final Architectural Decisions

| Area | Decision |
|---|---|
| Architecture | Modular Monolith |
| Frontend | React + TypeScript |
| Build Tool | Vite |
| UI Styling | Tailwind CSS |
| UI Components | shadcn/ui |
| Topology Engine | React Flow |
| Drawing Layer | SVG |
| Client State | Zustand |
| API State | TanStack Query |
| Backend | Python + FastAPI |
| Validation | Pydantic |
| ORM | SQLAlchemy |
| Database | SQLite |
| Migration | Alembic |
| Network Testing | Python socket + controlled OS ping |
| Export | html-to-image + jsPDF initially |
| Frontend Testing | Vitest + React Testing Library |
| Backend Testing | Pytest |
| Deployment | Local-first |
| Cloud Dependency | None |
| Authentication | Not required initially |

**Final Principle:** InfraFlow should be built on a modular, secure, and lightweight architecture. Keep the core simple, enforce strong boundaries between modules, and introduce additional infrastructure only when actual requirements demand it.