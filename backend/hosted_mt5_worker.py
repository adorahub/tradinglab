"""Windows-only MT5 worker. The workstation makes outbound HTTPS requests only."""
import os
import re
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from .hosted_secrets import hosted_cipher
from .integrations.base import AccountAccess, ReadOnlyAdapter, SyncFailure
from .integrations.mt5 import MT5Adapter


def send(client, path, *, lease=None, payload=None):
    headers = {"X-Sync-Lease": lease} if lease else None
    response = client.post(path, json=payload, headers=headers)
    response.raise_for_status()
    return response.json()


def process_job(client, adapter: ReadOnlyAdapter, job, cipher, start):
    lease = job["lease"]
    outcome = None
    try:
        access = AccountAccess(job["broker_login"], job["broker_server"], job["currency"],
                               cipher.decrypt(job["encrypted_password"].encode("ascii")).decode())
        with closing(adapter.pull(access, start, job["requested"])) as batches:
            for batch in batches:
                reply = send(client, "batch", lease=lease, payload=batch.model_dump(mode="json"))
                if reply.get("sync_request") != job["requested"]:
                    break
    except SyncFailure as exc:
        outcome = {"code": str(exc)}
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (401, 409):
            return
        outcome = {"code": "unavailable"}
    except Exception:
        outcome = {"code": "unavailable"}
    send(client, "finish", lease=lease, payload=outcome)


def run(client, adapter, cipher, start, worker_id):
    while True:
        try:
            job = send(client, "claim", payload={"worker_id": worker_id})["job"]
            if job:
                process_job(client, adapter, job, cipher, start)
            else:
                time.sleep(5)
        except (httpx.HTTPError, ValueError, KeyError):
            print("Worker could not complete its HTTPS request. Retrying.", flush=True)
            time.sleep(10)


def main():
    if os.name != "nt":
        raise SystemExit("The official MT5 SDK requires Windows for this worker.")
    import msvcrt
    import MetaTrader5 as mt5

    cipher = hosted_cipher()
    endpoint = urlsplit(os.environ.get("EDGEAURA_WORKER_API_URL", ""))
    token = os.environ.get("EDGEAURA_MT5_WORKER_TOKEN", "")
    if not cipher or endpoint.scheme != "https" or not endpoint.hostname or endpoint.username or endpoint.password or endpoint.path not in {"", "/"} or endpoint.query or endpoint.fragment or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise SystemExit("Set the worker API HTTPS origin, worker token and shared encryption key.")
    start = datetime.fromisoformat(os.environ.get("EDGEAURA_HOSTED_MT5_HISTORY_FROM", "2025-01-01")).replace(tzinfo=timezone.utc)
    terminal = Path(os.environ.get("EDGEAURA_HOSTED_MT5_TERMINAL", "")).resolve()
    worker_id = os.environ.get("EDGEAURA_HOSTED_MT5_WORKER_ID", "")
    if not terminal.is_file() or terminal.name.lower() != "terminal64.exe" or not re.fullmatch(r"[A-Za-z0-9_.-]{1,120}", worker_id):
        raise SystemExit("Set a dedicated terminal64.exe path and unique worker ID.")
    with (terminal.parent / ".edgeaura-worker.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise SystemExit("Another EdgeAura worker is using this terminal directory.") from None
        with httpx.Client(base_url=endpoint.geturl().rstrip("/") + "/api/worker/mt5/",
                          headers={"Authorization": "Bearer " + token}, timeout=20, trust_env=False) as client:
            run(client, MT5Adapter(mt5, str(terminal)), cipher, start, worker_id)


if __name__ == "__main__":
    main()
