alter table public.trading_accounts add column category text not null default 'personal'
    check (category in ('personal', 'demo', 'challenge', 'funded'));

create table connector.sync_state (
    account_id uuid primary key references public.trading_accounts(id) on delete cascade,
    requested bigint not null default 0,
    acknowledged bigint,
    received integer,
    total integer,
    history_from bigint,
    scan_id bigint,
    last_history_at timestamptz,
    snapshot jsonb,
    snapshot_at timestamptz,
    error text
);
create table connector.position_updates (
    id bigint generated always as identity primary key,
    account_id uuid not null references public.trading_accounts(id) on delete cascade,
    position_id text not null,
    observed_at timestamptz not null default now(),
    before_levels jsonb not null,
    after_levels jsonb not null
);
create index position_updates_account_time on connector.position_updates(account_id, observed_at desc);

alter table connector.sync_state enable row level security;
alter table connector.position_updates enable row level security;
revoke all on connector.sync_state, connector.position_updates from public, anon, authenticated;
