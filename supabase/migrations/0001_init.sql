-- わたしの本棚: クラウド側の表と規則 (自分の端末どうしの同期だけに使う)
-- Supabase の SQL Editor に貼って実行するか、`supabase db push` で入れる。

create extension if not exists pgcrypto;

-- ---------- 共通: サーバーが受け取った時刻と、古い変更で上書きしない仕組み ----------

create or replace function public.touch_server_updated_at()
returns trigger language plpgsql as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

-- 端末の updated_at (ミリ秒) が今より古い変更は捨てる (後から届いた古い変更で上書きしない)
create or replace function public.keep_newer()
returns trigger language plpgsql as $$
begin
  if new.updated_at < old.updated_at then
    return null;
  end if;
  return new;
end $$;

-- ---------- books: 本の書誌 ----------
-- ISBN のある本は id = 'isbn:<13桁>' で全員が1行を共有する (created_by は空)。
-- 手で入れた本は作った人だけの行 (created_by = その人)。

create table public.books (
  id text primary key,
  isbn13 text unique check (isbn13 is null or isbn13 ~ '^97[89][0-9]{10}$'),
  title text not null check (char_length(title) between 1 and 500),
  title_kana text,
  author text not null default '',
  author_kana text,
  publisher text,
  published_year int,
  pages int check (pages is null or pages between 1 and 100000),
  height_mm int check (height_mm is null or height_mm between 30 and 1000),
  format text,
  cover_url text check (cover_url is null or cover_url ~ '^https://'),
  spine_color text check (spine_color is null or spine_color ~ '^#[0-9a-fA-F]{6}$'),
  source text not null default 'manual' check (source in ('rakuten', 'ndl', 'manual')),
  match_key text not null,
  created_by uuid references auth.users (id) on delete cascade,
  updated_at bigint not null default 0,
  server_updated_at timestamptz not null default clock_timestamp(),
  constraint books_owner_shape check (
    (isbn13 is not null and created_by is null and id = 'isbn:' || isbn13)
    or (isbn13 is null and created_by is not null)
  )
);
create index books_match_key on public.books (match_key);

create trigger books_touch before insert or update on public.books
  for each row execute function public.touch_server_updated_at();
create trigger books_keep_newer before update on public.books
  for each row execute function public.keep_newer();

-- ---------- shelf_items: 自分の棚の1冊 ----------

create table public.shelf_items (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id text not null references public.books (id),
  status text not null check (status in ('reading', 'read', 'tsundoku')),
  shelved_at bigint not null,
  finished_on date,
  rating smallint not null default 0 check (rating between 0 and 5),
  override jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index shelf_items_user_sync on public.shelf_items (user_id, server_updated_at);
create index shelf_items_book on public.shelf_items (book_id);

create trigger shelf_items_touch before insert or update on public.shelf_items
  for each row execute function public.touch_server_updated_at();
create trigger shelf_items_keep_newer before update on public.shelf_items
  for each row execute function public.keep_newer();

-- ---------- reviews: 感想 (棚の1冊に1件、id = shelf_item_id) ----------

create table public.reviews (
  id text primary key,
  shelf_item_id text not null references public.shelf_items (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id text not null references public.books (id),
  body text not null default '' check (char_length(body) <= 20000),
  has_spoiler boolean not null default false,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  written_on date,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default clock_timestamp(),
  constraint reviews_one_per_item check (id = shelf_item_id)
);
create index reviews_user_sync on public.reviews (user_id, server_updated_at);
create index reviews_public on public.reviews (book_id) where visibility = 'public' and deleted_at is null;

create trigger reviews_touch before insert or update on public.reviews
  for each row execute function public.touch_server_updated_at();
create trigger reviews_keep_newer before update on public.reviews
  for each row execute function public.keep_newer();

-- ---------- 行ごとの規則 (RLS) ----------

alter table public.books enable row level security;
alter table public.shelf_items enable row level security;
alter table public.reviews enable row level security;

-- 書誌: ISBN の本は誰でも読める。手入力の本は作った人だけ
create policy books_read on public.books for select to authenticated
  using (created_by is null or created_by = auth.uid());
create policy books_insert on public.books for insert to authenticated
  with check (created_by is null or created_by = auth.uid());
-- 書き換えは手入力の本だけ (ISBN の本の直しは shelf_items.override に入れる)
create policy books_update on public.books for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

-- 棚と感想は持ち主だけ
create policy items_own on public.shelf_items for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_own on public.reviews for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
