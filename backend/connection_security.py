"""Shared transport guard for account and connector secrets."""

import os

from fastapi import HTTPException, Request


def secure_transport(request: Request):
    if request.url.scheme == "https":
        return
    if (
        os.environ.get("EDGEAURA_ALLOW_HTTP_LOOPBACK") == "1"
        and request.client and request.client.host in {"127.0.0.1", "::1"}
        and request.url.hostname in {"localhost", "127.0.0.1", "::1"}
    ):
        return
    raise HTTPException(403, "HTTPS is required for account credentials")
