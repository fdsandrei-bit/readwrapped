-- Meu Ano em Livros: perfis, livros e favoritos por usuário.
-- Rode no SQL Editor do Supabase (ou com `supabase db push`).

create table if not exists public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  age          int  not null check (age between 1 and 120),
  country_code text not null check (char_length(country_code) between 2 and 8),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- O livro inteiro (BookEntry) fica em `data`; `finish_date` existe só para consultas e ordenação.
create table if not exists public.books (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  finish_date date not null,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists books_user_finish_idx on public.books (user_id, finish_date);

create table if not exists public.favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year    int  not null check (year between 1900 and 2200),
  book_id text not null,
  primary key (user_id, year),
  foreign key (user_id, book_id) references public.books (user_id, id) on delete cascade
);

-- Segurança por linha: cada pessoa só enxerga e altera os próprios registros.
alter table public.profiles  enable row level security;
alter table public.books     enable row level security;
alter table public.favorites enable row level security;

create policy "profiles: dono" on public.profiles
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "books: dono" on public.books
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "favorites: dono" on public.favorites
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Visitantes (anon) não acessam nada.
revoke all on public.profiles, public.books, public.favorites from anon;

-- Exclusão da própria conta (LGPD): apaga o usuário; as tabelas acima caem em cascata.
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
