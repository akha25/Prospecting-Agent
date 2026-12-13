create table if not exists public.school_watches (
 site text primary key,
 entry text not null,
 state jsonb not null,
 next_check timestamptz not null default now()
);
alter table public.school_watches enable row level security;
revoke all on public.school_watches from anon, authenticated;
grant select, insert, update, delete on public.school_watches to service_role;
create index if not exists school_watches_next_check_idx on public.school_watches(next_check);
