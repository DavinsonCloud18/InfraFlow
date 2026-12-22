# InfraFlow — Phase 0: Project Foundation & Environment Setup

**Phase:** 0  
**Phase Name:** Project Foundation & Environment Setup  
**Document Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow

---

# 1. Objective

Establish the technical foundation required to develop InfraFlow.

Phase 0 focuses on initializing the project structure, configuring the development environment, establishing frontend-backend communication, preparing SQLite persistence, and implementing essential application infrastructure.

At the end of this phase, InfraFlow must have a working development environment where:

- The React frontend can run successfully.
- The FastAPI backend can run successfully.
- The frontend can communicate with the backend.
- SQLite can initialize and persist data.
- Database migrations work correctly.
- Basic application configuration and security controls are established.
- Frontend and backend testing environments are operational.

**Phase 0 is infrastructure preparation, not feature development.**

---

# 2. Scope

## 2.1 Included

1. Repository and project initialization.
2. Frontend environment setup.
3. Backend environment setup.
4. SQLite database initialization.
5. SQLAlchemy integration.
6. Alembic migration configuration.
7. Frontend-backend API communication.
8. Basic application configuration.
9. Initial security configuration.
10. Logging infrastructure.
11. Testing infrastructure.
12. Development documentation.

## 2.2 Explicitly Excluded

Do not implement the following in Phase 0:

- Infrastructure topology editor.
- React Flow integration.
- Infrastructure inventory management.
- Zone management.
- Network connection management.
- ICMP testing.
- TCP connectivity testing.
- PAM manual test recording.
- Test history management.
- Dashboard functionality.
- Diagram export.
- Infrastructure discovery.
- Authentication and authorization.
- Cloud synchronization.
- Desktop packaging.

These belong to later implementation phases.

---

# 3. Technology Stack

Use the approved InfraFlow technology baseline.

## 3.1 Frontend

| Technology | Version / Requirement |
|---|---|
| React | 19+ |
| TypeScript | Strict mode |
| Vite | Current stable compatible version |
| Tailwind CSS | Current stable compatible version |
| shadcn/ui | Initial setup |
| Lucide React | Icon library |
| Zustand | Initial installation and configuration |
| TanStack Query | Initial installation and configuration |
| React Hook Form | Initial installation |
| Zod | Initial installation |
| Vitest | Testing |
| React Testing Library | Component testing |

## 3.2 Backend

| Technology | Version / Requirement |
|---|---|
| Python | 3.12+ |
| FastAPI | Current stable compatible version |
| Pydantic | Compatible with FastAPI |
| SQLAlchemy | 2.x |
| Alembic | Current stable compatible version |
| Pytest | Testing |
| HTTPX | API testing |

## 3.3 Database

| Technology | Requirement |
|---|---|
| SQLite | Local database |
| SQLAlchemy | Database access |
| Alembic | Schema migrations |

## 3.4 Development Environment

- Windows 10/11.
- Node.js 22 LTS.
- npm.
- Python 3.12+.
- uv.
- Git.
- VS Code or equivalent IDE.
- Chrome or Microsoft Edge.

Do not introduce Docker, PostgreSQL, Redis, message brokers, or external cloud dependencies.

---

# 4. Project Structure

Establish the following initial directory structure:

```text
InfraFlow/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layouts/
│   │   │   ├── providers/
│   │   │   └── routes/
│   │   │
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   └── common/
│   │   │
│   │   ├── modules/
│   │   │
│   │   ├── services/
│   │   │   └── api/
│   │   │
│   │   ├── stores/
│   │   ├── hooks/
│   │   ├── schemas/
│   │   ├── types/
│   │   ├── utils/
│   │   │
│   │   ├── App.tsx
│   │   └── main.tsx
│   │
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── v1/
│   │   │
│   │   ├── core/
│   │   ├── database/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── services/
│   │   ├── network_testing/
│   │   │
│   │   ├── main.py
│   │   └── dependencies.py
│   │
│   ├── migrations/
│   ├── tests/
│   │
│   ├── .env.example
│   ├── alembic.ini
│   └── pyproject.toml
│
├── data/
│
├── logs/
│
├── exports/
│
├── docs/
│   ├── guidelines/
│   ├── architecture/
│   └── phases/
│
├── scripts/
│
├── .gitignore
└── README.md
```

