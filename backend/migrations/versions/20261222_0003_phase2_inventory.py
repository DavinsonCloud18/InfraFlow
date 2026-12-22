"""Phase 2 infrastructure inventory tables and DiagramNode component FK.

Revision ID: 20261222_0003
Revises: 20261222_0002
Create Date: 2026-12-22 18:25:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "20261222_0003"
down_revision: str | Sequence[str] | None = "20261222_0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "infrastructure_components",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("component_type", sa.String(length=50), nullable=False),
        sa.Column("custom_type_label", sa.String(length=100), nullable=True),
        sa.Column("hostname", sa.String(length=255), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("purpose", sa.String(length=500), nullable=True),
        sa.Column("environment", sa.String(length=50), nullable=False, server_default="unspecified"),
        sa.Column("custom_environment_label", sa.String(length=100), nullable=True),
        sa.Column("operating_system", sa.String(length=200), nullable=True),
        sa.Column("cpu_cores", sa.Integer(), nullable=True),
        sa.Column("memory_gb", sa.Float(), nullable=True),
        sa.Column("storage_gb", sa.Float(), nullable=True),
        sa.Column("additional_specs", sa.Text(), nullable=True),
        sa.Column("owner", sa.String(length=200), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_infrastructure_components")),
    )
    op.create_index(
        op.f("ix_infrastructure_components_name"), "infrastructure_components", ["name"]
    )
    op.create_index(
        op.f("ix_infrastructure_components_component_type"),
        "infrastructure_components",
        ["component_type"],
    )
    op.create_index(
        op.f("ix_infrastructure_components_hostname"), "infrastructure_components", ["hostname"]
    )
    op.create_index(
        op.f("ix_infrastructure_components_environment"),
        "infrastructure_components",
        ["environment"],
    )
    op.create_index(
        op.f("ix_infrastructure_components_status"), "infrastructure_components", ["status"]
    )

    op.create_table(
        "component_ip_addresses",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("component_id", sa.String(length=64), nullable=False),
        sa.Column("address", sa.String(length=45), nullable=False),
        sa.Column("address_type", sa.String(length=10), nullable=False),
        sa.Column("label", sa.String(length=100), nullable=True),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["component_id"],
            ["infrastructure_components.id"],
            name=op.f("fk_component_ip_addresses_component_id_infrastructure_components"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_component_ip_addresses")),
        sa.UniqueConstraint(
            "component_id",
            "address",
            name="uq_component_ip_addresses_component_id_address",
        ),
    )
    op.create_index(
        op.f("ix_component_ip_addresses_component_id"),
        "component_ip_addresses",
        ["component_id"],
    )
    op.create_index(
        op.f("ix_component_ip_addresses_address"),
        "component_ip_addresses",
        ["address"],
    )

    # Extend diagram_nodes non-destructively via batch mode for SQLite
    with op.batch_alter_table("diagram_nodes", schema=None) as batch_op:
        batch_op.add_column(sa.Column("custom_label", sa.String(length=200), nullable=True))
        batch_op.create_foreign_key(
            op.f("fk_diagram_nodes_component_id_infrastructure_components"),
            "infrastructure_components",
            ["component_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    with op.batch_alter_table("diagram_nodes", schema=None) as batch_op:
        batch_op.drop_constraint(
            op.f("fk_diagram_nodes_component_id_infrastructure_components"),
            type_="foreignkey",
        )
        batch_op.drop_column("custom_label")

    op.drop_index(op.f("ix_component_ip_addresses_address"), table_name="component_ip_addresses")
    op.drop_index(
        op.f("ix_component_ip_addresses_component_id"), table_name="component_ip_addresses"
    )
    op.drop_table("component_ip_addresses")

    op.drop_index(op.f("ix_infrastructure_components_status"), table_name="infrastructure_components")
    op.drop_index(
        op.f("ix_infrastructure_components_environment"), table_name="infrastructure_components"
    )
    op.drop_index(
        op.f("ix_infrastructure_components_hostname"), table_name="infrastructure_components"
    )
    op.drop_index(
        op.f("ix_infrastructure_components_component_type"), table_name="infrastructure_components"
    )
    op.drop_index(op.f("ix_infrastructure_components_name"), table_name="infrastructure_components")
    op.drop_table("infrastructure_components")
