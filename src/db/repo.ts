import { db, type SyncTable } from './schema'
import { emitLocalChange } from './changes'
import type { BiblioFields, Book, Review, ShelfEntry, ShelfItem, Status, Visibility } from '../types'
import { todayLocal } from '../lib/dates'
import { toIsbn13 } from '../lib/isbn'
import { clothColor } from '../lib/spine'

export const PURGE_AFTER_MS = 30 * 24 * 60 * 60 * 1000

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/** 同じミリ秒に2回変えても、あとの変更が必ず新しくなるようにする */
let lastStamp = 0
export function stamp(): number {
  const now = Date.now()
  lastStamp = now > lastStamp ? now : lastStamp + 1
  return lastStamp
}

async function enqueue(table: SyncTable, id: string) {
  await db.outbox.put({ key: `${table}:${id}`, table, id, at: Date.now() })
}

function touched() {
  emitLocalChange()
}

// ---------- 設定 ----------

export interface Settings {
  defaultVisibility: Visibility
  displayName: string
}

export const DEFAULT_SETTINGS: Settings = { defaultVisibility: 'private', displayName: '' }

export async function getSettings(): Promise<Settings> {
  const row = await db.meta.get('settings')
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const cur = await getSettings()
  await db.meta.put({ key: 'settings', value: { ...cur, ...patch } })
}

// ---------- 本を追加 ----------

export interface BookInput {
  isbn13?: string | null
  title: string
  titleKana?: string | null
  author?: string | null
  authorKana?: string | null
  publisher?: string | null
  publishedYear?: number | null
  pages?: number | null
  heightMm?: number | null
  format?: string | null
  coverUrl?: string | null
  spineColor?: string | null
  source?: Book['source']
}

export interface AddResult {
  itemId: string
  /** すでに棚にあった本なら true (新しく足していない) */
  existed: boolean
}

/** 書誌を作るか、すでにある行を使う。ISBNのある本は id = isbn:<13桁> */
export async function upsertBook(input: BookInput): Promise<Book> {
  const isbn13 = toIsbn13(input.isbn13 ?? null)
  const now = stamp()
  if (isbn13) {
    const id = `isbn:${isbn13}`
    const cur = await db.books.get(id)
    if (cur) {
      // 欠けている項目だけ埋める
      const filled: Book = { ...cur }
      let changed = false
      for (const [k, v] of Object.entries(input)) {
        const key = k as keyof Book
        if (v != null && v !== '' && (filled[key] == null || filled[key] === '')) {
          ;(filled as unknown as Record<string, unknown>)[key] = v
          changed = true
        }
      }
      if (changed) {
        filled.updatedAt = now
        await db.books.put(filled)
        await enqueue('books', id)
      }
      return filled
    }
    const book = toBook(id, isbn13, input, now)
    await db.books.put(book)
    await enqueue('books', id)
    return book
  }
  const book = toBook(uid(), null, { ...input, source: 'manual' }, now)
  await db.books.put(book)
  await enqueue('books', book.id)
  return book
}

function toBook(id: string, isbn13: string | null, i: BookInput, now: number): Book {
  return {
    id,
    isbn13,
    title: i.title.trim() || '無題',
    titleKana: i.titleKana ?? null,
    author: (i.author ?? '').trim(),
    authorKana: i.authorKana ?? null,
    publisher: i.publisher ?? null,
    publishedYear: i.publishedYear ?? null,
    pages: i.pages ?? null,
    heightMm: i.heightMm ?? null,
    format: i.format ?? null,
    coverUrl: i.coverUrl ?? null,
    spineColor: i.spineColor ?? null,
    source: i.source ?? (isbn13 ? 'manual' : 'manual'),
    updatedAt: now,
  }
}

