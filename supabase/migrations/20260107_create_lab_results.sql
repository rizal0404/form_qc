-- Migration: Create lab_results table for Data QA CSV imports

create table if not exists lab_results (
  id bigserial primary key,
  date date not null,
  day int,
  unit text not null,
  parameter_uji text not null,
  value numeric,
  source_file text,
  imported_at timestamptz default now(),
  batch_id uuid
);

-- Unique constraint to prevent duplicates (enables upsert)
create unique index if not exists uq_lab_results
on lab_results(date, unit, parameter_uji);

-- Enable RLS
alter table lab_results enable row level security;

-- RLS Policies
-- Allow authenticated users to read
create policy "lab_results_select" on lab_results
  for select to authenticated using (true);

-- Allow admin and operator to insert/update
create policy "lab_results_insert" on lab_results
  for insert to authenticated
  with check (
    exists (
      select 1 from user_profiles
      where id = auth.uid()
      and role in ('admin', 'operator')
    )
  );

create policy "lab_results_update" on lab_results
  for update to authenticated
  using (
    exists (
      select 1 from user_profiles
      where id = auth.uid()
      and role in ('admin', 'operator')
    )
  );
