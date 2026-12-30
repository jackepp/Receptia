-- Receptia: tabeller, bildlagring och säkerhetsregler
-- Supabase → SQL Editor → New query → klistra in allt → Run. Säkert att köra igen.

create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 80),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at  timestamptz not null default now()
);

-- Varje användare hör till högst ett hushåll
create table if not exists public.household_members (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade
);
create index if not exists household_members_household on public.household_members (household_id);

create table if not exists public.recipes (
  id           uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  title        text not null check (length(title) between 1 and 200),
  description  text not null default '',
  servings     text not null default '',
  time         text not null default '',
  ingredients  text[] not null default '{}',
  steps        text[] not null default '{}',
  notes        text not null default '',
  source_url   text not null default '',
  image        text not null default '',   -- webbadress eller sökväg i bucketen recipe-images
  updated_at   timestamptz not null default now()
);
create index if not exists recipes_household on public.recipes (household_id);

-- Inloggad användares hushåll. Security definer så att reglerna nedan inte anropar sig själva.
create or replace function public.my_household() returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

create or replace function public.create_household(household_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Inte inloggad'; end if;
  if public.my_household() is not null then raise exception 'Du är redan med i ett hushåll'; end if;
  insert into public.households (name) values (trim(household_name)) returning id into new_id;
  insert into public.household_members (user_id, household_id) values (auth.uid(), new_id);
end $$;

-- Gå med via kod. Den som redan har ett hushåll får bara byta om det är tomt på recept.
create or replace function public.join_household(code text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if auth.uid() is null then raise exception 'Inte inloggad'; end if;
  select id into target from public.households where invite_code = upper(trim(code));
  if target is null then raise exception 'Koden stämmer inte'; end if;
  if target = public.my_household() then return; end if;
  if exists (select 1 from public.recipes where household_id = public.my_household()) then
    raise exception 'Ditt nuvarande hushåll har recept, så du kan inte byta';
  end if;
  insert into public.household_members (user_id, household_id) values (auth.uid(), target)
  on conflict (user_id) do update set household_id = excluded.household_id;
end $$;

revoke all on function public.my_household(), public.create_household(text), public.join_household(text) from public, anon;
grant execute on function public.my_household(), public.create_household(text), public.join_household(text) to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.recipes enable row level security;

drop policy if exists "own household" on public.households;
create policy "own household" on public.households for select to authenticated
  using (id = (select public.my_household()));

drop policy if exists "own membership" on public.household_members;
create policy "own membership" on public.household_members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "household recipes" on public.recipes;
create policy "household recipes" on public.recipes for all to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

revoke all on public.households, public.household_members, public.recipes from anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;

-- Bilder: privat bucket där varje hushåll har en egen mapp
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "household recipe images" on storage.objects;
create policy "household recipe images" on storage.objects for all to authenticated
  using (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.my_household())::text)
  with check (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.my_household())::text);

-- Taggar (gemensamma för hushållet) och favoriter (personliga)
alter table public.recipes add column if not exists tags text[] not null default '{}';

create table if not exists public.recipe_favorites (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  primary key (user_id, recipe_id)
);
create index if not exists recipe_favorites_recipe on public.recipe_favorites (recipe_id);
alter table public.recipe_favorites enable row level security;

-- Underfrågan lyder under reglerna för recipes, så bara hushållets egna recept går att markera
drop policy if exists "own favorites" on public.recipe_favorites;
create policy "own favorites" on public.recipe_favorites for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.recipes r where r.id = recipe_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.recipes r where r.id = recipe_id));

revoke all on public.recipe_favorites from anon, authenticated;
grant select, insert, delete on public.recipe_favorites to authenticated;

-- Matlogg: vad hushållet åt dag för dag. Tas receptet bort finns raden kvar med sitt namn.
create table if not exists public.meals (
  id           uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  day          date not null,
  title        text not null check (length(title) between 1 and 200),
  recipe_id    uuid references public.recipes(id) on delete set null
);
create index if not exists meals_household_day on public.meals (household_id, day);
create index if not exists meals_recipe on public.meals (recipe_id);
alter table public.meals enable row level security;

drop policy if exists "household meals" on public.meals;
create policy "household meals" on public.meals for all to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household())
    and (recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_id)));

revoke all on public.meals from anon, authenticated;
grant select, insert, delete on public.meals to authenticated;
