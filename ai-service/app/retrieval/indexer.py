import time
import uuid
from datetime import datetime, timezone
from typing import Any

from app.config import get_settings
from app.core.logging import get_logger
from app.embeddings.service import EmbeddingService, get_model_spec
from app.retrieval.bm25 import BM25Index
from app.retrieval.chunkers import get_chunker
from app.retrieval.db_loader import (
    allocate_faiss_ids,
    fetch_discoverable_profile_docs,
    fetch_discoverable_projects,
    fetch_discoverable_publications,
    fetch_public_problems,
    get_pg_conn,
)
from app.retrieval.documents import (
    SourceDocument,
    build_problem_document,
    build_profile_bio_document,
    build_project_document,
    build_publication_document,
)
from app.retrieval.vectorstore.base import VectorItem, VectorStore
from app.retrieval.vectorstore.chroma_store import ChromaStore
from app.retrieval.vectorstore.faiss_store import FaissStore

logger = get_logger("retrieval.indexer")


def _make_store(collection: str) -> VectorStore:
    settings = get_settings()
    spec = get_model_spec()
    if settings.VECTOR_BACKEND == "chroma":
        return ChromaStore(
            index_dir=settings.INDEX_DIR,
            collection=collection,
            dim=spec.dimension,
            embedding_model=spec.model_name,
        )
    return FaissStore(
        index_dir=settings.INDEX_DIR,
        collection=collection,
        dim=spec.dimension,
        embedding_model=spec.model_name,
        chunker_name=settings.CHUNKER_NAME,
        chunker_version=settings.CHUNKER_VERSION,
    )


