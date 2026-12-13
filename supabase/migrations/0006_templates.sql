-- AOAO ERP · 0006 · printed document templates and the customer details a UAE tax invoice needs.

alter table public.companies add column if not exists logo_data text
  check (logo_data is null or (logo_data like 'data:image/%' and length(logo_data) <= 400000));
alter table public.companies add column if not exists tpl_style text not null default 'classic'
  check (tpl_style in ('classic','modern','minimal'));
alter table public.companies add column if not exists tpl_color text not null default '#f5c400'
  check (tpl_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.companies add column if not exists tpl_lang text not null default 'both'
  check (tpl_lang in ('both','ar','en'));
alter table public.companies add column if not exists tpl_show_sign boolean not null default true;
alter table public.companies add column if not exists tpl_footer text;

-- A full tax invoice shows the recipient's name, address and TRN.
alter table public.contacts add column if not exists name_ar text;
alter table public.contacts add column if not exists address text;
