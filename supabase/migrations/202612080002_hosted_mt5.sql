create table connector.hosted_mt5 (
    account_id uuid primary key references connector.credentials(account_id) on delete cascade,
    encrypted_password bytea,
    next_poll timestamptz not null default now()
);
alter table connector.hosted_mt5 enable row level security;
revoke all on connector.hosted_mt5 from public, anon, authenticated;

create index connector_deals_account_activity on connector.deals(account_id, broker_time_msc desc, deal_ticket desc);
create table connector.hosted_mt5_heartbeat (
    singleton boolean primary key check (singleton),
    last_seen_at timestamptz not null
);
alter table connector.hosted_mt5_heartbeat enable row level security;
revoke all on connector.hosted_mt5_heartbeat from public, anon, authenticated;
