from fastapi import FastAPI
from fastapi.responses import JSONResponse

from .demo import read_workspace
from .ingestion import router as ingestion_router

app = FastAPI(title="TradeLab", version="0.1.0")
app.include_router(ingestion_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/demo")
def demo():
    return JSONResponse(read_workspace(), headers={"Cache-Control": "no-store"})
