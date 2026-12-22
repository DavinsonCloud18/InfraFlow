from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.component import InfrastructureComponent
from app.models.connection import Connection
from app.models.diagram import Diagram, DiagramAnnotation, DiagramEdge, DiagramNode, DiagramZone
from app.models.zone import Zone


class DiagramRepository:
    """Data access layer for persistent visual diagrams and their canvas elements."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list_summaries(self) -> list[tuple[Diagram, int, int, int]]:
        """List diagrams with element counts without loading full canvas payloads."""
        node_counts = (
            select(DiagramNode.diagram_id, func.count(DiagramNode.id).label("cnt"))
            .group_by(DiagramNode.diagram_id)
            .subquery()
        )
        edge_counts = (
            select(DiagramEdge.diagram_id, func.count(DiagramEdge.id).label("cnt"))
            .group_by(DiagramEdge.diagram_id)
            .subquery()
        )
        annotation_counts = (
            select(DiagramAnnotation.diagram_id, func.count(DiagramAnnotation.id).label("cnt"))
            .group_by(DiagramAnnotation.diagram_id)
            .subquery()
        )

        stmt = (
            select(
                Diagram,
                func.coalesce(node_counts.c.cnt, 0),
                func.coalesce(edge_counts.c.cnt, 0),
                func.coalesce(annotation_counts.c.cnt, 0),
            )
            .outerjoin(node_counts, Diagram.id == node_counts.c.diagram_id)
            .outerjoin(edge_counts, Diagram.id == edge_counts.c.diagram_id)
            .outerjoin(annotation_counts, Diagram.id == annotation_counts.c.diagram_id)
            .order_by(Diagram.updated_at.desc(), Diagram.created_at.desc())
        )
        rows = self._session.execute(stmt).all()
        return [(row[0], int(row[1]), int(row[2]), int(row[3])) for row in rows]

    def get_by_id(self, diagram_id: str) -> Diagram | None:
        return self._session.get(Diagram, diagram_id)

    def get_by_id_with_content(self, diagram_id: str) -> Diagram | None:
        stmt = (
            select(Diagram)
            .where(Diagram.id == diagram_id)
            .options(
                selectinload(Diagram.diagram_zones)
                .selectinload(DiagramZone.zone)
                .selectinload(Zone.components),
                selectinload(Diagram.nodes)
                .selectinload(DiagramNode.component)
                .selectinload(InfrastructureComponent.ip_addresses),
                selectinload(Diagram.nodes)
                .selectinload(DiagramNode.component)
                .selectinload(InfrastructureComponent.zone),
                selectinload(Diagram.edges)
                .selectinload(DiagramEdge.connection)
                .selectinload(Connection.source_component),
                selectinload(Diagram.edges)
                .selectinload(DiagramEdge.connection)
                .selectinload(Connection.destination_component),
                selectinload(Diagram.edges)
                .selectinload(DiagramEdge.connection)
                .selectinload(Connection.ports),
                selectinload(Diagram.annotations),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_node_in_diagram(self, diagram_id: str, node_id: str) -> DiagramNode | None:
        stmt = (
            select(DiagramNode)
            .where(DiagramNode.id == node_id, DiagramNode.diagram_id == diagram_id)
            .options(
                selectinload(DiagramNode.component).selectinload(
                    InfrastructureComponent.ip_addresses
                ),
                selectinload(DiagramNode.component).selectinload(InfrastructureComponent.zone),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_edge_in_diagram(self, diagram_id: str, edge_id: str) -> DiagramEdge | None:
        stmt = (
            select(DiagramEdge)
            .where(DiagramEdge.id == edge_id, DiagramEdge.diagram_id == diagram_id)
            .options(
                selectinload(DiagramEdge.connection).selectinload(Connection.source_component),
                selectinload(DiagramEdge.connection).selectinload(Connection.destination_component),
                selectinload(DiagramEdge.connection).selectinload(Connection.ports),
            )
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def get_diagram_zone(self, diagram_id: str, diagram_zone_id: str) -> DiagramZone | None:
        stmt = (
            select(DiagramZone)
            .where(DiagramZone.id == diagram_zone_id, DiagramZone.diagram_id == diagram_id)
            .options(selectinload(DiagramZone.zone).selectinload(Zone.components))
        )
        return self._session.execute(stmt).scalar_one_or_none()

    def find_foreign_node_ids(self, diagram_id: str, node_ids: set[str]) -> list[str]:
        if not node_ids:
            return []
        stmt = select(DiagramNode.id).where(
            DiagramNode.id.in_(node_ids),
            DiagramNode.diagram_id != diagram_id,
        )
        return list(self._session.execute(stmt).scalars().all())

    def find_foreign_edge_ids(self, diagram_id: str, edge_ids: set[str]) -> list[str]:
        if not edge_ids:
            return []
        stmt = select(DiagramEdge.id).where(
            DiagramEdge.id.in_(edge_ids),
            DiagramEdge.diagram_id != diagram_id,
        )
        return list(self._session.execute(stmt).scalars().all())

    def find_foreign_annotation_ids(self, diagram_id: str, annotation_ids: set[str]) -> list[str]:
        if not annotation_ids:
            return []
        stmt = select(DiagramAnnotation.id).where(
            DiagramAnnotation.id.in_(annotation_ids),
            DiagramAnnotation.diagram_id != diagram_id,
        )
        return list(self._session.execute(stmt).scalars().all())

    def find_foreign_diagram_zone_ids(
        self, diagram_id: str, diagram_zone_ids: set[str]
    ) -> list[str]:
        if not diagram_zone_ids:
            return []
        stmt = select(DiagramZone.id).where(
            DiagramZone.id.in_(diagram_zone_ids),
            DiagramZone.diagram_id != diagram_id,
        )
        return list(self._session.execute(stmt).scalars().all())

    def add(self, diagram: Diagram) -> None:
        self._session.add(diagram)

    def delete(self, diagram: Diagram) -> None:
        self._session.delete(diagram)
