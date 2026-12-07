-- Apply to a Supabase project. Demo samples live only in the standalone demo API.
create table public.profiles (
    user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
    display_name text not null default '' check (char_length(display_name) <= 80),
    timezone text not null default 'Africa/Lagos' check (char_length(timezone) between 1 and 100),
    base_currency text not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
    created_at timestamptz not null default now()
);

create table public.trading_accounts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
    label text not null check (char_length(label) between 1 and 80),
    broker text not null check (char_length(broker) between 1 and 120),
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    created_at timestamptz not null default now()
);
create index trading_accounts_owner on public.trading_accounts (user_id, created_at);

alter table public.profiles enable row level security;
alter table public.trading_accounts enable row level security;

revoke all on public.profiles, public.trading_accounts from anon, authenticated;
grant select, insert, update on public.profiles, public.trading_accounts to authenticated;

create policy read_profile on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy add_profile on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy edit_profile on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy read_accounts on public.trading_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy add_accounts on public.trading_accounts for insert to authenticated with check (user_id = (select auth.uid()));
create policy edit_accounts on public.trading_accounts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
