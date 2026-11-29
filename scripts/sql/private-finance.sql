create table public.nufi_private_finance_scenarios (
 id uuid primary key,
 name text not null check (char_length(name) between 1 and 100),
 payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=100000),
 revision integer not null default 1 check (revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table public.nufi_private_finance_scenarios enable row level security;
revoke all on public.nufi_private_finance_scenarios from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.nufi_private_finance_scenarios to service_role;
comment on table public.nufi_private_finance_scenarios is 'Private James and Kasia planner. No browser or worker role grants; accessed only through identity-checked server routes.';

