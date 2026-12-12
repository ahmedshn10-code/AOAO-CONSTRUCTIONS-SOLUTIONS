-- AOAO ERP · 0004 · API table privileges, invitations, and company settings.
-- New Supabase projects no longer grant table privileges to the API roles, so every query from a
-- signed-in user came back empty. Row Level Security still decides which rows each user reaches;
-- these grants only let the request get as far as the policies. The anon role gets nothing.

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- Company settings shown on documents.
alter table public.companies add column if not exists address_ar text;
alter table public.companies add column if not exists bank_details text;
alter table public.companies add column if not exists invoice_terms text;

-- Invitations: an owner invites an email with a role. The person joins the company the next time
-- they sign in with that email (accept_invitations runs on the home page).
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%_@_%'),
  role text not null check (role in ('owner','accountant','engineer','viewer')),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (company_id, email)
);
alter table public.invitations enable row level security;
create policy invitations_owner on public.invitations for all
  using (public.has_role(company_id, array['owner'])) with check (public.has_role(company_id, array['owner']));
grant select, insert, update, delete on public.invitations to authenticated;

create or replace function public.accept_invitations() returns integer
language plpgsql security definer set search_path = public as $$
declare em text; n integer;
begin
  if auth.uid() is null then return 0; end if;
  select lower(email) into em from auth.users where id = auth.uid();
  if em is null then return 0; end if;
  insert into company_members (company_id, user_id, role)
  select company_id, auth.uid(), role from invitations where email = em
  on conflict (company_id, user_id) do nothing;
  get diagnostics n = row_count;
  delete from invitations where email = em;
  return n;
end $$;

-- Members of a company with their names and emails. Only members of that company can call it.
create or replace function public.company_people(p_company uuid)
returns table (user_id uuid, full_name text, email text, role text, joined timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member(p_company) then raise exception 'Not a member of this company'; end if;
  return query
    select m.user_id, p.full_name, u.email::text, m.role, m.created_at
    from company_members m
    join auth.users u on u.id = m.user_id
    left join profiles p on p.id = m.user_id
    where m.company_id = p_company
    order by m.created_at;
end $$;
