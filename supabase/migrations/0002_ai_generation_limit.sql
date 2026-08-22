-- Strict AI generation limit: 3 per user lifetime
-- Run in Supabase SQL Editor after 0001_init.sql

create table if not exists public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  prompt text not null,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists ai_generations_user_id_idx on public.ai_generations (user_id);
create index if not exists ai_generations_board_id_idx on public.ai_generations (board_id);

alter table public.ai_generations enable row level security;

drop policy if exists "Users can view own generations" on public.ai_generations;
create policy "Users can view own generations" on public.ai_generations
  for select using (auth.uid() = user_id);

drop policy if exists "Users can insert own generations" on public.ai_generations;
create policy "Users can insert own generations" on public.ai_generations
  for insert with check (auth.uid() = user_id);

-- DB-level hard cap: trigger prevents >3 rows per user (race-safe)
create or replace function public.enforce_ai_generation_limit()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.ai_generations where user_id = new.user_id) >= 3 then
    raise exception 'AI generation limit reached (3/3)';
  end if;
  return new;
end;
$$;

drop trigger if exists ai_generations_limit_trigger on public.ai_generations;
create trigger ai_generations_limit_trigger
  before insert on public.ai_generations
  for each row execute function public.enforce_ai_generation_limit();
