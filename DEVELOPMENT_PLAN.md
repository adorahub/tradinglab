# Development plan

Follow the ten milestones in the [master specification](PRODUCT_REQUIREMENTS.md).
Use [PROGRESS.md](PROGRESS.md) to track verified functionality.

The next task is to compile the EA and run it against a demo MT5 terminal and
PostgreSQL. The local database test already verifies repeated batches and token revocation.
Verify token rotation with the terminal, then capture and normalize account snapshots, pending orders and
open positions before wiring the live view. Integrate the tested trade reconstruction module with stored deals after
verifying the broker timestamp and complete-history assumptions.
