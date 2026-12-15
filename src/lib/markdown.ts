import type { Output, ReadingLog, ShelfEntry } from '../types'
import { STATUS_LABEL } from '../types'
import { effectiveBook } from './effective'
import { CONFIDENCE_LABEL, currentPage, groupByDate, percentLabel, progress, rangeLabel, timeline } from './reading'
import { formatJaDate } from './dates'

/**
 * アウトプットを本ごとに読みやすい Markdown にする (振り返りやほかのメモアプリ用)。
 * アウトプットか読んだ記録のある本だけを、最近読んだ順に並べる。
 */
export function outputsToMarkdown(entries: ShelfEntry[], logs: ReadingLog[], outputs: Output[], exportedOn: string): string {
  const lines: string[] = [`# 読書のアウトプット`, '', `${formatJaDate(exportedOn)} に書き出し`, '']
  const sorted = [...entries].sort((a, b) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0))
  for (const e of sorted) {
    const ls = logs.filter((l) => l.itemId === e.item.id && !l.deletedAt)
    const os = outputs.filter((o) => o.itemId === e.item.id && !o.deletedAt)
    if (!ls.length && !os.length) continue
    const b = effectiveBook(e)
    lines.push(`## ${b.title}`, '')
    const page = currentPage(ls)
    const p = progress(page, b.pages)
    const meta = [b.author, STATUS_LABEL[e.item.status], page != null ? `p.${page}${b.pages ? `/${b.pages}` : ''}${p != null ? `（${percentLabel(p)}）` : ''}` : '']
    lines.push(meta.filter(Boolean).join('・'), '')
    for (const g of groupByDate(timeline(ls, os))) {
      lines.push(`### ${formatJaDate(g.date)}`, '')
      for (const t of g.items) {
        if (t.kind === 'log') {
          const r = rangeLabel(t.log)
          lines.push(`- （${r ? `${r} を読んだ` : '読んだ'}）`)
        } else {
          const o = t.output
          const tail = [rangeLabel({ pageTo: o.page, section: o.section }), o.confidence ? `自信：${CONFIDENCE_LABEL[o.confidence]}` : '']
            .filter(Boolean)
            .join('・')
          const body = o.body.replace(/\n+/g, ' ')
          lines.push(`- ${body}${tail ? `（${tail}）` : ''}`)
        }
      }
      lines.push('')
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}
