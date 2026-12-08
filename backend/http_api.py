"""Shared HTTP application for standalone and hosted deployments."""
import psycopg
from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .accounts import router as accounts_router
from .demo import read_workspace
from .ingestion import router as ingestion_router
from .worker_api import router as worker_router


def create_api(*, lifespan=None):
    app = FastAPI(title="EdgeAura", version="0.1.0", lifespan=lifespan)
    app.include_router(ingestion_router)
    app.include_router(accounts_router)
    app.include_router(worker_router)

    @app.exception_handler(RequestValidationError)
    async def redact_account_validation(request: Request, exc: RequestValidationError):
        if request.url.path.startswith(("/api/accounts", "/api/worker")):
            return JSONResponse({"detail": "Check the account information and try again"}, status_code=422)
        return await request_validation_exception_handler(request, exc)

    @app.middleware("http")
    async def disable_sensitive_caches(request: Request, call_next):
        if not request.url.path.startswith(("/api/accounts", "/api/connector", "/api/worker")):
            return await call_next(request)
        try:
            response = await call_next(request)
        except psycopg.Error:
            response = JSONResponse({"detail": "Account storage is temporarily unavailable"}, status_code=503)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/demo")
    def demo():
        return JSONResponse(read_workspace(), headers={"Cache-Control": "no-store"})

    return app
