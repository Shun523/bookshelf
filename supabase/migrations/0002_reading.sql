-- わたしの本棚: 中断の段、読書ログ、アウトプット
-- 0001_init.sql のあとに実行する。

-- 「中断」の段を足す
alter table public.shelf_items drop constraint if exists shelf_items_status_check;
alter table public.shelf_items add constraint shelf_items_status_check
  check (status in ('reading', 'read', 'tsundoku', 'paused'));

-- ---------- reading_logs: いつ、どこまで読んだか ----------

create table public.reading_logs (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shelf_item_id text not null references public.shelf_items (id) on delete cascade,
  book_id text not null references public.books (id),
  read_on date not null,
  page_from int check (page_from is null or page_from between 0 and 100000),
  page_to int check (page_to is null or page_to between 0 and 100000),
  section text check (section is null or char_length(section) <= 200),
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index reading_logs_user_sync on public.reading_logs (user_id, server_updated_at);

create trigger reading_logs_touch before insert or update on public.reading_logs
  for each row execute function public.touch_server_updated_at();
create trigger reading_logs_keep_newer before update on public.reading_logs
  for each row execute function public.keep_newer();

-- ---------- outputs: 読んだところの要約や気づき ----------

create table public.outputs (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shelf_item_id text not null references public.shelf_items (id) on delete cascade,
  book_id text not null references public.books (id),
  log_id text,
  read_on date not null,
  body text not null check (char_length(body) between 1 and 5000),
  confidence smallint check (confidence is null or confidence between 1 and 3),
  page int check (page is null or page between 0 and 100000),
  section text check (section is null or char_length(section) <= 200),
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default clock_timestamp()
);
create index outputs_user_sync on public.outputs (user_id, server_updated_at);

create trigger outputs_touch before insert or update on public.outputs
  for each row execute function public.touch_server_updated_at();
create trigger outputs_keep_newer before update on public.outputs
  for each row execute function public.keep_newer();

-- 持ち主だけ
alter table public.reading_logs enable row level security;
alter table public.outputs enable row level security;
create policy reading_logs_own on public.reading_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy outputs_own on public.outputs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
