"""Vercel entry point for the public HTTPS API."""
import os

from backend.http_api import create_api

os.environ.setdefault("TRADELAB_DEMO_DB", "/tmp/edgeaura-demo.sqlite3")
app = create_api()
