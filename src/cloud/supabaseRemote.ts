import type { SupabaseClient } from '@supabase/supabase-js'
import type { Remote } from '../sync/engine'
import type { SyncRecord } from '../sync/merge'
import type { Book, Output, ReadingLog, Review, ShelfItem } from '../types'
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

export function logToRow(l: ReadingLog, userId: string) {
  return {
    id: l.id,
    user_id: userId,
    shelf_item_id: l.itemId,
    book_id: l.bookId,
    read_on: l.date,
    page_from: l.pageFrom,
    page_to: l.pageTo,
    section: l.section,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
    deleted_at: l.deletedAt,
  }
}

export function rowToLog(r: Record<string, unknown>): ReadingLog {
  return {
    id: r.id as string,
    itemId: r.shelf_item_id as string,
    bookId: r.book_id as string,
    date: r.read_on as string,
    pageFrom: r.page_from == null ? null : Number(r.page_from),
    pageTo: r.page_to == null ? null : Number(r.page_to),
    section: (r.section as string) ?? null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
  }
}

export function outputToRow(o: Output, userId: string) {
  return {
    id: o.id,
    user_id: userId,
    shelf_item_id: o.itemId,
    book_id: o.bookId,
    log_id: o.logId,
    read_on: o.date,
    body: o.body,
    confidence: o.confidence,
    page: o.page,
    section: o.section,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
    deleted_at: o.deletedAt,
  }
}

export function rowToOutput(r: Record<string, unknown>): Output {
  const c = r.confidence == null ? null : Number(r.confidence)
  return {
    id: r.id as string,
    itemId: r.shelf_item_id as string,
    bookId: r.book_id as string,
    logId: (r.log_id as string) ?? null,
    date: (r.read_on as string) ?? '',
    body: (r.body as string) ?? '',
    confidence: c === 1 || c === 2 || c === 3 ? c : null,
    page: r.page == null ? null : Number(r.page),
    section: (r.section as string) ?? null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
  }
}

interface Cursor {
  items: string | null
  reviews: string | null
  logs?: string | null
  outputs?: string | null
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
      const logs = records.filter((r) => r.table === 'logs').map((r) => logToRow(r.data as unknown as ReadingLog, userId))
      if (logs.length) {
        const { error } = await sb.from('reading_logs').upsert(logs, { onConflict: 'id' })
        if (error) throw error
      }
      const outputs = records.filter((r) => r.table === 'outputs').map((r) => outputToRow(r.data as unknown as Output, userId))
      if (outputs.length) {
        const { error } = await sb.from('outputs').upsert(outputs, { onConflict: 'id' })
        if (error) throw error
      }
    },
    async pull(cursorJson) {
      const cur: Cursor = cursorJson ? JSON.parse(cursorJson) : { items: null, reviews: null, logs: null, outputs: null }
      const out: SyncRecord[] = []
      let q = sb.from('shelf_items').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.items) q = q.gt('server_updated_at', cur.items)
      const { data: items, error: e1 } = await q
      if (e1) throw e1
      let q2 = sb.from('reviews').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.reviews) q2 = q2.gt('server_updated_at', cur.reviews)
      const { data: reviews, error: e2 } = await q2
      if (e2) throw e2
      let q3 = sb.from('reading_logs').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.logs) q3 = q3.gt('server_updated_at', cur.logs)
      const { data: logs, error: e3 } = await q3
      if (e3) throw e3
      let q4 = sb.from('outputs').select('*').eq('user_id', userId).order('server_updated_at').limit(1000)
      if (cur.outputs) q4 = q4.gt('server_updated_at', cur.outputs)
      const { data: outputs, error: e4 } = await q4
      if (e4) throw e4
      const bookIds = [...new Set((items ?? []).map((r) => r.book_id as string))]
      for (let i = 0; i < bookIds.length; i += 200) {
        const { data: books, error } = await sb.from('books').select('*').in('id', bookIds.slice(i, i + 200))
        if (error) throw error
        for (const b of books ?? []) out.push({ table: 'books', id: b.id, updatedAt: Number(b.updated_at), data: rowToBook(b) as unknown as Record<string, unknown> })
      }
      for (const r of items ?? []) out.push({ table: 'items', id: r.id, updatedAt: Number(r.updated_at), data: rowToItem(r) as unknown as Record<string, unknown> })
      for (const r of reviews ?? []) out.push({ table: 'reviews', id: r.id, updatedAt: Number(r.updated_at), data: rowToReview(r) as unknown as Record<string, unknown> })
      for (const r of logs ?? []) out.push({ table: 'logs', id: r.id, updatedAt: Number(r.updated_at), data: rowToLog(r) as unknown as Record<string, unknown> })
      for (const r of outputs ?? []) out.push({ table: 'outputs', id: r.id, updatedAt: Number(r.updated_at), data: rowToOutput(r) as unknown as Record<string, unknown> })
      const next: Cursor = {
        items: items?.length ? (items[items.length - 1].server_updated_at as string) : cur.items,
        reviews: reviews?.length ? (reviews[reviews.length - 1].server_updated_at as string) : cur.reviews,
        logs: logs?.length ? (logs[logs.length - 1].server_updated_at as string) : (cur.logs ?? null),
        outputs: outputs?.length ? (outputs[outputs.length - 1].server_updated_at as string) : (cur.outputs ?? null),
      }
      return { records: out, cursor: JSON.stringify(next) }
    },
  }
}
