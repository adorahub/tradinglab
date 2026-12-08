alter table connector.hosted_mt5
    add column lease_digest bytea,
    add column lease_expires_at timestamptz;
create unique index hosted_mt5_active_lease on connector.hosted_mt5(lease_digest)
    where lease_digest is not null;
