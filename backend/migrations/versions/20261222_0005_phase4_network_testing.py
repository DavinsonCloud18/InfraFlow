"""Phase 4: Network connectivity testing history table

Revision ID: 20261222_0005
Revises: 20261222_0004
Create Date: 2026-12-22 18:55:00.000000
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "20261222_0005"
down_revision = "20261222_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "network_tests",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("test_type", sa.String(length=16), nullable=False),
        sa.Column("execution_method", sa.String(length=16), nullable=False),
        sa.Column("execution_origin", sa.String(length=200), nullable=False),
        sa.Column("execution_component_id", sa.String(length=64), nullable=True),
        sa.Column("target_component_id", sa.String(length=64), nullable=True),
        sa.Column("connection_id", sa.String(length=64), nullable=True),
        sa.Column("connection_port_id", sa.String(length=64), nullable=True),
        sa.Column("applicability", sa.String(length=16), nullable=True),
        sa.Column("source_ip_snapshot", sa.String(length=64), nullable=True),
        sa.Column("destination_ip", sa.String(length=64), nullable=False),
        sa.Column("protocol", sa.String(length=16), nullable=False),
        sa.Column("destination_port", sa.Integer(), nullable=True),
        sa.Column("result", sa.String(length=16), nullable=False),
        sa.Column("response_time_ms", sa.Float(), nullable=True),
        sa.Column("packet_loss_percent", sa.Float(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=True),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("tested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["execution_component_id"],
            ["infrastructure_components.id"],
            name="fk_network_tests_execution_component_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["target_component_id"],
            ["infrastructure_components.id"],
            name="fk_network_tests_target_component_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["connections.id"],
            name="fk_network_tests_connection_id",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["connection_port_id"],
            ["connection_ports.id"],
            name="fk_network_tests_connection_port_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index("ix_network_tests_test_type", "network_tests", ["test_type"])
    op.create_index("ix_network_tests_execution_method", "network_tests", ["execution_method"])
    op.create_index("ix_network_tests_execution_origin", "network_tests", ["execution_origin"])
    op.create_index(
        "ix_network_tests_execution_component_id", "network_tests", ["execution_component_id"]
    )
    op.create_index(
        "ix_network_tests_target_component_id", "network_tests", ["target_component_id"]
    )
    op.create_index("ix_network_tests_connection_id", "network_tests", ["connection_id"])
    op.create_index("ix_network_tests_connection_port_id", "network_tests", ["connection_port_id"])
    op.create_index("ix_network_tests_applicability", "network_tests", ["applicability"])
    op.create_index("ix_network_tests_destination_ip", "network_tests", ["destination_ip"])
    op.create_index("ix_network_tests_result", "network_tests", ["result"])
    op.create_index("ix_network_tests_tested_at", "network_tests", ["tested_at"])


def downgrade() -> None:
    op.drop_index("ix_network_tests_tested_at", table_name="network_tests")
    op.drop_index("ix_network_tests_result", table_name="network_tests")
    op.drop_index("ix_network_tests_destination_ip", table_name="network_tests")
    op.drop_index("ix_network_tests_applicability", table_name="network_tests")
    op.drop_index("ix_network_tests_connection_port_id", table_name="network_tests")
    op.drop_index("ix_network_tests_connection_id", table_name="network_tests")
    op.drop_index("ix_network_tests_target_component_id", table_name="network_tests")
    op.drop_index("ix_network_tests_execution_component_id", table_name="network_tests")
    op.drop_index("ix_network_tests_execution_origin", table_name="network_tests")
    op.drop_index("ix_network_tests_execution_method", table_name="network_tests")
    op.drop_index("ix_network_tests_test_type", table_name="network_tests")
    op.drop_table("network_tests")
