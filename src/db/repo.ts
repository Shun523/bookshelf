import { db, type SyncTable } from './schema'
import { emitLocalChange } from './changes'
import type { BiblioFields, Book, Confidence, Output, ReadingLog, Review, ShelfEntry, ShelfItem, Status, Visibility } from '../types'
import { currentPage, lastActivity, planLog } from '../lib/reading'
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
  /** 新しい感想の公開範囲 (一人用なので常に非公開) */
  defaultVisibility: Visibility
}

export const DEFAULT_SETTINGS: Settings = { defaultVisibility: 'private' }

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

/**
 * 本と一緒にログとアウトプットも出し入れする。
 * restoreFrom: 戻すときは、本を出したのと同じ時刻に消えたものだけ戻す (先に自分で消したものは戻さない)
 */
async function markChildren(itemId: string, now: number, restoreFrom: number | null) {
  for (const name of ['logs', 'outputs'] as const) {
    const table = db[name] as unknown as typeof db.logs
    const rows = await table.where('itemId').equals(itemId).toArray()
    for (const r of rows) {
      if (restoreFrom == null ? r.deletedAt : r.deletedAt !== restoreFrom) continue
      await table.put({ ...r, deletedAt: restoreFrom == null ? now : null, updatedAt: now })
      await enqueue(name, r.id)
    }
  }
}

/** 本棚から出す (論理削除)。30日後に完全に消す */
export async function removeFromShelf(itemId: string) {
  const now = stamp()
  await db.transaction('rw', [db.items, db.reviews, db.logs, db.outputs, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    await db.items.put({ ...item, deletedAt: now, updatedAt: now })
    await enqueue('items', itemId)
    const review = await db.reviews.get(itemId)
    if (review) {
      await db.reviews.put({ ...review, deletedAt: now, updatedAt: now })
      await enqueue('reviews', itemId)
    }
    await markChildren(itemId, now, null)
  })
  touched()
}

/** 本棚から出したのを取り消す */
export async function restoreToShelf(itemId: string) {
  const now = stamp()
  await db.transaction('rw', [db.items, db.reviews, db.logs, db.outputs, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    const removedAt = item.deletedAt
    await db.items.put({ ...item, deletedAt: null, updatedAt: now })
    await enqueue('items', itemId)
    const review = await db.reviews.get(itemId)
    if (review) {
      await db.reviews.put({ ...review, deletedAt: null, updatedAt: now })
      await enqueue('reviews', itemId)
    }
    if (removedAt != null) await markChildren(itemId, now, removedAt)
  })
  touched()
}

