# InfraFlow

**InfraFlow** is a local-first desktop web workbench for **infrastructure visualization, authoritative inventory documentation, zone & connection modeling, on-demand network connectivity testing, scope-limited discovery, multi-mode topology analysis, and presentation-grade export/printing**.

Built as a **Modular Monolith** targeting **Windows 10/11**, InfraFlow runs entirely on `localhost` with a local SQLite database—requiring no external cloud services, no background monitoring agents, and no stored server credentials.

---

## Table of Contents

1. [Core Design Principles & Safety Guardrails](#core-design-principles--safety-guardrails)
2. [Features & Modules (V1 Complete)](#features--modules-v1-complete)
3. [Technology Stack](#technology-stack)
4. [Project Structure](#project-structure)
5. [Prerequisites (Windows 10/11)](#prerequisites-windows-1011)
6. [First-Time Installation](#first-time-installation)
7. [How to Run Locally](#how-to-run-locally)
8. [Database & Alembic Migrations](#database--alembic-migrations)
9. [REST API Overview](#rest-api-overview)
10. [Configuration & Safety Limits](#configuration--safety-limits)
11. [Testing & Verification](#testing--verification)
12. [Troubleshooting](#troubleshooting)

---

## Core Design Principles & Safety Guardrails

InfraFlow enforces strict architectural boundaries so diagrams, inventory records, test evidence, and discovery observations remain trustworthy over time:

- **One Component, Many Diagrams**: An `InfrastructureComponent` is created once in Inventory and can be linked into multiple topology diagrams without duplicating server records.
- **Visual Customization Never Mutates Inventory**: Moving, resizing, or styling a node or zone box on a diagram never silently modifies official infrastructure attributes or zone membership.
- **IP Addresses Are Separate Entities**: A component can hold multiple IPv4/IPv6 addresses (with one primary IP), and IPs can change or be reassigned without breaking server identity.
- **Archive, Not Hard Delete**: Archiving a component, zone, or connection preserves historical test records, discovery import references, and audit integrity.
- **One Connection, Multiple Ports**: A single directional `Connection` (`Source → Target`) carries multiple protocol/port definitions (e.g., `TCP:5432`, `TCP:6432`) rather than cluttering topologies with one edge per port.
- **Truthful Connectivity Applicability**: Local ICMP/TCP tests executed from the `InfraFlow Host` laptop **cannot** prove server-to-server connectivity (e.g., `APP → DB`). Local tests linked to a `Connection` are strictly recorded as `indirect` applicability and never mark a connection as `Verified`; only direct evidence (such as a recorded PAM session from the actual source server) produces `direct` applicability.
- **Authorized, Bounded, Non-Destructive Discovery**:
  - Strictly **on-demand** (never scheduled or continuous background scanning).
  - Requires **explicit user authorization confirmation** before starting.
  - Enforces hard limits on target count, port count, concurrency, timeouts, and prohibits public IP scanning by default.
  - Discovery results are stored separately from official Inventory—**never auto-imported**, never auto-creating Connections or assigning Zones, and never overwriting existing component fields when linking.
- **Local-Only Security Baseline**: Backend binds strictly to `127.0.0.1:8000` with CORS restricted to local frontend origins, `PRAGMA foreign_keys=ON`, and no SSH/PAM credential storage.

---

## Features & Modules (V1 Complete)

### 1. Operational Dashboard & Global Search
- Default landing page summarizing active/archived components, zones, connections, diagrams, connectivity verification posture, and discovery sessions.
- Breakdown distributions by component type, environment, and zone.
- Actionable **Attention Items** (failed connections, untested connections, indirect-only connections, discovery hosts awaiting review) and **Recent Activity** feed.
- Instant **Global Search (`Ctrl+K`)** across components, IP addresses, zones, connections, diagrams, and discovery sessions.

### 2. Interactive Topology Canvas & Annotation Engine
- React Flow canvas integrated with a synchronized SVG annotation layer supporting nodes, directional/parallel edges, zone containers, freehand drawing, rectangles, ellipses, arrows, and text callouts.
- Pointer-isolated drawing tools (drawing on the canvas never accidentally drags nodes).
- Coalesced **Undo/Redo** history (drag gestures are grouped cleanly rather than flooding history).
- **Transactional persistence** of nodes, edges, zones, annotations, and viewport state in one atomic save.

### 3. Infrastructure Inventory & IP Management
- Full CRUD, search, filtering, sorting, and pagination for infrastructure components (`application_server`, `web_server`, `database_server`, `load_balancer`, `firewall`, `router`, `switch`, `reverse_proxy`, `cache_server`, `monitoring_server`, `external_service`, `custom`).
- Dedicated IPv4/IPv6 address management per component with normalization and primary-IP rules.
- Seamless two-way integration with Topology diagrams (place existing components on canvas, create new components from canvas, or unlink visual nodes without deleting inventory).

### 4. Zones & Directional Connections
- Environment-aware logical **Zones** with color coding and explicit component assignment.
- Directional **Connections** (`Source → Target`) with multi-port definitions (`tcp`, `udp`, `icmp`, etc.), linked cleanly to visual `DiagramEdge` representations across multiple diagrams.

### 5. Network Connectivity Testing
- **Local On-Demand Tests**: Bounded ICMP ping and TCP connect checks executed safely (`shell=False`) from the InfraFlow Host with cancellation support and concurrency limits.
- **PAM Manual Recording**: Structured recording of connectivity tests performed manually via PAM/bastion from the actual source host, capturing execution source, target IP/port, observed result, and notes.
- **Immutable Test History**: Historical target IP snapshots and per-port derived connection status summaries (`Verified`, `Partially Verified`, `Failed`, `Indirect Only`, `Untested`, `Error/Unknown`).

### 6. On-Demand Infrastructure Discovery
- **3-Step Guided Wizard**: Define Scope (individual IPv4/IPv6 or explicit CIDR ranges) → Select Methods & TCP Ports (presets + custom ports) → Review Validation Summary & Confirm Authorization.
- Live session progress tracking (polled only while a session is `running`) with safe cancellation.
- **Inventory Reconciliation & Selective Import**: Automatically compares discovered IPs against Inventory (`No Match`, `Exact IP Match`, `Multiple Matches`) and lets users inspect port observations, create new components, non-destructively link to existing components, bulk import transactionally, or exclude hosts.

### 7. Visualization Modes
Switch instantly between three non-destructive visual modes on any topology diagram without altering layout or dirty state:
- **Infrastructure Mode**: Emphasizes component types, environments, primary IPs, and zone structure.
- **Network Flow Mode**: Emphasizes directional data flows, protocol/port labels, and traffic paths.
- **Testing Mode**: Overlays live connectivity test status badges and per-port verification states directly onto components and edges.
- Each mode maintains **independent filters**, display configuration toggles, and a context-sensitive right properties panel.

### 8. Export & Printing Pipeline
- Dedicated diagram-first SVG rendering pipeline (not a raw DOM screenshot) supporting:
  - **PNG** and **JPEG** high-resolution raster exports.
  - **Single-Page PDF** and **Multi-Page Tiled High-Res PDF** via `jsPDF`.
- **4 Export Scopes**: Entire Diagram, Current Viewport, Selected Elements, or Specific Zone.
- **4 Presets**: Presentation, Documentation, Technical Review, and Sanitized External Share.
- **Data-Layer Privacy Masking**: Redacts IP addresses, hostnames, and/or sensitive notes before rendering.
- Dynamic auto-generated legend and live print preview.

### 9. Settings & Local Preferences
- Light / Dark / System theme switching, preferred date/timestamp format, default visualization mode, and default export preferences persisted locally in browser storage.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend (`frontend/`)** | React 19, TypeScript (strict mode), Vite 6, Tailwind CSS v4, `@xyflow/react` (React Flow), Lucide React, Zustand, TanStack Query, React Hook Form, Zod, `jsPDF`, Vitest, React Testing Library |
| **Backend (`backend/`)** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic, Uvicorn, Pytest, HTTPX |
| **Database** | Local SQLite (`data/infraflow.db`) with `PRAGMA foreign_keys=ON` and WAL journal mode |

---

## Project Structure

```text
Tools - InfraFlow/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # FastAPI routers (health, dashboard, diagrams, components, zones, connections, network_tests, discovery)
│   │   ├── core/            # Settings, logging, error handling, safety limits
│   │   ├── database/        # SQLAlchemy engine, session factory, SQLite pragmas
│   │   ├── models/          # ORM models across all phases
│   │   ├── schemas/         # Pydantic v2 request/response schemas
│   │   └── services/        # Business logic, network_testing/, discovery/
│   ├── migrations/          # Alembic schema migrations (20261222_0001 -> 20261222_0006)
│   └── tests/               # Backend Pytest unit & integration test suite (39 tests)
├── frontend/
│   ├── src/
│   │   ├── app/             # AppShell (collapsible sidebar, layout, global chrome)
│   │   ├── components/      # Shared UI components (StateViews, ToastViewport, etc.)
│   │   ├── modules/         # Feature modules: dashboard, topology, inventory, zones, connections, networkTesting, discovery, export, settings
│   │   ├── stores/          # Zustand stores (topology, preferences, toasts)
│   │   └── test/            # Vitest + React Testing Library suite (30 tests across 9 files)
│   └── vite.config.ts       # Vite dev server (127.0.0.1:5173) + /api proxy to 127.0.0.1:8000
├── data/                    # Local SQLite database (data/infraflow.db, gitignored)
├── exports/                 # Local export outputs (gitignored)
├── scripts/                 # Windows launcher scripts (run-backend.cmd, run-frontend.cmd)
├── docs/                    # Development documentation
└── Guidelines/              # System implementation & Phase 0–8 specifications
```

---

## Prerequisites (Windows 10/11)

- **Node.js 22 LTS+** (`npm.cmd`)
- **Python 3.12+**
- **`uv`** Python package manager (recommended for dependency sync)
- **Git**

---

## First-Time Installation

If setting up from a fresh clone:

1. **Install frontend dependencies**:
   ```powershell
   npm.cmd install --prefix frontend
   ```

2. **Install backend dependencies**:
   ```powershell
   uv sync --directory backend
   ```

3. **Initialize / upgrade the local SQLite database schema**:
   ```powershell
   cd backend
   .\.venv\Scripts\alembic.exe upgrade head
   ```
   *(Or `uv run alembic upgrade head` from `backend/`.)*

4. *(Optional)* Copy environment templates if you want to override defaults:
   ```powershell
   copy .env.example .env
   copy backend\.env.example backend\.env
   copy frontend\.env.example frontend\.env
   ```

---

## How to Run Locally

Start the **backend** and **frontend** in **two separate terminals** from the project root (`Tools - InfraFlow`).

### 1. Start the Backend (`http://127.0.0.1:8000`)

Using the helper script:
```powershell
.\scripts\run-backend.cmd
```

Or manually:
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Start the Frontend (`http://127.0.0.1:5173`)

In a second terminal, using the helper script:
```powershell
.\scripts\run-frontend.cmd
```

Or manually:
```powershell
npm.cmd run dev --prefix frontend
```

> **Windows PowerShell Note**: Use `npm.cmd` instead of `npm` if your PowerShell `ExecutionPolicy` blocks `.ps1` scripts.

### 3. Open in Browser

- **InfraFlow Web Workbench**: http://127.0.0.1:5173
- **Backend Health Check**: http://127.0.0.1:8000/api/v1/health
- **Interactive API Docs (Swagger UI, dev mode)**: http://127.0.0.1:8000/api/docs

---

## Database & Alembic Migrations

- Default database file: `data/infraflow.db` (excluded from Git via `.gitignore`).
- Current schema revision: **`20261222_0006 (head)`**:
  - `20261222_0001`: Phase 0 foundation metadata
  - `20261222_0002`: Phase 1 diagrams, nodes, edges, annotations
  - `20261222_0003`: Phase 2 infrastructure components & IP addresses
  - `20261222_0004`: Phase 3 zones, connections, connection ports, diagram zones
  - `20261222_0005`: Phase 4 network connectivity test history
  - `20261222_0006`: Phase 5 discovery sessions, hosts, port results, import records

Common migration commands (run from `backend/`):
```powershell
# Check current database revision
.\.venv\Scripts\alembic.exe current

# Apply all pending migrations
.\.venv\Scripts\alembic.exe upgrade head
```

---

## REST API Overview

All API endpoints are mounted under `/api/v1`:

| Prefix | Purpose |
|---|---|
| `/api/v1/health` | Service & SQLite pragma health check (`foreign_keys`, `journal_mode`) |
| `/api/v1/dashboard/overview` | Operational counts, distributions, recent activity, attention items |
| `/api/v1/search` | Global search across components, IPs, zones, connections, diagrams, discovery sessions |
| `/api/v1/diagrams` | Topology diagram CRUD & transactional canvas save/load |
| `/api/v1/components` | Infrastructure component inventory CRUD, archive/restore, IP address management |
| `/api/v1/zones` | Logical zone CRUD, archive/restore, component assignments |
| `/api/v1/connections` | Directional multi-port connection CRUD, archive/restore, port definitions |
| `/api/v1/network-tests` | Local ICMP/TCP execution, cancellation, PAM manual recording, derived summaries |
| `/api/v1/discovery` | Scope validation, authorized session execution, cancellation, host/port inspection, selective import/link/exclude |

---

## Configuration & Safety Limits

Key default backend safety bounds in `backend/app/core/config.py`:

- **Server Binding**: `127.0.0.1:8000` (local-only)
- **Discovery Limits**:
  - `discovery_max_targets_per_session = 64`
  - `discovery_max_ports_per_target = 15`
  - `discovery_max_concurrency = 5`
  - `discovery_per_operation_timeout_seconds = 1.5`
  - `discovery_max_session_duration_seconds = 120.0`
  - `discovery_max_active_sessions = 2`
  - `discovery_allow_public_ips = False`

---

## Testing & Verification

### Backend Test Suite (Pytest)
Uses isolated temporary SQLite databases (never touches `data/infraflow.db`):
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend Typecheck, Tests (Vitest), and Production Build
```powershell
npm.cmd run typecheck --prefix frontend
npm.cmd run test --prefix frontend
npm.cmd run build --prefix frontend
```

---

## Troubleshooting

- **PowerShell blocks `npm` (`running scripts is disabled on this system`)**:
  Use `npm.cmd` directly (e.g., `npm.cmd run dev --prefix frontend`), or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` in PowerShell.
- **`uv` is not recognized after installation**:
  Close and reopen your terminal or IDE so the updated Windows User `PATH` takes effect. Alternatively, invoke the virtual environment binaries directly under `backend\.venv\Scripts\`.
- **Frontend cannot reach `/api/v1/*`**:
  Ensure the backend is running on `127.0.0.1:8000` and use `npm.cmd run dev` (which proxies `/api` to `http://127.0.0.1:8000`) rather than `vite preview`.
- **Port `8000` or `5173` already in use**:
  Stop any leftover `uvicorn` or `vite` terminal sessions before restarting.
