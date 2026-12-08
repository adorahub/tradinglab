"""Secret storage for the API and the private Windows worker."""
import os

from cryptography.fernet import Fernet


def hosted_cipher():
    key = os.environ.get("EDGEAURA_HOSTED_MT5_KEY", "")
    try:
        return Fernet(key.encode("ascii")) if key else None
    except ValueError:
        return None
