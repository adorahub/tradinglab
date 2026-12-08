"""Workspace API with the local market-data service enabled."""
import asyncio
from contextlib import asynccontextmanager, suppress

from .http_api import create_api
from .market import recover_downloads, router as market_router
from .market_sync import market_poll


@asynccontextmanager
async def lifespan(_app):
    recover_downloads()
    worker = asyncio.create_task(market_poll())
    try:
        yield
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker


app = create_api(lifespan=lifespan)
app.include_router(market_router)
