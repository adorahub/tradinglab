# Test report

Verified locally on 7 December 2026.

| Check | Result |
| --- | --- |
| Pytest against disposable PostgreSQL 19.0 with a simulated Supabase auth schema | 11 passed |
| Vitest | 6 passed |
| Playwright using installed Chrome against the production preview | 4 passed |
| TypeScript, Oxlint and Vite production build | Passed |
| Chrome offline shell check | Loaded offline. No API responses cached |

The backend suite covers duplicate deals, connector revocation, owner-scoped
account rows, request validation, demo fixture stability, partial fills, netting
reversals, hedged positions, and incomplete history. The browser suite covers
the dashboard, the journal, CSV download, mobile navigation and replay rewind.
The build emitted dependency module-directive warnings. Pytest emitted a
Starlette test-client deprecation warning.

A small Chrome benchmark used 5,000 synthetic one-minute bars and ten measured
3-minute/15-minute timeframe switches after two warm-up switches. Selection to
the second animation-frame callback was 33.2 ms median and 33.6 ms maximum. This
was one browser on one host. It does not establish a general latency or 60 FPS
guarantee.

The PostgreSQL test ran with both migrations applied and a locally simulated
`auth.uid()` function. Hosted Supabase authentication, email delivery,
MetaEditor compilation, terminal synchronization, deployment and actual device
installation remain unverified.

## Workspace and Studio upgrade

| Check | Result |
| --- | --- |
| TypeScript, Oxlint and production build | Passed |
| Vitest | 11 passed |
| Playwright in local Chrome | 8 passed |
| Pytest | 10 passed, 1 skipped because the isolated PostgreSQL URL was absent |
| Visual review | All ten routes captured before and after at 1440×960 and 390×844. No document-level overflow |

Playwright verified the existing dashboard, journal and calendar workflows,
replay rewind, chart comparison, drawing creation and persistence, lock
undo/redo, and restoring pending orders from a saved session. A duplicate
heading found in the first Motion screenshot pass was fixed and a regression
assertion added. The final screenshot pass checked that each route had one
page heading.

Unit tests cover lot rounding, contract sizing, transaction costs, partial
closure, breakeven, ambiguous pending fills, and prefix-only calendar-month
aggregation. The production bundle builds successfully. The database-dependent
integration test was skipped in this session and the previous PostgreSQL
results above remain historical.

The screenshot set is under `/tmp/tradelab-ui/after` in this workspace.
