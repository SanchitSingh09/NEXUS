"""D9 Knowledge Graph Store (PostgreSQL-backed edge model + in-memory traversal)."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any


@dataclass
class GraphEdgeRecord:
    src: str
    dst: str
    type: str
    weight: float = 1.0
    source: str = "relational"
    public: bool = True


class KnowledgeGraphStore:
    def __init__(self) -> None:
        self.nodes: dict[str, dict[str, Any]] = {}
        self.edges: list[GraphEdgeRecord] = []

    def add_node(self, node_id: str, node_type: str, props: dict[str, Any] | None = None) -> None:
        self.nodes[node_id] = {"id": node_id, "type": node_type, "props": props or {}}

    def add_edge(self, src: str, dst: str, edge_type: str, *, weight: float = 1.0, source: str = "relational", public: bool = True) -> None:
        self.edges.append(GraphEdgeRecord(src=src, dst=dst, type=edge_type, weight=weight, source=source, public=public))

    def shortest_public_path(self, start_id: str, target_id: str, max_hops: int = 3) -> list[str] | None:
        if start_id == target_id:
            return [start_id]
        adj: dict[str, list[str]] = {}
        for e in self.edges:
            if not e.public:
                continue
            adj.setdefault(e.src, []).append(e.dst)
            adj.setdefault(e.dst, []).append(e.src)

        q: deque[list[str]] = deque([[start_id]])
        visited = {start_id}
        while q:
            path = q.popleft()
            if len(path) - 1 >= max_hops:
                continue
            for nxt in adj.get(path[-1], []):
                if nxt == target_id:
                    return path + [nxt]
                if nxt not in visited:
                    visited.add(nxt)
                    q.append(path + [nxt])
        return None

    def expand_skills(self, skill_id: str) -> list[str]:
        return [e.dst for e in self.edges if e.src == skill_id and e.type == "CO_OCCURS_WITH" and e.public]

    def delete_entity(self, node_id: str) -> int:
        self.nodes.pop(node_id, None)
        before = len(self.edges)
        self.edges = [e for e in self.edges if e.src != node_id and e.dst != node_id]
        return before - len(self.edges)
