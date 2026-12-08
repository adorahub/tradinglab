create table connector.hosted_mt5_workers (
    worker_id text primary key check (char_length(worker_id) between 1 and 120),
    last_seen_at timestamptz not null
);
alter table connector.hosted_mt5_workers enable row level security;
revoke all on connector.hosted_mt5_workers from public, anon, authenticated;
create index hosted_mt5_due_accounts on connector.hosted_mt5(next_poll, account_id)
    where encrypted_password is not null;
