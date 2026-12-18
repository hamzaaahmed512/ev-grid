import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

REPO_ROOT = Path(__file__).resolve().parents[2]
# The ml package lives with the Data Science coursework in subjects/ids.
for import_root in (REPO_ROOT, REPO_ROOT / "subjects" / "ids"):
    if str(import_root) not in sys.path:
        sys.path.insert(0, str(import_root))

from app.config import settings
from app.routers import (
    auth,
    vehicles,
    stations,
    bookings,
    sessions,
    connectors,
    owner,
    admin,
    marketplace,
    service_bookings,
    services,
    recommendations,
    settings as settings_router,
)
from app.realtime import router as realtime_router
from app.gateway import tcp_server
from ml.predict import load_models

logger = logging.getLogger("app.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage application startup and shutdown lifecycle events."""
    # Load trained ML artifacts once at startup; fail loudly if missing/corrupt.
    app.state.ml_models = load_models()
    try:
        await tcp_server.start()
    except Exception as exc:
        logger.error(f"Failed to start TCP live gateway: {exc}")
    yield
    try:
        await tcp_server.stop()
    except Exception as exc:
        logger.error(f"Error stopping TCP live gateway: {exc}")


# =============================================================================
# 1. Initialize FastAPI Application
# =============================================================================
app = FastAPI(
    title="VoltRelay API",
    description="EV Charging Management & Recommendation Platform API",
    version=getattr(settings, "VERSION", "1.0.0"),
    lifespan=lifespan,
)

# =============================================================================
# 2. Mount Modular Application Routers
# =============================================================================
app.include_router(auth.router)
app.include_router(auth.users_router)
app.include_router(vehicles.router)
app.include_router(stations.router)
app.include_router(bookings.router)
app.include_router(sessions.router)
app.include_router(connectors.router)
app.include_router(realtime_router)
app.include_router(owner.router)
app.include_router(admin.router)
app.include_router(marketplace.router)
app.include_router(services.router)
app.include_router(service_bookings.router)
app.include_router(recommendations.router)
app.include_router(settings_router.router)

# =============================================================================
# 3. Core System Endpoints
# =============================================================================
@app.get("/", tags=["Core"])
def home():
    """Root health and version endpoint."""
    return {
        "status": "success",
        "message": "VoltRelay API is running",
        "version": getattr(settings, "VERSION", "1.0.0"),
    }


@app.get("/health", tags=["Core"])
def health_check():
    """Service status health check endpoint for monitoring."""
    return {
        "status": "ok",
        "project": getattr(settings, "PROJECT_NAME", "VoltRelay"),
    }


@app.get("/v1/models", tags=["Core"], include_in_schema=False)
def v1_models():
    """Stub endpoint for local AI extensions and tools probing OpenAI-compatible endpoints on port 8000."""
    return {"object": "list", "data": []}


# =============================================================================
# 4. Wrap with Outer CORS Middleware
# Wrapping the FastAPI stack ensures CORS headers are attached to all responses,
# including unhandled 500 server errors.
# =============================================================================
fastapi_app = app
app = CORSMiddleware(
    app=fastapi_app,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)