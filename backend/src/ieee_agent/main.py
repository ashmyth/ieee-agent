"""FastAPI application entrypoint with lifespan, AsyncSqliteSaver, CORS, slowapi, /mcp-server & /temp-ui."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .api.runs import router as runs_router
from .api.system import router as system_router
from .api.temp_ui import TEMP_UI_HTML
from .api.verification import router as verify_router
from .config import get_settings
from .db.engine import create_wal_async_engine, init_db
from .graph.builder import build_ieee_agent_graph
from .observability.tracing import configure_structlog, init_otel
from .tools.mcp_server import mcp_server


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_structlog()
    init_otel()

    engine = create_wal_async_engine(settings)
    await init_db(engine)

    ckpt_path = settings.resolve_path(settings.checkpoint_db_path)
    ckpt_path.parent.mkdir(parents=True, exist_ok=True)

    app.state.run_queues = {}
    app.state.pending_inputs = {}

    async with AsyncSqliteSaver.from_conn_string(str(ckpt_path)) as checkpointer:
        app.state.graph = build_ieee_agent_graph(checkpointer=checkpointer)
        yield

    await engine.dispose()


def create_app() -> FastAPI:
    settings = get_settings()
    limiter = Limiter(key_func=get_remote_address)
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

    # Mount FastMCP Streamable HTTP server for external MCP clients
    app.mount("/mcp-server", mcp_server.http_app(path="/mcp"))

    @app.get("/temp-ui", response_class=HTMLResponse, tags=["temp-ui"])
    async def temp_ui():
        return HTMLResponse(content=TEMP_UI_HTML)

    return app


app = create_app()