/** 30日より前に出した本を完全に消す */
export async function purgeDeleted(now = Date.now()) {
  const limit = now - PURGE_AFTER_MS
  const old = await db.items.filter((i) => !!i.deletedAt && i.deletedAt < limit).toArray()
  // 自分で消したログとアウトプットも30日で消す
  await db.logs.filter((l) => !!l.deletedAt && l.deletedAt < limit).delete()
  await db.outputs.filter((o) => !!o.deletedAt && o.deletedAt < limit).delete()
  if (!old.length) return 0
  await db.transaction('rw', [db.items, db.reviews, db.books, db.logs, db.outputs], async () => {
    for (const i of old) {
      await db.items.delete(i.id)
      await db.reviews.delete(i.id)
      await db.logs.where('itemId').equals(i.id).delete()
      await db.outputs.where('itemId').equals(i.id).delete()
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
  const logs = await db.logs.toArray()
  const outputs = await db.outputs.toArray()
  const logsBy = groupBy(logs, (l) => l.itemId)
  const outsBy = groupBy(outputs, (o) => o.itemId)
  const out: ShelfEntry[] = []
  items.forEach((item, idx) => {
    const book = books[idx] ?? placeholderBook(item.bookId)
    const review = reviews[idx]
    const ls = logsBy.get(item.id) ?? []
    const os = (outsBy.get(item.id) ?? []).filter((o) => !o.deletedAt)
    const last = lastActivity(ls, os)
    out.push({
      item,
      book,
      review: review && !review.deletedAt ? review : undefined,
      lastActiveAt: Math.max(last ?? 0, item.shelvedAt),
      currentPage: currentPage(ls),
      lastOutput: os.reduce<Output | undefined>((a, o) => (!a || o.createdAt > a.createdAt ? o : a), undefined),
    })
  })
  return out
}

function placeholderBook(id: string): Book {
  return { id, isbn13: null, title: '（書誌を読み込み中）', author: '', source: 'manual', updatedAt: 0, spineColor: clothColor(id) }
}

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const list = m.get(k)
    if (list) list.push(x)
    else m.set(k, [x])
  }
  return m
}

// ---------- 読書ログとアウトプット ----------

/** 1冊のログ (消したものを除く) */
export async function loadLogs(itemId: string): Promise<ReadingLog[]> {
  return (await db.logs.where('itemId').equals(itemId).toArray()).filter((l) => !l.deletedAt)
}

/** 1冊のアウトプット (消したものを除く)、古い順 */
export async function loadOutputs(itemId: string): Promise<Output[]> {
  return (await db.outputs.where('itemId').equals(itemId).toArray()).filter((o) => !o.deletedAt).sort((a, b) => a.createdAt - b.createdAt)
}

/** 最近のアウトプット (全部の本から、新しい順) */
export async function recentOutputs(limit = 20): Promise<Output[]> {
  const rows = await db.outputs.orderBy('createdAt').reverse().filter((o) => !o.deletedAt).limit(limit * 2).toArray()
  const alive = new Set((await db.items.filter((i) => !i.deletedAt).primaryKeys()) as string[])
  return rows.filter((o) => alive.has(o.itemId)).slice(0, limit)
}

export interface LogInput {
  date?: string
  pageFrom?: number | null
  pageTo?: number | null
  section?: string | null
}

/** 読んだ範囲だけを記録する */
export async function addLog(itemId: string, input: LogInput): Promise<string | null> {
  let id: string | null = null
  await db.transaction('rw', [db.items, db.logs, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    const now = stamp()
    const log: ReadingLog = {
      id: uid(),
      itemId,
      bookId: item.bookId,
      date: input.date ?? todayLocal(),
      pageFrom: cleanPage(input.pageFrom),
      pageTo: cleanPage(input.pageTo),
      section: input.section?.trim() || null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await db.logs.put(log)
    await enqueue('logs', log.id)
    await startReading(item)
    id = log.id
  })
  touched()
  return id
}

export async function updateLog(id: string, patch: LogInput) {
  await db.transaction('rw', [db.logs, db.outbox], async () => {
    const cur = await db.logs.get(id)
    if (!cur) return
    const next: ReadingLog = { ...cur, updatedAt: stamp() }
    if (patch.date !== undefined) next.date = patch.date
    if (patch.pageFrom !== undefined) next.pageFrom = cleanPage(patch.pageFrom)
    if (patch.pageTo !== undefined) next.pageTo = cleanPage(patch.pageTo)
    if (patch.section !== undefined) next.section = patch.section?.trim() || null
    await db.logs.put(next)
    await enqueue('logs', id)
  })
  touched()
}

export interface OutputInput {
  body: string
  page?: number | null
  section?: string | null
  confidence?: Confidence | null
  /** 読んだ日 (省略すると今日) */
  date?: string
}

/**
 * アウトプットを1件残す。ページや章が進んでいれば、読書ログも一緒に作るか伸ばす。
 * 未読・中断の本に書いたら、読書中に移す。
 */
export async function addOutput(itemId: string, input: OutputInput): Promise<string | null> {
  const body = input.body.trim()
  if (!body) return null
  let id: string | null = null
  await db.transaction('rw', [db.items, db.logs, db.outputs, db.outbox], async () => {
    const item = await db.items.get(itemId)
    if (!item) return
    const today = input.date ?? todayLocal()
    const page = cleanPage(input.page)
    const logs = await loadLogs(itemId)
    const plan = planLog(logs, today, page, input.section ?? null)
    let logId: string | null = null
    const now = stamp()
    if (plan.kind === 'new') {
      const log: ReadingLog = {
        id: uid(),
        itemId,
        bookId: item.bookId,
        date: today,
        pageFrom: plan.pageFrom,
        pageTo: plan.pageTo,
        section: plan.section,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      }
      await db.logs.put(log)
      await enqueue('logs', log.id)
      logId = log.id
    } else if (plan.kind === 'extend') {
      const today0 = logs.filter((l) => l.date === today).sort((a, b) => b.createdAt - a.createdAt)[0]
      await db.logs.put({ ...today0, pageFrom: plan.pageFrom, pageTo: plan.pageTo, section: plan.section, updatedAt: now })
      await enqueue('logs', today0.id)
      logId = today0.id
    } else {
      const sameDay = logs.filter((l) => l.date === today).sort((a, b) => b.createdAt - a.createdAt)[0]
      logId = sameDay?.id ?? null
    }
    const o: Output = {
      id: uid(),
      itemId,
      bookId: item.bookId,
      logId,
      date: today,
      body,
      confidence: input.confidence ?? null,
      page,
      section: input.section?.trim() || null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    await db.outputs.put(o)
    await enqueue('outputs', o.id)
    await startReading(item)
    id = o.id
  })
  touched()
  return id
}

export async function updateOutput(id: string, patch: Partial<Pick<Output, 'body' | 'confidence' | 'page' | 'section'>>) {
  await db.transaction('rw', [db.outputs, db.outbox], async () => {
    const cur = await db.outputs.get(id)
    if (!cur) return
    const next: Output = { ...cur, ...patch, updatedAt: stamp() }
    if (patch.body !== undefined) next.body = patch.body.trim()
    if (patch.page !== undefined) next.page = cleanPage(patch.page)
    if (patch.section !== undefined) next.section = patch.section?.trim() || null
    await db.outputs.put(next)
    await enqueue('outputs', id)
  })
  touched()
}

/** ログかアウトプットを消す (論理削除)。取り消しは restoreRecord */
export async function deleteRecord(table: 'logs' | 'outputs', id: string) {
  await setDeleted(table, id, stamp())
}

export async function restoreRecord(table: 'logs' | 'outputs', id: string) {
  await setDeleted(table, id, null)
}

async function setDeleted(table: 'logs' | 'outputs', id: string, at: number | null) {
  await db.transaction('rw', [db.logs, db.outputs, db.outbox], async () => {
    const t = db[table] as unknown as typeof db.logs
    const cur = await t.get(id)
    if (!cur) return
    await t.put({ ...cur, deletedAt: at, updatedAt: stamp() })
    await enqueue(table, id)
  })
  touched()
}

/** 記録を書いたら、未読・中断の本は読書中の段へ */
async function startReading(item: ShelfItem) {
  if (item.status !== 'tsundoku' && item.status !== 'paused') return
  await db.items.put({ ...item, status: 'reading', shelvedAt: stamp(), updatedAt: stamp() })
  await enqueue('items', item.id)
}

function cleanPage(v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v)) return null
  const n = Math.round(v)
  return n >= 0 && n <= 100000 ? n : null
}

/** 本棚にある本の、消していないアウトプットの数 */
export async function countOutputs(): Promise<number> {
  const alive = new Set((await db.items.filter((i) => !i.deletedAt).primaryKeys()) as string[])
  return db.outputs.filter((o) => !o.deletedAt && alive.has(o.itemId)).count()
}
