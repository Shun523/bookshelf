import type { SupabaseClient } from '@supabase/supabase-js'
import type { Remote } from '../sync/engine'
import type { SyncRecord } from '../sync/merge'
import type { Book, Review, ShelfItem } from '../types'
import { matchKey } from '../lib/normalize'

// ---- 端末の形 ⇔ データベースの形 ----

export function bookToRow(b: Book) {
  return {
    id: b.id,
    isbn13: b.isbn13,
    title: b.title,
    title_kana: b.titleKana ?? null,
    author: b.author,
    author_kana: b.authorKana ?? null,
    publisher: b.publisher ?? null,
    published_year: b.publishedYear ?? null,
    pages: b.pages ?? null,
    height_mm: b.heightMm ?? null,
    format: b.format ?? null,
    cover_url: b.coverUrl ?? null,
    spine_color: b.spineColor ?? null,
    source: b.source,
    match_key: matchKey(b),
    updated_at: b.updatedAt,
  }
}

export function rowToBook(r: Record<string, unknown>): Book {
  return {
    id: r.id as string,
    isbn13: (r.isbn13 as string) ?? null,
    title: r.title as string,
    titleKana: (r.title_kana as string) ?? null,
    author: (r.author as string) ?? '',
    authorKana: (r.author_kana as string) ?? null,
    publisher: (r.publisher as string) ?? null,
    publishedYear: (r.published_year as number) ?? null,
    pages: (r.pages as number) ?? null,
    heightMm: (r.height_mm as number) ?? null,
    format: (r.format as string) ?? null,
    coverUrl: (r.cover_url as string) ?? null,
    spineColor: (r.spine_color as string) ?? null,
    source: (r.source as Book['source']) ?? 'manual',
    updatedAt: Number(r.updated_at),
  }
}

export function itemToRow(i: ShelfItem, userId: string) {
  return {
    id: i.id,
    user_id: userId,
    book_id: i.bookId,
    status: i.status,
    shelved_at: i.shelvedAt,
    finished_on: i.finishedOn,
    rating: i.rating,
    override: i.override ?? null,
    created_at: i.createdAt,
    updated_at: i.updatedAt,
    deleted_at: i.deletedAt,
  }
}

export function rowToItem(r: Record<string, unknown>): ShelfItem {
  return {
    id: r.id as string,
    bookId: r.book_id as string,
    status: r.status as ShelfItem['status'],
    shelvedAt: Number(r.shelved_at),
    finishedOn: (r.finished_on as string) ?? null,
    rating: Number(r.rating ?? 0),
    override: (r.override as ShelfItem['override']) ?? null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
  }
}

export function reviewToRow(v: Review, userId: string) {
  return {
    id: v.id,
    shelf_item_id: v.shelfItemId,
    user_id: userId,
    book_id: v.bookId,
    body: v.body,
    has_spoiler: v.hasSpoiler,
    visibility: v.visibility,
    written_on: v.writtenOn,
    updated_at: v.updatedAt,
    deleted_at: v.deletedAt,
  }
}

export function rowToReview(r: Record<string, unknown>): Review {
  return {
    id: r.id as string,
    shelfItemId: r.shelf_item_id as string,
    bookId: r.book_id as string,
    body: (r.body as string) ?? '',
    hasSpoiler: !!r.has_spoiler,
    visibility: (r.visibility as Review['visibility']) ?? 'private',
    writtenOn: (r.written_on as string) ?? null,
    updatedAt: Number(r.updated_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
  }
}

interface Cursor {
  items: string | null
  reviews: string | null
}

export function createSupabaseRemote(sb: SupabaseClient, userId: string): Remote {
  return {
    name: `supabase:${userId}`,
    label: 'クラウド',
    async push(records: SyncRecord[]) {
      const books = records.filter((r) => r.table === 'books').map((r) => r.data as unknown as Book)
      const isbnBooks = books.filter((b) => b.isbn13).map(bookToRow)
      const ownBooks = books.filter((b) => !b.isbn13).map((b) => ({ ...bookToRow(b), created_by: userId }))
      // ISBNの本は全員で1行を共有する。すでにあれば上書きしない
      if (isbnBooks.length) {
        const { error } = await sb.from('books').upsert(isbnBooks, { onConflict: 'id', ignoreDuplicates: true })
        if (error) throw error
      }
      if (ownBooks.length) {
        const { error } = await sb.from('books').upsert(ownBooks, { onConflict: 'id' })
        if (error) throw error
      }
      const items = records.filter((r) => r.table === 'items').map((r) => itemToRow(r.data as unknown as ShelfItem, userId))
      if (items.length) {
        const { error } = await sb.from('shelf_items').upsert(items, { onConflict: 'id' })
        if (error) throw error
      }
      const reviews = records.filter((r) => r.table === 'reviews').map((r) => reviewToRow(r.data as unknown as Review, userId))
      if (reviews.length) {
        const { error } = await sb.from('reviews').upsert(reviews, { onConflict: 'id' })
        if (error) throw error
      }
    },
    async pull(cursorJson) {
      const cur: Cursor = cursorJson ? JSON.parse(cursorJson) : { items: null, reviews: null }
      const out: SyncRecord[] = []
      let q = sb.from('shelf_items').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.items) q = q.gt('server_updated_at', cur.items)
      const { data: items, error: e1 } = await q
      if (e1) throw e1
      let q2 = sb.from('reviews').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.reviews) q2 = q2.gt('server_updated_at', cur.reviews)
      const { data: reviews, error: e2 } = await q2
      if (e2) throw e2
      const bookIds = [...new Set((items ?? []).map((r) => r.book_id as string))]
      for (let i = 0; i < bookIds.length; i += 200) {
        const { data: books, error } = await sb.from('books').select('*').in('id', bookIds.slice(i, i + 200))
        if (error) throw error
        for (const b of books ?? []) out.push({ table: 'books', id: b.id, updatedAt: Number(b.updated_at), data: rowToBook(b) as unknown as Record<string, unknown> })
      }
      for (const r of items ?? []) out.push({ table: 'items', id: r.id, updatedAt: Number(r.updated_at), data: rowToItem(r) as unknown as Record<string, unknown> })
      for (const r of reviews ?? []) out.push({ table: 'reviews', id: r.id, updatedAt: Number(r.updated_at), data: rowToReview(r) as unknown as Record<string, unknown> })
      const next: Cursor = {
        items: items?.length ? (items[items.length - 1].server_updated_at as string) : cur.items,
        reviews: reviews?.length ? (reviews[reviews.length - 1].server_updated_at as string) : cur.reviews,
      }
      return { records: out, cursor: JSON.stringify(next) }
    },
  }
}
