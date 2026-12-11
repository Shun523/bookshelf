import type { SyncTable } from '../db/schema'

export interface SyncRecord {
  table: SyncTable
  id: string
  updatedAt: number
  data: Record<string, unknown>
}

/**
 * 同じ記録を2台で変えたときは updatedAt が新しい方を残す。
 * 戻り値 true: 相手 (incoming) の方を採る
 */
export function incomingWins(local: { updatedAt: number } | undefined, incoming: { updatedAt: number }): boolean {
  if (!local) return true
  return incoming.updatedAt > local.updatedAt
}
