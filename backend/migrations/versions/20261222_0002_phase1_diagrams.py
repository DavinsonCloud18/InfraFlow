"""Phase 1 diagram, node, edge, and annotation tables.

Revision ID: 20261222_0002
Revises: 20261222_0001
Create Date: 2026-12-22 18:10:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "20261222_0002"
down_revision: str | Sequence[str] | None = "20261222_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "diagrams",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("viewport_x", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("viewport_y", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("viewport_zoom", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_diagrams")),
    )

    op.create_table(
        "diagram_nodes",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("diagram_id", sa.String(length=64), nullable=False),
        sa.Column("component_id", sa.String(length=64), nullable=True),
        sa.Column("label", sa.String(length=200), nullable=False),
        sa.Column("visual_type", sa.String(length=50), nullable=False),
        sa.Column("position_x", sa.Float(), nullable=False),
        sa.Column("position_y", sa.Float(), nullable=False),
        sa.Column("width", sa.Float(), nullable=False, server_default="180.0"),
        sa.Column("height", sa.Float(), nullable=False, server_default="72.0"),
        sa.Column("style_data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["diagram_id"],
            ["diagrams.id"],
            name=op.f("fk_diagram_nodes_diagram_id_diagrams"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_diagram_nodes")),
    )
    op.create_index(op.f("ix_diagram_nodes_diagram_id"), "diagram_nodes", ["diagram_id"])
    op.create_index(op.f("ix_diagram_nodes_component_id"), "diagram_nodes", ["component_id"])

    op.create_table(
        "diagram_edges",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("diagram_id", sa.String(length=64), nullable=False),
        sa.Column("connection_id", sa.String(length=64), nullable=True),
        sa.Column("source_node_id", sa.String(length=64), nullable=False),
        sa.Column("target_node_id", sa.String(length=64), nullable=False),
        sa.Column("label", sa.String(length=200), nullable=True),
        sa.Column("edge_type", sa.String(length=50), nullable=False, server_default="smoothstep"),
        sa.Column("animated", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("style_data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["diagram_id"],
            ["diagrams.id"],
            name=op.f("fk_diagram_edges_diagram_id_diagrams"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_node_id"],
            ["diagram_nodes.id"],
            name=op.f("fk_diagram_edges_source_node_id_diagram_nodes"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["target_node_id"],
            ["diagram_nodes.id"],
            name=op.f("fk_diagram_edges_target_node_id_diagram_nodes"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_diagram_edges")),
    )
    op.create_index(op.f("ix_diagram_edges_diagram_id"), "diagram_edges", ["diagram_id"])
    op.create_index(op.f("ix_diagram_edges_connection_id"), "diagram_edges", ["connection_id"])
    op.create_index(op.f("ix_diagram_edges_source_node_id"), "diagram_edges", ["source_node_id"])
    op.create_index(op.f("ix_diagram_edges_target_node_id"), "diagram_edges", ["target_node_id"])

    op.create_table(
        "diagram_annotations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("diagram_id", sa.String(length=64), nullable=False),
        sa.Column("annotation_type", sa.String(length=32), nullable=False),
        sa.Column("position_x", sa.Float(), nullable=False),
        sa.Column("position_y", sa.Float(), nullable=False),
        sa.Column("width", sa.Float(), nullable=False),
        sa.Column("height", sa.Float(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("style_data", sa.JSON(), nullable=False),
        sa.Column("z_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["diagram_id"],
            ["diagrams.id"],
            name=op.f("fk_diagram_annotations_diagram_id_diagrams"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_diagram_annotations")),
    )
    op.create_index(
        op.f("ix_diagram_annotations_diagram_id"), "diagram_annotations", ["diagram_id"]
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_diagram_annotations_diagram_id"), table_name="diagram_annotations")
    op.drop_table("diagram_annotations")

    op.drop_index(op.f("ix_diagram_edges_target_node_id"), table_name="diagram_edges")
    op.drop_index(op.f("ix_diagram_edges_source_node_id"), table_name="diagram_edges")
    op.drop_index(op.f("ix_diagram_edges_connection_id"), table_name="diagram_edges")
    op.drop_index(op.f("ix_diagram_edges_diagram_id"), table_name="diagram_edges")
    op.drop_table("diagram_edges")

    op.drop_index(op.f("ix_diagram_nodes_component_id"), table_name="diagram_nodes")
    op.drop_index(op.f("ix_diagram_nodes_diagram_id"), table_name="diagram_nodes")
    op.drop_table("diagram_nodes")

    op.drop_table("diagrams")
