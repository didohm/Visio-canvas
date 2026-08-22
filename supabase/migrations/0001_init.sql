-- Visio initial schema
-- Run in Supabase SQL Editor or via supabase CLI

-- Tables
create table public.boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  description text,
  thumbnail_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.board_items (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  type text not null default 'image',
  image_url text,
  source_url text,
  notes text,
  tags text[],
  metadata jsonb,
  x double precision not null default 0,
  y double precision not null default 0,
  width double precision not null default 100,
  height double precision not null default 100,
  rotation double precision not null default 0,
  z_index integer not null default 0,
  created_at timestamptz not null default now()
);

create index boards_user_id_idx on public.boards (user_id);
create index board_items_board_id_idx on public.board_items (board_id);

-- updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger boards_set_updated_at
  before update on public.boards
  for each row execute function public.set_updated_at();

-- RLS
alter table public.boards enable row level security;
alter table public.board_items enable row level security;

create policy "Users can view own boards" on public.boards
  for select using (auth.uid() = user_id);
create policy "Users can insert own boards" on public.boards
  for insert with check (auth.uid() = user_id);
create policy "Users can update own boards" on public.boards
  for update using (auth.uid() = user_id);
create policy "Users can delete own boards" on public.boards
  for delete using (auth.uid() = user_id);

create policy "Users can view items on own boards" on public.board_items
  for select using (
    exists (select 1 from public.boards b where b.id = board_id and b.user_id = auth.uid())
  );
create policy "Users can insert items on own boards" on public.board_items
  for insert with check (
    exists (select 1 from public.boards b where b.id = board_id and b.user_id = auth.uid())
  );
create policy "Users can update items on own boards" on public.board_items
  for update using (
    exists (select 1 from public.boards b where b.id = board_id and b.user_id = auth.uid())
  );
create policy "Users can delete items on own boards" on public.board_items
  for delete using (
    exists (select 1 from public.boards b where b.id = board_id and b.user_id = auth.uid())
  );

-- Storage bucket (private) + upload policy
insert into storage.buckets (id, name, public)
values ('board-images', 'board-images', false)
on conflict (id) do nothing;

create policy "Users can upload images to their boards" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'board-images'
    and exists (
      select 1 from public.boards b
      where b.id = (storage.foldername(name))[1]::uuid
        and b.user_id = auth.uid()
    )
  );

create policy "Users can read images on their boards" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'board-images'
    and exists (
      select 1 from public.boards b
      where b.id = (storage.foldername(name))[1]::uuid
        and b.user_id = auth.uid()
    )
  );