The structure may be adjusted when necessary, but any structural deviation must preserve the architectural separation established in the project guidelines.

Empty directories may use `.gitkeep` when necessary.

Do not create unnecessary placeholder files throughout every module.

---

# 5. Frontend Setup

## 5.1 Application Initialization

Initialize a React + TypeScript application using Vite.

Requirements:

- Use TypeScript strict mode.
- Configure path aliases, preferably `@/`.
- Configure Tailwind CSS.
- Initialize shadcn/ui.
- Install Lucide React.
- Establish a consistent global styling foundation.
- Configure the application entry point.
- Establish a reusable API service layer.

## 5.2 Application Structure

Create a basic application shell.

The initial interface only needs to demonstrate that the frontend is operational.

It should contain:

- Application name: InfraFlow.
- Basic application layout.
- A minimal header or navigation placeholder.
- A main content area.
- Backend connection status.
- Application version display.

Do not build the actual dashboard or topology interface.

## 5.3 State Management

Prepare:

**Zustand**
- Configure the store location and conventions.
- Do not create unnecessary application stores before features exist.

**TanStack Query**
- Configure a shared QueryClient.
- Establish a consistent query provider.
- Prepare default query behavior.

## 5.4 API Client

Create a centralized API client.

Requirements:

- Read backend URL from environment configuration.
- Support JSON requests and responses.
- Handle HTTP errors consistently.
- Provide a reusable interface for future API modules.
- Avoid hardcoding backend URLs throughout frontend components.

Example environment variable:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

Do not expose secrets through Vite environment variables.

---

# 6. Backend Setup

## 6.1 FastAPI Initialization

Initialize a FastAPI application.

Requirements:

- Application title: InfraFlow API.
- API version: v1.
- Centralized configuration.
- Centralized error handling.
- CORS configuration.
- Logging configuration.
- API router structure.
- Health-check endpoint.

The backend must bind to `127.0.0.1` by default.

## 6.2 API Structure

Create the initial API structure:

```text
/api/v1/
    /health
```

Required endpoint:

```http
GET /api/v1/health
```

Example successful response:

```json
{
  "status": "ok",
  "application": "InfraFlow API",
  "version": "1.0.0"
}
```

The health endpoint should verify that the backend application is running.

Do not make it perform network discovery or external connectivity checks.

## 6.3 Configuration Management

Use centralized application settings.

Backend configuration must support:

- Application name.
- Application version.
- Development environment.
- Database location.
- Backend host.
- Backend port.
- Logging level.
- Allowed frontend origins.

Use environment variables for environment-specific configuration.

Provide `.env.example` files.

Do not commit actual `.env` files containing local or sensitive configuration.

Validate configuration values during application startup.

---

# 7. SQLite Database Initialization

## 7.1 Database Setup

Initialize SQLite as the application's primary persistent database.

Requirements:

- Create the database file automatically when necessary.
- Use SQLAlchemy 2.x.
- Configure a centralized database engine.
- Configure session management.
- Enable SQLite foreign-key enforcement.
- Establish transaction handling conventions.
- Configure Alembic migrations.

The database must not be accessed directly by frontend code.

## 7.2 Initial Database Schema

Phase 0 must not create the complete infrastructure schema.

Only create the minimum technical infrastructure necessary to validate the database integration.

A dedicated database metadata or schema-version mechanism may be used.

Do not create speculative business entities before their actual requirements are defined.

## 7.3 Database Location

Use a configurable database path.

Development default:

```text
InfraFlow/
    data/
        infraflow.db
```

The application must ensure that the parent directory exists before attempting database initialization.

The actual database file must be excluded from Git.

## 7.4 Migration Setup

Configure Alembic.

Requirements:

