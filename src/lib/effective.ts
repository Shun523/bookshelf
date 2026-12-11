import type { Book, ShelfEntry } from '../types'
import { clothColor } from './spine'

/** 書誌に、自分だけの上書き (書誌を直す) を重ねたもの */
export function effectiveBook(entry: Pick<ShelfEntry, 'book' | 'item'>): Book {
  const o = entry.item.override
  const b = o ? { ...entry.book, ...stripUndefined(o) } : entry.book
  if (!b.spineColor) return { ...b, spineColor: clothColor(b.title) }
  return b
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  const r: Partial<T> = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined) (r as Record<string, unknown>)[k] = v
  return r
}