class IndexManager:
    def __init__(self) -> None:
        settings = get_settings()
        self.embedder = EmbeddingService()
        self.stores: dict[str, VectorStore] = {
            "profiles": _make_store("profiles"),
            "problems": _make_store("problems"),
        }
        self.bm25: dict[str, BM25Index] = {
            "profiles": BM25Index(settings.INDEX_DIR, "profiles"),
            "problems": BM25Index(settings.INDEX_DIR, "problems"),
        }
        self.chunk_texts: dict[str, dict[str, str]] = {"profiles": {}, "problems": {}}
        self.last_verify_report: dict[str, Any] | None = None
        self.rebuilding: bool = False

    def load_all(self) -> None:
        for col in ("profiles", "problems"):
            loaded = self.stores[col].load()
            if loaded:
                ver = getattr(self.stores[col], "version", 1)
                self.bm25[col].load(ver)
                try:
                    with get_pg_conn() as conn:
                        rows = conn.execute(
                            "SELECT chunk_id, text FROM chunks WHERE \"entityType\" "
                            + ("= 'problem'" if col == "problems" else "!= 'problem'")
                        ).fetchall()
                        self.chunk_texts[col] = {str(r["chunk_id"]): r["text"] for r in rows}
                except Exception:
                    pass

    def _collect_docs(self, collection: str) -> list[SourceDocument]:
        with get_pg_conn() as conn:
            if collection == "problems":
                return [build_problem_document(r) for r in fetch_public_problems(conn)]
            docs: list[SourceDocument] = []
            for r in fetch_discoverable_profile_docs(conn):
                docs.append(build_profile_bio_document(r))
            for r in fetch_discoverable_publications(conn):
                docs.append(build_publication_document(r))
            for r in fetch_discoverable_projects(conn):
                docs.append(build_project_document(r))
            return docs

    def rebuild_collection(self, collection: str = "profiles", chunker_name: str | None = None) -> dict[str, Any]:
        settings = get_settings()
        c_name = chunker_name or settings.CHUNKER_NAME
        chunker = get_chunker(c_name)
        spec = get_model_spec()
        started = time.perf_counter()
        self.rebuilding = True

        try:
            docs = self._collect_docs(collection)
            all_records: list[tuple[SourceDocument, Any]] = []
            seen_profile_hashes: dict[str, set[str]] = {}

            for doc in docs:
                chunks = chunker.chunk(doc)
                pid = str(doc.metadata.get("profile_id") or doc.doc_id)
                seen_set = seen_profile_hashes.setdefault(pid, set())
                for ch in chunks:
                    if ch.text_hash in seen_set:
                        continue
                    seen_set.add(ch.text_hash)
                    all_records.append((doc, ch))

            texts = [ch.text for _, ch in all_records]
            vectors = self.embedder.embed_passages(texts)

            with get_pg_conn() as conn:
                if collection == "problems":
                    conn.execute("DELETE FROM chunks WHERE \"entityType\" = 'problem'")
                else:
                    conn.execute("DELETE FROM chunks WHERE \"entityType\" != 'problem'")

                fids = allocate_faiss_ids(conn, len(all_records))
                vector_items: list[VectorItem] = []
                bm25_items: list[tuple[str, str, dict[str, Any]]] = []
                new_chunk_texts: dict[str, str] = {}

                for idx, (doc, ch) in enumerate(all_records):
                    cid = str(uuid.uuid4())
                    fid = fids[idx]
                    meta = {
                        **doc.metadata,
                        "doc_id": doc.doc_id,
                        "chunk_id": cid,
                        "char_start": ch.char_start,
                        "char_end": ch.char_end,
                    }
                    conn.execute(
                        """
                        INSERT INTO chunks (
                            chunk_id, "docId", "entityType", "entityId", "profileId", "profileType",
                            "sourceType", "chunkIndex", text, "textHash", "tokenCount", "charStart", "charEnd",
                            domain, "sdgTags", "institutionId", region, availability, year, "faissId",
                            "embeddingModel", "embeddingVersion", "chunkerName", "chunkerVersion"
                        ) VALUES (
                            %s, %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s, %s, %s,
                            %s, %s, %s, %s
                        )
                        """,
                        (
                            cid, doc.doc_id, doc.entity_type, doc.entity_id,
                            meta.get("profile_id"), meta.get("profile_type"),
                            doc.source_type, ch.chunk_index, ch.text, ch.text_hash,
                            ch.token_count, ch.char_start, ch.char_end,
                            meta.get("domain"), meta.get("sdg_tags") or [],
                            meta.get("institution_id"), meta.get("region"),
                            meta.get("availability"), meta.get("year"), fid,
                            spec.model_name, spec.revision, chunker.name, chunker.version,
                        ),
                    )
                    vector_items.append(VectorItem(chunk_id=cid, faiss_id=fid, vector=vectors[idx], metadata=meta))
                    bm25_items.append((cid, ch.text, meta))
                    new_chunk_texts[cid] = ch.text

                if collection == "profiles":
                    now = datetime.now(timezone.utc)
                    conn.execute("UPDATE researcher_profiles SET \"indexStatus\" = 'indexed', \"indexedAt\" = %s WHERE discoverable = true", (now,))
                    conn.execute("UPDATE researcher_profiles SET \"indexStatus\" = 'excluded' WHERE discoverable = false")
                    conn.execute("UPDATE expert_profiles SET \"indexStatus\" = 'indexed', \"indexedAt\" = %s WHERE discoverable = true", (now,))
                    conn.execute("UPDATE expert_profiles SET \"indexStatus\" = 'excluded' WHERE discoverable = false")
                conn.commit()

            self.stores[collection].rebuild(vector_items)
            self.stores[collection].save()
            self.bm25[collection].rebuild(bm25_items)
            ver = getattr(self.stores[collection], "version", 1)
            self.bm25[collection].save(ver)
            self.chunk_texts[collection] = new_chunk_texts

            elapsed = round(time.perf_counter() - started, 3)
            logger.info("rebuild_complete", collection=collection, docs=len(docs), chunks=len(all_records), elapsed_s=elapsed)
            return {"collection": collection, "docs": len(docs), "chunks": len(all_records), "elapsed_s": elapsed}
        finally:
            self.rebuilding = False

    def verify_consistency(self, repair: bool = False) -> dict[str, Any]:
        with get_pg_conn() as conn:
            expected_docs = {d.doc_id: d for d in self._collect_docs("profiles")}
            chunk_rows = conn.execute("SELECT chunk_id, \"docId\", \"faissId\" FROM chunks WHERE \"entityType\" != 'problem'").fetchall()

        chunk_doc_ids = {r["docId"] for r in chunk_rows}
        missing_docs = sorted(set(expected_docs.keys()) - chunk_doc_ids)
        orphan_docs = sorted(chunk_doc_ids - set(expected_docs.keys()))
        vector_count = self.stores["profiles"].count()

        if repair and (missing_docs or orphan_docs or vector_count != len(chunk_rows)):
            self.rebuild_collection("profiles")

        report = {
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "expected_docs": len(expected_docs),
            "db_chunks": len(chunk_rows),
            "vector_count": self.stores["profiles"].count(),
            "missing_docs": missing_docs,
            "orphan_docs": orphan_docs,
            "consistent": len(missing_docs) == 0 and len(orphan_docs) == 0 and self.stores["profiles"].count() == len(chunk_rows),
            "repaired": repair and (len(missing_docs) > 0 or len(orphan_docs) > 0),
        }
        self.last_verify_report = report
        return report

    def process_pending_jobs(self, limit: int = 10) -> int:
        processed = 0
        with get_pg_conn() as conn:
            jobs = conn.execute(
                """
                SELECT id, "entityType"::text AS entity_type, "entityId" AS entity_id,
                       operation::text AS operation, attempts
                FROM index_jobs
                WHERE status = 'queued'
                ORDER BY "createdAt" ASC
                LIMIT %s
                FOR UPDATE SKIP LOCKED
                """,
                (limit,),
            ).fetchall()

            for job in jobs:
                jid = job["id"]
                conn.execute("UPDATE index_jobs SET status = 'running', \"startedAt\" = NOW(), attempts = attempts + 1 WHERE id = %s", (jid,))
                try:
                    etype = job["entity_type"]
                    eid = job["entity_id"]
                    op = job["operation"]
                    col = "problems" if etype == "problem" else "profiles"
                    doc_id = f"{etype}:{eid}"

                    if op == "delete":
                        self.stores[col].delete(doc_id=doc_id)
                        conn.execute("DELETE FROM chunks WHERE \"docId\" = %s", (doc_id,))
                    else:
                        # Incremental upsert by rebuilding affected doc's chunks
                        self.rebuild_collection(col)

                    conn.execute("UPDATE index_jobs SET status = 'done', \"finishedAt\" = NOW() WHERE id = %s", (jid,))
                    processed += 1
                except Exception as exc:
                    attempts = int(job["attempts"]) + 1
                    new_status = "failed" if attempts >= 3 else "queued"
                    conn.execute(
                        "UPDATE index_jobs SET status = %s, \"lastError\" = %s WHERE id = %s",
                        (new_status, str(exc)[:300], jid),
                    )
            conn.commit()
        return processed


index_manager = IndexManager()
