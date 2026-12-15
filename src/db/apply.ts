import { db, SYNC_TABLES, type SyncTable } from './schema'
import { incomingWins, type SyncRecord } from '../sync/merge'
import { emitLocalChange } from './changes'

export function tableOf(t: SyncTable) {
  switch (t) {
    case 'books':
      return db.books
    case 'items':
      return db.items
    case 'reviews':
      return db.reviews
    case 'logs':
      return db.logs
    case 'outputs':
      return db.outputs
  }
}

const allTables = () => [db.books, db.items, db.reviews, db.logs, db.outputs, db.outbox]

/**
 * 外から来た記録 (クラウド・バックアップ) を取り込む。
 * 新しい方だけ採り、手元のほうが新しい記録は送り直す予定に入れる。
 * enqueueApplied: 取り込んだ記録も送る (バックアップの読み込みなど)
 */
export async function applyRecords(records: SyncRecord[], opts: { enqueueApplied?: boolean } = {}) {
  let applied = 0
  await db.transaction('rw', allTables(), async () => {
    for (const r of records) {
      if (!SYNC_TABLES.includes(r.table)) continue
      const table = tableOf(r.table)
      const local = (await table.get(r.id)) as { updatedAt: number } | undefined
      if (incomingWins(local, r)) {
        await (table as unknown as { put: (v: unknown) => Promise<unknown> }).put({ ...r.data, id: r.id, updatedAt: r.updatedAt })
        applied++
        if (opts.enqueueApplied) await db.outbox.put({ key: `${r.table}:${r.id}`, table: r.table, id: r.id, at: Date.now() })
      } else if (local && local.updatedAt > r.updatedAt) {
        await db.outbox.put({ key: `${r.table}:${r.id}`, table: r.table, id: r.id, at: Date.now() })
      }
    }
  })
  if (applied) emitLocalChange()
  return applied
}

/** 送る予定の記録を、いまの中身で取り出す */
export async function readOutbox(limit = 200): Promise<{ keys: string[]; records: SyncRecord[]; stamps: Map<string, number> }> {
  const entries = await db.outbox.orderBy('at').limit(limit).toArray()
  const records: SyncRecord[] = []
  const keys: string[] = []
  const stamps = new Map<string, number>()
  for (const e of entries) {
    if (!SYNC_TABLES.includes(e.table)) {
      keys.push(e.key)
      continue
    }
    const row = (await tableOf(e.table).get(e.id)) as ({ updatedAt: number } & Record<string, unknown>) | undefined
    keys.push(e.key)
    if (!row) continue
    stamps.set(e.key, row.updatedAt)
    records.push({ table: e.table, id: e.id, updatedAt: row.updatedAt, data: row })
  }
  return { keys, records, stamps }
}

/** 送り終えた記録を予定から外す (送る間に変わった記録は残す) */
export async function clearOutbox(keys: string[], stamps: Map<string, number>) {
  await db.transaction('rw', allTables(), async () => {
    for (const key of keys) {
      const [table, ...rest] = key.split(':')
      const id = rest.join(':')
      if (!SYNC_TABLES.includes(table as SyncTable)) {
        await db.outbox.delete(key)
        continue
      }
      const row = (await tableOf(table as SyncTable).get(id)) as { updatedAt: number } | undefined
      const sent = stamps.get(key)
      if (!row || sent === undefined || row.updatedAt <= sent) await db.outbox.delete(key)
    }
  })
}

/** 全記録を取り出す (バックアップ・初回の送信用) */
export async function allRecords(): Promise<SyncRecord[]> {
  const out: SyncRecord[] = []
  for (const t of SYNC_TABLES) {
    const rows = (await tableOf(t).toArray()) as unknown as ({ id: string; updatedAt: number } & Record<string, unknown>)[]
    for (const r of rows) out.push({ table: t, id: r.id, updatedAt: r.updatedAt, data: r })
  }
  return out
}

/** すべての記録を送る予定に入れる (ログイン直後など) */
export async function enqueueAll() {
  const recs = await allRecords()
  await db.outbox.bulkPut(recs.map((r) => ({ key: `${r.table}:${r.id}`, table: r.table, id: r.id, at: Date.now() })))
}
