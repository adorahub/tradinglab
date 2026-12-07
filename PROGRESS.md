# Progress

| Milestone | Status |
| --- | --- |
| 1. Application foundation | Local Vite/FastAPI application, responsive shell, ten routes and first database migrations |
| 2. Authentication and storage | Supabase email auth UI, profile and multi-account registry implemented. Owner isolation verified on local PostgreSQL. Hosted auth remains unverified |
| 3. MT5 connector | Current milestone. Historical-deal EA source and authenticated ingest route implemented. Local PostgreSQL persistence, duplicate prevention and revocation verified. MetaEditor and terminal validation pending |
| 4–5. Journal, overview and analytics | Working demo views with stored synthetic data, search, filters, CSV export, detail breakdown, monthly calendar with swipeable trade cards and synthetic execution details, and financial statistics |
| 6–7. Charts and backtesting | Studio supports synchronized CSV replay from one minute to one month where source resolution permits, an optional comparison chart, local chart and drawing settings, and instrument-aware simulated orders with browser-local session restore |
| 8. Performance reviews | Fixed demo-week calculations. Scheduling, rule detection, live comparison and historical review storage pending |
| 9. Mobile and deployment | Responsive navigation, PWA manifest and static offline shell, Vercel config and backend Dockerfile. Hosted deployment and device installation unverified |
| 10. Quality assurance | See [test report](TEST_REPORT.md). Initial timeframe switch benchmark recorded. Interactive FPS and device coverage remain open |

The immediate next task is validating the connector and database with a demo
MT5 terminal. The required setup is documented in
[connector/README.md](connector/README.md).


## Frontend and Studio work

The workspace uses Motion for React for route entry, with reduced-motion
preferences respected. The Studio adds a resizable primary chart, comparison
panel, fullscreen controls, and a collapsible order ticket. Drawing tools
support creation, selection, anchor editing, repositioning, locking, visibility,
deletion and undo/redo. A drawing key ties annotations to the imported CSV.

The simulation takes contract and lot-step settings, sizes fixed lots or risk,
and records closed and partially closed fills. The pending order, fill and
adjustment state is computed only from revealed bars and actions at that replay
position. Replay saves are local to the browser and require the same CSV.
