import type { Confidence, Output, ReadingLog, ShelfEntry } from '../types'

export const CONFIDENCE_LABEL: Record<Confidence, string> = { 1: 'あやふや', 2: 'だいたい', 3: '説明できる' }

const alive = <T extends { deletedAt: number | null }>(xs: T[]) => xs.filter((x) => !x.deletedAt)

/** 読んだ日が新しい順 (同じ日は記録した時刻が新しい順) */
export function byRecent(a: ReadingLog, b: ReadingLog): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return b.createdAt - a.createdAt
}

/** いちばん最近のログ */
export function latestLog(logs: ReadingLog[]): ReadingLog | null {
  const list = alive(logs).sort(byRecent)
  return list[0] ?? null
}

/** いま読んでいるページ。最後のログの「どこまで」。読み直しのときは小さく戻ることもある */
export function currentPage(logs: ReadingLog[]): number | null {
  for (const l of alive(logs).sort(byRecent)) if (l.pageTo != null) return l.pageTo
  return null
}

/** 進み具合 0〜1。総ページ数か現在のページがわからなければ null */
export function progress(page: number | null, totalPages: number | null | undefined): number | null {
  if (page == null || !totalPages || totalPages <= 0) return null
  return Math.max(0, Math.min(1, page / totalPages))
}

export function percentLabel(p: number | null): string {
  return p == null ? '' : `${Math.round(p * 100)}%`
}

/** 記録の入力欄に最初から入れておくページと章 */
export function autofill(logs: ReadingLog[]): { page: number | null; section: string | null } {
  const l = latestLog(logs)
  if (!l) return { page: null, section: null }
  return { page: l.pageTo ?? null, section: l.section ?? null }
}

export interface LogPlan {
  /** 'new' 新しいログを作る / 'extend' 今日のログを伸ばす / 'none' ログは触らない */
  kind: 'new' | 'extend' | 'none'
  pageFrom: number | null
  pageTo: number | null
  section: string | null
}

/**
 * アウトプットを1件残すときに、ログをどうするか決める。
 * - ページも章も変わっていなければ、ログは触らない
 * - 今日のログがあれば、それを伸ばす (同じ日に何件書いても1日1件)
 * - なければ、前回の続きから新しいログを作る
 */
export function planLog(logs: ReadingLog[], today: string, page: number | null, section: string | null): LogPlan {
  const last = latestLog(logs)
  const sec = section?.trim() || null
  const samePage = page == null || (last != null && last.pageTo === page)
  const sameSection = sec == null || (last != null && last.section === sec)
  if (last && samePage && sameSection) return { kind: 'none', pageFrom: null, pageTo: null, section: null }
  if (!last && page == null && sec == null) return { kind: 'none', pageFrom: null, pageTo: null, section: null }
  if (last && last.date === today) {
    return {
      kind: 'extend',
      pageFrom: last.pageFrom ?? null,
      pageTo: page ?? last.pageTo ?? null,
      section: sec ?? last.section ?? null,
    }
  }
  const prevTo = last?.pageTo ?? null
  const from = page != null && prevTo != null && page > prevTo ? prevTo + 1 : null
  return { kind: 'new', pageFrom: from, pageTo: page, section: sec }
}

/** 記録するときに最初に選んでおく本: 最近触った読書中の本、なければ最近触った本 */
export function pickDefaultBook(entries: ShelfEntry[]): ShelfEntry | null {
  const recent = (e: ShelfEntry) => e.lastActiveAt ?? e.item.shelvedAt
  const reading = entries.filter((e) => e.item.status === 'reading').sort((a, b) => recent(b) - recent(a))
  if (reading[0]) return reading[0]
  const rest = entries.filter((e) => e.item.status !== 'read').sort((a, b) => recent(b) - recent(a))
  return rest[0] ?? null
}

export type TimelineEntry =
  | { kind: 'log'; at: number; date: string; log: ReadingLog }
  | { kind: 'output'; at: number; date: string; output: Output }

/** 1冊のログとアウトプットを、古い順に1本の流れにする (振り返り用) */
export function timeline(logs: ReadingLog[], outputs: Output[]): TimelineEntry[] {
  const out: TimelineEntry[] = []
  for (const l of alive(logs)) out.push({ kind: 'log', at: l.createdAt, date: l.date, log: l })
  for (const o of alive(outputs)) out.push({ kind: 'output', at: o.createdAt, date: o.date || dateOf(o.createdAt), output: o })
  return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.at - b.at || (a.kind === 'log' ? -1 : 1)))
}

function dateOf(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 「p.12–40」「第3章」「p.40・第3章」のような短い表示 */
export function rangeLabel(l: { pageFrom?: number | null; pageTo?: number | null; section?: string | null }): string {
  const parts: string[] = []
  if (l.pageTo != null) parts.push(l.pageFrom != null && l.pageFrom < l.pageTo ? `p.${l.pageFrom}–${l.pageTo}` : `p.${l.pageTo}`)
  if (l.section) parts.push(l.section)
  return parts.join('・')
}

/** 最後に触った日時: ログ・アウトプットの新しい方。なければ null */
export function lastActivity(logs: ReadingLog[], outputs: Output[]): number | null {
  let t = 0
  for (const l of alive(logs)) t = Math.max(t, l.createdAt, l.updatedAt)
  for (const o of alive(outputs)) t = Math.max(t, o.createdAt)
  return t || null
}

export interface ReadingStats {
  days: number
  outputs: number
  firstDate: string | null
  lastDate: string | null
}

/** 読んだ日数 (ログかアウトプットのある日)、アウトプットの数、最初と最後の日 */
export function readingStats(logs: ReadingLog[], outputs: Output[]): ReadingStats {
  const dates = new Set<string>()
  for (const l of alive(logs)) dates.add(l.date)
  const outs = alive(outputs)
  for (const o of outs) if (o.date) dates.add(o.date)
  const sorted = [...dates].sort()
  return { days: sorted.length, outputs: outs.length, firstDate: sorted[0] ?? null, lastDate: sorted[sorted.length - 1] ?? null }
}

/** 流れを日ごとにまとめる */
export function groupByDate(entries: TimelineEntry[]): { date: string; items: TimelineEntry[] }[] {
  const out: { date: string; items: TimelineEntry[] }[] = []
  for (const e of entries) {
    const last = out[out.length - 1]
    if (last && last.date === e.date) last.items.push(e)
    else out.push({ date: e.date, items: [e] })
  }
  return out
}
