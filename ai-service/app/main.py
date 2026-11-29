import asyncio
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.agent import router as agent_router
from app.api.v1.analyze import router as analyze_router
from app.api.v1.guided import router as guided_router
from app.api.v1.health import router as health_router
from app.api.v1.ingestion import router as ingestion_router
from app.api.v1.lang import router as lang_router
from app.api.v1.learning import router as learning_router
from app.api.v1.match import router as match_router
from app.api.v1.multilingual import router as multilingual_router
from app.api.v1.ops import router as ops_router
from app.api.v1.problems import router as problems_router
from app.api.v1.safety import router as safety_router
from app.api.v1.search import router as search_router
from app.api.v1.similarity import router as similarity_router
from app.api.v1.submissions_audio import router as submissions_audio_router
from app.api.v1.submissions_docs import router as submissions_docs_router
from app.api.v1.submissions_vision import router as submissions_vision_router
from app.api.v1.teams import router as teams_router
from app.config import get_settings
from app.core.errors import AIServiceError, ai_error_handler, unhandled_error_handler
from app.core.logging import configure_logging, get_logger
from app.core.observability import metrics_registry
from app.models.loader import load_all_models
from app.retrieval.indexer import index_manager


async def _index_worker_loop() -> None:
    while True:
        try:
            index_manager.process_pending_jobs(limit=10)
        except Exception:
            pass
        await asyncio.sleep(5)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    logger = get_logger("lifespan")
    try:
        load_all_models()
        index_manager.load_all()
    except Exception as exc:
        logger.warning("startup_model_load_deferred", error=str(exc))
    worker_task = asyncio.create_task(_index_worker_loop())
    try:
        yield
    finally:
        worker_task.cancel()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="NEXUS Match AI Service",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        trace_id = request.headers.get("X-Trace-ID") or req_id
        request.state.request_id = req_id
        request.state.trace_id = trace_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Trace-ID"] = trace_id
        status_cls = f"{response.status_code // 100}xx"
        metrics_registry.record_http(request.url.path, status_cls)
        return response

    app.add_exception_handler(AIServiceError, ai_error_handler)
    app.add_exception_handler(Exception, unhandled_error_handler)

    app.include_router(health_router)
    app.include_router(analyze_router)
    app.include_router(problems_router)
    app.include_router(search_router)
    app.include_router(match_router)
    app.include_router(agent_router)
    app.include_router(teams_router)
    app.include_router(learning_router)
    app.include_router(safety_router)
    app.include_router(ops_router)
    app.include_router(lang_router)
    app.include_router(ingestion_router)
    app.include_router(submissions_vision_router)
    app.include_router(submissions_docs_router)
    app.include_router(submissions_audio_router)
    app.include_router(multilingual_router)
    app.include_router(guided_router)
    app.include_router(similarity_router)

    return app


app = create_app()
