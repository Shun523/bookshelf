import { create } from 'zustand'
import { db } from '../db/schema'
import { applyRecords, clearOutbox, enqueueAll, readOutbox } from '../db/apply'
import { onLocalChange } from '../db/changes'
import type { SyncRecord } from './merge'

/** クラウド側の保存先。Supabase と claude.ai の artifact 保存の2種類 */
export interface Remote {
  name: string
  /** 表示用 */
  label: string
  push(records: SyncRecord[]): Promise<void>
  pull(cursor: string | null): Promise<{ records: SyncRecord[]; cursor: string | null }>
  /** 別の端末での変更をすぐ受け取る (あれば) */
  subscribe?(onRecords: (records: SyncRecord[]) => void): () => void
}

export type SyncState = 'off' | 'idle' | 'syncing' | 'error'

interface SyncStore {
  state: SyncState
  remoteLabel: string | null
  lastSyncedAt: number | null
  error: string | null
  set: (p: Partial<SyncStore>) => void
}

export const useSync = create<SyncStore>((set) => ({
  state: 'off',
  remoteLabel: null,
  lastSyncedAt: null,
  error: null,
  set: (p) => set(p),
}))

const PUSH_DELAY = 1500
const PULL_INTERVAL = 60_000

export class SyncEngine {
  private timer: ReturnType<typeof setTimeout> | null = null
  private interval: ReturnType<typeof setInterval> | null = null
  private running = false
  private again = false
  private offChange: (() => void) | null = null
  private offRemote: (() => void) | null = null
  private onFocus = () => this.schedule(0)

  constructor(private remote: Remote) {}

  async start() {
    const attachedKey = `attached:${this.remote.name}`
    const attached = await db.meta.get(attachedKey)
    if (!attached) {
      // はじめてつなぐ端末: 手元の記録をすべて送る
      await enqueueAll()
      await db.meta.put({ key: attachedKey, value: Date.now() })
    }
    useSync.getState().set({ state: 'idle', remoteLabel: this.remote.label, error: null })
    this.offChange = onLocalChange(() => this.schedule(PUSH_DELAY))
    this.offRemote =
      this.remote.subscribe?.((records) => {
        void applyRecords(records)
      }) ?? null
    this.interval = setInterval(() => this.schedule(0), PULL_INTERVAL)
    window.addEventListener('focus', this.onFocus)
    window.addEventListener('online', this.onFocus)
    await this.syncNow()
  }

  stop() {
    this.offChange?.()
    this.offRemote?.()
    if (this.timer) clearTimeout(this.timer)
    if (this.interval) clearInterval(this.interval)
    window.removeEventListener('focus', this.onFocus)
    window.removeEventListener('online', this.onFocus)
    useSync.getState().set({ state: 'off', remoteLabel: null })
  }

  schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.syncNow(), ms)
  }

  async syncNow() {
    if (this.running) {
      this.again = true
      return
    }
    this.running = true
    const store = useSync.getState()
    store.set({ state: 'syncing' })
    try {
      // 送る → 受け取る の順。送る間に変わった記録は次の回に回す
      for (let round = 0; round < 20; round++) {
        const { keys, records, stamps } = await readOutbox(200)
        if (!keys.length) break
        if (records.length) await this.remote.push(records)
        await clearOutbox(keys, stamps)
        if (keys.length < 200) break
      }
      const cursorKey = `cursor:${this.remote.name}`
      const cur = (await db.meta.get(cursorKey))?.value as string | null | undefined
      const { records, cursor } = await this.remote.pull(cur ?? null)
      if (records.length) await applyRecords(records)
      await db.meta.put({ key: cursorKey, value: cursor })
      store.set({ state: 'idle', lastSyncedAt: Date.now(), error: null })
    } catch (e) {
      store.set({ state: 'error', error: e instanceof Error ? e.message : String(e) })
      this.schedule(30_000)
    } finally {
      this.running = false
      if (this.again) {
        this.again = false
        this.schedule(200)
      }
    }
  }
}

let current: SyncEngine | null = null

export async function startSync(remote: Remote) {
  current?.stop()
  current = new SyncEngine(remote)
  await current.start()
}

export function stopSync() {
  current?.stop()
  current = null
}

export function syncNow() {
  void current?.syncNow()
}
