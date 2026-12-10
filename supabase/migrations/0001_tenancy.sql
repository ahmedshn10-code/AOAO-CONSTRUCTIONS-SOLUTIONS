-- AOAO ERP · 0001 · companies, members, roles and the helpers every other table relies on.
-- Rule: every business table carries company_id, and Row Level Security only lets a signed-in
-- user reach rows of companies they belong to. The platform admin has no back door in here.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  locale text not null default 'ar' check (locale in ('ar','en')),
  created_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  name_ar text,
  trn text check (trn is null or trn ~ '^[0-9]{15}$'),
  address text,
  phone text,
  email text,
  base_currency text not null default 'AED',
  vat_rate numeric(5,2) not null default 5 check (vat_rate >= 0 and vat_rate <= 100),
  lock_date date,                      -- nothing dated on or before this can be posted, changed or deleted
  approval_limit numeric(18,2) not null default 50000,
  logo_path text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.company_members (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','accountant','engineer','viewer')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members(user_id);

-- Membership helpers. security definer so policies can call them without recursive RLS.
create or replace function public.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members where company_id = cid and user_id = auth.uid());
$$;

create or replace function public.has_role(cid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members where company_id = cid and user_id = auth.uid() and role = any(roles));
$$;

create or replace function public.can_post(cid uuid) returns boolean
language sql stable as $$ select public.has_role(cid, array['owner','accountant']); $$;

-- Profile row for every new sign-up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;

create policy profiles_select on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from company_members a join company_members b on a.company_id = b.company_id
    where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy companies_select on public.companies for select using (public.is_member(id));
create policy companies_update on public.companies for update using (public.has_role(id, array['owner'])) with check (public.has_role(id, array['owner']));
-- no insert/delete policy: companies are created through create_company() only.

create policy members_select on public.company_members for select using (public.is_member(company_id));
create policy members_write on public.company_members for all
  using (public.has_role(company_id, array['owner'])) with check (public.has_role(company_id, array['owner']));

-- An owner cannot remove or demote the last owner of a company.
create or replace function public.keep_one_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(old.company_id, new.company_id);
begin
  if (tg_op = 'DELETE' or new.role <> 'owner') and old.role = 'owner'
     and not exists (select 1 from company_members where company_id = cid and role = 'owner' and user_id <> old.user_id)
     and exists (select 1 from companies where id = cid) then
    raise exception 'A company must keep at least one owner';
  end if;
  return coalesce(new, old);
end $$;
create trigger members_keep_owner before update or delete on public.company_members
  for each row execute function public.keep_one_owner();
