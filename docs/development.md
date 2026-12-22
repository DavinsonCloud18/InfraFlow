# InfraFlow — Development Guide (Phase 0 Baseline)

This document describes the local development structure, environment configuration, database lifecycle, and verification commands for InfraFlow.

## 1. Directory Structure

```text
InfraFlow/
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind + shadcn/ui
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layouts/        # Shared application shell layouts
│   │   │   ├── providers/      # QueryClientProvider and root providers
│   │   │   └── routes/         # Route definitions
│   │   ├── components/
│   │   │   ├── ui/             # shadcn/ui reusable primitives
│   │   │   └── common/         # Shared domain-agnostic UI components
│   │   ├── modules/            # Feature modules (introduced starting Phase 1)
│   │   ├── services/
│   │   │   ├── api/            # Centralized HTTP API client and endpoints
│   │   │   └── query/          # Shared TanStack Query client
│   │   ├── stores/             # Zustand client-side state stores
│   │   ├── hooks/
│   │   ├── schemas/            # Zod schemas
│   │   ├── types/
│   │   ├── utils/
│   │   ├── test/               # Vitest setup and test files
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── .env.example
│   ├── components.json
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
│
├── backend/                    # Python 3.12+ + FastAPI + SQLAlchemy 2.x + Alembic
│   ├── app/
│   │   ├── api/v1/             # Versioned HTTP API endpoints (/api/v1/...)
│   │   ├── core/               # Settings, logging, centralized error handlers
│   │   ├── database/           # SQLAlchemy base, engine, session management
│   │   ├── models/             # SQLAlchemy ORM models
│   │   ├── schemas/            # Pydantic request/response schemas
│   │   ├── repositories/       # Data access layer
│   │   ├── services/           # Business logic layer
│   │   ├── network_testing/    # Isolated ICMP/TCP testing layer (Phase 4)
│   │   ├── dependencies.py     # Shared FastAPI dependencies
│   │   └── main.py             # Application factory and middleware
│   ├── migrations/             # Alembic migration scripts
│   ├── tests/                  # Pytest + HTTPX test suite
│   ├── .env.example
│   ├── alembic.ini
│   └── pyproject.toml
│
├── data/                       # Runtime SQLite database & backups (gitignored)
├── logs/                       # Local application logs (gitignored)
├── exports/                    # Generated diagram exports (gitignored)
├── docs/                       # Technical & implementation documentation
├── scripts/                    # Local Windows helper scripts
├── .env.example
├── .gitignore
└── README.md
```

## 2. Environment Configuration

- Backend reads `INFRAFLOW_*` environment variables and optionally loads `.env` from the repository root or `backend/.env` (template files: `.env.example` and `backend/.env.example`).
- Frontend reads Vite environment variables from `frontend/.env` (template: `frontend/.env.example`).
- Never commit `.env` files containing local overrides or sensitive values.

### API Base URL

- Backend default address: `http://127.0.0.1:8000` (local-only binding; never bind to `0.0.0.0` by default).
- Versioned API prefix: `/api/v1` (e.g., `GET http://127.0.0.1:8000/api/v1/health`).
- In development, Vite runs on `http://127.0.0.1:5173` and proxies `/api` to `http://127.0.0.1:8000`. Frontend `VITE_API_BASE_URL` defaults to `/api/v1` and can also be set to `http://127.0.0.1:8000/api/v1`.

## 3. Database Initialization & Migrations

- Default database file: `data/infraflow.db` (configurable via `INFRAFLOW_DATABASE_URL` or `INFRAFLOW_DATA_DIR`).
- Parent directories (`data/`, `data/backups/`, `logs/`, `exports/`) are created automatically when needed.
- Every SQLite connection enforces `PRAGMA foreign_keys=ON` and configures `WAL` journal mode for file-backed databases.

### Migration Commands

Run from `backend/`:

```cmd
cd backend
.venv\Scripts\alembic.exe upgrade head
.venv\Scripts\alembic.exe current
```

Or using `uv`:

```cmd
cd backend
uv run alembic upgrade head
uv run alembic current
```

To create a new migration in future phases after updating SQLAlchemy models:

```cmd
cd backend
uv run alembic revision --autogenerate -m "describe_change"
```

## 4. Testing & Build Commands

### Backend

```cmd
cd backend
uv run pytest -v
```

*(or `backend\.venv\Scripts\pytest.exe backend\tests -v`)*

### Frontend

```cmd
cd frontend
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
```
