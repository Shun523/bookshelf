import type { ShelfEntry, SortMode } from '../types'
import { colorSortKey } from './color'
import { kataToHira } from './normalize'
import { effectiveBook } from './effective'

const collator = new Intl.Collator('ja', { sensitivity: 'base', numeric: true })

/** 著者名の読み。読みがなければ著者名そのもの */
export function authorReading(entry: ShelfEntry): string {
  const b = effectiveBook(entry)
  const r = (b.authorKana || '').normalize('NFKC').trim()
  return kataToHira(r || b.author || '').replace(/[\s　,，、・]/g, '')
}

function tie(a: ShelfEntry, b: ShelfEntry): number {
  return a.item.shelvedAt - b.item.shelvedAt || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0)
}

/** 左から右へ読む向きに並べる */
export function sortEntries(entries: ShelfEntry[], mode: SortMode): ShelfEntry[] {
  const list = [...entries]
  switch (mode) {
    case 'recent':
      // 最近読んだ本を左に
      return list.sort((a, b) => (b.lastActiveAt ?? b.item.shelvedAt) - (a.lastActiveAt ?? a.item.shelvedAt) || tie(a, b))
    case 'shelved':
      return list.sort(tie)
    case 'finished':
      // 読み終えた日がない本は右端にまとめる
      return list.sort((a, b) => {
        const fa = a.item.finishedOn, fb = b.item.finishedOn
        if (fa && fb && fa !== fb) return fa < fb ? -1 : 1
        if (fa && !fb) return -1
        if (!fa && fb) return 1
        return tie(a, b)
      })
    case 'author':
      return list.sort((a, b) => {
        const ra = authorReading(a), rb = authorReading(b)
        if (!ra && rb) return 1
        if (ra && !rb) return -1
        return collator.compare(ra, rb) || tie(a, b)
      })
    case 'color':
      return list.sort(
        (a, b) => colorSortKey(effectiveBook(a).spineColor ?? null) - colorSortKey(effectiveBook(b).spineColor ?? null) || tie(a, b),
      )
  }
}
