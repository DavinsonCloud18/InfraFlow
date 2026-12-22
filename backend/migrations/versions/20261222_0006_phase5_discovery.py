"""Phase 5: Infrastructure discovery sessions, hosts, port results, and import records

Revision ID: 20261222_0006
Revises: 20261222_0005
Create Date: 2026-12-22 21:40:00.000000
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "20261222_0006"
down_revision = "20261222_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "discovery_sessions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("target_scope", sa.Text(), nullable=False),
        sa.Column("resolved_targets_json", sa.Text(), nullable=False),
        sa.Column("target_count", sa.Integer(), nullable=False),
        sa.Column("discovery_methods_json", sa.Text(), nullable=False),
        sa.Column("selected_ports_json", sa.Text(), nullable=False),
        sa.Column("execution_origin", sa.String(length=200), nullable=False),
        sa.Column("authorization_confirmed", sa.Boolean(), nullable=False),
        sa.Column("authorization_confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("completed_targets", sa.Integer(), nullable=False),
        sa.Column("error_count", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_discovery_sessions_name", "discovery_sessions", ["name"])
    op.create_index("ix_discovery_sessions_status", "discovery_sessions", ["status"])
    op.create_index("ix_discovery_sessions_created_at", "discovery_sessions", ["created_at"])

    op.create_table(
        "discovery_hosts",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("ip_address", sa.String(length=64), nullable=False),
        sa.Column("address_type", sa.String(length=16), nullable=False),
        sa.Column("hostname", sa.String(length=255), nullable=True),
        sa.Column("host_availability", sa.String(length=24), nullable=False),
        sa.Column("inventory_match_id", sa.String(length=64), nullable=True),
        sa.Column("match_status", sa.String(length=24), nullable=False),
        sa.Column("import_status", sa.String(length=24), nullable=False),
        sa.Column("discovered_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["discovery_sessions.id"],
            name="fk_discovery_hosts_session_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["inventory_match_id"],
            ["infrastructure_components.id"],
            name="fk_discovery_hosts_inventory_match_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_discovery_hosts_session_id", "discovery_hosts", ["session_id"])
    op.create_index("ix_discovery_hosts_ip_address", "discovery_hosts", ["ip_address"])
    op.create_index("ix_discovery_hosts_host_availability", "discovery_hosts", ["host_availability"])
    op.create_index(
        "ix_discovery_hosts_inventory_match_id", "discovery_hosts", ["inventory_match_id"]
    )
    op.create_index("ix_discovery_hosts_match_status", "discovery_hosts", ["match_status"])
    op.create_index("ix_discovery_hosts_import_status", "discovery_hosts", ["import_status"])

    op.create_table(
        "discovery_port_results",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("discovery_host_id", sa.String(length=64), nullable=False),
        sa.Column("port", sa.Integer(), nullable=False),
        sa.Column("protocol", sa.String(length=16), nullable=False),
        sa.Column("result", sa.String(length=32), nullable=False),
        sa.Column("response_time_ms", sa.Float(), nullable=True),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("tested_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["discovery_host_id"],
            ["discovery_hosts.id"],
            name="fk_discovery_port_results_host_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_discovery_port_results_discovery_host_id",
        "discovery_port_results",
        ["discovery_host_id"],
    )
    op.create_index("ix_discovery_port_results_result", "discovery_port_results", ["result"])

    op.create_table(
        "discovery_import_records",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("discovery_host_id", sa.String(length=64), nullable=False),
        sa.Column("component_id", sa.String(length=64), nullable=False),
        sa.Column("import_action", sa.String(length=24), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["discovery_host_id"],
            ["discovery_hosts.id"],
            name="fk_discovery_import_records_host_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["component_id"],
            ["infrastructure_components.id"],
            name="fk_discovery_import_records_component_id",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_discovery_import_records_discovery_host_id",
        "discovery_import_records",
        ["discovery_host_id"],
    )
    op.create_index(
        "ix_discovery_import_records_component_id",
        "discovery_import_records",
        ["component_id"],
    )


def downgrade() -> None:
    op.drop_table("discovery_import_records")
    op.drop_table("discovery_port_results")
    op.drop_table("discovery_hosts")
    op.drop_table("discovery_sessions")
