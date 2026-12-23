"""Phase 9: Environment isolation, multi-environment assignments, and infrastructure hosting hierarchy.

Revision ID: 20261222_0007
Revises: 20261222_0006
Create Date: 2026-12-23 10:25:00
"""

from __future__ import annotations

from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = "20261222_0007"
down_revision = "20261222_0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Create component_environment_assignments table
    op.create_table(
        "component_environment_assignments",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "component_id",
            sa.String(length=64),
            sa.ForeignKey("infrastructure_components.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("environment", sa.String(length=50), nullable=False, server_default="unspecified"),
        sa.Column("custom_environment_label", sa.String(length=100), nullable=True),
        sa.Column(
            "zone_id",
            sa.String(length=64),
            sa.ForeignKey("zones.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("owner", sa.String(length=200), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_component_environment_assignments_component_id",
        "component_environment_assignments",
        ["component_id"],
    )
    op.create_index(
        "ix_component_environment_assignments_environment",
        "component_environment_assignments",
        ["environment"],
    )
    op.create_index(
        "ix_component_environment_assignments_zone_id",
        "component_environment_assignments",
        ["zone_id"],
    )
    op.create_index(
        "ix_component_environment_assignments_status",
        "component_environment_assignments",
        ["status"],
    )
    op.create_index(
        "uq_active_component_env_assignment",
        "component_environment_assignments",
        ["component_id", "environment"],
        unique=True,
        sqlite_where=sa.text("status = 'active'"),
    )

    # 2. Create hosting_relationships table
    op.create_table(
        "hosting_relationships",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column(
            "host_component_id",
            sa.String(length=64),
            sa.ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "hosted_component_id",
            sa.String(length=64),
            sa.ForeignKey("infrastructure_components.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("relationship_type", sa.String(length=32), nullable=False, server_default="virtual"),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hosting_relationships_host_component_id", "hosting_relationships", ["host_component_id"])
    op.create_index("ix_hosting_relationships_hosted_component_id", "hosting_relationships", ["hosted_component_id"])
    op.create_index("ix_hosting_relationships_relationship_type", "hosting_relationships", ["relationship_type"])
    op.create_index("ix_hosting_relationships_status", "hosting_relationships", ["status"])
    op.create_index(
        "uq_active_primary_host",
        "hosting_relationships",
        ["hosted_component_id"],
        unique=True,
        sqlite_where=sa.text("status = 'active'"),
    )

    # 3. Alter existing tables safely using SQLite batch mode (preserving all existing rows & IDs)
    with op.batch_alter_table("component_ip_addresses") as batch_op:
        batch_op.drop_constraint("uq_component_ip_addresses_component_id_address", type_="unique")
        batch_op.add_column(sa.Column("environment_assignment_id", sa.String(length=64), nullable=True))
        batch_op.create_foreign_key(
            "fk_component_ip_addresses_env_assignment",
            "component_environment_assignments",
            ["environment_assignment_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index(
            "ix_component_ip_addresses_environment_assignment_id",
            ["environment_assignment_id"],
        )

    with op.batch_alter_table("connections") as batch_op:
        batch_op.add_column(
            sa.Column("environment", sa.String(length=50), nullable=False, server_default="unspecified")
        )
        batch_op.add_column(sa.Column("source_assignment_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("destination_assignment_id", sa.String(length=64), nullable=True))
        batch_op.create_foreign_key(
            "fk_connections_source_assignment",
            "component_environment_assignments",
            ["source_assignment_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_foreign_key(
            "fk_connections_destination_assignment",
            "component_environment_assignments",
            ["destination_assignment_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.create_index("ix_connections_environment", ["environment"])
        batch_op.create_index("ix_connections_source_assignment_id", ["source_assignment_id"])
        batch_op.create_index("ix_connections_destination_assignment_id", ["destination_assignment_id"])

    with op.batch_alter_table("diagrams") as batch_op:
        batch_op.add_column(
            sa.Column("environment", sa.String(length=50), nullable=False, server_default="unspecified")
        )
        batch_op.add_column(
            sa.Column(
                "environment_review_required",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("0"),
            )
        )
        batch_op.create_index("ix_diagrams_environment", ["environment"])

    with op.batch_alter_table("diagram_nodes") as batch_op:
        batch_op.add_column(sa.Column("environment_assignment_id", sa.String(length=64), nullable=True))
        batch_op.create_foreign_key(
            "fk_diagram_nodes_env_assignment",
            "component_environment_assignments",
            ["environment_assignment_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_index(
            "ix_diagram_nodes_environment_assignment_id",
            ["environment_assignment_id"],
        )

    # 4. Data backfill preserving all historical records, IDs, layouts, and test history
    conn = op.get_bind()

    # 4a. Create 1 ComponentEnvironmentAssignment per existing InfrastructureComponent
    comp_rows = conn.execute(
        sa.text(
            "SELECT id, environment, custom_environment_label, zone_id, owner, description, "
            "status, archived_at, created_at, updated_at FROM infrastructure_components"
        )
    ).fetchall()
    comp_to_assignment: dict[str, tuple[str, str]] = {}
    for row in comp_rows:
        assign_id = f"asgn_{uuid4().hex[:16]}"
        comp_id = row[0]
        env_val = row[1] or "unspecified"
        comp_to_assignment[comp_id] = (assign_id, env_val)
        conn.execute(
            sa.text(
                "INSERT INTO component_environment_assignments "
                "(id, component_id, environment, custom_environment_label, zone_id, owner, description, "
                "status, archived_at, created_at, updated_at) "
                "VALUES (:id, :cid, :env, :custom_env, :zone_id, :owner, :desc, :status, :arch, :c_at, :u_at)"
            ),
            {
                "id": assign_id,
                "cid": comp_id,
                "env": env_val,
                "custom_env": row[2],
                "zone_id": row[3],
                "owner": row[4],
                "desc": row[5],
                "status": row[6] or "active",
                "arch": row[7],
                "c_at": row[8],
                "u_at": row[9],
            },
        )

    # 4b. Backfill component_ip_addresses.environment_assignment_id
    for comp_id, (assign_id, _) in comp_to_assignment.items():
        conn.execute(
            sa.text(
                "UPDATE component_ip_addresses SET environment_assignment_id = :aid "
                "WHERE component_id = :cid"
            ),
            {"aid": assign_id, "cid": comp_id},
        )

    # 4c. Backfill connections.environment, source_assignment_id, destination_assignment_id
    conn_rows = conn.execute(
        sa.text("SELECT id, source_component_id, destination_component_id FROM connections")
    ).fetchall()
    for cid, src_id, dst_id in conn_rows:
        src_info = comp_to_assignment.get(src_id)
        dst_info = comp_to_assignment.get(dst_id)
        conn_env = src_info[1] if src_info else (dst_info[1] if dst_info else "unspecified")
        conn.execute(
            sa.text(
                "UPDATE connections SET environment = :env, source_assignment_id = :said, "
                "destination_assignment_id = :daid WHERE id = :cid"
            ),
            {
                "env": conn_env,
                "said": src_info[0] if src_info else None,
                "daid": dst_info[0] if dst_info else None,
                "cid": cid,
            },
        )

    # 4d. Infer diagram.environment (flag mixed-environment diagrams for review, never silently accept)
    diagram_rows = conn.execute(sa.text("SELECT id FROM diagrams")).fetchall()
    for (diag_id,) in diagram_rows:
        comp_envs = {
            r[0]
            for r in conn.execute(
                sa.text(
                    "SELECT DISTINCT c.environment FROM diagram_nodes n "
                    "JOIN infrastructure_components c ON c.id = n.component_id "
                    "WHERE n.diagram_id = :did AND n.component_id IS NOT NULL"
                ),
                {"did": diag_id},
            ).fetchall()
            if r[0]
        }
        zone_envs = {
            r[0]
            for r in conn.execute(
                sa.text(
                    "SELECT DISTINCT z.environment FROM diagram_zones dz "
                    "JOIN zones z ON z.id = dz.zone_id "
                    "WHERE dz.diagram_id = :did"
                ),
                {"did": diag_id},
            ).fetchall()
            if r[0]
        }
        all_envs = comp_envs | zone_envs
        if len(all_envs) == 1:
            inferred_env = next(iter(all_envs))
            review_required = False
        elif len(all_envs) > 1:
            inferred_env = "unspecified"
            review_required = True
        else:
            inferred_env = "unspecified"
            review_required = False

        conn.execute(
            sa.text(
                "UPDATE diagrams SET environment = :env, environment_review_required = :rev "
                "WHERE id = :did"
            ),
            {"env": inferred_env, "rev": 1 if review_required else 0, "did": diag_id},
        )

        # Backfill diagram_nodes.environment_assignment_id where unambiguous
        node_rows = conn.execute(
            sa.text(
                "SELECT id, component_id FROM diagram_nodes "
                "WHERE diagram_id = :did AND component_id IS NOT NULL"
            ),
            {"did": diag_id},
        ).fetchall()
        for node_id, node_comp_id in node_rows:
            info = comp_to_assignment.get(node_comp_id)
            if info and (not review_required and info[1] == inferred_env):
                conn.execute(
                    sa.text(
                        "UPDATE diagram_nodes SET environment_assignment_id = :aid WHERE id = :nid"
                    ),
                    {"aid": info[0], "nid": node_id},
                )


def downgrade() -> None:
    with op.batch_alter_table("diagram_nodes") as batch_op:
        batch_op.drop_index("ix_diagram_nodes_environment_assignment_id")
        batch_op.drop_constraint("fk_diagram_nodes_env_assignment", type_="foreignkey")
        batch_op.drop_column("environment_assignment_id")

    with op.batch_alter_table("diagrams") as batch_op:
        batch_op.drop_index("ix_diagrams_environment")
        batch_op.drop_column("environment_review_required")
        batch_op.drop_column("environment")

    with op.batch_alter_table("connections") as batch_op:
        batch_op.drop_index("ix_connections_destination_assignment_id")
        batch_op.drop_index("ix_connections_source_assignment_id")
        batch_op.drop_index("ix_connections_environment")
        batch_op.drop_constraint("fk_connections_destination_assignment", type_="foreignkey")
        batch_op.drop_constraint("fk_connections_source_assignment", type_="foreignkey")
        batch_op.drop_column("destination_assignment_id")
        batch_op.drop_column("source_assignment_id")
        batch_op.drop_column("environment")

    with op.batch_alter_table("component_ip_addresses") as batch_op:
        batch_op.drop_index("ix_component_ip_addresses_environment_assignment_id")
        batch_op.drop_constraint("fk_component_ip_addresses_env_assignment", type_="foreignkey")
        batch_op.drop_column("environment_assignment_id")
        batch_op.create_unique_constraint(
            "uq_component_ip_addresses_component_id_address",
            ["component_id", "address"],
        )

    op.drop_index("uq_active_primary_host", table_name="hosting_relationships")
    op.drop_index("ix_hosting_relationships_status", table_name="hosting_relationships")
    op.drop_index("ix_hosting_relationships_relationship_type", table_name="hosting_relationships")
    op.drop_index("ix_hosting_relationships_hosted_component_id", table_name="hosting_relationships")
    op.drop_index("ix_hosting_relationships_host_component_id", table_name="hosting_relationships")
    op.drop_table("hosting_relationships")

    op.drop_index("uq_active_component_env_assignment", table_name="component_environment_assignments")
    op.drop_index("ix_component_environment_assignments_status", table_name="component_environment_assignments")
    op.drop_index("ix_component_environment_assignments_zone_id", table_name="component_environment_assignments")
    op.drop_index("ix_component_environment_assignments_environment", table_name="component_environment_assignments")
    op.drop_index("ix_component_environment_assignments_component_id", table_name="component_environment_assignments")
    op.drop_table("component_environment_assignments")
