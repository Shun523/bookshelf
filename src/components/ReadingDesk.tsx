import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { recentOutputs } from '../db/repo'
import { effectiveBook } from '../lib/effective'
import { spineLook } from '../lib/spine'
import { percentLabel, progress } from '../lib/reading'
import { formatShortDate } from '../lib/dates'
import { primeKeyboard } from '../lib/keyboard'
import { useUi } from '../store/ui'
import type { ShelfEntry } from '../types'
import { currentTheme } from '../theme'

/** アニメ調のテーマでは下の棚にも「読書中」の見出しが立つので、机の見出しを変える */
const DESK_TITLE = currentTheme() === 'classic' ? '読書中' : 'いま読んでいる本'

/** 本棚の上の机: 読書中の本と進み具合、最近のアウトプット */
export function ReadingDesk({ entries, onOpen }: { entries: ShelfEntry[]; onOpen: (itemId: string) => void }) {
  const openRecord = useUi((s) => s.openRecord)
  const reading = useMemo(
    () =>
      entries
        .filter((e) => e.item.status === 'reading')
        .sort((a, b) => (b.lastActiveAt ?? b.item.shelvedAt) - (a.lastActiveAt ?? a.item.shelvedAt)),
    [entries],
  )
  const recent = useLiveQuery(() => recentOutputs(3), [])
  const byId = useMemo(() => new Map(entries.map((e) => [e.item.id, e])), [entries])

  if (!entries.length) return null

  return (
    <section className="desk" aria-label="読書中の本">
      <h2 className="desk-title">{DESK_TITLE}</h2>
      {reading.length === 0 ? (
        <p className="desk-empty">読書中の本はありません。下の棚から本を開いて「読書中」にするか、記録すると読書中に移ります。</p>
      ) : (
        <div className="desk-cards">
          {reading.map((e) => {
            const b = effectiveBook(e)
            const look = spineLook(b)
            const p = progress(e.currentPage ?? null, b.pages)
            return (
              <article key={e.item.id} className="desk-card">
                <button type="button" className="desk-open" onClick={() => onOpen(e.item.id)} aria-label={`${b.title}（読書中）を開いて記録を見る`}>
                  <span className="desk-spine" style={{ background: look.color }} aria-hidden="true" />
                  <span className="desk-text">
                    <strong>{b.title}</strong>
                    {b.author && <small>{b.author}</small>}
                  </span>
                </button>
                <div className="progress" aria-hidden={p == null}>
                  {p != null && <span style={{ width: `${Math.round(p * 100)}%` }} />}
                </div>
                <p className="desk-where">
                  {e.currentPage != null
                    ? `p.${e.currentPage}${b.pages ? ` / ${b.pages}` : ''}${p != null ? `・${percentLabel(p)}` : ''}`
                    : 'まだ記録がありません'}
                </p>
                {e.lastOutput && <p className="desk-last">{e.lastOutput.body}</p>}
                <button
                  type="button"
                  className="ink-btn desk-record"
                  onClick={() => {
                    primeKeyboard()
                    openRecord(e.item.id)
                  }}
                >
                  この本を記録
                </button>
              </article>
            )
          })}
        </div>
      )}
      {recent && recent.length > 0 && (
        <div className="desk-recent">
          <h3>最近のアウトプット</h3>
          <ul>
            {recent.map((o) => {
              const e = byId.get(o.itemId)
              if (!e) return null
              const b = effectiveBook(e)
              return (
                <li key={o.id}>
                  <button type="button" onClick={() => onOpen(o.itemId)}>
                    <span className="out-body">{o.body}</span>
                    <small>
                      {b.title}
                      {o.page != null ? `・p.${o.page}` : ''}・{formatShortDate(o.date)}
                    </small>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
