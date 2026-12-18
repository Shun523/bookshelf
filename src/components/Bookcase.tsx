import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LayoutGroup } from 'motion/react'
import { STATUSES, STATUS_LABEL, type ShelfEntry, type Status } from '../types'
import { sortEntries } from '../lib/sort'
import { packRows } from '../lib/rows'
import { pxPerMm, spineLook } from '../lib/spine'
import { effectiveBook } from '../lib/effective'
import { normalizeText } from '../lib/normalize'
import { useElementWidth, useNearViewport, useViewportWidth } from '../hooks'
import { useUi, filterActive, type Filter } from '../store/ui'
import { ShelfBook, bookWidth, FACE_OUT } from './ShelfBook'
import { todayLocal } from '../lib/dates'
import { currentTheme } from '../theme'

/** アニメ調のテーマでは、景色に負けないよう本を少し大きく描く */
const BOOK_SCALE = currentTheme() === 'classic' ? 1 : 1.22
/** 表紙を見せて並べるときの、本と本のすき間 */
const COVER_GAP = 22

interface Props {
  entries: ShelfEntry[]
  readOnly?: boolean
  reduced: boolean
  hiddenId: string | null
  removingId?: string | null
  justAddedId?: string | null
  onOpen: (id: string) => void
}

const ROW_PAD = 28 // .shelf-row の左右の余白
const VIRTUALIZE_OVER = 300

function matches(e: ShelfEntry, f: Filter): boolean {
  if (f.minRating > 0 && e.item.rating < f.minRating) return false
  const q = normalizeText(f.q)
  if (!q) return true
  const b = effectiveBook(e)
  return [b.title, b.author, b.publisher, b.titleKana, b.authorKana].some((s) => normalizeText(s).includes(q))
}

/** その日最初に本棚を開いたときだけ、本が立ち上がる */
function useIntroOnce(): boolean {
  const [play] = useState(() => {
    try {
      const today = todayLocal()
      if (localStorage.getItem('hondana.intro') === today) return false
      localStorage.setItem('hondana.intro', today)
      return true
    } catch {
      return false
    }
  })
  const [active, setActive] = useState(play)
  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => setActive(false), 1400)
    return () => clearTimeout(t)
  }, [active])
  return active
}

export function Bookcase({ entries, readOnly, reduced, hiddenId, removingId, justAddedId, onOpen }: Props) {
  const sortMode = useUi((s) => s.sortMode)
  const filter = useUi((s) => s.filter)
  const vw = useViewportWidth()
  const ppm = pxPerMm(vw) * BOOK_SCALE
  const ref = useRef<HTMLDivElement>(null)
  const width = useElementWidth(ref)
  const intro = useIntroOnce()
  const virtualize = entries.length > VIRTUALIZE_OVER

  const shelves = useMemo(() => {
    const out = {} as Record<Status, { all: number; rows: ShelfEntry[][] }>
    for (const s of STATUSES) {
      const list = sortEntries(
        entries.filter((e) => e.item.status === s),
        sortMode,
      )
      const shown = filterActive(filter) ? list.filter((e) => matches(e, filter)) : list
      out[s] = { all: list.length, rows: width ? packRows(shown, (e) => bookWidth(e, ppm), width - ROW_PAD - (FACE_OUT ? 48 : 0), FACE_OUT ? (vw < 600 ? 12 : COVER_GAP) : 1) : [shown] }
    }
    return out
  }, [entries, sortMode, filter, width, ppm, vw])

  // 立ち上がる動きの遅れ: 左から順に、全体で 0.6 秒に収める
  let counter = 0
  const totalVisible = Math.min(60, entries.length)
  const introDelay = () => (intro ? Math.min(0.6, (counter++ / Math.max(1, totalVisible)) * 0.6) : null)

  return (
    <div ref={ref}>
      <LayoutGroup>
        {STATUSES.filter((s) => !filter.statuses.length || filter.statuses.includes(s)).map((s) => (
          <Shelf
            key={s}
            status={s}
            count={shelves[s].all}
            shownCount={shelves[s].rows.reduce((n, r) => n + r.length, 0)}
            rows={shelves[s].rows}
            ppm={ppm}
            reduced={reduced}
            virtualize={virtualize}
            renderBook={(e) => (
              <ShelfBook
                key={e.item.id}
                entry={e}
                ppm={ppm}
                hidden={hiddenId === e.item.id}
                introDelay={introDelay()}
                justAdded={justAddedId === e.item.id}
                removing={removingId === e.item.id}
                reduced={reduced}
                onOpen={onOpen}
              />
            )}
            readOnly={readOnly}
          />
        ))}
      </LayoutGroup>
    </div>
  )
}

interface ShelfProps {
  status: Status
  count: number
  shownCount: number
  rows: ShelfEntry[][]
  ppm: number
  reduced: boolean
  virtualize: boolean
  readOnly?: boolean
  renderBook: (e: ShelfEntry) => React.ReactNode
}

function Shelf({ status, count, shownCount, rows, ppm, virtualize, renderBook }: ShelfProps) {
  const filtered = shownCount !== count
  return (
    <section className="shelf" aria-label={`${STATUS_LABEL[status]}の段`}>
      {rows.length === 0 || (rows.length === 1 && rows[0].length === 0) ? (
        <div className="shelf-row" style={{ minHeight: Math.round(188 * ppm) + 22 }} />
      ) : (
        rows.map((row, i) => (
          <Row key={i} row={row} ppm={ppm} virtualize={virtualize} renderBook={renderBook} last={i === rows.length - 1} />
        ))
      )}
      <div className="board front">
        <span className="brass">
          {STATUS_LABEL[status]}
          <span className="count">{filtered ? `${shownCount} / ${count}冊` : `${count}冊`}</span>
        </span>
      </div>
    </section>
  )
}

function Row({
  row,
  ppm,
  virtualize,
  renderBook,
  last,
}: {
  row: ShelfEntry[]
  ppm: number
  virtualize: boolean
  renderBook: (e: ShelfEntry) => React.ReactNode
  last: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const near = useNearViewport(ref, virtualize)
  const tallest = Math.max(...row.map((e) => Math.round(spineLook(effectiveBook(e)).heightMm * ppm)), Math.round(148 * ppm))
  const render = useCallback(() => row.map(renderBook), [row, renderBook])
  return (
    <>
      <div ref={ref} className="shelf-row" style={{ minHeight: tallest + 22 }}>
        {near ? render() : null}
      </div>
      {!last && <div className="board" />}
    </>
  )
}
