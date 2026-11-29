"""FastAPI router for Phase 3 Document Intelligence."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.security import verify_service_token
from app.schemas.documents import DocumentProcessRequest, DocumentProcessResponse
from app.services.doc_intelligence import process_documents_pipeline

router = APIRouter(prefix="/ai/v1/submissions", tags=["submissions-documents"])


@router.post(
    "/process-documents",
    response_model=DocumentProcessResponse,
    dependencies=[Depends(verify_service_token)],
)
async def process_documents(payload: DocumentProcessRequest) -> DocumentProcessResponse:
    return await process_documents_pipeline(payload)