- Migration scripts must be stored in `backend/migrations/`.
- Migration configuration must reference SQLAlchemy metadata.
- Migration commands must work from the documented project environment.
- Initial migration must be executable.
- Database upgrades must preserve existing data.
- Schema changes must not be performed through ad-hoc table recreation.

Test both:

1. Creating a new database and applying migrations.
2. Running migrations against an already initialized database.

---

# 8. Frontend-Backend Communication

Establish a working communication flow.

Expected flow:

```text
Frontend
    |
    | HTTP GET
    v
API Client
    |
    v
FastAPI Backend
    |
    v
GET /api/v1/health
    |
    v
JSON Response
    |
    v
Frontend Connection Status
```

The frontend must display:

- Connected.
- Disconnected.
- Checking.

The status must reflect an actual health-check request.

Do not hardcode the connected state.

Use TanStack Query or an appropriate query mechanism to perform the health check.

Avoid aggressive polling. A lightweight initial check and reasonable retry behavior are sufficient for Phase 0.

---

# 9. Security Foundation

Implement the following security controls from the beginning.

## 9.1 Network Exposure

- Bind the backend to `127.0.0.1`.
- Do not bind to `0.0.0.0`.
- Restrict CORS to the configured frontend development origin.
- Do not use wildcard origins with credentialed requests.
- Keep the backend inaccessible from other network devices by default.

## 9.2 Input Handling

- Validate configuration inputs.
- Use Pydantic for backend request and response schemas.
- Do not trust frontend validation.
- Do not expose raw internal exceptions to users.

## 9.3 Database

- Enable foreign-key enforcement.
- Use parameterized database operations through SQLAlchemy.
- Do not construct SQL queries using untrusted string concatenation.
- Keep database credentials and sensitive configuration out of source control.

## 9.4 Logging

- Do not log passwords, credentials, tokens, or other sensitive values.
- Avoid logging full environment configuration.
- Use structured or consistently formatted application logs.
- Avoid exposing internal stack traces through public-facing API responses.

## 9.5 Filesystem

- Keep persistent data separate from source code.
- Do not allow arbitrary file paths from frontend requests to be used directly for database or export operations.
- Validate future file import/export paths at the backend boundary.

---

# 10. Logging Infrastructure

Establish separate logging responsibilities for:

- Application startup and shutdown.
- API requests and errors.
- Database initialization and migration errors.
- Unexpected application exceptions.

Development logs may be written to the console and optionally to a local log file.

Requirements:

- Centralized logging configuration.
- Consistent timestamps and severity levels.
- No sensitive information.
- Avoid excessive logging.

Do not implement an advanced logging dashboard.

---

# 11. Testing Infrastructure

## 11.1 Frontend

Configure:

- Vitest.
- React Testing Library.
- Basic test setup.
- Test scripts.

Create at least one basic test verifying that the application shell renders correctly.

## 11.2 Backend

Configure Pytest and HTTPX.

Create tests verifying:

- FastAPI application initialization.
- Health endpoint response.
- Configuration loading.
- Database connection.
- SQLAlchemy session behavior.

## 11.3 Database Tests

Database tests should use an isolated temporary database.

Tests must not modify the actual development database.

Verify that foreign-key enforcement is active.

## 11.4 Test Scripts

Provide convenient commands for running frontend and backend tests.

The project should not require manually executing individual test files.

---

# 12. Development Commands

Provide documented commands for the development workflow.

Examples:

**Frontend**

```bash
cd frontend
npm install
npm run dev
npm run build
npm run test
```

