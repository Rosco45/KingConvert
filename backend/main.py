"""KingConvert FastAPI application entry point."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.api import routes_convert, routes_history, routes_pdf, routes_settings, routes_sticker
from backend.config import (
    APP_NAME,
    APP_SLOGAN,
    APP_VERSION,
    DEFAULT_HOST,
    DEFAULT_PORT,
    FRONTEND_DIST_DIR,
)
from backend.database.db import get_settings, init_db
from backend.utils.security import cleanup_old_temp_files


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize local SQLite database and clean expired temporary files."""
    init_db()
    settings = get_settings()
    cleanup_old_temp_files(int(settings.get("temp_retention_hours", 24)))
    yield


app = FastAPI(
    title=APP_NAME,
    description=APP_SLOGAN,
    version=APP_VERSION,
    lifespan=lifespan,
)

# Restrict CORS to localhost origins only
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_convert.router)
app.include_router(routes_pdf.router)
app.include_router(routes_sticker.router)
app.include_router(routes_history.router)
app.include_router(routes_settings.router)


@app.get("/api/health")
def health_check():
    """Local health check endpoint."""
    return {"status": "ok", "app": APP_NAME, "version": APP_VERSION}


# Serve built React frontend if available
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Route API introuvable."}, status_code=404)
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host=DEFAULT_HOST,
        port=DEFAULT_PORT,
        reload=False,
    )
