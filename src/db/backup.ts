import { allRecords, applyRecords } from './apply'
import type { SyncRecord } from '../sync/merge'
import type { SyncTable } from './schema'
import { STATUSES } from '../types'

export const BACKUP_FORMAT = 'watashi-no-hondana-backup'

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  /** 1: 本・棚・感想だけ / 2: 読書ログとアウトプットも */
  version: 1 | 2
  exportedAt: string
  books: Record<string, unknown>[]
  items: Record<string, unknown>[]
  reviews: Record<string, unknown>[]
  logs?: Record<string, unknown>[]
  outputs?: Record<string, unknown>[]
}

export async function exportBackup(): Promise<BackupFile> {
  const recs = await allRecords()
  const pick = (t: SyncTable) => recs.filter((r) => r.table === t).map((r) => r.data)
  return {
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt: new Date().toISOString(),
    books: pick('books'),
    items: pick('items'),
    reviews: pick('reviews'),
    logs: pick('logs'),
    outputs: pick('outputs'),
  }
}

export function backupFileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `hondana-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`
}

/** バックアップの中身を確かめて、取り込める記録に変える。形が違えば例外 */
export function parseBackup(text: string): SyncRecord[] {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('JSONとして読めませんでした')
  }
  const f = json as Partial<BackupFile>
  if (!f || f.format !== BACKUP_FORMAT) throw new Error('この本棚のバックアップではありません')
  const out: SyncRecord[] = []
  const take = (t: SyncTable, rows: unknown) => {
    if (!Array.isArray(rows)) return
    for (const r of rows) {
      const row = r as Record<string, unknown>
      if (typeof row?.id !== 'string' || typeof row.updatedAt !== 'number') continue
      if (t === 'books' && typeof row.title !== 'string') continue
      if (t === 'items' && (typeof row.bookId !== 'string' || !(STATUSES as string[]).includes(row.status as string))) continue
      if (t === 'reviews' && typeof row.body !== 'string') continue
      if (t === 'logs' && (typeof row.itemId !== 'string' || typeof row.date !== 'string')) continue
      if (t === 'outputs' && (typeof row.itemId !== 'string' || typeof row.body !== 'string')) continue
      out.push({ table: t, id: row.id, updatedAt: row.updatedAt, data: row })
    }
  }
  take('books', f.books)
  take('items', f.items)
  take('reviews', f.reviews)
  take('logs', f.logs)
  take('outputs', f.outputs)
  return out
}

/** バックアップを読み込む。手元より新しい記録だけ上書きする */
export async function importBackup(text: string): Promise<number> {
  const recs = parseBackup(text)
  return applyRecords(recs, { enqueueApplied: true })
}
