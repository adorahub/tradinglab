-- Ingestion tables are accessible to the backend's database role only.
create schema if not exists connector;
revoke all on schema connector from public, anon, authenticated;

create table connector.credentials (
    account_id uuid primary key references public.trading_accounts(id) on delete cascade,
    token_digest bytea not null unique check (octet_length(token_digest) = 32),
    broker_login text not null check (broker_login ~ '^[0-9]{1,20}$'),
    broker_server text not null check (char_length(broker_server) between 1 and 120),
    revoked_at timestamptz,
    last_seen_at timestamptz
);

create table connector.deals (
    account_id uuid not null references public.trading_accounts(id) on delete cascade,
    deal_ticket numeric(20,0) not null check (deal_ticket > 0),
    order_ticket numeric(20,0) not null check (order_ticket >= 0),
    position_identifier numeric(20,0) not null check (position_identifier >= 0),
    broker_time_msc bigint not null check (broker_time_msc > 0),
    data jsonb not null,
    received_at timestamptz not null default now(),
    primary key (account_id, deal_ticket)
);
create index connector_deals_position on connector.deals(account_id, position_identifier, broker_time_msc);

alter table connector.credentials enable row level security;
alter table connector.deals enable row level security;
revoke all on all tables in schema connector from public, anon, authenticated;
