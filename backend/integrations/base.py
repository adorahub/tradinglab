"""Read-only adapter contract. It exposes account snapshots and historical fills."""
from dataclasses import dataclass, field
from datetime import datetime
from typing import Generator, Protocol

from ..ingestion import Batch


@dataclass(frozen=True)
class AccountAccess:
    login: str
    server: str
    currency: str
    secret: str = field(repr=False)


class SyncFailure(Exception):
    """A transport-safe outcome code. Never includes broker responses or credentials."""


class ReadOnlyAdapter(Protocol):
    def pull(self, access: AccountAccess, start: datetime, generation: int) -> Generator[Batch, None, None]: ...
