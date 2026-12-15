import Dexie, { type Table, type DexieOptions } from 'dexie'
import type { Book, Output, ReadingLog, Review, ShelfItem } from '../types'

export type SyncTable = 'books' | 'items' | 'reviews' | 'logs' | 'outputs'
export const SYNC_TABLES: SyncTable[] = ['books', 'items', 'reviews', 'logs', 'outputs']

export interface OutboxEntry {
  key: string // `${table}:${id}`
  table: SyncTable
  id: string
  at: number
}

export interface MetaEntry {
  key: string
  value: unknown
}

export class HondanaDB extends Dexie {
  books!: Table<Book, string>
  items!: Table<ShelfItem, string>
  reviews!: Table<Review, string>
  logs!: Table<ReadingLog, string>
  outputs!: Table<Output, string>
  outbox!: Table<OutboxEntry, string>
  meta!: Table<MetaEntry, string>

  constructor(options?: DexieOptions) {
    super('watashi-no-hondana', options)
    this.version(1).stores({
      books: 'id, isbn13, updatedAt',
      items: 'id, bookId, status, updatedAt, deletedAt',
      reviews: 'id, bookId, updatedAt',
      outbox: 'key, at',
      meta: 'key',
    })
    // 2: 読書ログとアウトプット
    this.version(2).stores({
      logs: 'id, itemId, updatedAt',
      outputs: 'id, itemId, createdAt, updatedAt',
    })
  }
}

export let db: HondanaDB
/** indexeddb: 端末に保存 / memory: このタブを閉じると消える (保存できない環境) */
export let storageMode: 'indexeddb' | 'memory' = 'indexeddb'

export async function initDb(): Promise<void> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('no indexedDB')
    const d = new HondanaDB()
    await d.open()
    db = d
    storageMode = 'indexeddb'
    // Safari などがしばらく開かないサイトのデータを消さないよう、保存の継続を頼む
    try {
      await navigator.storage?.persist?.()
    } catch {
      /* 頼めなくても動く */
    }
  } catch {
    const fake = await import('fake-indexeddb')
    useIndexedDbImpl(fake.indexedDB, fake.IDBKeyRange)
    db = new HondanaDB()
    await db.open()
    storageMode = 'memory'
  }
}

/**
 * ブラウザの IndexedDB の代わりを使う。
 * Dexie に new のオプションで渡すと変更の通知 (liveQuery) が届かないため、Dexie 全体の依存先を差し替える。
 */
export function useIndexedDbImpl(indexedDB: IDBFactory, keyRange: typeof IDBKeyRange) {
  Dexie.dependencies.indexedDB = indexedDB
  Dexie.dependencies.IDBKeyRange = keyRange
}

/** テスト用: 渡した Dexie を使う */
export function useDbForTests(d: HondanaDB) {
  db = d
}
