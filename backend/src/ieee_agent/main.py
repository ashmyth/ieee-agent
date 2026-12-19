"""FastAPI application entrypoint with lifespan, AsyncSqliteSaver, CORS, and targeted rate limiting."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from .api.runs import router as runs_router
from .api.system import router as system_router
from .api.verification import router as verify_router
from .config import get_settings
from .graph.builder import build_ieee_agent_graph
from .observability.tracing import configure_structlog, init_otel


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


limiter = Limiter(key_func=_client_ip)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_structlog()
    init_otel()

    if settings.is_serverless:
        app.state.graph = None
        yield
        return

    ckpt_path = settings.resolve_path(settings.checkpoint_db_path)
    ckpt_path.parent.mkdir(parents=True, exist_ok=True)

    async with AsyncSqliteSaver.from_conn_string(str(ckpt_path)) as checkpointer:
        app.state.graph = build_ieee_agent_graph(checkpointer=checkpointer)
        yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="IEEE Chapter Operations & Compliance Agent",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(runs_router)
    app.include_router(verify_router)
    app.include_router(system_router)

    if not settings.is_serverless:
        try:
            from .tools.mcp_server import mcp_server

            app.mount("/mcp-server", mcp_server.http_app(path="/mcp"))
        except ImportError:
            pass

    return app


app = create_app()