**Backend**

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
uv run pytest
```

**Database**

```bash
cd backend
uv run alembic upgrade head
uv run alembic current
```

The exact commands may be adjusted to match the final configuration, but they must be documented and verified.

Provide a simple startup procedure that makes it clear how to start both frontend and backend.

A startup script may be created if it simplifies local development without introducing unnecessary complexity.

---

# 13. Documentation Requirements

Create or update:

## README.md

Include:

- Project overview.
- Technology stack.
- Prerequisites.
- Installation instructions.
- Development startup instructions.
- Testing instructions.
- Database location.
- Basic troubleshooting.

## Development Documentation

Document:

- Project directory structure.
- Environment configuration.
- API base URL.
- Database initialization.
- Migration commands.
- Testing commands.

Keep implementation-specific documentation inside the `docs/` directory.

---

# 14. Acceptance Criteria

Phase 0 is complete only when all the following criteria pass.

## A. Project Initialization

- [ ] Frontend project initializes successfully.
- [ ] Backend project initializes successfully.
- [ ] Directory structure follows the approved architecture.
- [ ] Dependencies are correctly declared and locked.
- [ ] `.gitignore` excludes local databases, environments, caches, logs, and generated exports.

## B. Frontend

- [ ] React application starts successfully.
- [ ] TypeScript strict mode is enabled.
- [ ] Tailwind CSS works.
- [ ] shadcn/ui is initialized.
- [ ] Lucide React is available.
- [ ] Zustand is configured.
- [ ] TanStack Query is configured.
- [ ] API client is implemented.
- [ ] Application shell renders correctly.

## C. Backend

- [ ] FastAPI application starts successfully.
- [ ] Backend binds to `127.0.0.1`.
- [ ] API version structure is established.
- [ ] Health endpoint returns the expected response.
- [ ] Configuration is centralized.
- [ ] CORS is restricted to configured origins.
- [ ] Logging is configured.

## D. Database

- [ ] SQLite database initializes automatically.
- [ ] SQLAlchemy connection works.
- [ ] Foreign-key enforcement is active.
- [ ] Alembic is configured.
- [ ] Initial migration can be applied.
- [ ] Database location is configurable.
- [ ] Database file is excluded from Git.

## E. Integration

- [ ] Frontend successfully calls the backend health endpoint.
- [ ] Frontend displays the actual connection state.
- [ ] API errors are handled consistently.
- [ ] No hardcoded successful connection status exists.

## F. Testing

- [ ] Frontend test suite executes successfully.
- [ ] Backend test suite executes successfully.
- [ ] Database tests use an isolated database.
- [ ] Production frontend build succeeds.
- [ ] No critical startup errors remain.

## G. Documentation

- [ ] README contains setup instructions.
- [ ] Development commands are documented.
- [ ] Environment configuration is documented.
- [ ] Database and migration procedures are documented.

---

# 15. Definition of Done

Phase 0 is considered complete when:

1. Both frontend and backend run independently.
2. Both applications communicate successfully.
3. SQLite initializes and persists data.
4. Alembic migrations work.
5. Security baseline is established.
6. Frontend and backend tests pass.
7. Production frontend build succeeds.
8. Development documentation is complete.
9. No features outside the Phase 0 scope have been implemented.

The developer must provide a completion report containing:

- Implemented directory structure.
- Technologies and dependency versions.
- Environment setup instructions.
- Database initialization procedure.
- API health-check result.
- Test execution results.
- Build result.
- Known limitations or unresolved issues.

---

# 16. Important Implementation Instructions

Before implementing:

1. Read the System Implementation Guidelines.
2. Read the Tech Stack & Architecture Specification.
3. Review this Phase 0 document.
4. Identify any conflicts or technical incompatibilities.
5. Explain any required deviations before proceeding.

During implementation:

- Follow the approved architecture.
- Avoid speculative feature development.
- Do not install unnecessary dependencies.
- Do not create business entities prematurely.
- Keep modules separated.
- Use strict typing.
- Write maintainable code.
- Verify actual behavior rather than assuming configuration is correct.

After implementation:

- Run all required tests.
- Verify frontend-backend communication.
- Verify SQLite persistence and migrations.
- Verify the production frontend build.
- Report any incomplete acceptance criteria honestly.

**Do not proceed to Phase 1 automatically. Wait for explicit approval after Phase 0 has been reviewed.**

---

# Final Expected Result

At the end of Phase 0, InfraFlow should be a technically operational but functionally minimal application.

The user should be able to start the frontend, start the backend, see their connection status, and verify that the local database is ready.

No infrastructure visualization or network-testing functionality is expected yet.

**Phase 0 establishes the foundation. Phase 1 will build the topology engine on top of it.**