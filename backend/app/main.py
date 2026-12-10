import logging
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.database.connection import (
    create_database_engine,
    create_session_factory,
    get_db,
)
from app.middleware.security_headers import add_security_headers
from app.routes import admin, authentication, enquiries, galleries

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    session_factory: sessionmaker[Session] | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    engine = None
    if session_factory is None:
        engine = create_database_engine(resolved_settings.database_url)
        session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        if app.state.engine is not None:
            app.state.engine.dispose()

    application = FastAPI(
        title="UNDERSCORE CREATIVE LTD API",
        description="Project enquiries, administration, and portfolio gallery management.",
        version="1.0.0",
        docs_url=None if resolved_settings.environment == "production" else "/docs",
        redoc_url=None if resolved_settings.environment == "production" else "/redoc",
        lifespan=lifespan,
    )
    application.state.engine = engine
    application.state.session_factory = session_factory
    application.dependency_overrides[get_settings] = lambda: resolved_settings
    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    application.middleware("http")(add_security_headers)
    application.include_router(authentication.router, prefix="/api/auth")
    application.include_router(enquiries.router, prefix="/api")
    application.include_router(admin.router, prefix="/api")
    application.include_router(galleries.router, prefix="/api")

    @application.exception_handler(SQLAlchemyError)
    async def database_error_handler(_request: Request, error: SQLAlchemyError) -> JSONResponse:
        logger.error("Database operation failed (%s).", type(error).__name__)
        return JSONResponse(
            status_code=503,
            content={"detail": "The database service is temporarily unavailable. Please try again."},
        )

    @application.get("/health", tags=["Health"])
    def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
        db.execute(text("SELECT 1"))
        return {"status": "ok"}

    return application


app = create_app()
