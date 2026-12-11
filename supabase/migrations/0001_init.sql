-- わたしの本棚: クラウド側の表と規則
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

-- ---------- 表示名・共有・覚えた本棚・非表示・報告 ----------

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40)
);

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]{6,32}$'),
  include_reviews boolean not null default false,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.saved_shares (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  share_id uuid not null references public.shares (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, share_id)
);

create table public.mutes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  muted_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_user_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  review_id text not null references public.reviews (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 1000),
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);

-- ---------- 行ごとの規則 (RLS) ----------

alter table public.books enable row level security;
alter table public.shelf_items enable row level security;
alter table public.reviews enable row level security;
alter table public.profiles enable row level security;
alter table public.shares enable row level security;
alter table public.saved_shares enable row level security;
alter table public.mutes enable row level security;
alter table public.reports enable row level security;

-- 書誌: ISBN の本は誰でも読める。手入力の本は作った人だけ
create policy books_read on public.books for select to authenticated
  using (created_by is null or created_by = auth.uid());
create policy books_insert on public.books for insert to authenticated
  with check (created_by is null or created_by = auth.uid());
-- 書き換えは手入力の本だけ (ISBN の本の直しは shelf_items.override に入れる)
create policy books_update on public.books for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

-- 棚と感想は持ち主だけ (他人に見せるのは下の関数を通す)
create policy items_own on public.shelf_items for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_own on public.reviews for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy profiles_own on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy shares_own on public.shares for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy saved_shares_own_read on public.saved_shares for select to authenticated
  using (user_id = auth.uid());
create policy saved_shares_own_delete on public.saved_shares for delete to authenticated
  using (user_id = auth.uid());
create policy mutes_own on public.mutes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- reports は関数からだけ入れる (直接は読み書きできない)

-- ---------- 共有ページ: 許された列だけを返す ----------

create or replace function public.get_shared_shelf(p_slug text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  s public.shares;
  result json;
begin
  select * into s from public.shares where slug = p_slug and revoked_at is null;
  if not found then
    return null;
  end if;
  select json_build_object(
    'owner_name', coalesce((select display_name from public.profiles where user_id = s.user_id), ''),
    'include_reviews', s.include_reviews,
    'is_mine', s.user_id = auth.uid(),
    'is_saved', exists (select 1 from public.saved_shares where user_id = auth.uid() and share_id = s.id),
    'items', coalesce((
      select json_agg(json_build_object(
        'item_id', i.id,
        'book_id', b.id,
        'status', i.status,
        'shelved_at', i.shelved_at,
        'finished_on', i.finished_on,
        'rating', i.rating,
        'override', i.override,
        'title', b.title,
        'author', b.author,
        'author_kana', b.author_kana,
        'publisher', b.publisher,
        'published_year', b.published_year,
        'pages', b.pages,
        'height_mm', b.height_mm,
        'format', b.format,
        'cover_url', b.cover_url,
        'spine_color', b.spine_color,
        'isbn13', b.isbn13,
        'review_body', case when s.include_reviews then r.body end,
        'written_on', case when s.include_reviews then r.written_on end
      ) order by i.shelved_at)
      from public.shelf_items i
      join public.books b on b.id = i.book_id
      left join public.reviews r on r.id = i.id and r.deleted_at is null
      where i.user_id = s.user_id and i.deleted_at is null
    ), '[]'::json)
  ) into result;
  return result;
end $$;

-- 共有リンクの本棚を覚える (ログインが必要)
create or replace function public.save_share(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
declare
  sid uuid;
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  select id into sid from public.shares where slug = p_slug and revoked_at is null and user_id <> auth.uid();
  if sid is null then
    raise exception 'この本棚は覚えられません';
  end if;
  insert into public.saved_shares (user_id, share_id) values (auth.uid(), sid) on conflict do nothing;
end $$;

create or replace function public.my_saved_shares()
returns table (share_id uuid, slug text, display_name text, revoked boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.slug, coalesce(p.display_name, ''), s.revoked_at is not null
  from public.saved_shares ss
  join public.shares s on s.id = ss.share_id
  left join public.profiles p on p.user_id = s.user_id
  where ss.user_id = auth.uid()
  order by ss.saved_at desc
$$;

-- ---------- ほかの人の公開感想 ----------

create or replace function public.public_review_count(p_match_key text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int
  from public.reviews r
  join public.books b on b.id = r.book_id
  join public.shelf_items i on i.id = r.shelf_item_id and i.deleted_at is null
  where b.match_key = p_match_key
    and r.visibility = 'public' and r.deleted_at is null and btrim(r.body) <> ''
    and r.user_id is distinct from auth.uid()
    and not exists (select 1 from public.mutes m where m.user_id = auth.uid() and m.muted_user_id = r.user_id)
$$;

-- 共有し合っている人 (覚えた本棚の持ち主) を先に、そのあと新しい順
create or replace function public.public_reviews(p_match_key text)
returns table (
  review_id text, display_name text, rating smallint, finished_on date,
  body text, has_spoiler boolean, updated_at timestamptz, from_saved_share boolean
)
language sql stable security definer set search_path = public as $$
  select r.id, coalesce(nullif(p.display_name, ''), '名前のない読者'), i.rating, i.finished_on,
         r.body, r.has_spoiler, r.server_updated_at,
         exists (
           select 1 from public.saved_shares ss join public.shares s on s.id = ss.share_id
           where ss.user_id = auth.uid() and s.user_id = r.user_id and s.revoked_at is null
         ) as from_saved_share
  from public.reviews r
  join public.books b on b.id = r.book_id
  join public.shelf_items i on i.id = r.shelf_item_id and i.deleted_at is null
  left join public.profiles p on p.user_id = r.user_id
  where b.match_key = p_match_key
    and r.visibility = 'public' and r.deleted_at is null and btrim(r.body) <> ''
    and r.user_id is distinct from auth.uid()
    and not exists (select 1 from public.mutes m where m.user_id = auth.uid() and m.muted_user_id = r.user_id)
  order by from_saved_share desc, r.server_updated_at desc
  limit 200
$$;

create or replace function public.mute_review_author(p_review_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  author uuid;
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  select user_id into author from public.reviews where id = p_review_id and visibility = 'public';
  if author is null or author = auth.uid() then
    return;
  end if;
  insert into public.mutes (user_id, muted_user_id) values (auth.uid(), author) on conflict do nothing;
end $$;

create or replace function public.report_review(p_review_id text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  if not exists (select 1 from public.reviews where id = p_review_id and visibility = 'public') then
    return;
  end if;
  insert into public.reports (review_id, reporter_id, reason)
  values (p_review_id, auth.uid(), left(coalesce(p_reason, ''), 1000))
  on conflict (review_id, reporter_id) do update set reason = excluded.reason, created_at = now();
end $$;

-- 関数を呼べる人
revoke all on function public.get_shared_shelf(text) from public;
revoke all on function public.save_share(text) from public;
revoke all on function public.my_saved_shares() from public;
revoke all on function public.public_review_count(text) from public;
revoke all on function public.public_reviews(text) from public;
revoke all on function public.mute_review_author(text) from public;
revoke all on function public.report_review(text, text) from public;

grant execute on function public.get_shared_shelf(text) to anon, authenticated;
grant execute on function public.public_review_count(text) to anon, authenticated;
grant execute on function public.public_reviews(text) to anon, authenticated;
grant execute on function public.save_share(text) to authenticated;
grant execute on function public.my_saved_shares() to authenticated;
grant execute on function public.mute_review_author(text) to authenticated;
grant execute on function public.report_review(text, text) to authenticated;
