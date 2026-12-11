/**
 * claude.ai の artifact として開いたときの保存先。
 * artifact の db 機能の「自分だけの場所」(data/users/<id>) に、記録を1件ずつ置く。
 * 同じ claude.ai アカウントなら、別の端末で開いても同じ本棚になる。
 */
import type { Remote } from './engine'
import type { SyncRecord } from './merge'
import type { SyncTable } from '../db/schema'

interface DocSnap {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
}
interface QuerySnap {
  docs: DocSnap[]
  metadata: { fromCache: boolean }
}
interface DocRef {
  set(d: Record<string, unknown>): Promise<void>
}
interface CollRef {
  doc(id: string): DocRef
  get(): Promise<QuerySnap>
  onSnapshot(next: (s: QuerySnap) => void, err?: (e: unknown) => void): () => void
}
interface ClaudeDb {
  collection(path: string): CollRef
}
interface ClaudeUser {
  id(): Promise<string | null>
}
interface ClaudeGlobal {
  use(name: string): Promise<unknown>
}

declare global {
  interface Window {
    claude?: ClaudeGlobal
  }
}

function docId(table: SyncTable, id: string) {
  // 使える文字は英数字と _ - . ~ : @ + だけ
  return `${table}~${id}`.replace(/[^A-Za-z0-9_\-.~:@+]/g, '_')
}

function toRecord(s: DocSnap): SyncRecord | null {
  const d = s.data()
  if (!d) return null
  const t = d.t as SyncTable
  if (t !== 'books' && t !== 'items' && t !== 'reviews') return null
  if (typeof d.id !== 'string' || typeof d.u !== 'number' || typeof d.d !== 'string') return null
  try {
    return { table: t, id: d.id, updatedAt: d.u, data: JSON.parse(d.d) }
  } catch {
    return null
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

/** artifact の保存が使えるときだけ Remote を返す (使えなければ null) */
export async function createClaudeRemote(timeoutMs = 15000): Promise<Remote | null> {
  const c = typeof window !== 'undefined' ? window.claude : undefined
  if (!c?.use) return null
  const withTimeout = <T,>(p: Promise<T>) =>
    Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))])
  const [dbNs, userNs] = await Promise.all([withTimeout(c.use('db')), withTimeout(c.use('user'))])
  const cdb = dbNs as ClaudeDb | null
  const user = userNs as ClaudeUser | null
  if (!cdb || !user) return null
  const uid = await user.id()
  if (!uid) return null
  const coll = cdb.collection(`data/users/${uid}`)

  return {
    name: 'claude',
    label: 'claude.ai のアカウント',
    async push(records) {
      // 同じ文書へは1件ずつ。少しずつ並べて送る
      const queue = [...records]
      const worker = async () => {
        while (queue.length) {
          const r = queue.shift()!
          const body = { t: r.table, id: r.id, u: r.updatedAt, d: JSON.stringify(r.data) }
          for (let attempt = 0; ; attempt++) {
            try {
              await coll.doc(docId(r.table, r.id)).set(body)
              break
            } catch (e) {
              const code = (e as { code?: string })?.code
              if ((code === 'resource_exhausted' || code === 'unavailable') && attempt < 4) {
                await sleep(800 * (attempt + 1) + Math.random() * 400)
                continue
              }
              throw new Error(`クラウドに保存できませんでした (${code ?? 'error'})`)
            }
          }
        }
      }
      await Promise.all([worker(), worker(), worker()])
    },
    async pull() {
      const snap = await coll.get()
      const records = snap.docs.map(toRecord).filter((r): r is SyncRecord => !!r)
      return { records, cursor: null }
    },
    subscribe(onRecords) {
      return coll.onSnapshot(
        (snap) => {
          const records = snap.docs.map(toRecord).filter((r): r is SyncRecord => !!r)
          if (records.length) onRecords(records)
        },
        () => {
          /* 受け取りが止まっても定期の取り込みで追いつく */
        },
      )
    },
  }
}
