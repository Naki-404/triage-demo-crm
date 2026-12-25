import logging
from pathlib import Path

import sentry_sdk
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.starlette import StarletteIntegration
from sentry_sdk.scrubber import DEFAULT_DENYLIST, EventScrubber

from .config import production_problems, settings
from .errors import install_error_handlers
from .logging_ecs import RequestContextMiddleware
from .ml.middleware import RequestFeatureMiddleware
from .ml.runtime import MlRuntime
from .routers import audit, auth, billing, commerce, customers, deep_learning, documents, leads, notes, reports, schedule, security_ml, stand, tasks, users
from .schemas import HealthOut
from .security import OriginCheckMiddleware, SecurityHeadersMiddleware

logger = logging.getLogger("crm")


def _init_sentry() -> None:
    dsn = (settings.SENTRY_DSN or "").strip()
    if not dsn or "://" not in dsn:
        return
    send_pii = settings.SEND_DEFAULT_PII and settings.is_experiment
    sentry_sdk.init(
        dsn=dsn,
        environment=settings.SENTRY_ENVIRONMENT,
        release=f"qazaq-crm@{settings.APP_VERSION}",
        send_default_pii=send_pii,
        traces_sample_rate=0,
        # the SDK matches whole field names and does not know these two
        event_scrubber=EventScrubber(denylist=[*DEFAULT_DENYLIST, "new_password", "current_password"], recursive=True),
        integrations=[
            StarletteIntegration(transaction_style="endpoint"),
            FastApiIntegration(transaction_style="endpoint"),
        ],
    )
    sentry_sdk.set_tag("service", "qazaq-crm")


def create_app() -> FastAPI:
    logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
    problems = production_problems(settings)
    if problems:
        raise RuntimeError("refusing to start in production: " + "; ".join(problems))
    _init_sentry()

    # The interactive docs and the schema map the whole API: only outside production
    docs = not settings.is_production
    app = FastAPI(
        title="Qazaq CRM",
        version=settings.APP_VERSION,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    app.add_middleware(OriginCheckMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )
    # Request features for the Security / ML buffer; added before RequestContextMiddleware so it runs inside it
    # (request id known, its events land on the request's ECS line).
    app.state.ml_runtime = MlRuntime(buffer_size=settings.ML_BUFFER_SIZE)
    app.add_middleware(RequestFeatureMiddleware, runtime=app.state.ml_runtime)
    app.add_middleware(RequestContextMiddleware)
    install_error_handlers(app)

    @app.get("/health", response_model=HealthOut)
    def health():
        return HealthOut(
            status="ok",
            version=settings.APP_VERSION,
            crm_mode="clean" if settings.is_production else settings.CRM_MODE,
            company=settings.COMPANY_NAME,
        )

    @app.get("/api/stand/public")
    def stand_public():
        """Minimal mode signal for the frontend (no auth).

        Stand UI (faults + attack-log simulation) is available whenever stand control
        is enabled outside production — including clean mode, so admins can inject
        demo security logs without flipping FAULT_*/VULN_* switches.
        """
        return {
            "stand_ui": settings.STAND_CONTROL_ENABLED and not settings.is_production,
            "company": settings.COMPANY_NAME,
        }

    app.include_router(auth.router)
    app.include_router(customers.router)
    app.include_router(notes.router)
    app.include_router(commerce.router)
    app.include_router(schedule.router)
    app.include_router(reports.router)
    app.include_router(stand.router)
    app.include_router(users.router)
    app.include_router(leads.router)
    app.include_router(tasks.router)
    app.include_router(documents.router)
    app.include_router(audit.router)
    app.include_router(billing.router)
    app.include_router(deep_learning.router)
    app.include_router(security_ml.router)
    _mount_frontend(app)
    return app


def _mount_frontend(app: FastAPI) -> None:
    """Serve the built SPA from STATIC_DIR when it exists (the Docker image); dev runs Vite separately."""
    static_dir = Path(settings.STATIC_DIR) if settings.STATIC_DIR else None
    if not static_dir or not (static_dir / "index.html").is_file():
        return
    from fastapi.responses import FileResponse
    from starlette.staticfiles import StaticFiles

    app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")
    index = static_dir / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        # Unknown API routes and dotfiles are not pages: a 404, not the SPA shell with 200
        if path == "api" or path.startswith("api/") or any(part.startswith(".") for part in path.split("/")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (static_dir / path).resolve()
        if path and candidate.is_file() and static_dir.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(index)


app = create_app()
