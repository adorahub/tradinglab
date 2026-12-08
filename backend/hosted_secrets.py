"""Secret storage for the API and the private Windows worker."""
import os

from cryptography.fernet import Fernet


def hosted_cipher():
    key = os.environ.get("EDGEAURA_HOSTED_MT5_KEY", "")
    try:
        return Fernet(key.encode("ascii")) if key else None
    except ValueError:
        return None


def worker_token():
    token = os.environ.get("EDGEAURA_MT5_WORKER_TOKEN", "")
    return token if len(token) == 43 and token.isascii() and all(c.isalnum() or c in "_-" for c in token) else None