/** 本を棚に入れる。初期の状態は「読んだ」、読み終えた日は今日 */
export async function addToShelf(
  input: BookInput,
  opts: { status?: Status; finishedOn?: string | null; allowDuplicate?: boolean } = {},
): Promise<AddResult> {
  return db.transaction('rw', [db.books, db.items, db.reviews, db.outbox], async () => {
    const book = await upsertBook(input)
    if (!opts.allowDuplicate) {
      const existing = await db.items.where('bookId').equals(book.id).filter((i) => !i.deletedAt).first()
      if (existing) return { itemId: existing.id, existed: true }
    }
    const status = opts.status ?? 'read'
    const now = stamp()
    const item: ShelfItem = {
      id: uid(),
      bookId: book.id,
      status,
      shelvedAt: now,
      finishedOn: status === 'read' ? (opts.finishedOn === undefined ? todayLocal() : opts.finishedOn) : null,
      rating: 0,
      override: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await db.items.put(item)
    await enqueue('items', item.id)
    touched()
    return { itemId: item.id, existed: false }
  })
}

// ---------- 棚の記録を変える ----------

async function patchItem(id: string, patch: Partial<ShelfItem>) {
  await db.transaction('rw', [db.items, db.outbox], async () => {
    const cur = await db.items.get(id)
    if (!cur) return
    await db.items.put({ ...cur, ...patch, updatedAt: stamp() })
    await enqueue('items', id)
  })
  touched()
}

/** 状態を変える。行き先の段の「入った日時」は今にする (右端に入る) */
export async function setStatus(id: string, status: Status) {
  const cur = await db.items.get(id)
  if (!cur || cur.status === status) return
  const patch: Partial<ShelfItem> = { status, shelvedAt: stamp() }
  if (status === 'read' && !cur.finishedOn) patch.finishedOn = todayLocal()
  await patchItem(id, patch)
}

export async function setFinishedOn(id: string, finishedOn: string | null) {
  await patchItem(id, { finishedOn })
}

export async function setRating(id: string, rating: number) {
  await patchItem(id, { rating: Math.max(0, Math.min(5, Math.round(rating))) })
}

/** 書誌を直す。手で入力した本は書誌そのものを、ISBNの本は自分だけの上書きを変える */
export async function updateBiblio(itemId: string, fields: Partial<BiblioFields>) {
  const item = await db.items.get(itemId)
  if (!item) return
  const book = await db.books.get(item.bookId)
  if (!book) return
  if (book.source === 'manual' && !book.isbn13) {
    await db.transaction('rw', [db.books, db.outbox], async () => {
      await db.books.put({ ...book, ...fields, updatedAt: stamp() })
      await enqueue('books', book.id)
    })
    touched()
  } else {
    const override: Partial<BiblioFields> = { ...(item.override ?? {}) }
    for (const [k, v] of Object.entries(fields) as [keyof BiblioFields, unknown][]) {
      if (v === (book as unknown as Record<string, unknown>)[k]) delete override[k]
      else (override as Record<string, unknown>)[k] = v
    }
    await patchItem(itemId, { override: Object.keys(override).length ? override : null })
  }
}

/** 本棚から出す (論理削除)。30日後に完全に消す */
export async function removeFromShelf(itemId: string) {
  const now = stamp()
  await db.transaction('rw', [db.items, db.reviews, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    await db.items.put({ ...item, deletedAt: now, updatedAt: now })
    await enqueue('items', itemId)
    const review = await db.reviews.get(itemId)
    if (review) {
      await db.reviews.put({ ...review, deletedAt: now, updatedAt: now })
      await enqueue('reviews', itemId)
    }
  })
  touched()
}

/** 本棚から出したのを取り消す */
export async function restoreToShelf(itemId: string) {
  const now = stamp()
  await db.transaction('rw', [db.items, db.reviews, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    await db.items.put({ ...item, deletedAt: null, updatedAt: now })
    await enqueue('items', itemId)
    const review = await db.reviews.get(itemId)
    if (review) {
      await db.reviews.put({ ...review, deletedAt: null, updatedAt: now })
      await enqueue('reviews', itemId)
    }
  })
  touched()
}

/** 30日より前に出した本を完全に消す */
export async function purgeDeleted(now = Date.now()) {
  const limit = now - PURGE_AFTER_MS
  const old = await db.items.filter((i) => !!i.deletedAt && i.deletedAt < limit).toArray()
  if (!old.length) return 0
  await db.transaction('rw', [db.items, db.reviews, db.books], async () => {
    for (const i of old) {
      await db.items.delete(i.id)
      await db.reviews.delete(i.id)
      const others = await db.items.where('bookId').equals(i.bookId).count()
      if (others === 0) await db.books.delete(i.bookId)
    }
  })
  return old.length
}

// ---------- 感想 ----------

export async function saveReview(
  itemId: string,
  patch: Partial<Pick<Review, 'body' | 'hasSpoiler' | 'visibility'>>,
) {
  await db.transaction('rw', [db.items, db.reviews, db.outbox, db.meta], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    const cur = await db.reviews.get(itemId)
    const settings = await getSettings()
    const base: Review = cur ?? {
      id: itemId,
      shelfItemId: itemId,
      bookId: item.bookId,
      body: '',
      hasSpoiler: false,
      visibility: settings.defaultVisibility,
      writtenOn: null,
      updatedAt: 0,
      deletedAt: null,
    }
    const next: Review = { ...base, ...patch, updatedAt: stamp() }
    if (patch.body !== undefined && patch.body !== base.body) next.writtenOn = todayLocal()
    await db.reviews.put(next)
    await enqueue('reviews', itemId)
  })
  touched()
}

// ---------- 読み出し ----------

/** 棚にある本 (出した本を除く) を書誌・感想と合わせて返す */
export async function loadEntries(): Promise<ShelfEntry[]> {
  const items = await db.items.filter((i) => !i.deletedAt).toArray()
  const books = await db.books.bulkGet(items.map((i) => i.bookId))
  const reviews = await db.reviews.bulkGet(items.map((i) => i.id))
  const out: ShelfEntry[] = []
  items.forEach((item, idx) => {
    const book = books[idx] ?? placeholderBook(item.bookId)
    const review = reviews[idx]
    out.push({ item, book, review: review && !review.deletedAt ? review : undefined })
  })
  return out
}

function placeholderBook(id: string): Book {
  return { id, isbn13: null, title: '（書誌を読み込み中）', author: '', source: 'manual', updatedAt: 0, spineColor: clothColor(id) }
}
