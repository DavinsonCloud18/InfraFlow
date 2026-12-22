"""Phase 3 zones, connections, connection ports, diagram zones, and FKs.

Revision ID: 20261222_0004
Revises: 20261222_0003
Create Date: 2026-12-22 18:35:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "20261222_0004"
down_revision: str | Sequence[str] | None = "20261222_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "zones",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("zone_type", sa.String(length=50), nullable=False),
        sa.Column("environment", sa.String(length=50), nullable=False, server_default="unspecified"),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("color", sa.String(length=20), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_zones")),
        sa.UniqueConstraint("environment", "name", name="uq_zones_environment_name"),
    )
    op.create_index(op.f("ix_zones_name"), "zones", ["name"])
    op.create_index(op.f("ix_zones_zone_type"), "zones", ["zone_type"])
    op.create_index(op.f("ix_zones_environment"), "zones", ["environment"])
    op.create_index(op.f("ix_zones_status"), "zones", ["status"])

    op.create_table(
        "connections",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=True),
        sa.Column("source_component_id", sa.String(length=64), nullable=False),
        sa.Column("destination_component_id", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=500), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["source_component_id"],
            ["infrastructure_components.id"],
            name=op.f("fk_connections_source_component_id_infrastructure_components"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["destination_component_id"],
            ["infrastructure_components.id"],
            name=op.f("fk_connections_destination_component_id_infrastructure_components"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_connections")),
    )
    op.create_index(op.f("ix_connections_name"), "connections", ["name"])
    op.create_index(
        op.f("ix_connections_source_component_id"), "connections", ["source_component_id"]
    )
    op.create_index(
        op.f("ix_connections_destination_component_id"),
        "connections",
        ["destination_component_id"],
    )
    op.create_index(op.f("ix_connections_status"), "connections", ["status"])

    op.create_table(
        "connection_ports",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("connection_id", sa.String(length=64), nullable=False),
        sa.Column("protocol", sa.String(length=16), nullable=False),
        sa.Column("port", sa.Integer(), nullable=True),
        sa.Column("description", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["connections.id"],
            name=op.f("fk_connection_ports_connection_id_connections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_connection_ports")),
    )
    op.create_index(
        op.f("ix_connection_ports_connection_id"), "connection_ports", ["connection_id"]
    )
    op.create_index(op.f("ix_connection_ports_protocol"), "connection_ports", ["protocol"])
    op.create_index(op.f("ix_connection_ports_port"), "connection_ports", ["port"])

    op.create_table(
        "diagram_zones",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("diagram_id", sa.String(length=64), nullable=False),
        sa.Column("zone_id", sa.String(length=64), nullable=False),
        sa.Column("position_x", sa.Float(), nullable=False, server_default="80.0"),
        sa.Column("position_y", sa.Float(), nullable=False, server_default="80.0"),
        sa.Column("width", sa.Float(), nullable=False, server_default="420.0"),
        sa.Column("height", sa.Float(), nullable=False, server_default="280.0"),
        sa.Column("visual_settings", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["diagram_id"],
            ["diagrams.id"],
            name=op.f("fk_diagram_zones_diagram_id_diagrams"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["zone_id"],
            ["zones.id"],
            name=op.f("fk_diagram_zones_zone_id_zones"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_diagram_zones")),
    )
    op.create_index(op.f("ix_diagram_zones_diagram_id"), "diagram_zones", ["diagram_id"])
    op.create_index(op.f("ix_diagram_zones_zone_id"), "diagram_zones", ["zone_id"])

    with op.batch_alter_table("infrastructure_components", schema=None) as batch_op:
        batch_op.add_column(sa.Column("zone_id", sa.String(length=64), nullable=True))
        batch_op.create_index(
            op.f("ix_infrastructure_components_zone_id"), ["zone_id"], unique=False
        )
        batch_op.create_foreign_key(
            op.f("fk_infrastructure_components_zone_id_zones"),
            "zones",
            ["zone_id"],
            ["id"],
            ondelete="RESTRICT",
        )

    with op.batch_alter_table("diagram_nodes", schema=None) as batch_op:
        batch_op.add_column(sa.Column("diagram_zone_id", sa.String(length=64), nullable=True))
        batch_op.create_index(
            op.f("ix_diagram_nodes_diagram_zone_id"), ["diagram_zone_id"], unique=False
        )
        batch_op.create_foreign_key(
            op.f("fk_diagram_nodes_diagram_zone_id_diagram_zones"),
            "diagram_zones",
            ["diagram_zone_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("diagram_edges", schema=None) as batch_op:
        batch_op.create_foreign_key(
            op.f("fk_diagram_edges_connection_id_connections"),
            "connections",
            ["connection_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    with op.batch_alter_table("diagram_edges", schema=None) as batch_op:
        batch_op.drop_constraint(
            op.f("fk_diagram_edges_connection_id_connections"), type_="foreignkey"
        )

    with op.batch_alter_table("diagram_nodes", schema=None) as batch_op:
        batch_op.drop_constraint(
            op.f("fk_diagram_nodes_diagram_zone_id_diagram_zones"), type_="foreignkey"
        )
        batch_op.drop_index(op.f("ix_diagram_nodes_diagram_zone_id"))
        batch_op.drop_column("diagram_zone_id")

    with op.batch_alter_table("infrastructure_components", schema=None) as batch_op:
        batch_op.drop_constraint(
            op.f("fk_infrastructure_components_zone_id_zones"), type_="foreignkey"
        )
        batch_op.drop_index(op.f("ix_infrastructure_components_zone_id"))
        batch_op.drop_column("zone_id")

    op.drop_index(op.f("ix_diagram_zones_zone_id"), table_name="diagram_zones")
    op.drop_index(op.f("ix_diagram_zones_diagram_id"), table_name="diagram_zones")
    op.drop_table("diagram_zones")

    op.drop_index(op.f("ix_connection_ports_port"), table_name="connection_ports")
    op.drop_index(op.f("ix_connection_ports_protocol"), table_name="connection_ports")
    op.drop_index(op.f("ix_connection_ports_connection_id"), table_name="connection_ports")
    op.drop_table("connection_ports")

    op.drop_index(op.f("ix_connections_status"), table_name="connections")
    op.drop_index(op.f("ix_connections_destination_component_id"), table_name="connections")
    op.drop_index(op.f("ix_connections_source_component_id"), table_name="connections")
    op.drop_index(op.f("ix_connections_name"), table_name="connections")
    op.drop_table("connections")

    op.drop_index(op.f("ix_zones_status"), table_name="zones")
    op.drop_index(op.f("ix_zones_environment"), table_name="zones")
    op.drop_index(op.f("ix_zones_zone_type"), table_name="zones")
    op.drop_index(op.f("ix_zones_name"), table_name="zones")
    op.drop_table("zones")
